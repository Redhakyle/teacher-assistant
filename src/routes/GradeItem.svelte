<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { students, groups, live } from '../lib/stores/data';
  import { back } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { markStats, parseMark, setMark, entryId, itemMax } from '../lib/domain/grades';
  import type { GradedItem, GradeEntry, Student } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { display } from '../lib/stores/display';
  import Segmented from '../lib/ui/Segmented.svelte';
  import VirtualList from '../lib/ui/VirtualList.svelte';
  import { markNav, navKey } from '../lib/ui/markNav';

  let { id }: { id: string } = $props();

  let item = $derived.by(() => { const i = id; return live<GradedItem | undefined>(async () => { const x = await db.gradedItems.get(i); return x && !x.deleted ? x : undefined; }, undefined); });
  let entriesStore = $derived.by(() => { const i = id; return live<GradeEntry[]>(async () => (await db.gradeEntries.where('itemId').equals(i).toArray()).filter((e) => !e.deleted), []); });
  let byStudent = $derived(new Map($entriesStore.map((e) => [e.studentId, e])));

  let classGroups = $derived($item ? $groups.filter((g) => g.classId === $item.classId) : []);
  let groupFilter = $state('all');
  let roster = $derived($item ? $students.filter((s) => s.classId === $item.classId && s.active && (groupFilter === 'all' || s.groupId === groupFilter)) : []);
  let stats = $derived(markStats(roster.map((s) => byStudent.get(s.id) ?? {})));
  let mode = $state<'list' | 'fast'>('list');
  // Highest mark of this item (20 unless it was imported / edited with another maximum).
  let max = $derived(itemMax($item));
  const f2 = (x: number | null) => (x === null ? '—' : (Math.round(x * 100) / 100).toString());
  const shown = (e?: GradeEntry) => (e?.absent ? '' : e?.mark !== undefined ? String(e.mark) : '');

  // ---------- list mode ----------
  let drafts = $state<Record<string, string>>({});
  let bad = $state<Record<string, boolean>>({});
  async function commit(s: Student) {
    const raw = drafts[s.id];
    if (raw === undefined) return;
    const m = parseMark(raw, max);
    if (Number.isNaN(m)) { bad[s.id] = true; return; }
    bad[s.id] = false;
    delete drafts[s.id];
    const prev = byStudent.get(s.id);
    if (m === prev?.mark && !prev?.absent) return;
    await setMark(id, s.id, m, false);
  }
  // Keyboard moves (arrows, Enter, Escape) come from the shared markNav action; an invalid mark keeps focus.
  const validMark = (v: string) => !Number.isNaN(parseMark(v, max));
  const toggleAbsent = (s: Student) => setMark(id, s.id, undefined, !byStudent.get(s.id)?.absent);

  // ---------- fast entry mode: one student at a time with a keypad ----------
  let idx = $state(0);
  let draft = $state('');
  let err = $state(false);
  let cur = $derived(roster[idx]);
  let fastEl = $state<HTMLElement>();
  function startFast() {
    // Bring the whole keypad into view (it sits under the stats card on phones).
    requestAnimationFrame(() => fastEl?.scrollIntoView({ block: 'start' }));
    const first = roster.findIndex((s) => { const e = byStudent.get(s.id); return !e || (!e.absent && e.mark === undefined); });
    idx = first >= 0 ? first : 0;
    loadDraft();
  }
  function loadDraft() { draft = shown(cur ? byStudent.get(cur.id) : undefined); err = false; }
  /** Keys that could never give a mark from 0 to the maximum (e.g. a third digit, or 21 of 20) are refused with a red flash. */
  function key(k: string) {
    err = false;
    if (k === 'del') { draft = draft.slice(0, -1); return; }
    const next = k === '.' ? (draft.includes('.') ? draft : (draft || '0') + '.') : draft === '0' ? k : draft + k;
    if (/^\d{1,3}(\.\d{0,2})?$/.test(next) && Number(next) <= max) draft = next;
    else { err = true; navigator.vibrate?.(30); }
  }
  async function saveMove(d: 1 | -1) {
    if (!cur) return;
    const m = parseMark(draft, max);
    if (Number.isNaN(m)) { err = true; return; }
    const prev = byStudent.get(cur.id);
    if (prev ? m !== prev.mark || prev.absent : m !== undefined) await setMark(id, cur.id, m, false);
    move(d);
  }
  const saveNext = () => saveMove(1);
  async function markAbsent() { if (cur) { await setMark(id, cur.id, undefined, true); move(1); } }
  function move(d: number) { idx = Math.min(roster.length - 1, Math.max(0, idx + d)); loadDraft(); }
  function onKey(e: KeyboardEvent) {
    if (mode !== 'fast' || (e.target as HTMLElement)?.tagName === 'INPUT' || e.defaultPrevented) return;
    // Arrow keys on a focused control (group/mode switch) belong to that control.
    if (e.key.startsWith('Arrow') && (e.target as HTMLElement)?.closest?.('[role="radiogroup"],[role="tablist"]')) return;
    const nav = navKey(e);
    if (/^\d$/.test(e.key)) key(e.key);
    else if (e.key === '.' || e.key === ',') key('.');
    else if (e.key === 'Backspace') key('del');
    else if (nav === 'next') saveMove(1); // Down or Enter: save and next (stays on the last student)
    else if (nav === 'prev') saveMove(-1); // Up or Shift+Enter: save and previous
    else if (nav === 'revert') loadDraft(); // Escape: back to the saved mark
    else return;
    e.preventDefault();
  }
  const tone = { test: 'pink', exam: 'lilac', project: 'orange' } as const;
</script>

<svelte:window onkeydown={onKey} />

{#if $item}
  {@const it = $item}
  <div class="page" style="--tile:var(--{tone[it.type]}); --ink:var(--{tone[it.type]}-ink)">
    <div class="top">
      <button class="icon-btn" onclick={() => back('grades/' + it.classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <button class="icon-btn" onclick={() => openSheet({ kind: 'gradeItem', classId: it.classId, id })} aria-label={$t('grades.edit')}><Icon name="settings" size={22} /></button>
    </div>

    <section class="hero">
      <span class="pill">{$t(`grades.${it.type}` as Key)} · {$fmt.date(it.date + 'T12:00', { day: 'numeric', month: 'long' })}</span>
      <h1><bdi>{it.title}</bdi></h1>
      <div class="stats num">
        <div><small>{$t('grades.avg')}</small><strong>{f2(stats.avg)}</strong></div>
        <div><small>{$t('grades.high')}</small><strong>{f2(stats.max)}</strong></div>
        <div><small>{$t('grades.low')}</small><strong>{f2(stats.min)}</strong></div>
        <div><small>{$t('grades.done')}</small><strong>{stats.recorded + stats.absent}/{roster.length}</strong></div>
      </div>
      <div class="progress"><span style="inline-size:{roster.length ? ((stats.recorded + stats.absent) / roster.length) * 100 : 0}%"></span></div>
    </section>

    <div class="controls">
      <Segmented label={$t('grades.mode')} bind:value={mode} onchange={(v) => v === 'fast' && startFast()}
        options={[{ value: 'list', label: $t('grades.list') }, { value: 'fast', label: $t('grades.fast') }]} />
      {#if classGroups.length}
        <Segmented label={$t('group.filter')} bind:value={groupFilter} onchange={() => mode === 'fast' && startFast()}
          options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
      {/if}
    </div>

    {#if !roster.length}
      <p class="empty">{$t('class.noStudents')}</p>
    {:else if mode === 'list'}
      <div class="card listcard" use:markNav={{ rows: roster.length, rowHeight: $display.showAvatars ? 68 : 60, valid: validMark }}>
        <VirtualList items={roster} rowHeight={$display.showAvatars ? 68 : 60} key={(s: Student) => s.id} label={$t('class.studentList')}>
          {#snippet row(s: Student, i: number)}
            {@const e = byStudent.get(s.id)}
            <div class="lrow nav-row" data-nav-rowbox={i}>
              <StudentChip name={s.name} photo={s.photo} size={38} />
              {#if e?.absent}
                <span class="abs">{$t('att.absent')}</span>
              {:else}
                <span class="mbox" dir="ltr"><input class="mark num" class:bad={bad[s.id]} data-mark-idx={i} data-nav-row={i} data-saved={shown(e)} inputmode="decimal" enterkeyhint="next" autocomplete="off"
                  placeholder="—" aria-label={$t('grades.markFor', { name: s.name })}
                  value={drafts[s.id] ?? shown(e)}
                  oninput={(ev) => { drafts[s.id] = ev.currentTarget.value; bad[s.id] = Number.isNaN(parseMark(ev.currentTarget.value, max)); }}
                  onchange={() => commit(s)} onblur={() => commit(s)} />
                <span class="of">/{max}</span></span>
              {/if}
              <button class="absbtn" class:on={e?.absent} onclick={() => toggleAbsent(s)} aria-pressed={!!e?.absent} aria-label={$t('grades.absentFor', { name: s.name })}>{$t('att.absentLetter')}</button>
            </div>
          {/snippet}
        </VirtualList>
      </div>
      <p class="hint">{$t('grades.listHint')}</p>
    {:else if cur}
      {@const e = byStudent.get(cur.id)}
      <section class="fast card" bind:this={fastEl}>
        <div class="who">
          <StudentChip name={cur.name} photo={cur.photo} size={56}>
            <span class="pos num">{idx + 1} / {roster.length}{e?.absent ? ' · ' + $t('att.absent') : ''}</span>
          </StudentChip>
        </div>
        <div class="display num" class:err aria-live="polite" dir="ltr">{draft || '—'}<small>/{max}</small></div>
        {#if err}<p class="errtxt">{max === 20 ? $t('grades.invalid') : $t('res.invalid', { max })}</p>{/if}
        <div class="pad" dir="ltr">
          {#each ['7', '8', '9', '4', '5', '6', '1', '2', '3', '.', '0', 'del'] as k (k)}
            <button class="k" onclick={() => key(k)} aria-label={k === 'del' ? $t('grades.delete') : k}>
              {#if k === 'del'}<Icon name="back" size={24} />{:else}{k}{/if}
            </button>
          {/each}
        </div>
        <div class="fa">
          <button class="btn ghost" onclick={() => move(-1)} disabled={idx === 0} aria-label={$t('grades.prev')}><Icon name="back" size={20} /></button>
          <button class="btn ghost" onclick={markAbsent}>{$t('att.absent')}</button>
          <button class="btn next" onclick={saveNext}>{$t('grades.saveNext')}<Icon name="chevron" size={20} /></button>
        </div>
      </section>
    {/if}
  </div>
{:else}
  <div class="page"><p class="empty">{$t('grades.notFound')}</p></div>
{/if}

<style>
  .top { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 14px; }
  .hero { background: var(--hero); color: var(--on-hero); border-radius: var(--r-lg); padding: 18px 20px; display: flex; flex-direction: column; gap: 10px; box-shadow: var(--shadow-2); }
  :global([data-theme='dark']) .hero { border: 1px solid var(--line); }
  .pill { align-self: flex-start; background: var(--ink); color: var(--on-strong); font-size: .78rem; font-weight: 700; padding: 4px 10px; border-radius: 999px; }
  .hero h1 { font-size: 1.4rem; overflow-wrap: anywhere; }
  .stats { display: grid; grid-template-columns: repeat(4, 1fr); gap: 6px; }
  .stats small { display: block; color: rgba(255,255,255,.65); font-size: .72rem; }
  .stats strong { font-size: 1.35rem; font-weight: 800; }
  .hero .progress { color: var(--ink); background: rgba(255,255,255,.14); }
  .controls { display: flex; flex-direction: column; gap: 10px; margin: 14px 0; }
  .listcard { padding: 2px 8px; }
  .lrow { height: 100%; display: flex; align-items: center; gap: 10px; border-bottom: 1px solid var(--line); }
  .mark { width: 72px; min-height: 48px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--surface-2); text-align: center; font-weight: 800; font-size: 1.05rem; outline: none; }
  .mark:focus { border-color: var(--ink); background: var(--surface); }
  .mark.bad { border-color: var(--danger); color: var(--danger); }
  .mbox { display: inline-flex; align-items: center; gap: 4px; }
  .of { color: var(--text-3); font-size: .8rem; }
  .abs { color: var(--danger); font-weight: 700; font-size: .85rem; }
  .absbtn { width: 48px; height: 48px; border-radius: 12px; border: 1.5px solid var(--line); background: var(--surface); font-weight: 800; color: var(--text-3); }
  .absbtn.on { background: var(--danger); border-color: var(--danger); color: var(--on-strong); }
  .hint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
  .fast { scroll-margin-top: 12px; display: flex; flex-direction: column; gap: 14px; align-items: stretch; max-width: 460px; margin-inline: auto; }
  .who { display: flex; align-items: center; --chip-gap: 12px; --chip-name-size: 1.12rem; --chip-name-weight: 750; }
  .pos { color: var(--text-2); font-size: .85rem; }
  .display { text-align: center; font-size: 3rem; font-weight: 800; background: var(--tile); border-radius: var(--r-md); padding: 8px; }
  .display small { font-size: 1.1rem; color: var(--text-2); }
  .display.err { color: var(--danger); }
  .errtxt { color: var(--danger); text-align: center; font-size: .88rem; margin-top: -8px; }
  .pad { display: grid; grid-template-columns: repeat(3, 1fr); gap: 8px; }
  .k { min-height: 60px; border: 0; border-radius: 16px; background: var(--surface-2); font-size: 1.5rem; font-weight: 700; display: grid; place-items: center; touch-action: manipulation; }
  .k:active { background: var(--tile); transform: scale(.96); }
  .fa { display: grid; grid-template-columns: auto auto 1fr; gap: 8px; }
  .next { background: var(--ink); color: var(--on-strong); white-space: nowrap; padding-inline: 12px; }
  .fa .btn { min-width: 0; }
</style>
