<script lang="ts">
  import { t } from '../lib/i18n';
  import { back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { askConfirm } from '../lib/stores/confirm';
  import { lessonTemplates } from '../lib/stores/data';
  import { draft, updateDraft, run, start } from '../lib/stores/lessonTimer';
  import { cleanStages, isBlankPlan, newStage, sameStages, type TimerDraft, type TimerMode } from '../lib/domain/lessonTimer';
  import { createTemplate, updateTemplate, MAX_TEMPLATE_NAME } from '../lib/domain/lessonTemplates';
  import type { LessonTemplate } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import StageEditor from '../lib/timer/StageEditor.svelte';
  import TemplatesSheet from '../lib/timer/TemplatesSheet.svelte';
  import NameSheet from '../lib/timer/NameSheet.svelte';
  import RunView from '../lib/timer/RunView.svelte';

  // Lesson Timer (LESSON_TIMER.md). Three states: running, editing a template, or setting up today's lesson.
  let listOpen = $state(false);
  let naming = $state(false);
  let busy = $state(false);

  /** The template today's stages came from (undefined once it is deleted: the stages stay). */
  let linked = $derived($lessonTemplates?.find((x) => x.id === $draft.templateId));
  let changed = $derived(!!linked && !sameStages($draft.plan, cleanStages(linked.stages)));
  let edit = $derived($draft.edit);

  /** Replace today's stages. When that would lose typed work, the toast can bring it back. */
  function replacePlan(next: Partial<TimerDraft>, text: string) {
    const before = $draft;
    const loses = changed || (!linked && !isBlankPlan(before.plan));
    updateDraft(next);
    toast(text, loses ? { key: 'timer', actionLabel: $t('common.undo'), action: () => updateDraft({ plan: before.plan, templateId: before.templateId }) } : { key: 'timer' });
  }
  function open(x: LessonTemplate) {
    listOpen = false;
    replacePlan({ mode: 'plan', plan: cleanStages(x.stages), templateId: x.id }, $t('timer.opened', { name: x.name }));
  }
  const clear = () => replacePlan({ plan: [newStage([])], templateId: undefined }, $t('timer.cleared'));

  /** One save at a time (a double tap must not make two templates). */
  async function saving(fn: () => Promise<void>) {
    if (busy) return;
    busy = true;
    try { await fn(); toast($t('timer.tplSaved')); } catch (e) { console.error(e); toast($t('timer.saveFailed')); } finally { busy = false; }
  }
  const saveAs = (name: string) => saving(async () => { const x = await createTemplate(name, $draft.plan); updateDraft({ templateId: x.id }); naming = false; });
  const saveChanges = () => saving(async () => { if (linked) updateDraft({ templateId: await updateTemplate(linked.id, { name: linked.name, stages: $draft.plan }) }); });

  // ---------- template editor ----------
  const openEditor = (x?: LessonTemplate) => { listOpen = false; updateDraft({ edit: x ? { id: x.id, name: x.name, stages: cleanStages(x.stages) } : { name: '', stages: [newStage([])] } }); };
  const saveEdit = () => saving(async () => {
    const e = $draft.edit;
    if (!e) return;
    // Today's stages follow the edited template unless they were changed for today.
    const follow = !!e.id && e.id === $draft.templateId && !changed;
    const id = e.id ? await updateTemplate(e.id, e) : (await createTemplate(e.name, e.stages)).id;
    updateDraft({ edit: undefined, ...(follow ? { plan: e.stages, templateId: id } : {}) });
  });
  async function cancelEdit() {
    const e = $draft.edit;
    if (!e) return;
    const old = $lessonTemplates?.find((x) => x.id === e.id);
    const dirty = old ? e.name.trim() !== old.name || !sameStages(e.stages, cleanStages(old.stages)) : !!e.name.trim() || !isBlankPlan(e.stages);
    if (!dirty || (await askConfirm($t('timer.discardQ'), $t('timer.discard')))) updateDraft({ edit: undefined });
  }
</script>

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => (edit && !$run ? cancelEdit() : back('more'))} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{!$run && edit ? $t(edit.id ? 'timer.editTemplate' : 'timer.newTemplate') : $t('timer.title')}</h1>
  </div>

  {#if $run}
    <RunView run={$run} />
  {:else if edit}
    <label class="field card nm"><span>{$t('timer.tplName')}</span>
      <input class="input" dir="auto" maxlength={MAX_TEMPLATE_NAME} value={edit.name} placeholder={$t('timer.tplNameHint')} oninput={(e) => updateDraft({ edit: { ...edit, name: e.currentTarget.value } })} />
    </label>
    <StageEditor stages={edit.stages} onchange={(stages) => updateDraft({ edit: { ...edit, stages } })}>
      {#snippet action()}
        <div class="form-actions">
          <button class="btn ghost" onclick={cancelEdit}>{$t('common.cancel')}</button>
          <button class="btn" onclick={saveEdit} disabled={busy || !edit.name.trim()}>{$t('common.save')}</button>
        </div>
      {/snippet}
    </StageEditor>
  {:else}
    <div class="mode">
      <Segmented label={$t('timer.mode')} value={$draft.mode} onchange={(mode: TimerMode) => updateDraft({ mode })}
                 options={[{ value: 'one', label: $t('timer.modeOne') }, { value: 'plan', label: $t('timer.modePlan') }]} />
    </div>
    {#if $draft.mode === 'one'}
      <StageEditor single stages={$draft.one} onchange={(one) => updateDraft({ one })}>
        {#snippet action()}<button class="btn start" onclick={() => start('one', $draft.one)}><Icon name="play" size={20} />{$t('timer.start')}</button>{/snippet}
      </StageEditor>
    {:else}
      <div class="bar">
        <button class="chip-btn" onclick={() => (listOpen = true)}><Icon name="list" size={18} />{$t('timer.templatesN', { n: $lessonTemplates?.length ?? 0 })}</button>
        <button class="chip-btn" onclick={() => (naming = true)}><Icon name="plus" size={18} />{$t('timer.saveAs')}</button>
        {#if !isBlankPlan($draft.plan) || linked}<button class="chip-btn" onclick={clear}>{$t('timer.clear')}</button>{/if}
      </div>
      {#if linked}
        <div class="card from">
          <strong>{$t('timer.from', { name: linked.name })}</strong>
          {#if changed}<span>{$t('timer.today')}</span><button class="btn ghost" onclick={saveChanges} disabled={busy}>{$t('timer.saveChanges')}</button>{/if}
        </div>
      {/if}
      <StageEditor stages={$draft.plan} onchange={(plan) => updateDraft({ plan })}>
        {#snippet action()}<button class="btn start" onclick={() => start('plan', $draft.plan, linked?.name, linked?.id)}><Icon name="play" size={20} />{$t('timer.start')}</button>{/snippet}
      </StageEditor>
    {/if}
  {/if}
</div>

{#if listOpen}<TemplatesSheet onopen={open} onedit={openEditor} onnew={() => openEditor()} onclose={() => (listOpen = false)} />{/if}
{#if naming}<NameSheet title={$t('timer.saveAs')} onsave={saveAs} onclose={() => (naming = false)} />{/if}

<style>
  .mode { max-width: 420px; margin-bottom: 14px; }
  .bar { display: flex; flex-wrap: wrap; gap: 8px; margin-bottom: 14px; }
  .from { display: flex; flex-wrap: wrap; align-items: center; gap: 6px 14px; padding: 12px 18px; margin-bottom: 14px; }
  .from strong { overflow-wrap: anywhere; }
  .from span { color: var(--text-2); font-size: .9rem; }
  .from .btn { margin-inline-start: auto; }
  .nm { margin-bottom: 14px; }
  .start { min-height: var(--tap-lg); font-size: 1.1rem; }
</style>
