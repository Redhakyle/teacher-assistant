<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, students, currentSemester, live } from '../lib/stores/data';
  import { route, go, back } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { markStats, GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import { caByStudent } from '../lib/domain/continuousAssessment';
  import { semName } from '../lib/domain/labels';
  import { todayISO } from '../lib/domain/assessment';
  import { settings } from '../lib/stores/settings';
  import { toast } from '../lib/stores/toast';
  import { exportMarksXlsx, exportMarksCsv, type MarksExport } from '../lib/export/marks';
  import type { GradedItem, GradeEntry, AssessmentEvent, AttendanceRecord } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Sheet from '../lib/ui/Sheet.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';

  let { classId }: { classId: string } = $props();
  const q = $route.query.get('type');
  let tab = $state<'all' | GradeType | 'ca'>((GRADE_TYPES as string[]).includes(q ?? '') || q === 'ca' ? (q as GradeType | 'ca') : 'all');
  let cls = $derived($classes.find((c) => c.id === classId));
  let semId = $derived($currentSemester?.id ?? '');
  let classSize = $derived($students.filter((s) => s.classId === classId && s.active).length);

  type Row = { item: GradedItem; entries: GradeEntry[] };
  let data = $derived.by(() => { const c = classId, s = semId; return live<Row[]>(async () => {
    const items = (await db.gradedItems.where('[classId+semesterId]').equals([c, s]).toArray()).filter((i) => !i.deleted);
    const rows: Row[] = [];
    for (const item of items) rows.push({ item, entries: (await db.gradeEntries.where('itemId').equals(item.id).toArray()).filter((e) => !e.deleted) });
    return rows.sort((a, b) => b.item.date.localeCompare(a.item.date));
  }, []); });
  let list = $derived($data.filter((r) => tab === 'all' || r.item.type === tab));
  const tone: Record<GradeType, string> = { test: 'pink', exam: 'lilac', project: 'orange' };
  const icon = { test: 'tests', exam: 'exams', project: 'assignments' } as const;
  const f1 = (x: number | null) => (x === null ? '—' : (Math.round(x * 100) / 100).toString());

  // ---------- Continuous Assessment tab (formula: src/lib/domain/continuousAssessment.ts) ----------
  let roster = $derived($students.filter((s) => s.classId === classId && s.active));
  type Taps = { events: AssessmentEvent[]; records: AttendanceRecord[] };
  // Live: updates by itself whenever pluses, minuses or attendance change.
  let taps = $derived.by(() => { const c = classId, s = semId; return live<Taps>(async () => ({
    events: (await db.assessmentEvents.where('[classId+semesterId]').equals([c, s]).toArray()).filter((e) => !e.deleted),
    records: (await db.attendanceRecords.where('[classId+semesterId+date]').between([c, s, ''], [c, s, '\uffff']).toArray()).filter((r) => !r.deleted)
  }), { events: [], records: [] }); });
  let caOf = $derived(caByStudent(roster.map((s) => s.id), $taps.events, $taps.records, $settings.attendanceValues));
  let caStats = $derived.by(() => {
    const v = [...caOf.values()].filter((x): x is number => x !== null);
    const r1 = (x: number) => Math.round(x * 10) / 10;
    return v.length ? { avg: r1(v.reduce((a, b) => a + b, 0) / v.length), max: Math.max(...v), min: Math.min(...v), n: v.length } : { avg: null, max: null, min: null, n: 0 };
  });
  const caText = (x: number | null | undefined) => (x === null || x === undefined ? '-' : x.toFixed(1));

  // ---------- Export: one sheet with every test, exam and project, then Continuous Assessment ----------
  let exportOpen = $state(false);
  // Keep the selected tab visible in the sideways-scrolling tab row.
  let tabsEl = $state<HTMLDivElement>();
  // Scrolls only the tab row (not the page), by the amount the tab sticks out; works in LTR and RTL.
  $effect(() => {
    void tab;
    const show = () => {
      const el = tabsEl?.querySelector<HTMLElement>('button.on');
      if (!tabsEl || !el) return;
      const r = el.getBoundingClientRect(), p = tabsEl.getBoundingClientRect();
      const d = r.right > p.right ? r.right - p.right + 4 : r.left < p.left ? r.left - p.left - 4 : 0;
      if (d) tabsEl.scrollLeft += d;
    };
    const id = requestAnimationFrame(show);
    // Again once the app font has loaded (it makes the labels wider).
    let live = true;
    document.fonts?.ready.then(() => { if (live) requestAnimationFrame(show); });
    return () => { live = false; cancelAnimationFrame(id); };
  });
  // Reads the marks from the database (not the on-screen list, which isn't loaded on the CA tab).
  async function exportData(): Promise<MarksExport> {
    const items = (await db.gradedItems.where('[classId+semesterId]').equals([classId, semId]).toArray()).filter((i) => !i.deleted);
    const all: Row[] = [];
    for (const item of items) all.push({ item, entries: (await db.gradeEntries.where('itemId').equals(item.id).toArray()).filter((e) => !e.deleted) });
    const order = (ty: GradeType) => GRADE_TYPES.indexOf(ty);
    const cols = all.sort((a, b) => order(a.item.type) - order(b.item.type) || a.item.date.localeCompare(b.item.date) || a.item.createdAt - b.item.createdAt);
    const byKey = new Map(cols.flatMap((r) => r.entries.map((e) => [`${e.itemId}|${e.studentId}`, e] as const)));
    const cell = (e?: GradeEntry) => (e?.absent ? $t('att.absent') : e?.mark ?? null);
    return {
      className: cls?.name ?? '',
      semesterName: semName($currentSemester, $t),
      today: todayISO(),
      rtl: $settings.language === 'ar',
      labels: { title: $t('grades.title2'), student: $t('vip.student'), ca: $t('marks.ca'), average: $t('grades.avg'), date: $t('grades.date') },
      columns: cols.map((r) => r.item.title),
      rows: roster.map((s) => ({ name: s.name, marks: cols.map((r) => cell(byKey.get(`${r.item.id}|${s.id}`))), ca: caOf.get(s.id) ?? null })),
      averages: [...cols.map((r) => markStats(roster.map((s) => byKey.get(`${r.item.id}|${s.id}`) ?? {})).avg), caStats.avg]
    };
  }
  async function doExport(kind: 'xlsx' | 'csv') {
    exportOpen = false;
    try {
      const d = await exportData();
      const name = kind === 'xlsx' ? await exportMarksXlsx(d) : exportMarksCsv(d);
      toast($t('exp.done', { name }));
    } catch (e) { console.error(e); toast($t('exp.failed')); }
  }
</script>

{#if cls}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back('class/' + classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <span class="topr">
        <SemesterChip />
        <button class="icon-btn" onclick={() => (exportOpen = true)} disabled={!roster.length} aria-label={$t('grades.export')} title={$t('grades.export')}><Icon name="export" size={22} /></button>
      </span>
    </div>
    <div class="page-title"><h1>{$t('grades.title2')} · <bdi>{cls.name}</bdi></h1></div>
    <p class="note">{$t('grades.separate')}</p>

    <div class="typetabs" bind:this={tabsEl}>
      <Segmented label={$t('grades.type')} bind:value={tab}
        options={[{ value: 'all', label: $t('group.all') }, { value: 'test', label: $t('grades.tests') }, { value: 'exam', label: $t('grades.exams') }, { value: 'project', label: $t('grades.projects') }, { value: 'ca', label: $t('marks.ca') }]} />
    </div>

    {#if tab !== 'ca'}
      <button class="btn add" onclick={() => openSheet({ kind: 'gradeItem', classId, type: tab === 'all' || tab === 'ca' ? 'test' : tab })}>
        <Icon name="plus" size={20} />{$t('grades.new')}
      </button>
    {/if}
    <button class="btn ghost tbl" class:catop={tab === 'ca'} onclick={() => go('marks/' + classId)}><Icon name="list" size={20} />{$t('marks.open')}</button>
    <div class="resbtns">
      <button class="btn ghost" onclick={() => go('results/' + classId)}><Icon name="dashboard" size={20} />{$t('res.open')}</button>
      <button class="btn ghost" onclick={() => go('results-paste/' + classId + (tab !== 'all' ? '?cat=' + tab : ''))}><Icon name="export" size={20} />{$t('res.paste')}</button>
    </div>

    {#if tab === 'ca'}
      <div class="item card castats" style="--tile:var(--mint); --ink:var(--mint-ink)">
        <span class="b"><Icon name="dashboard" size={20} /></span>
        <span class="body">
          <span class="tt">{$t('marks.ca')}</span>
          <span class="meta">{$t('grades.caCount', { n: caStats.n, total: roster.length })}</span>
          <span class="stats num">
            <span><small>{$t('grades.avg')}</small>{caText(caStats.avg)}</span>
            <span><small>{$t('grades.high')}</small>{caText(caStats.max)}</span>
            <span><small>{$t('grades.low')}</small>{caText(caStats.min)}</span>
          </span>
        </span>
      </div>
      {#if !roster.length}
        <div class="card"><p class="empty">{$t('class.noStudents')}</p></div>
      {:else}
        <div class="card calist flip-list">
          {#each roster as s, i (s.id)}
            <button class="carow" onclick={() => go('student/' + s.id)}>
              <span class="idx num ltr-num">{i + 1}</span>
              <span class="nm"><bdi>{s.name}</bdi></span>
              <span class="cav num ltr-num">{caText(caOf.get(s.id))}</span>
            </button>
          {/each}
        </div>
      {/if}
      <p class="cahint">{$t('marks.caHint')}</p>
    {:else if !list.length}
      <div class="card"><p class="empty">{$t('grades.none')}</p></div>
    {:else}
      <div class="items flip-list">
        {#each list as r (r.item.id)}
          {@const st = markStats(r.entries)}
          <button class="item card" style="--tile:var(--{tone[r.item.type]}); --ink:var(--{tone[r.item.type]}-ink)" onclick={() => go('grade/' + r.item.id)}>
            <span class="b"><Icon name={icon[r.item.type]} size={20} /></span>
            <span class="body">
              <span class="tt"><bdi>{r.item.title}</bdi></span>
              <span class="meta flip-text">{$t(`grades.${r.item.type}` as Key)} · {$fmt.date(r.item.date + 'T12:00', { day: 'numeric', month: 'short' })} · {$t('grades.recorded', { n: st.recorded + st.absent, total: classSize })}</span>
              <span class="stats num">
                <span><small>{$t('grades.avg')}</small>{f1(st.avg)}</span>
                <span><small>{$t('grades.high')}</small>{f1(st.max)}</span>
                <span><small>{$t('grades.low')}</small>{f1(st.min)}</span>
              </span>
              <span class="progress"><span style="inline-size:{classSize ? ((st.recorded + st.absent) / classSize) * 100 : 0}%"></span></span>
            </span>
            <span class="chev"><Icon name="chevron" size={18} /></span>
          </button>
        {/each}
      </div>
    {/if}
  </div>

  {#if exportOpen}
    <Sheet open={true} title={$t('grades.export')} onclose={() => (exportOpen = false)}>
      <p class="expnote">{$t('grades.exportNote')}</p>
      <div class="expopts">
        <button class="btn" onclick={() => doExport('xlsx')}><Icon name="export" size={20} />{$t('exp.excel')}</button>
        <button class="btn ghost" onclick={() => doExport('csv')}><Icon name="export" size={20} />{$t('marks.csv')}</button>
      </div>
    </Sheet>
  {/if}
{:else}
  <div class="page"><p class="empty">{$t('class.notFound')}</p></div>
{/if}

<style>
  .top { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 0; }
  .page-title h1 { font-size: 1.4rem; }
  .note { color: var(--text-2); font-size: .85rem; margin: -8px 4px 14px; }
  .add { width: 100%; margin: 14px 0 8px; }
  .tbl { width: 100%; margin: 0 0 14px; }
  .items { display: flex; flex-direction: column; gap: 10px; }
  .item { border: 0; width: 100%; display: flex; align-items: center; gap: 14px; text-align: start; color: var(--text); }
  .b { width: 44px; height: 44px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; flex: none; align-self: flex-start; }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; gap: 6px; }
  .tt { font-weight: 750; font-size: 1.05rem; }
  .meta { color: var(--text-2); font-size: .82rem; }
  .stats { display: flex; gap: 18px; font-weight: 800; font-size: 1.1rem; }
  .stats small { display: block; font-size: .7rem; font-weight: 650; color: var(--text-3); }
  .progress { color: var(--ink); height: 5px; }
  .chev { color: var(--text-3); }
  .topr { display: flex; align-items: center; gap: 8px; }
  .icon-btn:disabled { opacity: .35; }
  /* Five tabs: let the row scroll sideways on a phone instead of squeezing the labels. */
  .typetabs { overflow-x: auto; scrollbar-width: none; }
  .typetabs :global(.seg) { min-width: max-content; }
  .typetabs :global(.seg button) { white-space: nowrap; }
  .tbl.catop { margin-top: 14px; }
  .resbtns { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: -6px 0 14px; }
  .resbtns .btn { padding: 0 12px; font-size: .88rem; }
  .castats { margin-bottom: 10px; }
  .calist { padding: 2px 8px; }
  .carow { width: 100%; min-height: 52px; border: 0; background: none; display: flex; align-items: center; gap: 10px; padding: 0 4px; border-bottom: 1px solid var(--line); text-align: start; color: var(--text); }
  .carow:last-child { border-bottom: 0; }
  .carow .idx { width: 22px; color: var(--text-3); font-size: .8rem; text-align: center; flex: none; }
  .carow .nm { flex: 1; min-width: 0; font-weight: 650; font-size: .9rem; line-height: 1.18; overflow-wrap: break-word; padding-block: 6px; }
  .cav { font-weight: 800; font-size: 1.05rem; min-width: 48px; text-align: center; background: var(--surface-2); border-radius: 10px; padding: 6px 8px; }
  .cahint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
  .expnote { color: var(--text-2); font-size: .85rem; margin-bottom: 12px; }
  .expopts { display: flex; flex-direction: column; gap: 10px; }
  .expopts .btn { gap: 8px; }
</style>
