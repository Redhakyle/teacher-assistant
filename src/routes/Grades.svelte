<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, students, currentSemester, live } from '../lib/stores/data';
  import { route, go, back } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { markStats, GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  import type { GradedItem, GradeEntry } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';

  let { classId }: { classId: string } = $props();
  const q = $route.query.get('type');
  let tab = $state<'all' | GradeType>((GRADE_TYPES as string[]).includes(q ?? '') ? (q as GradeType) : 'all');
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
</script>

{#if cls}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back('class/' + classId)} aria-label={$t('common.back')}><Icon name="back" /></button>
      <SemesterChip />
    </div>
    <div class="page-title"><h1>{$t('grades.title2')} · <bdi>{cls.name}</bdi></h1></div>
    <p class="note">{$t('grades.separate')}</p>

    <Segmented label={$t('grades.type')} bind:value={tab}
      options={[{ value: 'all', label: $t('group.all') }, { value: 'test', label: $t('grades.tests') }, { value: 'exam', label: $t('grades.exams') }, { value: 'project', label: $t('grades.projects') }]} />

    <button class="btn add" onclick={() => openSheet({ kind: 'gradeItem', classId, type: tab === 'all' ? 'test' : tab })}>
      <Icon name="plus" size={20} />{$t('grades.new')}
    </button>
    <button class="btn ghost tbl" onclick={() => go('marks/' + classId)}><Icon name="list" size={20} />{$t('marks.open')}</button>

    {#if !list.length}
      <div class="card"><p class="empty">{$t('grades.none')}</p></div>
    {:else}
      <div class="items">
        {#each list as r (r.item.id)}
          {@const st = markStats(r.entries)}
          <button class="item card" style="--tile:var(--{tone[r.item.type]}); --ink:var(--{tone[r.item.type]}-ink)" onclick={() => go('grade/' + r.item.id)}>
            <span class="b"><Icon name={icon[r.item.type]} size={20} /></span>
            <span class="body">
              <span class="tt"><bdi>{r.item.title}</bdi></span>
              <span class="meta">{$t(`grades.${r.item.type}` as Key)} · {$fmt.date(r.item.date + 'T12:00', { day: 'numeric', month: 'short' })} · {$t('grades.recorded', { n: st.recorded + st.absent, total: classSize })}</span>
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
</style>
