<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import { t } from '../i18n';
  import { students, groups, classes } from '../stores/data';
  import { parseNames } from '../domain/names';
  import { addStudents } from '../domain/school';
  import { softDelete } from '../db/repo';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';

  let { classId }: { classId: string } = $props();
  let text = $state('');
  let groupId = $state('');
  let step = $state<'paste' | 'preview'>('paste');

  let cls = $derived($classes.find((c) => c.id === classId));
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let existing = $derived($students.filter((s) => s.classId === classId).map((s) => s.name));
  let parsed = $derived(parseNames(text, existing));

  async function save() {
    const added = await addStudents(classId, parsed.names, groupId || undefined);
    closeSheet();
    toast($t('import.done', { n: added.length }), {
      actionLabel: $t('common.undo'),
      action: () => softDelete('students', added.map((s) => s.id))
    });
  }
</script>

<Sheet open={true} title={$t('import.title')} onclose={closeSheet}>
  {#if step === 'paste'}
    <div class="form">
      <p class="hint">{$t('import.hint', { cls: cls?.name ?? '' })}</p>
      <textarea class="input" dir="auto" bind:value={text} placeholder={$t('import.ph')} aria-label={$t('import.title')} rows="10"></textarea>
      <p class="count num">{$t('import.found', { n: parsed.names.length })}{parsed.duplicates.length ? ' · ' + $t('import.dupes', { n: parsed.duplicates.length }) : ''}</p>
      <div class="form-actions">
        <button class="btn" disabled={!parsed.names.length} onclick={() => (step = 'preview')}>{$t('import.preview')}</button>
      </div>
    </div>
  {:else}
    <div class="form">
      {#if classGroups.length}
        <label class="field"><span>{$t('import.toGroup')}</span>
          <select class="input" bind:value={groupId}>
            <option value="">{$t('group.none')}</option>
            {#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
          </select>
        </label>
      {/if}
      <ul class="preview flip-list">
        {#each parsed.names as n, i (i)}<li><span class="i num ltr-num">{i + 1}</span><span dir="auto">{n}</span></li>{/each}
      </ul>
      {#if parsed.duplicates.length}
        <details><summary>{$t('import.dupes', { n: parsed.duplicates.length })}</summary>
          <ul class="dupes">{#each parsed.duplicates as d, i (i)}<li dir="auto">{d}</li>{/each}</ul>
        </details>
      {/if}
      <div class="form-actions">
        <button class="btn ghost" onclick={() => (step = 'paste')}>{$t('common.back')}</button>
        <button class="btn" onclick={save}>{$t('import.save', { n: parsed.names.length })}</button>
      </div>
    </div>
  {/if}
</Sheet>

<style>
  .hint, .count { color: var(--text-2); font-size: .9rem; }
  .count { font-weight: 650; color: var(--accent-strong); }
  .preview { list-style: none; margin: 0; padding: 8px 12px; background: var(--surface-2); border-radius: var(--r-md); max-height: 40dvh; overflow: auto; }
  .preview li { display: flex; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--line); }
  .preview li:last-child { border: 0; }
  .i { width: 24px; flex: none; color: var(--text-3); font-size: .85rem; text-align: center; }
  details { color: var(--text-2); font-size: .9rem; }
  summary { min-height: 40px; display: flex; align-items: center; cursor: pointer; }
  .dupes { margin: 0; }
</style>
