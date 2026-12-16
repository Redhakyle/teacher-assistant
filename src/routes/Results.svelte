<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, students, currentSemester, live } from '../lib/stores/data';
  import { go, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { confirmTrash } from '../lib/stores/deleteFlow';
  import { settings } from '../lib/stores/settings';
  import { setMark, createItem, updateItem, itemMax, GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import { todayISO } from '../lib/domain/assessment';
  import { caResult, caMaxOf, setCaBase, clearCaBase, colStats, type CaResult } from '../lib/domain/results';
  import { parseGradeToken } from '../lib/domain/resultsImport';
  import type { GradedItem, GradeEntry, Student, AssessmentEvent, AttendanceRecord, CaBase } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Sheet from '../lib/ui/Sheet.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { markNav } from '../lib/ui/markNav';

  /**
   * Results overview: one row per student, columns grouped Tests | Exams | Projects | Continuous Assessment.
   * Same tests/exams/projects as "Tests & exams" and the Marks table (each with its own maximum); CA here is
   * the start-at-full score, or a pasted/typed BASE minus later minuses (domain/results.ts).
   * Cells save when you leave them (shared markNav keyboard: Enter/arrows/Escape).
   */
  let { classId }: { classId: string } = $props();
  let cls = $derived($classes.find((c) => c.id === classId));
  let semId = $derived($currentSemester?.id ?? '');
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let groupFilter = $state('all');
  let baseRoster = $derived($students.filter((s) => s.classId === classId && s.active && (groupFilter === 'all' || s.groupId === groupFilter)));

  type Data = { items: GradedItem[]; entries: GradeEntry[]; events: AssessmentEvent[]; records: AttendanceRecord[]; bases: CaBase[] };
  let data = $derived.by(() => { const c = classId, s = semId; return live<Data>(async () => {
    const items = (await db.gradedItems.where('[classId+semesterId]').equals([c, s]).toArray()).filter((i) => !i.deleted);
    const entries = items.length ? (await db.gradeEntries.where('itemId').anyOf(items.map((i) => i.id)).toArray()).filter((e) => !e.deleted) : [];
    const events = (await db.assessmentEvents.where('[classId+semesterId]').equals([c, s]).toArray()).filter((e) => !e.deleted);
    const records = (await db.attendanceRecords.where('[classId+semesterId+date]').between([c, s, ''], [c, s, '￿']).toArray()).filter((r) => !r.deleted);
    const bases = (await db.caBases.where('[classId+semesterId]').equals([c, s]).toArray()).filter((b) => !b.deleted);
    return { items, entries, events, records, bases };
  }, { items: [], entries: [], events: [], records: [], bases: [] }); });

  // ---------- columns ----------
  const order = (ty: GradeType) => GRADE_TYPES.indexOf(ty);
  let cols = $derived([...$data.items].sort((a, b) => order(a.type) - order(b.type) || a.date.localeCompare(b.date) || a.createdAt - b.createdAt));
  let groupsOf = $derived(GRADE_TYPES.map((ty) => ({ ty, n: cols.filter((c) => c.type === ty).length })).filter((g) => g.n));
  let byKey = $derived(new Map($data.entries.map((e) => [`${e.itemId}|${e.studentId}`, e])));
  const entry = (itemId: string, studentId: string) => byKey.get(`${itemId}|${studentId}`);
  const mark = (e?: GradeEntry) => (e && !e.absent && typeof e.mark === 'number' ? e.mark : null);
  const shown = (e?: GradeEntry) => (e?.absent ? '' : e?.mark !== undefined ? String(e.mark) : '');
  const tone: Record<GradeType, string> = { test: 'pink', exam: 'lilac', project: 'orange' };
  const icon = { test: 'tests', exam: 'exams', project: 'assignments' } as const;
  const groupLabel: Record<GradeType, Key> = { test: 'grades.tests', exam: 'grades.exams', project: 'grades.projects' };

  // ---------- Continuous Assessment ----------
  let caMax = $derived(caMaxOf($settings));
  let caOf = $derived.by(() => {
    const ev = new Map<string, AssessmentEvent[]>(), rec = new Map<string, AttendanceRecord[]>();
    for (const e of $data.events) (ev.get(e.studentId) ?? ev.set(e.studentId, []).get(e.studentId)!).push(e);
    for (const r of $data.records) (rec.get(r.studentId) ?? rec.set(r.studentId, []).get(r.studentId)!).push(r);
    const bases = new Map($data.bases.map((b) => [b.studentId, b]));
    return new Map<string, CaResult>(baseRoster.map((s) => [s.id, caResult(bases.get(s.id), ev.get(s.id) ?? [], rec.get(s.id) ?? [], $settings)]));
  });
  let withBase = $derived(baseRoster.filter((s) => caOf.get(s.id)?.base).length);
  let withImported = $derived(baseRoster.filter((s) => caOf.get(s.id)?.base?.source === 'import').length);
  const num = (x: number | null | undefined) => (x === null || x === undefined ? '—' : String(Math.round(x * 100) / 100));

  // Per-student average in % over the tests/exams/projects that have a mark (each on its own maximum).
  function avgPct(sid: string): number | null {
    const v = cols.map((c) => { const m = mark(entry(c.id, sid)); return m === null ? null : (m / itemMax(c)) * 100; }).filter((x): x is number => x !== null);
    return v.length ? Math.round(v.reduce((a, b) => a + b, 0) / v.length) : null;
  }

  // ---------- sort ----------
  type SortKey = 'name' | 'ca' | 'avg' | string; // string = item id
  let sortKey = $state<SortKey>('name');
  let sortDesc = $state(false);
  function sortBy(k: SortKey) {
    if (sortKey === k) sortDesc = !sortDesc;
    else { sortKey = k; sortDesc = k !== 'name'; } // grades: highest first
  }
  const valueFor = (s: Student, k: SortKey): number | null =>
    k === 'ca' ? caOf.get(s.id)?.value ?? null : k === 'avg' ? avgPct(s.id) : mark(entry(k, s.id));
  let roster = $derived.by(() => {
    if (sortKey === 'name') return sortDesc ? [...baseRoster].reverse() : baseRoster;
    const idx = new Map(baseRoster.map((s, i) => [s.id, i]));
    return [...baseRoster].sort((a, b) => {
      const va = valueFor(a, sortKey), vb = valueFor(b, sortKey);
      if (va === null && vb === null) return idx.get(a.id)! - idx.get(b.id)!;
      if (va === null) return 1; // no result always last
      if (vb === null) return -1;
      return (sortDesc ? vb - va : va - vb) || idx.get(a.id)! - idx.get(b.id)!;
    });
  });
  const arrow = (k: SortKey) => (sortKey === k ? (sortDesc ? '↓' : '↑') : '↕');

  // ---------- inline edit (saves on leave; markNav moves) ----------
  let drafts = $state<Record<string, string>>({});
  let bad = $state<Record<string, boolean>>({});
  /** '' = no mark, 'abs'/غ/- = absent, number in 0..max, else invalid. */
  function readCell(raw: string, max: number): { kind: 'empty' } | { kind: 'absent' } | { kind: 'num'; v: number } | { kind: 'bad' } {
    if (raw.trim() === '') return { kind: 'empty' };
    const g = parseGradeToken(raw);
    if (g.kind === 'absent') return { kind: 'absent' };
    if (g.kind === 'num' && g.value >= 0 && g.value <= max) return { kind: 'num', v: g.value };
    return { kind: 'bad' };
  }
  async function commit(item: GradedItem, s: Student) {
    const k = `${item.id}|${s.id}`;
    const raw = drafts[k];
    if (raw === undefined) return;
    const c = readCell(raw, itemMax(item));
    if (c.kind === 'bad') { bad[k] = true; toast($t('res.invalid', { max: itemMax(item) }), { key: 'results' }); return; }
    bad[k] = false;
    delete drafts[k];
    const prev = entry(item.id, s.id);
    if (c.kind === 'absent') { if (!prev?.absent) await setMark(item.id, s.id, undefined, true); return; }
    const m = c.kind === 'num' ? c.v : undefined;
    if (prev ? m === prev.mark && !prev.absent : m === undefined) return;
    await setMark(item.id, s.id, m, false); // empty = delete that score
  }
  const caShown = (sid: string) => { const r = caOf.get(sid); return r ? String(r.value) : ''; };
  async function commitCa(s: Student) {
    const k = `ca|${s.id}`;
    const raw = drafts[k];
    if (raw === undefined) return;
    const c = readCell(raw, caMax);
    if (c.kind === 'bad' || c.kind === 'absent') { bad[k] = true; toast($t('res.invalid', { max: caMax }), { key: 'results' }); return; }
    bad[k] = false;
    delete drafts[k];
    const cur = caOf.get(s.id);
    if (c.kind === 'empty') { if (cur?.base) await clearCaBase(semId, s.id); return; }
    if (cur && c.v === cur.value) return; // unchanged: keep the automatic score / the existing base
    await setCaBase(classId, semId, s.id, c.v, caMax, todayISO(), 'manual');
  }
  const validFor = (max: number) => (v: string) => readCell(v, max).kind !== 'bad';
  // markNav validates the focused field; each column has its own maximum, so look it up from the field.
  let colMax = $derived(new Map(cols.map((c, i) => [String(i), itemMax(c)])));
  function validCell(v: string) {
    const el = document.activeElement as HTMLInputElement | null;
    const col = el?.dataset.navCol;
    if (col === String(cols.length)) return readCell(v, caMax).kind === 'num' || v.trim() === '';
    return validFor(colMax.get(col ?? '') ?? 20)(v);
  }

  // ---------- footer stats ----------
  let stats = $derived(new Map(cols.map((c) => [c.id, colStats(roster.map((s) => mark(entry(c.id, s.id))))])));
  let caStats = $derived(colStats(roster.map((s) => caOf.get(s.id)?.value ?? null)));
  let avgStats = $derived(colStats(roster.map((s) => avgPct(s.id))));

  // ---------- assessment sheet (new column / edit / delete) ----------
  let sheet = $state<{ id?: string; type: GradeType; title: string; date: string; max: string } | null>(null);
  function openNew(type: GradeType) {
    const n = $data.items.filter((i) => i.type === type).length + 1;
    const title = type === 'test' ? $t('grades.defTest', { n }) : `${type === 'exam' ? $t('grades.defExam') : $t('grades.defProject')}${n > 1 ? ' ' + n : ''}`;
    sheet = { type, title, date: todayISO(), max: '20' };
  }
  function openEdit(c: GradedItem) { sheet = { id: c.id, type: c.type, title: c.title, date: c.date, max: String(itemMax(c)) }; }
  let sheetMax = $derived(sheet ? Number(sheet.max.trim().replace(',', '.')) : 20);
  let sheetErr = $derived.by(() => {
    if (!sheet) return '';
    if (!Number.isFinite(sheetMax) || sheetMax <= 0 || sheetMax > 1000) return $t('res.badMax');
    if (sheet.id) { const id = sheet.id; if ($data.entries.some((e) => e.itemId === id && typeof e.mark === 'number' && e.mark > sheetMax)) return $t('res.maxTooLow'); }
    return '';
  });
  async function saveSheet(e: SubmitEvent) {
    e.preventDefault();
    if (!sheet || sheetErr || !sheet.title.trim() || !sheet.date) return;
    const s = sheet;
    if (s.id) await updateItem(s.id, { title: s.title.trim(), date: s.date, max: sheetMax });
    else if (semId) {
      await createItem({ classId, semesterId: semId, type: s.type, title: s.title.trim(), date: s.date, max: sheetMax, source: 'manual' }, false);
      // Focus the new column's first box for typing right away (desktop).
      setTimeout(() => document.querySelector<HTMLInputElement>(`.results-grid input[data-nav-row="0"][data-nav-col="${cols.findIndex((c) => c.title === s.title.trim() && c.date === s.date)}"]`)?.focus(), 150);
    }
    sheet = null;
  }
  async function removeCol() {
    if (!sheet?.id) return;
    // Goes to Recently deleted with its marks (shared delete dialog shows the counts; restore from there or Undo).
    const name = sheet.title, itemId = sheet.id;
    sheet = null;
    await confirmTrash({ kind: 'assessment', classId, itemId }, {
      title: $t('grades.deleteQ', { name }), ok: $t('common.delete'),
      done: () => $t('del.classMoved', { name })
    });
  }
</script>

{#if cls}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back('grades/' + classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <SemesterChip />
    </div>
    <div class="page-title"><h1>{$t('res.title')} · <bdi>{cls.name}</bdi></h1></div>
    <p class="note">{$t('res.note')}</p>

    <div class="adds">
      <button class="chip-btn" onclick={() => go('results-paste/' + classId)}><Icon name="export" size={16} />{$t('res.paste')}</button>
      {#each GRADE_TYPES as ty (ty)}
        <button class="chip-btn" style="--ink:var(--{tone[ty]}-ink)" onclick={() => openNew(ty)} disabled={!semId}>
          <Icon name="plus" size={16} />{$t(`marks.add.${ty}` as Key)}
        </button>
      {/each}
    </div>

    {#if classGroups.length}
      <Segmented label={$t('group.filter')} bind:value={groupFilter}
        options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
    {/if}

    {#if !baseRoster.length}
      <div class="card"><p class="empty">{$t('class.noStudents')}</p></div>
    {:else}
      <div class="card tablecard">
        <div class="scroll flip-list results-grid" use:markNav={{ rows: roster.length, valid: validCell }}>
          <table>
            <thead>
              <tr class="grp">
                <th class="namecol" rowspan="2" scope="col">
                  <button class="sortb namesort" onclick={() => sortBy('name')} aria-label={$t('res.sortName')} title={$t('res.sortName')}>
                    {$t('vip.student')} <span class="ar" aria-hidden="true">{arrow('name')}</span>
                  </button>
                </th>
                {#each groupsOf as g (g.ty)}
                  <th colspan={g.n} scope="colgroup" class="gh" style="--tile:var(--{tone[g.ty]}); --ink:var(--{tone[g.ty]}-ink)"><span class="flip-text">{$t(groupLabel[g.ty])}</span></th>
                {/each}
                <th scope="colgroup" class="gh" style="--tile:var(--mint); --ink:var(--mint-ink)">{$t('marks.ca')}</th>
                <th rowspan="2" scope="col" class="avgh">
                  <button class="sortb" onclick={() => sortBy('avg')} aria-label={$t('res.sortBy', { name: $t('res.studentAvg') })}>
                    {$t('res.studentAvg')} <span class="ar" aria-hidden="true">{arrow('avg')}</span>
                  </button>
                </th>
              </tr>
              <tr>
                {#each cols as c (c.id)}
                  <th scope="col" style="--tile:var(--{tone[c.type]}); --ink:var(--{tone[c.type]}-ink)">
                    <div class="colh">
                      <button class="colt" onclick={() => openEdit(c)} title={$t('res.edit')}>
                        <Icon name={icon[c.type]} size={14} /><bdi>{c.title}</bdi>
                      </button>
                      <span class="sub flip-text">{$fmt.date(c.date + 'T12:00', { day: 'numeric', month: 'short', year: '2-digit' })} · <span class="ltr-num">/{itemMax(c)}</span>{#if c.source === 'import'} · {$t('res.imported')}{/if}</span>
                      <button class="sortb sm" onclick={() => sortBy(c.id)} aria-label={$t('res.sortBy', { name: c.title })}><span class="ar">{arrow(c.id)}</span></button>
                    </div>
                  </th>
                {/each}
                <th scope="col" class="cah">
                  <div class="colh">
                    <span class="sub ltr-num">/{caMax}</span>
                    <button class="sortb sm" onclick={() => sortBy('ca')} aria-label={$t('res.sortBy', { name: $t('marks.ca') })}><span class="ar">{arrow('ca')}</span></button>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody>
              {#each roster as s, r (s.id)}
                {@const ca = caOf.get(s.id)}
                {@const kca = `ca|${s.id}`}
                <tr class="nav-row" data-nav-rowbox={r}>
                  <th class="namecol" scope="row">
                    <button class="nm" onclick={() => go('student/' + s.id)}>
                      <span class="idx num ltr-num">{r + 1}</span>
                      <StudentChip name={s.name} photo={s.photo} size={30} />
                    </button>
                  </th>
                  {#each cols as c, ci (c.id)}
                    {@const e = entry(c.id, s.id)}
                    {@const k = `${c.id}|${s.id}`}
                    <td>
                      <input class="cell num" class:bad={bad[k]} dir="ltr" data-nav-row={r} data-nav-col={ci} data-saved={shown(e)} inputmode="decimal" enterkeyhint="next" autocomplete="off"
                        placeholder={e?.absent ? $t('marks.abs') : '—'} aria-label={$t('marks.cellFor', { name: s.name, item: c.title })}
                        value={drafts[k] ?? shown(e)}
                        oninput={(ev) => { drafts[k] = ev.currentTarget.value; bad[k] = readCell(ev.currentTarget.value, itemMax(c)).kind === 'bad'; }}
                        onchange={() => commit(c, s)} onblur={() => commit(c, s)} />
                    </td>
                  {/each}
                  <td class="cacell">
                    <input class="cell num ca" class:bad={bad[kca]} class:based={!!ca?.base} dir="ltr" data-nav-row={r} data-nav-col={cols.length} data-saved={caShown(s.id)}
                      inputmode="decimal" enterkeyhint="next" autocomplete="off" aria-label={$t('res.caFor', { name: s.name })}
                      value={drafts[kca] ?? caShown(s.id)}
                      oninput={(ev) => { drafts[kca] = ev.currentTarget.value; const c = readCell(ev.currentTarget.value, caMax); bad[kca] = c.kind === 'bad' || c.kind === 'absent'; }}
                      onchange={() => commitCa(s)} onblur={() => commitCa(s)} />
                    {#if ca?.base}
                      <span class="basetag" class:imp={ca.base.source === 'import'} title={$t('res.baseOf', { v: num(ca.base.value) + '/' + ca.base.max, date: ca.base.date, m: num(ca.minus) })}>{ca.base.source === 'import' ? $t('res.baseImp') : $t('res.base')}{#if ca.minus} <span class="ltr-num">−{num(ca.minus)}</span>{/if}</span>
                    {/if}
                  </td>
                  <td class="avgc num ltr-num">{num(avgPct(s.id))}{#if avgPct(s.id) !== null}%{/if}</td>
                </tr>
              {/each}
            </tbody>
            <tfoot>
              {#each [['grades.avg', 'avg'], ['grades.high', 'max'], ['grades.low', 'min']] as [label, f] (f)}
                {@const fk = f as 'avg' | 'max' | 'min'}
                <tr>
                  <th class="namecol" scope="row">{$t(label as Key)}</th>
                  {#each cols as c (c.id)}<td class="foot num ltr-num">{num(stats.get(c.id)?.[fk])}</td>{/each}
                  <td class="foot num ltr-num">{num(caStats[fk])}</td>
                  <td class="foot num ltr-num">{num(avgStats[fk])}</td>
                </tr>
              {/each}
            </tfoot>
          </table>
        </div>
      </div>
      {#if !cols.length}<p class="hint">{$t('marks.empty')}</p>{/if}
      <p class="hint">{$t('res.hint')}</p>
      <p class="hint"><strong>{$t('res.withBase', { n: withBase })}{#if withImported}{' '}({$t('res.nImported', { n: withImported })}){/if}.</strong> {$t('res.baseHint')}</p>
    {/if}
  </div>

  {#if sheet}
    <Sheet open={true} title={sheet.id ? $t('res.edit') : $t(`marks.add.${sheet.type}` as Key)} onclose={() => (sheet = null)}>
      <form class="form" onsubmit={saveSheet}>
        <label class="field"><span>{$t('res.name')}</span>
          <input class="input" dir="auto" bind:value={sheet.title} maxlength="80" required />
        </label>
        <label class="field"><span>{$t('res.date')}</span><input class="input" type="date" bind:value={sheet.date} required /></label>
        <label class="field"><span>{$t('res.max')}</span>
          <input class="input num" dir="ltr" inputmode="decimal" bind:value={sheet.max} required />
        </label>
        {#if sheetErr}<p class="err">{sheetErr}</p>{/if}
        <div class="form-actions">
          {#if sheet.id}<button type="button" class="btn danger-ghost" onclick={removeCol}>{$t('common.delete')}</button>{/if}
          <button class="btn" type="submit" disabled={!!sheetErr || !sheet.title.trim()}>{$t('common.save')}</button>
        </div>
      </form>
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
  .adds .chip-btn :global(svg) { color: var(--ink, var(--accent-strong)); }
  .tablecard { padding: 4px; margin-top: 12px; }
  /* Scrolls both ways inside the card so the header row and the name column can stay put. */
  .scroll { overflow: auto; overscroll-behavior: contain; max-height: calc(100dvh - 150px); }
  table { border-collapse: separate; border-spacing: 0; width: 100%; }
  th, td { border-bottom: 1px solid var(--line); padding: 4px; text-align: center; }
  tfoot th, tfoot td { border-bottom: 0; }
  thead th { position: sticky; top: 0; z-index: 2; background: var(--surface); font-size: .78rem; vertical-align: bottom; }
  thead tr:nth-child(2) th { top: 34px; }
  thead .namecol { z-index: 4; }
  .namecol { position: sticky; inset-inline-start: 0; z-index: 3; background: var(--surface); text-align: start; min-width: 150px; max-width: 220px; font-weight: 650; }
  .gh { background: var(--tile); color: var(--ink); font-weight: 800; height: 34px; border-inline-start: 2px solid var(--surface); }
  .colh { display: flex; flex-direction: column; align-items: center; gap: 2px; }
  .colt { border: 0; background: var(--tile); color: var(--text); border-radius: 10px; padding: 6px 8px; min-height: 36px; min-width: 72px; max-width: 130px; display: inline-flex; align-items: center; gap: 4px; font-weight: 700; font-size: .78rem; }
  .colt :global(svg) { color: var(--ink); flex: none; }
  .colt bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .sub { color: var(--text-3); font-size: .7rem; font-weight: 600; white-space: nowrap; text-align: center; }
  .sortb { border: 0; background: none; color: var(--text-2); font-weight: 700; font-size: .78rem; min-height: 32px; padding: 0 6px; border-radius: 8px; display: inline-flex; align-items: center; gap: 4px; }
  .sortb:hover { background: var(--surface-2); }
  .sortb.sm { min-height: 28px; min-width: 36px; justify-content: center; }
  .ar { color: var(--text-3); font-size: .85rem; }
  .namesort { min-height: 44px; }
  .nm { border: 0; background: none; display: flex; align-items: center; gap: 6px; width: 100%; min-height: 48px; text-align: start; color: var(--text); padding: 0; --chip-name-size: .86rem; --chip-gap: 8px; }
  .idx { width: 20px; flex: none; color: var(--text-3); font-size: .78rem; text-align: center; }
  .cell { width: 64px; min-height: 44px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--surface-2); text-align: center; font-weight: 800; font-size: 1rem; outline: none; color: var(--text); }
  .cell:focus { border-color: var(--accent-strong); background: var(--surface); }
  .cell.bad { border-color: var(--danger); color: var(--danger); }
  .cell::placeholder { color: var(--text-3); font-weight: 600; font-size: .8rem; }
  .cell.ca { background: var(--mint); }
  .cell.ca.based { border-color: var(--mint-ink); border-style: dashed; }
  .cah { min-width: 84px; }
  .cacell { min-width: 84px; }
  .basetag.imp { color: var(--accent-strong); }
  .basetag { display: block; font-size: .66rem; font-weight: 800; color: var(--mint-ink); text-transform: uppercase; letter-spacing: .03em; margin-top: 2px; white-space: nowrap; }
  .avgh { min-width: 72px; }
  .avgc { font-weight: 700; color: var(--text-2); font-size: .88rem; }
  .foot { font-weight: 800; color: var(--text-2); font-size: .88rem; }
  tfoot th { font-size: .8rem; color: var(--text-2); }
  .hint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
  .err { color: var(--danger); font-size: .85rem; }
</style>
