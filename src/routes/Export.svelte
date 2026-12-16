<script lang="ts">
  import { t } from '../lib/i18n';
  import { settings } from '../lib/stores/settings';
  import { display } from '../lib/stores/display';
  import { back, go } from '../lib/stores/router';
  import { classes, groups, semesters, currentSemester, schoolYears } from '../lib/stores/data';
  import { toast } from '../lib/stores/toast';
  import Segmented from '../lib/ui/Segmented.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import type { Key } from '../lib/i18n';
  import { classReport, loadClassData } from '../lib/export/highSchool';
  import { runExport, type ExportFormat } from '../lib/export/run';
  import { dmy } from '../lib/export/report';
  import { todayISO } from '../lib/domain/assessment';

  // High School export only. Private lessons have their own export inside the Private section.
  let classId = $state('');
  let groupId = $state('');
  let semesterId = $state('');
  let format = $state<ExportFormat>('xlsx');
  let busy = $state(false);
  $effect(() => { if (!classId && $classes.length) classId = $classes[0].id; });
  $effect(() => { if (!semesterId && $currentSemester) semesterId = $currentSemester.id; });
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  $effect(() => { if (groupId && !classGroups.some((g) => g.id === groupId)) groupId = ''; });
  const semLabel = (s: { name: string; index: number; yearId: string }) => {
    const y = $schoolYears.find((x) => x.id === s.yearId)?.label ?? '';
    // A left-to-right mark before the year keeps "2026-2027" in order after Arabic text (a closed
    // <select> ignores isolates, but honours marks).
    return `${s.name || $t(`sem.default${s.index}` as Key)}${y ? ' · \u200E' + y : ''}`;
  };

  async function download() {
    busy = true;
    try {
      const data = await loadClassData(classId, semesterId, groupId || undefined, $display.studentSort, $settings.language);
      if (!data) throw new Error('missing');
      if (!data.students.length) { toast($t('exp.noStudents')); return; }
      const rep = classReport(data, { tr: $t, rtl: $settings.language === 'ar', settings: $settings, fmtDate: dmy, today: todayISO() });
      const name = await runExport(rep, format);
      toast($t('exp.done', { name: '\u200E' + name }));
    } catch (e) {
      console.error(e);
      toast($t('exp.failed'));
    } finally { busy = false; }
  }
</script>

<div class="page">
  <div class="page-title">
    <button class="bk" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('exp.title')}</h1>
  </div>

  {#if !$classes.length}
    <section class="card empty">
      <p>{$t('exp.noClasses')}</p>
      <button class="btn" onclick={() => go('classes')}>{$t('nav.classes')}</button>
    </section>
  {:else}
    <section class="card group">
      <h2>{$t('exp.hsTitle')}</h2>
      <p class="hint">{$t('exp.intro')}</p>
      <label class="field"><span>{$t('exp.class')}</span>
        <select class="input" bind:value={classId}>
          {#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
      {#if classGroups.length}
        <label class="field"><span>{$t('exp.group')}</span>
          <select class="input" bind:value={groupId}>
            <option value="">{$t('exp.wholeClass')}</option>
            {#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="field"><span>{$t('exp.semester')}</span>
        <select class="input" bind:value={semesterId}>
          {#each $semesters as s (s.id)}<option value={s.id}>{semLabel(s)}</option>{/each}
        </select>
      </label>
      <div class="field"><span class="lbl" id="fmt-l">{$t('exp.format')}</span>
        <Segmented label={$t('exp.format')} bind:value={format} options={[{ value: 'xlsx', label: $t('exp.excel') }, { value: 'pdf', label: $t('exp.pdf') }]} />
      </div>
      <button class="btn" onclick={download} disabled={busy || !classId || !semesterId} aria-busy={busy}>
        <Icon name="export" size={20} />{busy ? $t('exp.working') : $t('exp.download')}
      </button>
    </section>

    <section class="card group info">
      <p>{$t('exp.contents')}</p>
      <p>{$t('exp.langNote')}</p>
      <p class="priv"><Icon name="lock" size={16} /> {$t('exp.privateNote')}</p>
    </section>
  {/if}
</div>

<style>
  .bk { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: var(--surface); box-shadow: var(--shadow-1); display: grid; place-items: center; }
  .group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 14px; }
  .hint, .info p { color: var(--text-2); font-size: .88rem; }
  .btn { gap: 8px; }
  .priv { display: flex; gap: 6px; align-items: flex-start; }
  .priv :global(svg) { flex: none; margin-top: 3px; }
  .empty { display: flex; flex-direction: column; gap: 12px; align-items: flex-start; }
  select.input { appearance: auto; }
</style>
