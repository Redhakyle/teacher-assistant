<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, live } from '../lib/stores/data';
  import { settings, updateSettings } from '../lib/stores/settings';
  import { back } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { slotsForDay } from '../lib/domain/timetable';
  import { levelTone } from '../lib/domain/labels';
  import type { TimetableSlot } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';

  const slots = live<TimetableSlot[]>(async () => (await db.timetableSlots.toArray()).filter((s) => !s.deleted), []);
  let days = $derived([...$settings.weekDays].sort((a, b) => a - b));
  let clsMap = $derived(new Map($classes.map((c) => [c.id, c])));
  let grpMap = $derived(new Map($groups.map((g) => [g.id, g.name])));
  const today = new Date().getDay();

  function toggleDay(d: number) {
    const set = new Set($settings.weekDays);
    if (set.has(d)) { if (set.size > 1) set.delete(d); } else set.add(d);
    updateSettings({ weekDays: [...set].sort((a, b) => a - b) });
  }
</script>

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('more.timetable')}</h1>
  </div>

  <section class="card daysel">
    <span class="lbl">{$t('tt.schoolDays')}</span>
    <div class="chips">
      {#each [0, 1, 2, 3, 4, 5, 6] as d (d)}
        <button class="chip-btn" class:on={$settings.weekDays.includes(d)} aria-pressed={$settings.weekDays.includes(d)} onclick={() => toggleDay(d)}>{$fmt.weekday(d, 'short')}</button>
      {/each}
    </div>
  </section>

  <div class="week">
    {#each days as d (d)}
      {@const list = slotsForDay($slots, d)}
      <section class="day card" class:today={d === today}>
        <header>
          <h2>{$fmt.weekday(d)}</h2>
          {#if d === today}<span class="tag">{$t('home.today')}</span>{/if}
          <button class="icon-btn sm" onclick={() => openSheet({ kind: 'slot', day: d })} aria-label={$t('tt.addFor', { day: $fmt.weekday(d) })}><Icon name="plus" size={18} /></button>
        </header>
        {#if !list.length}
          <p class="none">{$t('tt.free')}</p>
        {:else}
          {#each list as s (s.id)}
            {@const c = clsMap.get(s.classId)}
            <button class="slot" style="--tile:var(--{c ? levelTone(c.level) : 'mint'}); --ink:var(--{c ? levelTone(c.level) : 'mint'}-ink)" onclick={() => openSheet({ kind: 'slot', id: s.id })}>
              <span class="time num" dir="ltr">{s.start}<small>{s.end}</small></span>
              <span class="what"><strong><bdi>{c?.name ?? '?'}</bdi></strong>
                <span>{s.groupId && grpMap.get(s.groupId) ? grpMap.get(s.groupId) + ' · ' : ''}{s.room ? $t('tt.roomN', { r: s.room }) : ''}</span></span>
            </button>
          {/each}
        {/if}
      </section>
    {/each}
  </div>
</div>

<style>
  .daysel { display: flex; flex-direction: column; gap: 10px; margin-bottom: 14px; }
  .lbl { font-weight: 650; color: var(--text-2); font-size: .88rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip-btn { box-shadow: none; background: var(--surface-2); min-width: 56px; justify-content: center; }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
  .week { display: grid; gap: 12px; grid-template-columns: repeat(auto-fill, minmax(220px, 1fr)); }
  .day { display: flex; flex-direction: column; gap: 8px; padding: 14px; }
  .day.today { outline: 2px solid var(--accent); }
  header { display: flex; align-items: center; gap: 8px; }
  header h2 { flex: 1; font-size: 1rem; }
  .tag { font-size: .72rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-strong); }
  .icon-btn.sm { width: 44px; height: 44px; box-shadow: none; background: var(--surface-2); }
  .none { color: var(--text-3); font-size: .85rem; padding: 6px 2px; }
  .slot { border: 0; border-radius: 14px; background: var(--tile); display: flex; align-items: center; gap: 12px; padding: 10px 12px; text-align: start; min-height: 56px; color: var(--text); }
  .time { display: flex; flex-direction: column; font-weight: 800; font-size: .9rem; color: var(--ink); min-width: 46px; }
  .time small { font-weight: 600; color: var(--text-2); font-size: .75rem; }
  .what { display: flex; flex-direction: column; min-width: 0; }
  .what span { color: var(--text-2); font-size: .8rem; }
</style>
