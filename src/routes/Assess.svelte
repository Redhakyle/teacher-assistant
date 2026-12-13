<script lang="ts">
  import Dexie from 'dexie';
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, students, currentSemester, live } from '../lib/stores/data';
  import { settings } from '../lib/stores/settings';
  import { route, go, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { normName } from '../lib/domain/names';
  import { tallyWithAttendance, categoryScore } from '../lib/domain/scoring';
  import { tap, setReason, undoEvent, setAttendance, markAllPresent, todayISO } from '../lib/domain/assessment';
  import { softDelete } from '../lib/db/repo';
  import { CAT_TONE, CAT_ICON } from '../lib/domain/categories';
  import { CATEGORIES, type Category, type AssessmentEvent, type AttendanceRecord, type AttendanceStatus, type Student } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import VirtualList from '../lib/ui/VirtualList.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import ReasonSheet from '../lib/forms/ReasonSheet.svelte';
  import { longpress } from '../lib/ui/longpress';

  let { classId }: { classId: string } = $props();

  // ---- selection (category / group / date), mirrored into the URL without reloading ----
  const q0 = $route.query;
  let cat = $state<Category>((CATEGORIES as string[]).includes(q0.get('cat') ?? '') ? (q0.get('cat') as Category) : 'participation');
  let groupFilter = $state(q0.get('group') ?? 'all');
  let date = $state(todayISO());
  let search = $state('');
  $effect(() => {
    const p = new URLSearchParams({ cat, ...(groupFilter !== 'all' ? { group: groupFilter } : {}) });
    history.replaceState(null, '', `#/assess/${classId}?${p}`);
  });

  // Keep the selected category tab visible in the scrolling tab row.
  let tabsEl: HTMLDivElement | undefined = $state();
  // Scroll only the tab row (scrollIntoView would also shift the page sideways). Works in LTR and RTL.
  $effect(() => {
    void cat;
    const el = tabsEl?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!tabsEl || !el) return;
    const r = el.getBoundingClientRect(), p = tabsEl.getBoundingClientRect();
    tabsEl.scrollLeft += r.left + r.width / 2 - (p.left + p.width / 2);
  });

  let cls = $derived($classes.find((c) => c.id === classId));
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let semId = $derived($currentSemester?.id ?? '');
  let roster = $derived($students.filter((s) => s.classId === classId && s.active && (groupFilter === 'all' || s.groupId === groupFilter)));
  let list = $derived.by(() => {
    const nq = normName(search);
    return nq ? roster.filter((s) => normName(s.name).includes(nq)) : roster;
  });

  // ---- live data for this class + semester ----
  // classId/semId are read synchronously so each query is rebuilt when they change (semester loaded or switched).
  let events = $derived.by(() => { const c = classId, s = semId; return live<AssessmentEvent[]>(async () =>
    (await db.assessmentEvents.where('[classId+semesterId]').equals([c, s]).toArray()).filter((e) => !e.deleted), []); });
  let records = $derived.by(() => { const c = classId, s = semId; return live<AttendanceRecord[]>(async () =>
    (await db.attendanceRecords.where('[classId+semesterId+date]')
      .between([c, s, Dexie.minKey], [c, s, Dexie.maxKey]).toArray()).filter((r) => !r.deleted), []); });

  /*
   * Optimistic layer: a tap shows instantly (before IndexedDB answers). Entries are keyed by event id,
   * so when the live query returns the saved event it simply replaces the optimistic copy: never counted twice.
   */
  let optimistic = $state<Record<string, AssessmentEvent | null>>({}); // null = optimistically undone
  let optimisticAtt = $state<Record<string, AttendanceStatus | null>>({}); // studentId -> status (for `date`)

  let allEvents = $derived.by(() => {
    const byId = new Map($events.map((e) => [e.id, e]));
    for (const [id, e] of Object.entries(optimistic)) { if (e) byId.set(id, e); else byId.delete(id); }
    return [...byId.values()];
  });
  let todayStatus = $derived.by(() => {
    const m = new Map<string, AttendanceStatus>();
    for (const r of $records) if (r.date === date) m.set(r.studentId, r.status);
    for (const [sid, st] of Object.entries(optimisticAtt)) { if (st) m.set(sid, st); else m.delete(sid); }
    return m;
  });
  // Drop optimistic entries once the database has caught up.
  $effect(() => {
    const ids = new Set($events.map((e) => e.id));
    for (const [id, e] of Object.entries(optimistic)) if ((e && ids.has(id)) || (!e && !ids.has(id))) delete optimistic[id];
  });
  $effect(() => {
    for (const r of $records) if (r.date === date && optimisticAtt[r.studentId] === r.status) delete optimisticAtt[r.studentId];
  });

  // Per-student tallies (taps + attendance converted with current settings).
  let tallies = $derived.by(() => {
    const ev = new Map<string, AssessmentEvent[]>();
    for (const e of allEvents) (ev.get(e.studentId) ?? ev.set(e.studentId, []).get(e.studentId)!).push(e);
    const rec = new Map<string, { status: AttendanceStatus }[]>();
    for (const r of $records) if (r.date !== date) (rec.get(r.studentId) ?? rec.set(r.studentId, []).get(r.studentId)!).push(r);
    for (const [sid, st] of todayStatus) (rec.get(sid) ?? rec.set(sid, []).get(sid)!).push({ status: st });
    const out = new Map<string, ReturnType<typeof tallyWithAttendance>>();
    for (const s of roster) out.set(s.id, tallyWithAttendance(ev.get(s.id) ?? [], rec.get(s.id) ?? [], $settings.attendanceValues));
    return out;
  });

  let weight = $derived($settings.weights[cat]);
  let maxPen = $derived($settings.maxPenalties[cat]);
  const one = (x: number) => (Math.round(x * 100) / 100).toString();

  // ---- actions ----
  const undoStack: (() => Promise<void>)[] = [];
  let canUndo = $state(false);
  function pushUndo(fn: () => Promise<void>) { undoStack.push(fn); canUndo = true; }
  async function undoLast() {
    const fn = undoStack.pop();
    canUndo = undoStack.length > 0;
    if (fn) { await fn(); toast($t('assess.undone'), { key: 'assess' }); }
  }

  let reasonFor = $state<{ student: Student; value: 1 | -1; eventId?: string; initial?: string } | null>(null);

  async function doTap(s: Student, value: 1 | -1, reason?: string) {
    if (!semId) return; // never record a tap without a semester
    navigator.vibrate?.(8);
    const p = { studentId: s.id, classId, semesterId: semId, category: cat, value, date, reason };
    const promise = tap(p);
    // Show it immediately; the real id arrives a few ms later.
    const tempId = 'tmp_' + Math.random().toString(36).slice(2);
    optimistic[tempId] = { ...p, id: tempId, kind: 'tap', createdAt: Date.now(), updatedAt: Date.now() } as AssessmentEvent;
    const ev = await promise;
    delete optimistic[tempId];
    optimistic[ev.id] = ev;
    const undo = async () => { optimistic[ev.id] = null; await undoEvent(ev.id); };
    pushUndo(undo);
    const label = value > 0 ? '+1' : '−1';
    toast($t('assess.marked', { v: label, name: s.name }), {
      key: 'assess',
      extra: reason ? undefined : { label: $t('reason.add'), run: () => (reasonFor = { student: s, value, eventId: ev.id }) },
      actionLabel: $t('common.undo'),
      action: () => { const i = undoStack.indexOf(undo); if (i >= 0) undoStack.splice(i, 1); canUndo = undoStack.length > 0; undo(); }
    });
  }

  async function saveReason(r: string) {
    const rf = reasonFor;
    reasonFor = null;
    if (!rf) return;
    if (rf.eventId) await setReason(rf.eventId, r);
    else await doTap(rf.student, rf.value, r.trim() || undefined); // long-press: tap with reason
  }

  async function setStatus(s: Student, st: AttendanceStatus) {
    if (!semId) return;
    const next = todayStatus.get(s.id) === st ? null : st; // tapping the active status clears it
    optimisticAtt[s.id] = next;
    const prev = await setAttendance({ studentId: s.id, classId, semesterId: semId, date }, next);
    pushUndo(async () => { optimisticAtt[s.id] = prev; await setAttendance({ studentId: s.id, classId, semesterId: semId, date }, prev); });
  }

  async function allPresent() {
    if (!semId) return;
    const ids = await markAllPresent(roster.map((s) => s.id), { classId, semesterId: semId, date });
    if (!ids.length) return;
    const undo = () => softDelete('attendanceRecords', ids);
    pushUndo(undo);
    toast($t('att.allMarked', { n: ids.length }), { key: 'assess', actionLabel: $t('common.undo'), action: () => { undoStack.splice(undoStack.indexOf(undo), 1); undo(); } });
  }

  let counts = $derived.by(() => {
    const c = { present: 0, absent: 0, late: 0, justified: 0, none: 0 };
    for (const s of roster) { const st = todayStatus.get(s.id); if (st) c[st]++; else c.none++; }
    return c;
  });
  const STATUSES: AttendanceStatus[] = ['present', 'absent', 'late', 'justified'];
  let isToday = $derived(date === todayISO());
</script>

{#if cls}
  <header class="sticky">
    <div class="row1">
      <button class="icon-btn" onclick={() => back('class/' + classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <div class="title">
        <h1><bdi>{cls.name}</bdi></h1>
        <label class="date">
          <Icon name="calendar" size={14} stroke={2.2} />
          <span>{isToday ? $t('home.today') : $fmt.date(date + 'T12:00', { weekday: 'short', day: 'numeric', month: 'short' })}</span>
          <input type="date" bind:value={date} max={todayISO()} aria-label={$t('assess.date')} onchange={() => { optimisticAtt = {}; }} />
        </label>
      </div>
      <SemesterChip />
      <button class="icon-btn" onclick={undoLast} disabled={!canUndo} aria-label={$t('assess.undoLast')}><Icon name="undo" size={22} /></button>
    </div>

    <div class="tabs" bind:this={tabsEl} role="tablist" aria-label={$t('assess.category')}>
      {#each CATEGORIES as c (c)}
        <button role="tab" aria-selected={cat === c} class:on={cat === c} style="--tile:var(--{CAT_TONE[c]}); --ink:var(--{CAT_TONE[c]}-ink)"
          onclick={() => (cat = c)}>
          <Icon name={CAT_ICON[c]} size={18} stroke={2} /><span>{$t(`cat.${c}` as Key)}</span>
        </button>
      {/each}
    </div>

    {#if classGroups.length}
      <Segmented label={$t('group.filter')} bind:value={groupFilter}
        options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
    {/if}

    <label class="search">
      <Icon name="search" size={18} />
      <input type="search" dir="auto" bind:value={search} placeholder={$t('class.searchPh')} aria-label={$t('class.searchPh')} />
    </label>
  </header>

  <div class="page body" style="--tile:var(--{CAT_TONE[cat]}); --ink:var(--{CAT_TONE[cat]}-ink)">
    {#if cat === 'attendance'}
      <div class="attbar">
        <div class="tally num">
          <span class="p">{counts.present} <small>{$t('att.presentShort')}</small></span>
          <span class="a">{counts.absent} <small>{$t('att.absentShort')}</small></span>
          <span class="l">{counts.late} <small>{$t('att.lateShort')}</small></span>
          <span class="j">{counts.justified} <small>{$t('att.justifiedShort')}</small></span>
          {#if counts.none}<span class="n">{counts.none} <small>{$t('att.unmarked')}</small></span>{/if}
        </div>
        <button class="btn" onclick={allPresent} disabled={!counts.none}><Icon name="check" size={20} />{$t('att.markAll')}</button>
      </div>
    {:else}
      <p class="rule">{$t('assess.rule', { step: one(weight / Math.max(1, maxPen)), w: weight })}</p>
    {/if}

    {#if !roster.length}
      <p class="empty">{$t('class.noStudents')}</p>
    {:else if !list.length}
      <p class="empty">{$t('search.none')}</p>
    {:else}
      <div class="card listcard">
        <VirtualList items={list} rowHeight={cat === 'attendance' ? 72 : 80} key={(s: Student) => s.id} label={$t('class.studentList')}>
          {#snippet row(s: Student)}
            {@const tl = tallies.get(s.id)!}
            {#if cat === 'attendance'}
              {@const st = todayStatus.get(s.id)}
              <div class="arow">
                <button class="who" onclick={() => go('student/' + s.id)}>
                  <span class="nm"><bdi>{s.name}</bdi></span>
                  <span class="sub num" dir="ltr">−{tl.attendance.minus} · {one(categoryScore(tl.attendance.net, weight, maxPen))}/{weight}</span>
                </button>
                <div class="st" role="radiogroup" aria-label={$t('att.status', { name: s.name })}>
                  {#each STATUSES as x (x)}
                    <button class="sb {x}" class:on={st === x} role="radio" aria-checked={st === x}
                      aria-label={$t(`att.${x}` as Key)} title={$t(`att.${x}` as Key)} onclick={() => setStatus(s, x)}>{$t(`att.${x}Letter` as Key)}</button>
                  {/each}
                </div>
              </div>
            {:else}
              {@const c = tl[cat]}
              {@const sc = categoryScore(c.net, weight, maxPen)}
              <div class="trow">
                <button class="who" onclick={() => go('student/' + s.id)}>
                  <Avatar name={s.name} photo={s.photo} size={40} />
                  <span class="mid">
                    <span class="nm"><bdi>{s.name}</bdi></span>
                    <span class="meta">
                      <span class="progress"><span style="inline-size:{weight ? (sc / weight) * 100 : 0}%"></span></span>
                      <span class="sc num">{one(sc)}<small>/{weight}</small></span>
                    </span>
                    <span class="pm num" dir="ltr"><span class="p">+{c.plus}</span> <span class="m">−{c.minus}</span></span>
                  </span>
                </button>
                <button class="pmb minus" use:longpress={() => (reasonFor = { student: s, value: -1 })} onclick={() => doTap(s, -1)}
                  aria-label={$t('assess.minusFor', { name: s.name })}><Icon name="minus" size={26} stroke={2.6} /></button>
                <button class="pmb plus" use:longpress={() => (reasonFor = { student: s, value: 1 })} onclick={() => doTap(s, 1)}
                  aria-label={$t('assess.plusFor', { name: s.name })}><Icon name="plus" size={26} stroke={2.6} /></button>
              </div>
            {/if}
          {/snippet}
        </VirtualList>
      </div>
      {#if cat !== 'attendance'}<p class="hint">{$t('assess.longPressHint')}</p>{/if}
    {/if}
  </div>

  {#if reasonFor}
    <ReasonSheet category={cat} value={reasonFor.value} name={reasonFor.student.name} onsave={saveReason} onclose={() => (reasonFor = null)} />
  {/if}
{:else}
  <div class="page"><p class="empty">{$t('class.notFound')}</p></div>
{/if}

<style>
  .sticky {
    position: sticky; top: 0; z-index: 30; background: color-mix(in srgb, var(--bg) 92%, transparent);
    backdrop-filter: blur(10px); padding: calc(10px + env(safe-area-inset-top)) 16px 10px;
    display: flex; flex-direction: column; gap: 10px; border-bottom: 1px solid var(--line);
  }
  .sticky > * { max-width: var(--content-max); width: 100%; margin-inline: auto; }
  .row1 { display: flex; align-items: center; gap: 8px; }
  .icon-btn:disabled { opacity: .35; }
  .title { flex: 1; min-width: 0; }
  .title h1 { font-size: 1.15rem; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .date { position: relative; display: inline-flex; align-items: center; gap: 5px; color: var(--accent-strong); font-weight: 650; font-size: .82rem; min-height: 28px; cursor: pointer; }
  .date input { position: absolute; inset: 0; opacity: 0; cursor: pointer; }
  .tabs { display: flex; gap: 6px; overflow-x: auto; scrollbar-width: none; padding: 2px; }
  .tabs button {
    flex: none; min-height: 44px; padding: 0 14px; border-radius: 999px; border: 0; background: var(--surface);
    display: inline-flex; align-items: center; gap: 6px; font-weight: 650; font-size: .88rem; color: var(--text-2);
    transition: background var(--dur) var(--ease), color var(--dur);
  }
  .tabs button :global(svg) { color: var(--ink); }
  .tabs button.on { background: var(--ink); color: var(--on-strong); }
  .tabs button.on :global(svg) { color: var(--on-strong); }
  .search { display: flex; align-items: center; gap: 8px; background: var(--surface); border-radius: 14px; padding: 0 12px; color: var(--text-3); }
  .search input { flex: 1; border: 0; outline: 0; background: none; min-height: 44px; }

  .body { padding-top: 12px; }
  .rule { color: var(--text-2); font-size: .85rem; margin: 0 4px 10px; }
  .hint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
  .listcard { padding: 2px 8px; }

  .trow, .arow { height: 100%; display: flex; align-items: center; gap: 8px; border-bottom: 1px solid var(--line); }
  .who { flex: 1; min-width: 0; height: 100%; border: 0; background: none; display: flex; align-items: center; gap: 10px; text-align: start; padding: 0 2px; }
  .mid { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 3px; }
  .nm { font-weight: 650; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .meta { display: flex; align-items: center; gap: 8px; }
  .meta .progress { flex: 1; max-width: 120px; color: var(--ink); height: 5px; }
  .sc { font-weight: 800; font-size: .9rem; }
  .sc small { font-size: .72rem; color: var(--text-3); }
  .pm { font-size: .75rem; font-weight: 700; text-align: start; }
  :global([dir='rtl']) .pm, :global([dir='rtl']) .who .sub { text-align: right; }
  .p { color: var(--mint-ink); } .m { color: var(--danger); }
  .pmb {
    width: var(--tap-lg); height: var(--tap-lg); border-radius: 18px; border: 0; flex: none; display: grid; place-items: center;
    touch-action: manipulation; user-select: none; -webkit-user-select: none; transition: transform 90ms var(--ease);
  }
  .pmb:active { transform: scale(.9); }
  .pmb.minus { background: color-mix(in srgb, var(--danger) 13%, var(--surface)); color: var(--danger); }
  .pmb.plus { background: var(--ink); color: var(--on-strong); }

  .attbar { display: flex; flex-wrap: wrap; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 12px; }
  .tally { display: flex; gap: 12px; font-weight: 800; flex-wrap: wrap; }
  .tally small { font-weight: 600; color: var(--text-2); font-size: .75rem; }
  .tally .a { color: var(--danger); } .tally .l { color: var(--warning); } .tally .j { color: var(--blue-ink); } .tally .n { color: var(--text-3); }
  .who .sub { display: block; font-size: .75rem; color: var(--text-3); }
  .arow .who { flex-direction: column; align-items: flex-start; justify-content: center; gap: 2px; }
  .st { display: flex; gap: 4px; flex: none; }
  .sb {
    width: 48px; height: 48px; border-radius: 14px; border: 1.5px solid var(--line); background: var(--surface);
    font-weight: 800; color: var(--text-3); touch-action: manipulation; transition: background var(--dur), color var(--dur);
  }
  .sb.present.on { background: var(--mint-ink); border-color: var(--mint-ink); color: var(--on-strong); }
  .sb.absent.on { background: var(--danger); border-color: var(--danger); color: var(--on-strong); }
  .sb.late.on { background: var(--warning); border-color: var(--warning); color: var(--on-strong); }
  .sb.justified.on { background: var(--blue-ink); border-color: var(--blue-ink); color: var(--on-strong); }
  @media (min-width: 900px) { .sticky { padding-inline: 24px; } }
</style>
