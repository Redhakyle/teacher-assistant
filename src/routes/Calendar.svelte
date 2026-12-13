<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { classes } from '../lib/stores/data';
  import { calendarItems, pending, dismiss } from '../lib/stores/reminders';
  import { openSheet } from '../lib/stores/sheets';
  import { monthGrid, upcoming, sortItems, iso, CAL_TONE, CAL_ICON } from '../lib/domain/calendar';
  import { exportICS } from '../lib/util/ics';
  import Icon from '../lib/ui/Icon.svelte';
  import type { CalendarItem } from '../lib/db/types';

  const todayStr = iso(new Date());
  let view = $state(new Date(new Date().getFullYear(), new Date().getMonth(), 1));
  let selected = $state(todayStr);
  let weeks = $derived(monthGrid(view.getFullYear(), view.getMonth(), 0));
  let byDate = $derived.by(() => {
    const m = new Map<string, CalendarItem[]>();
    for (const i of sortItems($calendarItems)) (m.get(i.date) ?? m.set(i.date, []).get(i.date)!).push(i);
    return m;
  });
  let dayItems = $derived(byDate.get(selected) ?? []);
  let next = $derived(upcoming($calendarItems, new Date(), 12));
  let className = $derived(new Map($classes.map((c) => [c.id, c.name])));

  function shift(n: number) { view = new Date(view.getFullYear(), view.getMonth() + n, 1); }
  function goToday() { view = new Date(new Date().getFullYear(), new Date().getMonth(), 1); selected = todayStr; }
  const d = (s: string) => new Date(s + 'T12:00');
  const typeName = (ty: CalendarItem['type']) => $t(`cal.t.${ty}` as Key);
  function doExport() {
    const n = exportICS($calendarItems.filter((i) => i.date >= todayStr), { className: (id) => className.get(id), typeName });
    return n;
  }
</script>

{#snippet row(i: CalendarItem, chip: boolean)}
  <button class="item" style="--tile:var(--{CAL_TONE[i.type]}); --ink:var(--{CAL_TONE[i.type]}-ink)" onclick={() => openSheet({ kind: 'calendar', id: i.id })}>
    {#if chip}
      <span class="chip num"><strong>{d(i.date).getDate()}</strong><small>{$fmt.date(d(i.date), { month: 'short' })}</small></span>
    {:else}
      <span class="b"><Icon name={CAL_ICON[i.type]} size={18} /></span>
    {/if}
    <span class="body">
      <span class="tt"><bdi>{i.title}</bdi></span>
      <span class="meta">{typeName(i.type)}{i.time ? ' · ' : ''}{#if i.time}<span dir="ltr">{i.time}</span>{/if}{i.classId && className.get(i.classId) ? ' · ' : ''}{#if i.classId && className.get(i.classId)}<bdi>{className.get(i.classId)}</bdi>{/if}{#if chip}{' · ' + $fmt.date(d(i.date), { weekday: 'long' })}{/if}</span>
    </span>
    {#if i.notifyBefore.length}<span class="bell" title={$t('cal.notify')}><Icon name="bell" size={16} /></span>{/if}
  </button>
{/snippet}

<div class="page">
  <div class="page-title">
    <h1>{$t('cal.title')}</h1>
    <button class="btn add" onclick={() => openSheet({ kind: 'calendar', date: selected })}><Icon name="plus" size={20} />{$t('cal.add')}</button>
  </div>

  {#if $pending.length}
    <section class="due card" aria-live="polite">
      <header><Icon name="bell" size={20} /><h2>{$t('cal.dueNow', { n: $pending.length })}</h2>
        <button class="link-btn" onclick={() => dismiss($pending.map((r) => r.key))}>{$t('cal.dismissAll')}</button></header>
      {#each $pending as r (r.key)}
        <div class="dueRow">
          <span class="when">{$t(`reminder.${r.kind}` as Key)}</span>
          {@render row(r.item, false)}
        </div>
      {/each}
    </section>
  {/if}

  <section class="card month">
    <header class="mh">
      <button class="icon-btn" onclick={() => shift(-1)} aria-label={$t('cal.prevMonth')}><Icon name="back" size={20} /></button>
      <h2 aria-live="polite">{$fmt.date(view, { month: 'long', year: 'numeric' })}</h2>
      <button class="icon-btn fwd" onclick={() => shift(1)} aria-label={$t('cal.nextMonth')}><Icon name="back" size={20} /></button>
    </header>
    <div class="grid" role="grid" aria-label={$fmt.date(view, { month: 'long', year: 'numeric' })}>
      <div class="wd" role="row">{#each [0, 1, 2, 3, 4, 5, 6] as w (w)}<span role="columnheader">{$fmt.weekday(w, 'short')}</span>{/each}</div>
      {#each weeks as wk (wk[0].date)}
        <div class="wk" role="row">
          {#each wk as c (c.date)}
            {@const its = byDate.get(c.date) ?? []}
            <button role="gridcell" class="day num" class:out={!c.inMonth} class:today={c.date === todayStr} class:sel={c.date === selected}
              aria-selected={c.date === selected} aria-label="{$fmt.date(d(c.date), { weekday: 'long', day: 'numeric', month: 'long' })}{its.length ? ', ' + $t('cal.nItems', { n: its.length }) : ''}"
              onclick={() => (selected = c.date)}>
              <span class="n">{c.day}</span>
              <span class="dots" aria-hidden="true">{#each its.slice(0, 3) as i (i.id)}<span style="background:var(--{CAL_TONE[i.type]}-ink)"></span>{/each}</span>
            </button>
          {/each}
        </div>
      {/each}
    </div>
    <div class="legend" aria-hidden="true">
      {#each ['test', 'exam', 'council', 'deadline', 'reminder'] as const as ty (ty)}<span><i style="background:var(--{CAL_TONE[ty]}-ink)"></i>{typeName(ty)}</span>{/each}
    </div>
    {#if selected !== todayStr || view.getMonth() !== new Date().getMonth()}<button class="link-btn tdy" onclick={goToday}>{$t('cal.today')}</button>{/if}
  </section>

  <div class="section-head"><h2>{$fmt.date(d(selected), { weekday: 'long', day: 'numeric', month: 'long' })}</h2>
    <button class="link-btn" onclick={() => openSheet({ kind: 'calendar', date: selected })}>+ {$t('cal.addShort')}</button></div>
  <div class="card list">
    {#if dayItems.length}{#each dayItems as i (i.id)}{@render row(i, false)}{/each}
    {:else}<p class="empty">{$t('cal.nothingDay')}</p>{/if}
  </div>

  <div class="section-head"><h2>{$t('home.upcoming')}</h2></div>
  <div class="card list">
    {#if next.length}{#each next as i (i.id)}{@render row(i, true)}{/each}
    {:else}<p class="empty">{$t('home.noUpcoming')}</p>{/if}
  </div>

  <section class="card ics">
    <span class="eicon"><Icon name="export" /></span>
    <div><h2>{$t('cal.icsTitle')}</h2><p>{$t('cal.icsText')}</p></div>
    <button class="btn ghost" onclick={doExport} disabled={!upcoming($calendarItems).length}>{$t('cal.icsBtn')}</button>
  </section>
</div>

<style>
  .page-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
  .add { min-height: 44px; padding-inline: 14px; }
  .due { border: 2px solid var(--accent); display: flex; flex-direction: column; gap: 6px; margin-bottom: 14px; }
  .due header { display: flex; align-items: center; gap: 8px; color: var(--accent-strong); }
  .due h2 { flex: 1; font-size: 1rem; color: var(--text); }
  .dueRow { display: flex; flex-direction: column; }
  .when { font-size: .75rem; font-weight: 800; color: var(--accent-strong); text-transform: uppercase; letter-spacing: .03em; margin-inline-start: 4px; }
  .month { padding: 12px; }
  .mh { display: flex; align-items: center; justify-content: space-between; margin-bottom: 8px; }
  .mh h2 { font-size: 1.05rem; }
  .mh .icon-btn { box-shadow: none; background: var(--surface-2); }
  .fwd :global(svg) { transform: scaleX(-1); }
  :global([dir='rtl']) .fwd :global(svg) { transform: none; }
  .grid { display: flex; flex-direction: column; gap: 2px; }
  .wd, .wk { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 2px; }
  .wd span { text-align: center; font-size: .72rem; color: var(--text-3); font-weight: 650; padding: 4px 0; }
  .day { min-height: 48px; border: 0; background: none; border-radius: 12px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; color: var(--text); font-weight: 650; padding: 0; }
  .day.out { color: var(--text-3); opacity: .55; }
  .day.today .n { background: var(--accent); color: var(--on-accent); border-radius: 50%; width: 28px; height: 28px; display: grid; place-items: center; }
  .day.sel { background: var(--surface-2); outline: 2px solid var(--accent); outline-offset: -2px; }
  .dots { display: flex; gap: 3px; height: 6px; }
  .dots span { width: 6px; height: 6px; border-radius: 50%; }
  .legend { display: flex; flex-wrap: wrap; gap: 4px 12px; margin-top: 10px; font-size: .72rem; color: var(--text-2); }
  .legend span { display: inline-flex; align-items: center; gap: 5px; }
  .legend i { width: 8px; height: 8px; border-radius: 50%; }
  .tdy { margin-top: 6px; }
  .list { padding: 6px 10px; display: flex; flex-direction: column; }
  .item { width: 100%; border: 0; background: none; display: flex; align-items: center; gap: 12px; padding: 10px 2px; border-bottom: 1px solid var(--line); text-align: start; color: var(--text); min-height: 56px; }
  .list .item:last-child { border-bottom: 0; }
  .b { width: 38px; height: 38px; border-radius: 12px; background: var(--tile); color: var(--ink); display: grid; place-items: center; flex: none; }
  .chip { width: 48px; flex: none; border-radius: 14px; background: var(--tile); display: flex; flex-direction: column; align-items: center; padding: 6px 0; line-height: 1.1; }
  .chip strong { font-size: 1.2rem; color: var(--ink); }
  .chip small { font-size: .7rem; color: var(--text-2); font-weight: 650; }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 2px; }
  .tt { font-weight: 700; overflow-wrap: anywhere; }
  .meta { font-size: .8rem; color: var(--text-2); }
  .bell { color: var(--text-3); }
  .ics { display: flex; align-items: center; gap: 14px; flex-wrap: wrap; margin-top: 18px; }
  .ics > div { flex: 1; min-width: 200px; }
  .ics h2 { font-size: 1rem; }
  .ics p { color: var(--text-2); font-size: .85rem; margin-top: 4px; }
</style>
