<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, students, currentSemester, live } from '../lib/stores/data';
  import { go, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { markStats, parseMark, setMark, createItem, GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import { todayISO } from '../lib/domain/assessment';
  import type { GradedItem, GradeEntry, Student } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';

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

  type Data = { items: GradedItem[]; entries: GradeEntry[] };
  let data = $derived.by(() => { const c = classId, s = semId; return live<Data>(async () => {
    const items = (await db.gradedItems.where('[classId+semesterId]').equals([c, s]).toArray()).filter((i) => !i.deleted);
    const entries = items.length ? (await db.gradeEntries.where('itemId').anyOf(items.map((i) => i.id)).toArray()).filter((e) => !e.deleted) : [];
    return { items, entries };
  }, { items: [], entries: [] }); });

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
    const m = parseMark(raw);
    if (Number.isNaN(m)) { bad[k] = true; toast($t('grades.invalid'), { key: 'marks' }); return; }
    bad[k] = false;
    delete drafts[k];
    const prev = entry(item.id, s.id);
    if (prev ? m === prev.mark && !prev.absent : m === undefined) return;
    await setMark(item.id, s.id, m, false);
  }
  /** Enter moves down the column, like a spreadsheet. */
  function nextField(e: KeyboardEvent, col: number, row: number) {
    if (e.key !== 'Enter') return;
    e.preventDefault();
    if (Number.isNaN(parseMark((e.target as HTMLInputElement).value))) return;
    const next = document.querySelector<HTMLInputElement>(`[data-cell="${col}-${row + 1}"]`);
    if (next) next.focus(); else (e.target as HTMLInputElement).blur();
  }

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
    </div>

    {#if classGroups.length}
      <Segmented label={$t('group.filter')} bind:value={groupFilter}
        options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
    {/if}

    {#if !roster.length}
      <div class="card"><p class="empty">{$t('class.noStudents')}</p></div>
    {:else if !cols.length}
      <div class="card"><p class="empty">{$t('marks.empty')}</p></div>
    {:else}
      <div class="card tablecard">
        <div class="scroll">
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
              </tr>
            </thead>
            <tbody>
              {#each roster as s, r (s.id)}
                <tr>
                  <th class="namecol" scope="row"><button class="nm" onclick={() => go('student/' + s.id)}><span class="idx num">{r + 1}</span><bdi>{s.name}</bdi></button></th>
                  {#each cols as c, ci (c.id)}
                    {@const e = entry(c.id, s.id)}
                    {@const k = `${c.id}|${s.id}`}
                    <td>
                      <input class="cell num" class:bad={bad[k]} dir="ltr" data-cell="{ci}-{r}" inputmode="decimal" enterkeyhint="next" autocomplete="off"
                        placeholder={e?.absent ? $t('marks.abs') : '—'} aria-label={$t('marks.cellFor', { name: s.name, item: c.title })}
                        value={drafts[k] ?? shown(e)}
                        oninput={(ev) => { drafts[k] = ev.currentTarget.value; bad[k] = Number.isNaN(parseMark(ev.currentTarget.value)); }}
                        onchange={() => commit(c, s)} onblur={() => commit(c, s)} onkeydown={(ev) => nextField(ev, ci, r)} />
                    </td>
                  {/each}
                </tr>
              {/each}
            </tbody>
            <tfoot>
              <tr>
                <th class="namecol" scope="row">{$t('grades.avg')}</th>
                {#each cols as c (c.id)}<td class="avg num">{f2(stats.get(c.id)?.avg ?? null)}</td>{/each}
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p class="hint">{$t('marks.hint')}</p>
    {/if}
  </div>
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
  .nm bdi { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .idx { width: 20px; flex: none; color: var(--text-3); font-size: .78rem; text-align: center; }
  .cell { width: 64px; min-height: 44px; border-radius: 10px; border: 1.5px solid var(--line); background: var(--surface-2); text-align: center; font-weight: 800; font-size: 1rem; outline: none; color: var(--text); }
  .cell:focus { border-color: var(--accent-strong); background: var(--surface); }
  .cell.bad { border-color: var(--danger); color: var(--danger); }
  .cell::placeholder { color: var(--text-3); font-weight: 600; font-size: .8rem; }
  .avg { font-weight: 800; color: var(--text-2); font-size: .9rem; }
  .hint { color: var(--text-3); font-size: .8rem; text-align: center; margin-top: 10px; }
</style>
