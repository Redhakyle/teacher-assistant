<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { classes, groups, students } from '../lib/stores/data';
  import { openSheet } from '../lib/stores/sheets';
  import { back, go } from '../lib/stores/router';
  import { normName } from '../lib/domain/names';
  import { levelName, levelTone } from '../lib/domain/labels';
  import Icon from '../lib/ui/Icon.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { display, updateDisplay } from '../lib/stores/display';
  import { moveStudent } from '../lib/domain/school';
  import type { StudentSort } from '../lib/domain/studentOrder';
  import Segmented from '../lib/ui/Segmented.svelte';
  import VirtualList from '../lib/ui/VirtualList.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import { CATEGORIES, type Student } from '../lib/db/types';
  import { CAT_TONE, CAT_ICON } from '../lib/domain/categories';

  let { id }: { id: string } = $props();
  let cls = $derived($classes.find((c) => c.id === id));
  let classGroups = $derived($groups.filter((g) => g.classId === id));
  let groupFilter = $state('all');
  let q = $state('');
  let groupName = $derived(new Map(classGroups.map((g) => [g.id, g.name])));

  let list = $derived.by(() => {
    const nq = normName(q);
    return $students.filter((s) =>
      s.classId === id &&
      (groupFilter === 'all' || s.groupId === groupFilter) &&
      (!nq || normName(s.name).includes(nq)));
  });
  let total = $derived($students.filter((s) => s.classId === id).length);
  // Reorder mode: whole class in list order (filters ignored), up/down buttons rewrite `order` by swapping neighbours.
  let reordering = $state(false);
  let canReorder = $derived($display.studentSort === 'list' && total > 1);
  let reorderList = $derived(canReorder && reordering ? $students.filter((s) => s.classId === id) : null);
  const sortOptions: StudentSort[] = ['list', 'az', 'za'];
</script>

{#if cls}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back('classes')} aria-label={$t('common.back')}><Icon name="back" /></button>
      <SemesterChip />
      <button class="icon-btn" onclick={() => openSheet({ kind: 'class', id })} aria-label={$t('class.edit')}><Icon name="settings" size={22} /></button>
    </div>

    <section class="head" style="--tile:var(--{levelTone(cls.level)}); --ink:var(--{levelTone(cls.level)}-ink)">
      <span class="badge"><Icon name="classes" size={26} /></span>
      <div class="info">
        <h1 dir="auto">{cls.name}</h1>
        <p>{levelName(cls.level, $t)}{cls.stream ? ' · ' : ''}<bdi>{cls.stream}</bdi> · {$t('class.hoursShort', { n: cls.weeklyHours })}</p>
      </div>
      <div class="big num">{total}<small>{$t('class.studentsShort')}</small></div>
    </section>

    <div class="assess-tiles">
      {#each CATEGORIES as c (c)}
        <button class="at" style="--tile:var(--{CAT_TONE[c]}); --ink:var(--{CAT_TONE[c]}-ink)" onclick={() => go(`assess/${id}?cat=${c}${groupFilter !== 'all' ? '&group=' + groupFilter : ''}`)}>
          <span class="ab"><Icon name={CAT_ICON[c]} size={18} /></span><span>{$t(`cat.${c}` as Key)}</span>
        </button>
      {/each}
    </div>

    <div class="actions">
      <button class="chip-btn" onclick={() => go('grades/' + id)}><Icon name="tests" size={18} />{$t('grades.title2')}</button>
      <button class="chip-btn" onclick={() => go('marks/' + id)}><Icon name="list" size={18} />{$t('marks.title')}</button>
      <button class="chip-btn" onclick={() => go('seating?class=' + id)}><Icon name="seating" size={18} />{$t('more.seating')}</button>
      <button class="chip-btn" onclick={() => go('dashboard?class=' + id)}><Icon name="dashboard" size={18} />{$t('nav.dashboard')}</button>
      <button class="chip-btn" onclick={() => openSheet({ kind: 'student', classId: id })}><Icon name="plus" size={18} />{$t('student.add')}</button>
      <button class="chip-btn" onclick={() => openSheet({ kind: 'import', classId: id })}><Icon name="assignments" size={18} />{$t('import.title')}</button>
      <button class="chip-btn" onclick={() => openSheet({ kind: 'groups', classId: id })}><Icon name="users" size={18} />{$t('group.manage')}</button>
    </div>

    {#if classGroups.length}
      <Segmented label={$t('group.filter')} bind:value={groupFilter}
        options={[{ value: 'all', label: $t('group.all') }, ...classGroups.map((g) => ({ value: g.id, label: g.name }))]} />
    {/if}

    <label class="search">
      <Icon name="search" size={20} />
      <input type="search" dir="auto" bind:value={q} placeholder={$t('class.searchPh')} aria-label={$t('class.searchPh')} />
    </label>

    {#if total}
      <div class="sortrow">
        <label class="sortsel"><span>{$t('sort.label')}</span>
          <select class="input" value={$display.studentSort} onchange={(e) => { updateDisplay({ studentSort: e.currentTarget.value as StudentSort }); }}>
            {#each sortOptions as o (o)}<option value={o}>{$t(`sort.${o}` as Key)}</option>{/each}
          </select>
        </label>
        {#if canReorder}
          <button class="chip-btn" class:on={reordering} aria-pressed={reordering} onclick={() => (reordering = !reordering)}>
            <Icon name={reordering ? 'check' : 'list'} size={18} />{reordering ? $t('sort.reorderDone') : $t('sort.reorder')}
          </button>
        {/if}
      </div>
    {/if}

    {#if reorderList}
      <p class="rhint">{$t('sort.reorderHint')}</p>
      <div class="card listcard">
        <VirtualList items={reorderList} rowHeight={$display.showAvatars ? 68 : 56} key={(s: Student) => s.id} label={$t('class.studentList')}>
          {#snippet row(s: Student, i: number)}
            <div class="srow">
              <span class="idx num ltr-num">{i + 1}</span>
              <StudentChip name={s.name} photo={s.photo} size={42} />
              <button class="icon-btn mv" disabled={i === 0} onclick={() => moveStudent(s.id, -1)} aria-label={$t('sort.moveUp', { name: s.name })}><Icon name="up" size={20} /></button>
              <button class="icon-btn mv" disabled={i === reorderList.length - 1} onclick={() => moveStudent(s.id, 1)} aria-label={$t('sort.moveDown', { name: s.name })}><Icon name="down" size={20} /></button>
            </div>
          {/snippet}
        </VirtualList>
      </div>
    {:else if !total}
      <div class="card emptybox">
        <p class="empty">{$t('class.noStudents')}</p>
        <button class="btn" onclick={() => openSheet({ kind: 'import', classId: id })}>{$t('import.title')}</button>
      </div>
    {:else if !list.length}
      <p class="empty">{$t('search.none')}</p>
    {:else}
      <div class="card listcard">
        <VirtualList items={list} rowHeight={$display.showAvatars ? 68 : 56} key={(s: Student) => s.id} label={$t('class.studentList')}>
          {#snippet row(s: Student, i: number)}
            <button class="srow" onclick={() => go('student/' + s.id)}>
              <span class="idx num ltr-num">{i + 1}</span>
              <StudentChip name={s.name} photo={s.photo} size={42}>
                {#snippet after()}
                  {#if s.groupId && groupName.get(s.groupId)}<span class="g flip-text">{groupName.get(s.groupId)}</span>{/if}
                  {#if s.notes}<span class="dot" title={$t('student.notes')}></span>{/if}
                  {#if !s.active}<span class="g off flip-text">{$t('student.inactive')}</span>{/if}
                {/snippet}
              </StudentChip>
              <span class="chev"><Icon name="chevron" size={18} /></span>
            </button>
          {/snippet}
        </VirtualList>
      </div>
    {/if}
  </div>
{:else}
  <div class="page"><p class="empty">{$t('class.notFound')}</p></div>
{/if}

<style>
  .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0 16px; }
  .head { display: flex; align-items: center; gap: 14px; background: var(--tile); border-radius: var(--r-lg); padding: 18px; }
  .badge { width: 52px; height: 52px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; flex: none; }
  .info { flex: 1; min-width: 0; }
  .info h1 { font-size: 1.4rem; overflow-wrap: anywhere; }
  .info p { color: var(--text-2); font-size: .88rem; }
  .big { font-size: 2rem; font-weight: 800; display: flex; flex-direction: column; align-items: center; line-height: 1; }
  .big small { font-size: .7rem; font-weight: 650; color: var(--text-2); margin-top: 4px; }
  .assess-tiles { display: grid; grid-auto-flow: column; grid-auto-columns: minmax(96px, 1fr); gap: 8px; margin-top: 12px; overflow-x: auto; scrollbar-width: none; padding-bottom: 2px; }
  .at { border: 0; border-radius: 16px; background: var(--tile); min-height: 72px; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 6px; font-size: .78rem; font-weight: 700; padding: 6px 4px; color: var(--text); }
  .at span:last-child { max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .ab { width: 34px; height: 34px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; }
  .actions { display: flex; gap: 8px; overflow-x: auto; padding: 14px 2px; scrollbar-width: none; }
  .search { display: flex; align-items: center; gap: 10px; background: var(--surface); border-radius: 16px; padding: 0 14px; margin: 12px 0; box-shadow: var(--shadow-1); color: var(--text-3); }
  .search input { flex: 1; border: 0; outline: 0; background: none; min-height: 50px; }
  .listcard { padding: 4px 6px; }
  .emptybox { display: flex; flex-direction: column; align-items: center; gap: 6px; }
  .srow { width: 100%; height: 100%; border: 0; background: none; display: flex; align-items: center; gap: 12px; padding: 0 8px; text-align: start; border-bottom: 1px solid var(--line); }
  .srow:active { background: var(--surface-2); }
  .idx { width: 22px; color: var(--text-3); font-size: .8rem; text-align: center; }
  .srow { --chip-name-weight: 600; --chip-name-size: .92rem; }
  .g { font-size: .72rem; font-weight: 700; padding: 3px 8px; border-radius: 999px; background: var(--surface-2); color: var(--text-2); flex: none; }
  .g.off { color: var(--danger); }
  .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--warning); flex: none; }
  .chev { color: var(--text-3); }
  .sortrow { display: flex; align-items: center; gap: 10px; margin: 0 0 12px; flex-wrap: wrap; }
  .sortsel { display: flex; align-items: center; gap: 8px; flex: 1; min-width: 0; color: var(--text-2); font-size: .85rem; font-weight: 650; }
  .sortsel select { flex: 1; min-width: 0; max-width: 220px; min-height: 44px; padding-block: 0; }
  .chip-btn.on { background: var(--accent-soft); color: var(--accent-strong); }
  .rhint { color: var(--text-2); font-size: .85rem; margin: 0 0 8px; }
  .mv { flex: none; width: 44px; height: 44px; }
  .mv:disabled { opacity: .3; }
</style>
