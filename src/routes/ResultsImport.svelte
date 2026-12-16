<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, listStudents, semesters, currentSemester, live } from '../lib/stores/data';
  import { route, go, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { todayISO } from '../lib/domain/assessment';
  import { semName } from '../lib/domain/labels';
  import { GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import {
    parsePaste, matchRows, review, parseGradeToken, RED,
    type ParseResult, type RowMatch, type ReviewRow, type RowStatus
  } from '../lib/domain/resultsImport';
  import { saveImport, sameAssessment, semesterForDate } from '../lib/domain/results';
  import type { GradedItem } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { markNav } from '../lib/ui/markNav';

  /**
   * Paste results from before the app (one category at a time): fill category, class, name, date and
   * maximum, paste the list, check the preview (fix or ignore red rows), save. Parser and matcher:
   * domain/resultsImport.ts. Saving: domain/results.ts saveImport (with "Undo last import").
   */
  let { classId: initialClass }: { classId?: string } = $props();
  type Cat = GradeType | 'ca';
  const q = $route.query.get('cat');
  let cat = $state<Cat>(([...GRADE_TYPES, 'ca'] as string[]).includes(q ?? '') ? (q as Cat) : 'test');
  // svelte-ignore state_referenced_locally
  let classId = $state(initialClass ?? '');
  let title = $state('');
  let date = $state(todayISO());
  let maxText = $state('20');
  let semId = $state('');
  let text = $state('');

  let cls = $derived($classes.find((c) => c.id === classId));
  // PURE class-list order (`getListOrder`), never the display sort: a numbers-only paste maps line N to
  // the Nth student of the class list, whatever A→Z / Z→A the teacher is viewing.
  let roster = $derived($listStudents.filter((s) => s.classId === classId && s.active));
  let byId = $derived(new Map(roster.map((s) => [s.id, s])));
  let max = $derived(Number(maxText.trim().replace(',', '.')));
  let maxOk = $derived(Number.isFinite(max) && max > 0 && max <= 1000);

  // Semester follows the date (past results land in their own semester) until chosen by hand.
  let semTouched = false;
  $effect(() => {
    const d = date, list = $semesters, cur = $currentSemester;
    if (!semTouched) semId = semesterForDate(list, d, cur)?.id ?? cur?.id ?? '';
  });
  // A CA total has no name of its own; keep a sensible default the teacher can change.
  $effect(() => { if (cat === 'ca' && !title.trim()) title = $t('res.ca'); });

  let items = $derived.by(() => { const c = classId, s = semId; return live<GradedItem[]>(async () =>
    c && s ? (await db.gradedItems.where('[classId+semesterId]').equals([c, s]).toArray()).filter((i) => !i.deleted) : [], []); });
  let exists = $derived(cat !== 'ca' && !!title.trim() && sameAssessment($items, cat, title, date));

  // ---------- check (parse + match) ----------
  let parsed = $state<ParseResult | null>(null);
  let matches = $state<RowMatch[]>([]);
  let rows = $state<ReviewRow[]>([]);
  let drafts = $state<string[]>([]);
  function check() {
    const p = parsePaste(text);
    const m = matchRows(p, roster);
    parsed = p; matches = m; saved = null;
    rows = p.rows.map((r, i) => ({ studentId: m[i].studentId, match: m[i].status, ignored: false, value: r.value, absent: r.absent, bad: r.bad }));
    drafts = p.rows.map((r) => (r.bad ? r.gradeText : r.value !== null ? String(r.value) : r.absent && r.gradeText ? r.gradeText : ''));
  }
  // Editing the text or the class makes the preview out of date.
  $effect(() => { void text; void classId; parsed = null; });

  let rev = $derived(parsed ? review(rows, maxOk ? max : 20, roster.map((s) => s.id), parsed.numbersOnly) : null);
  const red = (s: RowStatus) => RED.includes(s);
  const statusText = (s: RowStatus) => s === 'aboveMax' ? $t('res.st.aboveMax', { max: maxOk ? max : 20 }) : $t(`res.st.${s}` as Key);

  function setStudent(i: number, v: string) {
    if (v === '__ignore') { rows[i].ignored = true; return; }
    rows[i].ignored = false;
    rows[i].studentId = v || null;
    if (!v) rows[i].match = 'unmatched';
  }
  function setGrade(i: number, v: string) {
    drafts[i] = v;
    const g = parseGradeToken(v);
    rows[i].bad = g.kind === 'bad';
    rows[i].absent = g.kind === 'absent';
    rows[i].value = g.kind === 'num' ? g.value : null;
  }
  function ignoreRed() { rev?.statuses.forEach((s, i) => { if (red(s)) rows[i].ignored = true; }); }
  const validGrade = (v: string) => parseGradeToken(v).kind !== 'bad';

  let canSave = $derived(!!rev && rev.counts.toFix === 0 && rev.counts.matched > 0 && maxOk && !!semId && !!classId && !!title.trim() && !!date);

  // ---------- save + undo ----------
  let saving = $state(false);
  let saved = $state<{ n: number; undo: () => Promise<void> } | null>(null);
  async function confirmSave() {
    if (!canSave || !rev || saving) return;
    saving = true;
    try {
      const keep = rows.map((r, i) => ({ r, s: rev!.statuses[i] })).filter(({ s }) => s === 'ok' || s === 'absent');
      const res = await saveImport({
        classId, semesterId: semId, category: cat, title: title.trim(), date, max,
        rows: keep.map(({ r }) => ({ studentId: r.studentId!, value: r.value, absent: r.value === null }))
      });
      saved = { n: res.count, undo: res.undo };
      parsed = null;
      toast($t('res.saved', { n: res.count }));
    } catch (e) { console.error(e); toast($t('exp.failed')); }
    finally { saving = false; }
  }
  async function undoLast() {
    if (!saved) return;
    await saved.undo();
    saved = null;
    toast($t('res.undone'));
  }
  function another() { saved = null; text = ''; title = cat === 'ca' ? $t('res.ca') : ''; }

  const catOptions = $derived([
    { value: 'test' as Cat, label: $t('grades.tests') }, { value: 'exam' as Cat, label: $t('grades.exams') },
    { value: 'project' as Cat, label: $t('grades.projects') }, { value: 'ca' as Cat, label: $t('marks.ca') }
  ]);
</script>

<div class="page">
  <div class="top">
    <button class="icon-btn" onclick={() => back(classId ? 'results/' + classId : 'classes')} aria-label={$t('common.back')}><Icon name="back" /></button>
  </div>
  <div class="page-title"><h1>{$t('res.paste')}{#if cls} · <bdi>{cls.name}</bdi>{/if}</h1></div>

  <div class="card form">
    <div class="field"><span class="lbl">{$t('res.cat')}</span>
      <div class="catseg"><Segmented label={$t('res.cat')} bind:value={cat} options={catOptions} /></div>
    </div>
    <label class="field"><span>{$t('res.class')}</span>
      <select class="input" bind:value={classId}>
        <option value="" disabled>{$t('res.choose')}</option>
        {#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
      <!-- Also keeps the student list loaded (the store starts on first read), so Check can match at once. -->
      {#if classId}<small class="sz">{$t('class.nStudents', { n: roster.length })}</small>{/if}
    </label>
    <label class="field"><span>{$t('res.name')}</span>
      <input class="input" dir="auto" bind:value={title} maxlength="80" placeholder={$t('res.namePh')} />
    </label>
    <div class="row2">
      <label class="field"><span>{$t('res.date')}</span><input class="input" type="date" bind:value={date} /></label>
      <label class="field"><span>{$t('res.max')}</span>
        <input class="input num" dir="ltr" inputmode="decimal" bind:value={maxText} class:badin={!maxOk} />
      </label>
    </div>
    {#if !maxOk}<p class="warn">{$t('res.badMax')}</p>{/if}
    <label class="field"><span>{$t('res.semAuto')}</span>
      {#if $semesters.length}
        <select class="input" bind:value={semId} onchange={() => (semTouched = true)}>
          {#each $semesters as s (s.id)}<option value={s.id}>{semName(s, $t)}</option>{/each}
        </select>
      {:else}<p class="warn">{$t('res.noSem')}</p>{/if}
    </label>
    {#if exists}<p class="warn"><Icon name="alert" size={16} />{$t('res.exists')}</p>{/if}
    {#if cat === 'ca'}<p class="info">{$t('res.caNote')}</p>{/if}
    <label class="field"><span>{$t('res.text')}</span>
      <textarea class="input paste" dir="auto" bind:value={text} spellcheck="false" placeholder={'Ben Ali Amine\t12,5\nSara Kaci\t14\nYacine Haddad\tabs'}></textarea>
    </label>
    <p class="hint">{$t('res.textHint')}</p>
    <button class="btn" onclick={check} disabled={!classId || !text.trim() || !roster.length}><Icon name="check" size={20} />{$t('res.check')}</button>
  </div>

  {#if saved}
    <div class="card done">
      <p><Icon name="cloudCheck" size={20} />{$t('res.saved', { n: saved.n })}</p>
      <div class="acts">
        <button class="btn ghost" onclick={undoLast}><Icon name="undo" size={18} />{$t('res.undo')}</button>
        <button class="btn" onclick={() => go('results/' + classId)}><Icon name="list" size={18} />{$t('res.open')}</button>
        <button class="btn ghost" onclick={another}>{$t('res.another')}</button>
      </div>
    </div>
  {/if}

  {#if parsed && rev}
    <h2 class="sec">{$t('res.preview')}</h2>
    {#if !parsed.rows.length}
      <div class="card"><p class="empty">{$t('res.empty')}</p></div>
    {:else}
      {#if parsed.header}<p class="info flip-text"><bdi>{$t('res.header', { line: parsed.header })}</bdi></p>{/if}
      {#if parsed.numbersOnly}<p class="info">{$t('res.numbersOnly')}</p>{/if}
      {#if rev.sizeMismatch}<p class="warn"><Icon name="alert" size={16} />{$t('res.sizeWarn', { n: parsed.rows.length, total: roster.length })}</p>{/if}
      <p class="counts">{$t('res.counts', { m: rev.counts.matched, f: rev.counts.toFix, i: rev.counts.ignored })}</p>

      <div class="card tablecard">
        <div class="scroll flip-list" use:markNav={{ rows: rows.length, valid: validGrade }}>
          <table>
            <thead>
              <tr>
                <th scope="col" class="namecol">{$t('res.colPasted')}</th>
                <th scope="col">{$t('res.colStudent')}</th>
                <th scope="col">{$t('res.colGrade')}</th>
                <th scope="col">{$t('res.colStatus')}</th>
              </tr>
            </thead>
            <tbody>
              {#each rows as r, i (i)}
                {@const st = rev.statuses[i]}
                {@const p = parsed.rows[i]}
                {@const m = matches[i]}
                {@const chosen = r.studentId ? byId.get(r.studentId) : undefined}
                <tr class="nav-row" class:red={red(st)} class:ign={st === 'ignored'} data-nav-rowbox={i}>
                  <th scope="row" class="namecol">
                    <span class="ln num ltr-num">{p.line}</span>
                    {#if p.name}<bdi class="pn">{p.name}</bdi>{:else}<span class="pn muted">—</span>{/if}
                  </th>
                  <td class="stud">
                    {#if chosen && st !== 'ignored'}<StudentChip name={chosen.name} photo={chosen.photo} size={28} />{/if}
                    <select class="input sel" aria-label={$t('res.colStudent')}
                      value={r.ignored ? '__ignore' : (r.studentId ?? '')}
                      onchange={(e) => setStudent(i, e.currentTarget.value)}>
                      <option value="">{$t('res.choose')}</option>
                      {#if m.candidates.length && !parsed.numbersOnly}
                        <optgroup label={$t('res.st.ambiguous')}>
                          {#each m.candidates as c (c.id)}{#if byId.get(c.id)}<option value={c.id}>{byId.get(c.id)!.name}</option>{/if}{/each}
                        </optgroup>
                      {/if}
                      <optgroup label={cls?.name ?? ''}>
                        {#each roster as s (s.id)}<option value={s.id}>{s.name}</option>{/each}
                      </optgroup>
                      <option value="__ignore">{$t('res.ignoreRow')}</option>
                    </select>
                  </td>
                  <td>
                    <input class="cell num" dir="ltr" inputmode="decimal" enterkeyhint="next" autocomplete="off"
                      class:bad={st === 'invalid' || st === 'negative' || st === 'aboveMax'}
                      data-nav-row={i} data-saved={drafts[i]} value={drafts[i]}
                      aria-label={$t('res.colGrade')} placeholder={$t('marks.abs')}
                      oninput={(e) => setGrade(i, e.currentTarget.value)} />
                  </td>
                  <td class="st"><span class="badge" class:r={red(st)} class:g={st === 'ok'}>{statusText(st)}</span></td>
                </tr>
              {/each}
            </tbody>
          </table>
        </div>
      </div>

      {#if rev.missing.length}
        <div class="card missing">
          <p class="lbl">{$t('res.missing', { n: rev.missing.length })}</p>
          <div class="chips flip-list">
            {#each rev.missing as id (id)}{@const s = byId.get(id)}{#if s}<span class="mchip"><StudentChip name={s.name} photo={s.photo} size={24} /></span>{/if}{/each}
          </div>
        </div>
      {/if}

      <div class="savebar">
        {#if rev.counts.toFix}
          <p class="warn">{$t('res.fixFirst')}</p>
          <button class="btn ghost" onclick={ignoreRed}>{$t('res.ignoreRed')}</button>
        {/if}
        <button class="btn" onclick={confirmSave} disabled={!canSave || saving}>{$t('res.confirm', { n: rev.counts.matched })}</button>
      </div>
    {/if}
  {/if}
</div>

<style>
  .top { display: flex; align-items: center; justify-content: space-between; margin: 8px 0 0; }
  .page-title h1 { font-size: 1.4rem; }
  .catseg { overflow-x: auto; scrollbar-width: none; }
  .catseg :global(.seg) { min-width: max-content; }
  .catseg :global(.seg button) { white-space: nowrap; }
  .row2 { display: grid; grid-template-columns: 1fr 1fr; gap: 12px; }
  .paste { min-height: 180px; font-family: inherit; tab-size: 12; }
  .hint { color: var(--text-3); font-size: .8rem; margin-top: -8px; }
  .sz { color: var(--text-3); font-size: .78rem; margin-inline-start: 4px; }
  .warn { color: var(--danger); font-size: .85rem; display: flex; align-items: center; gap: 6px; margin: 4px; }
  .info { color: var(--text-2); font-size: .85rem; margin: 4px; }
  .badin { border-color: var(--danger); }
  .sec { font-size: 1.1rem; margin: 22px 4px 8px; }
  .counts { font-weight: 700; margin: 6px 4px 10px; }
  .done { margin-top: 14px; display: flex; flex-direction: column; gap: 12px; }
  .done p { display: flex; align-items: center; gap: 8px; font-weight: 700; }
  .acts { display: flex; flex-wrap: wrap; gap: 8px; }
  .tablecard { padding: 4px; }
  .scroll { overflow-x: auto; overscroll-behavior-x: contain; }
  table { border-collapse: separate; border-spacing: 0; width: 100%; }
  th, td { border-bottom: 1px solid var(--line); padding: 6px; text-align: start; vertical-align: middle; }
  thead th { font-size: .78rem; color: var(--text-2); }
  .namecol { position: sticky; inset-inline-start: 0; z-index: 1; background: var(--surface); min-width: 120px; max-width: 180px; font-weight: 650; }
  .namecol .ln { color: var(--text-3); font-size: .75rem; margin-inline-end: 6px; }
  .pn { font-size: .88rem; overflow-wrap: break-word; }
  .muted { color: var(--text-3); }
  .stud { min-width: 200px; }
  .stud :global(.sc) { margin-bottom: 4px; --chip-name-size: .85rem; }
  .sel { min-height: 40px; padding: 0 10px; font-size: .85rem; }
  .cell { width: 72px; min-height: 44px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--surface-2); text-align: center; font-weight: 800; font-size: 1rem; outline: none; color: var(--text); }
  .cell:focus { border-color: var(--accent-strong); background: var(--surface); }
  .cell.bad { border-color: var(--danger); color: var(--danger); }
  .cell::placeholder { color: var(--text-3); font-weight: 600; font-size: .8rem; }
  tr.red > :is(th, td) { background: color-mix(in srgb, var(--danger) 9%, var(--surface)); }
  tr.ign { opacity: .55; }
  .badge { display: inline-block; padding: 4px 10px; border-radius: 999px; font-size: .78rem; font-weight: 700; background: var(--surface-2); color: var(--text-2); white-space: nowrap; }
  .badge.r { background: var(--danger); color: var(--on-strong); }
  .badge.g { background: var(--mint); color: var(--mint-ink); }
  .missing { margin-top: 12px; }
  .missing .lbl { font-weight: 700; color: var(--text-2); margin-bottom: 8px; }
  .chips { display: flex; flex-wrap: wrap; gap: 8px; }
  .mchip { background: var(--surface-2); border-radius: 999px; padding-block: 4px; padding-inline: 4px 12px; --chip-name-size: .82rem; --chip-gap: 6px; }
  .savebar { display: flex; flex-direction: column; gap: 10px; margin-top: 14px; }
</style>
