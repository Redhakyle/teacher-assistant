<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { toast } from '../stores/toast';
  import { lessonTemplates } from '../stores/data';
  import { deleteTemplate, duplicateTemplate, renameTemplate } from '../domain/lessonTemplates';
  import { cleanStages, totalMinutes } from '../domain/lessonTimer';
  import type { LessonTemplate } from '../db/types';
  import { minText } from './text';
  import NameSheet from './NameSheet.svelte';

  let { onopen, onedit, onnew, onclose }: { onopen: (t: LessonTemplate) => void; onedit: (t: LessonTemplate) => void; onnew: () => void; onclose: () => void } = $props();
  let renaming = $state.raw<LessonTemplate | null>(null);

  async function safe(fn: () => Promise<void>) { try { await fn(); } catch (e) { console.error(e); toast($t('timer.saveFailed')); } }
  const duplicate = (x: LessonTemplate) => safe(async () => { await duplicateTemplate(x.id, $t('timer.copySuffix')); toast($t('timer.tplCopied')); });
  const remove = (x: LessonTemplate) => safe(async () => { const undo = await deleteTemplate(x.id); toast($t('timer.tplDeleted'), { actionLabel: $t('common.undo'), action: undo }); });
  const rename = (name: string) => safe(async () => { const x = renaming; if (x) await renameTemplate(x.id, name); renaming = null; });
</script>

<!-- One sheet at a time: Esc or a tap outside the rename box must not close the list too. -->
{#if renaming}<NameSheet title={$t('timer.rename')} initial={renaming.name} onsave={rename} onclose={() => (renaming = null)} />{:else}
<Sheet open={true} title={$t('timer.templates')} {onclose}>
  {#if $lessonTemplates && !$lessonTemplates.length}<p class="empty">{$t('timer.noTemplates')}</p>{/if}
  <ul>
    {#each $lessonTemplates ?? [] as x (x.id)}
      {@const stages = cleanStages(x.stages)}
      <li>
        <button class="open" onclick={() => onopen(x)} aria-label={$t('timer.open', { name: x.name })}>
          <strong dir="auto">{x.name}</strong>
          <span class="meta">{$t('timer.stageCount', { n: stages.length })} · {$minText(totalMinutes(stages))}</span>
          <span class="bar" aria-hidden="true">{#each stages as s (s.id)}<i style="flex:{s.minutes}; background:{s.color}"></i>{/each}</span>
        </button>
        <div class="acts">
          <button onclick={() => onedit(x)}><Icon name="tests" size={17} />{$t('timer.edit')}</button>
          <button onclick={() => (renaming = x)}>{$t('timer.rename')}</button>
          <button onclick={() => duplicate(x)}><Icon name="copy" size={17} />{$t('timer.duplicate')}</button>
          <button class="del" onclick={() => remove(x)}>{$t('common.delete')}</button>
        </div>
      </li>
    {/each}
  </ul>
  <button class="btn ghost new" onclick={onnew}><Icon name="plus" size={18} />{$t('timer.newTemplate')}</button>
</Sheet>
{/if}

<style>
  ul { list-style: none; margin: 0; padding: 0; display: flex; flex-direction: column; gap: 10px; }
  li { background: var(--surface-2); border-radius: var(--r-md); }
  .open { width: 100%; border: 0; background: none; text-align: start; padding: 12px 14px 4px; display: flex; flex-direction: column; gap: 4px; border-radius: var(--r-md); }
  .open strong { overflow-wrap: anywhere; }
  .meta { color: var(--text-2); font-size: .86rem; }
  .bar { display: flex; gap: 2px; height: 8px; width: 100%; margin-top: 4px; border-radius: 9px; overflow: hidden; }
  .bar i { min-width: 2px; }
  .acts { display: flex; flex-wrap: wrap; padding: 0 6px 4px; }
  .acts button { min-height: 44px; padding: 0 10px; border: 0; background: none; border-radius: 12px; font-weight: 650; font-size: .88rem; color: var(--accent-strong); display: inline-flex; align-items: center; gap: 5px; }
  .acts .del { color: var(--danger); margin-inline-start: auto; }
  .new { width: 100%; margin-top: 14px; }
</style>
