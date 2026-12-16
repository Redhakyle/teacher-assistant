<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, students, currentSemester, live } from '../lib/stores/data';
  import { go, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { markStats, parseMark, setMark, createItem, itemMax, GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import { todayISO } from '../lib/domain/assessment';
  import { continuousAssessment } from '../lib/domain/continuousAssessment';
  import { semName } from '../lib/domain/labels';
  import { settings } from '../lib/stores/settings';
  import { exportMarksXlsx, exportMarksCsv, type MarksExport } from '../lib/export/marks';
  import type { GradedItem, GradeEntry, Student, AssessmentEvent, AttendanceRecord } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Sheet from '../lib/ui/Sheet.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import { markNav } from '../lib/ui/markNav';

  /**
   * Marks table: one row per student, one column per test / exam / project of this class and semester.
   * It uses the same tests, exams and projects as the "Tests & exams" screen, so a mark typed here shows
   * there too (and in exports and the student profile). Marks save on their own when you leave a box.
   */
  let { classId }: { classId: string } = $props();
  let cls = $derived($classes.find((c) => c.id === classId));
  let semId = $derived($currentSemester?.id ?? '');
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let groupFilter = $state('all');
  let roster = $derived($students.filter((s) => s.classId === classId && s.active && (groupFilter === 'all' || s.groupId === groupFilter)));

  type Data = { items: GradedItem[]; entries: GradeEntry[]; events: AssessmentEvent[]; records: AttendanceRecord[] };
  // Live: re-runs whenever marks, pluses/minuses or attendance change, so Continuous Assessment updates by itself.
  let data = $derived.by(() => { const c = classId, s = semId; return live<Data>(async () => {
    const items = (await db.gradedItems.where('[classId+semesterId]').equals([c, s]).toArray()).filter((i) => !i.deleted);
    const entries = items.length ? (await db.gradeEntries.where('itemId').anyOf(items.map((i) => i.id)).toArray()).filter((e) => !e.deleted) : [];
    const events = (await db.assessmentEvents.where('[classId+semesterId]').equals([c, s]).toArray()).filter((e) => !e.deleted);
    const records = (await db.attendanceRecords.where('[classId+semesterId+date]').between([c, s, ''], [c, s, '\uffff']).toArray()).filter((r) => !r.deleted);
    return { items, entries, events, records };
  }, { items: [], entries: [], events: [], records: [] }); });

  // Continuous Assessment per student (formula: src/lib/domain/continuousAssessment.ts).
  let caOf = $derived.by(() => {
    const ev = new Map<string, AssessmentEvent[]>(), rec = new Map<string, AttendanceRecord[]>();
    for (const e of $data.events) (ev.get(e.studentId) ?? ev.set(e.studentId, []).get(e.studentId)!).push(e);
    for (const r of $data.records) (rec.get(r.studentId) ?? rec.set(r.studentId, []).get(r.studentId)!).push(r);
    return new Map(roster.map((s) => [s.id, continuousAssessment(ev.get(s.id) ?? [], rec.get(s.id) ?? [], $settings.attendanceValues)]));
  });
  const caText = (x: number | null | undefined) => (x === null || x === undefined ? '-' : x.toFixed(1));
  let caAvg = $derived.by(() => {
    const v = [...caOf.values()].filter((x): x is number => x !== null);
    return v.length ? Math.round((v.reduce((a, b) => a + b, 0) / v.length) * 10) / 10 : null;
  });

  // Columns: tests, then exams, then projects; each group oldest first.
  const order = (t: GradeType) => GRADE_TYPES.indexOf(t);
  let cols = $derived([...$data.items].sort((a, b) => order(a.type) - order(b.type) || a.date.localeCompare(b.date) || a.createdAt - b.createdAt));
  let byKey = $derived(new Map($data.entries.map((e) => [`${e.itemId}|${e.studentId}`, e])));
  const entry = (itemId: string, studentId: string) => byKey.get(`${itemId}|${studentId}`);
  const shown = (e?: GradeEntry) => (e?.absent ? '' : e?.mark !== undefined ? String(e.mark) : '');

  let drafts = $state<Record<string, string>>({});
  let bad = $state<Record<string, boolean>>({});
  async function commit(item: GradedItem, s: Student) {
    const k = `${item.id}|${s.id}`;
    const raw = drafts[k];
    if (raw === undefined) return;
    const m = parseMark(raw, itemMax(item));
    if (Number.isNaN(m)) { bad[k] = true; toast(itemMax(item) === 20 ? $t('grades.invalid') : $t('res.invalid', { max: itemMax(item) }), { key: 'marks' }); return; }
    bad[k] = false;
    delete drafts[k];
    const prev = entry(item.id, s.id);
    if (prev ? m === prev.mark && !prev.absent : m === undefined) return;
    await setMark(item.id, s.id, m, false);
  }
  // Spreadsheet keys (Enter/arrows down the column, Left/Right across, Escape) come from the shared
  // markNav action on the table container; an invalid mark keeps focus so it can be fixed.
  // Each column has its own maximum (20 unless imported/edited otherwise): read it from the focused box.
  const validMark = (v: string) => {
    const col = (document.activeElement as HTMLElement | null)?.dataset?.navCol;
    return !Number.isNaN(parseMark(v, itemMax(cols[Number(col)])));
  };

  // New column = a new test / exam / project with a default title and today's date (rename it from its page).
  let adding = false;
  async function addColumn(type: GradeType) {
    if (!semId || adding) return;
    adding = true;
    try {
      const n = $data.items.filter((i) => i.type === type).length + 1;
      const title = type === 'test' ? $t('grades.defTest', { n })
        : `${type === 'exam' ? $t('grades.defExam') : $t('grades.defProject')}${n > 1 ? ' ' + n : ''}`;
      await createItem({ classId, semesterId: semId, type, title, date: todayISO() }, false);
    } finally { adding = false; }
  }

  let stats = $derived(new Map(cols.map((c) => [c.id, markStats(roster.map((s) => entry(c.id, s.id) ?? {}))])));
  const f2 = (x: number | null) => (x === null ? '—' : (Math.round(x * 100) / 100).toString());
  const tone: Record<GradeType, string> = { test: 'pink', exam: 'lilac', project: 'orange' };
  const icon = { test: 'tests', exam: 'exams', project: 'assignments' } as const;

  // ---------- export (the students shown: whole class, or the selected group) ----------
  let exportOpen = $state(false);
  function exportData(): MarksExport {
    const cell = (e?: GradeEntry) => (e?.absent ? $t('att.absent') : e?.mark ?? null);
    return {
      className: cls?.name ?? '',
      groupName: groupFilter !== 'all' ? classGroups.find((g) => g.id === groupFilter)?.name : undefined,
      semesterName: semName($currentSemester, $t),
      today: todayISO(),
      rtl: $settings.language === 'ar',
      labels: { title: $t('marks.title'), student: $t('vip.student'), ca: $t('marks.ca'), average: $t('grades.avg'), date: $t('grades.date') },
      columns: cols.map((c) => c.title),
      rows: roster.map((s) => ({ name: s.name, marks: cols.map((c) => cell(entry(c.id, s.id))), ca: caOf.get(s.id) ?? null })),
      averages: [...cols.map((c) => stats.get(c.id)?.avg ?? null), caAvg]
    };
  }
  async function doExport(kind: 'xlsx' | 'csv') {
    exportOpen = false;
    try {
      const name = kind === 'xlsx' ? await exportMarksXlsx(exportData()) : exportMarksCsv(exportData());
      toast($t('exp.done', { name }));
    } catch (e) { console.error(e); toast($t('exp.failed')); }
  }
</script>

{#if cls}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back('grades/' + classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <SemesterChip />
    </div>
    <div class="page-title"><h1>{$t('marks.title')} · <bdi>{cls.name}</bdi></h1></div>
    <p class="note">{$t('marks.note')}</p>

    <div class="adds">
      {#each GRADE_TYPES as ty (ty)}
        <button class="chip-btn" style="--ink:var(--{tone[ty]}-ink)" onclick={() => addColumn(ty)} disabled={!semId}>
          <Icon name="plus" size={16} />{$t(`marks.add.${ty}` as Key)}
        </button>
      {/each}
      <button class="chip-btn" onclick={() => (exportOpen = true)} disabled={!roster.length}><Icon name="export" size={16} />{$t('exp.title')}</button>
    </div>

    {#if classGroups.length}
      <Segmented label={$t('group.filter')} bind:value={groupFilter}
        options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
    {/if}

    {#if !roster.length}
      <div class="card"><p class="empty">{$t('class.noStudents')}</p></div>
    {:else}
      {#if !cols.length}<div class="card"><p class="empty">{$t('marks.empty')}</p></div>{/if}
      <div class="card tablecard">
        <div class="scroll flip-list" use:markNav={{ rows: roster.length, valid: validMark }}>
          <table>
            <thead>
              <tr>
                <th class="namecol" scope="col">{$t('vip.student')}</th>
                {#each cols as c (c.id)}
                  <th scope="col" style="--tile:var(--{tone[c.type]}); --ink:var(--{tone[c.type]}-ink)">
                    <button class="colh" onclick={() => go('grade/' + c.id)} title={$t('grades.edit')}>
                      <Icon name={icon[c.type]} size={14} /><bdi>{c.title}</bdi>
                    </button>
                  </th>
                {/each}
                <th scope="col" class="cah">{$t('marks.ca')}</th>
              </tr>
            </thead>
            <tbody>
              {#each roster as s, r (s.id)}
                <tr class="nav-row" data-nav-rowbox={r}>
                  <th class="namecol" scope="row"><button class="nm" onclick={() => go('student/' + s.id)}><span class="idx num ltr-num">{r + 1}</span><bdi>{s.name}</bdi></button></th>
                  {#each cols as c, ci (c.id)}
                    {@const e = entry(c.id, s.id)}
                    {@const k = `${c.id}|${s.id}`}
                    <td>
                      <input class="cell num" class:bad={bad[k]} dir="ltr" data-cell="{ci}-{r}" data-nav-row={r} data-nav-col={ci} data-saved={shown(e)} inputmode="decimal" enterkeyhint="next" autocomplete="off"
                        placeholder={e?.absent ? $t('marks.abs') : '—'} aria-label={$t('marks.cellFor', { name: s.name, item: c.title })}
                        value={drafts[k] ?? shown(e)}
                        oninput={(ev) => { drafts[k] = ev.currentTarget.value; bad[k] = Number.isNaN(parseMark(ev.currentTarget.value, itemMax(c))); }}
                        onchange={() => commit(c, s)} onblur={() => commit(c, s)} />
                    </td>
                  {/each}
                  <td class="ca num ltr-num">{caText(caOf.get(s.id))}</td>
                </tr>
              {/each}
            </tbody>
            <tfoot>
              <tr>
                <th class="namecol" scope="row">{$t('grades.avg')}</th>
                {#each cols as c (c.id)}<td class="avg num ltr-num">{f2(stats.get(c.id)?.avg ?? null)}</td>{/each}
                <td class="avg num ltr-num">{caText(caAvg)}</td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p class="hint">{$t('marks.hint')}</p>
      <p class="hint">{$t('marks.caHint')}</p>
    {/if}
  </div>

  {#if exportOpen}
    <Sheet open={true} title={$t('exp.title')} onclose={() => (exportOpen = false)}>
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
  .note { color: var(--text-2); font-size: .85rem; margin: -8px 4px 12px; }
  .adds { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px 2px 12px; }
  .adds .chip-btn { white-space: nowrap; }
  .adds .chip-btn :global(svg) { color: var(--ink); }
  .tablecard { padding: 4px; margin-top: 12px; }
  .scroll { overflow-x: auto; overscroll-behavior-x: contain; }
  table { border-collapse: separate; border-spacing: 0; width: 100%; }
  th, td { border-bottom: 1px solid var(--line); padding: 4px; text-align: center; }
  tfoot th, tfoot td { border-bottom: 0; }
  thead th { font-size: .78rem; vertical-align: bottom; }
  .namecol { position: sticky; inset-inline-start: 0; z-index: 1; background: var(--surface); text-align: start; min-width: 140px; max-width: 200px; font-weight: 650; }
  thead .namecol { color: var(--text-2); font-size: .78rem; }
  .colh { border: 0; background: var(--tile); color: var(--text); border-radius: 10px; padding: 6px 8px; min-height: 40px; min-width: 72px; max-width: 120px; display: inline-flex; align-items: center; gap: 4px; font-weight: 700; font-size: .78rem; }
  .colh :global(svg) { color: var(--ink); flex: none; }
  .colh bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .nm { border: 0; background: none; display: flex; align-items: center; gap: 8px; width: 100%; min-height: 48px; text-align: start; font-weight: 650; color: var(--text); padding: 0; }
  /* Full name, wrapped (never cut with …). */
  .nm bdi { font-size: .88rem; line-height: 1.18; overflow-wrap: break-word; padding-block: 4px; }
  .idx { width: 20px; flex: none; color: var(--text-3); font-size: .78rem; text-align: center; }
  .cell { width: 64px; min-height: 44px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--surface-2); text-align: center; font-weight: 800; font-size: 1rem; outline: none; color: var(--text); }
  .cell:focus { border-color: var(--accent-strong); background: var(--surface); }
  .cell.bad { border-color: var(--danger); color: var(--danger); }
  .cell::placeholder { color: var(--text-3); font-weight: 600; font-size: .8rem; }
  .avg { font-weight: 800; color: var(--text-2); font-size: .9rem; }
  .hint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
  .cah { color: var(--text-2); font-size: .78rem; font-weight: 750; min-width: 96px; }
  .ca { font-weight: 800; font-size: 1rem; background: var(--surface-2); }
  .expopts { display: flex; flex-direction: column; gap: 10px; }
  .expopts .btn { gap: 8px; }
</style>
