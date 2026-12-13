<script lang="ts">
  import { t, type Key } from '../lib/i18n';
  import { classes, studentCounts } from '../lib/stores/data';
  import { route, go, back } from '../lib/stores/router';
  import { levelName, levelTone } from '../lib/domain/labels';
  import { CAT_TONE, CAT_ICON } from '../lib/domain/categories';
  import { CATEGORIES, type Category } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import { GRADE_TYPES, type GradeType } from '../lib/domain/grades';
  // Step 1 when started from a Quick Access tile: pick the class.
  // Used for #/assess?cat=... (continuous assessment) and #/grades?type=... (tests, exams, projects).
  let grades = $derived($route.path === 'grades');
  let gtype = $derived(((GRADE_TYPES as string[]).includes($route.query.get('type') ?? '') ? $route.query.get('type') : 'test') as GradeType);
  let cat = $derived(((CATEGORIES as string[]).includes($route.query.get('cat') ?? '') ? $route.query.get('cat') : 'participation') as Category);
  let target = (id: string) => (grades ? `grades/${id}?type=${gtype}` : `assess/${id}?cat=${cat}`);
</script>

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => back('classes')} aria-label={$t('common.back')}><Icon name="back" /></button>
    {#if grades}
      <span class="b" style="--ink:var(--pink-ink)"><Icon name={gtype === 'exam' ? 'exams' : 'tests'} size={20} /></span>
      <h1>{$t(`grades.${gtype}s` as Key)}</h1>
    {:else}
      <span class="b" style="--ink:var(--{CAT_TONE[cat]}-ink)"><Icon name={CAT_ICON[cat]} size={20} /></span>
      <h1>{$t(`cat.${cat}` as Key)}</h1>
    {/if}
  </div>
  <p class="hint">{$t('assess.pickClass')}</p>
  {#if $classes.length}
    <div class="card clist">
      {#each $classes as c (c.id)}
        <button class="crow" onclick={() => go(target(c.id))}>
          <span class="lb" style="--tile:var(--{levelTone(c.level)}); --ink:var(--{levelTone(c.level)}-ink)"><Icon name="classes" size={20} /></span>
          <span class="ct"><span class="cn"><bdi>{c.name}</bdi></span><span class="cs">{levelName(c.level, $t)}</span></span>
          <span class="cc num">{$t('class.nStudents', { n: $studentCounts.get(c.id) ?? 0 })}</span>
          <span class="chev"><Icon name="chevron" size={18} /></span>
        </button>
      {/each}
    </div>
  {:else}
    <p class="empty">{$t('home.noClasses')}</p>
  {/if}
</div>

<style>
  .b { width: 40px; height: 40px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; }
  .hint { color: var(--text-2); margin: 0 4px 12px; }
  .clist { padding: 4px 8px; }
  .crow { width: 100%; min-height: 64px; border: 0; background: none; display: flex; align-items: center; gap: 12px; text-align: start; padding: 8px 4px; border-bottom: 1px solid var(--line); }
  .crow:last-child { border: 0; }
  .lb { width: 42px; height: 42px; border-radius: 12px; background: var(--tile); color: var(--ink); display: grid; place-items: center; flex: none; }
  .ct { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .cn { font-weight: 700; }
  .cs { font-size: .82rem; color: var(--text-2); }
  .cc { font-size: .82rem; font-weight: 700; color: var(--accent-strong); background: var(--accent-soft); padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
  .chev { color: var(--text-3); }
</style>
