<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n';
  import { listStudents, groups, classes } from '../stores/data';
  import { parseClassList, planReorder } from '../domain/studentOrder';
  import { addStudents, reorderFromPaste } from '../domain/school';
  import { softDelete } from '../db/repo';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';

  // Paste a class list. Students are saved in EXACTLY the pasted order (their list `order`), appended
  // after the students already in the class. Duplicates are kept (with a warning), never merged.
  let { classId }: { classId: string } = $props();
  let text = $state('');
  let groupId = $state('');
  let step = $state<'paste' | 'preview'>('paste');
  let mode = $state<'add' | 'reorder'>('add');

  let cls = $derived($classes.find((c) => c.id === classId));
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let existing = $derived($listStudents.filter((s) => s.classId === classId));
  let parsed = $derived(parseClassList(text, existing.map((s) => s.name)));
  let plan = $derived(mode === 'reorder' ? planReorder(existing, parsed.names) : null);
  let newSet = $derived(new Set(plan?.newIdx ?? []));
  // Add: warn about names already in the class or pasted twice. Update order: matching existing names is
  // the point, so only names repeated inside the paste are worth a warning.
  let dupes = $derived(mode === 'reorder' ? parsed.repeated : parsed.duplicates);

  async function save() {
    if (mode === 'reorder') {
      const r = await reorderFromPaste(classId, parsed.names, groupId || undefined);
      closeSheet();
      toast($t('import.reordered', { m: r.matched, n: r.added.length }), { actionLabel: $t('common.undo'), action: r.undo });
      return;
    }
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
      {#if existing.length}
        <Segmented label={$t('import.mode')} bind:value={mode}
          options={[{ value: 'add', label: $t('import.modeAdd') }, { value: 'reorder', label: $t('import.modeReorder') }]} />
        <p class="hint">{mode === 'add' ? $t('import.addHint', { n: existing.length }) : $t('import.reorderHint')}</p>
      {/if}
      {#if classGroups.length && (mode === 'add' || (plan && plan.newNames.length))}
        <label class="field"><span>{$t('import.toGroup')}</span>
          <select class="input" bind:value={groupId}>
            <option value="">{$t('group.none')}</option>
            {#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
          </select>
        </label>
      {/if}
      {#if parsed.numbersRemoved}<p class="note">{$t('import.numbersRemoved')}</p>{/if}
      {#if dupes.length}
        <p class="warn">{$t('import.dupWarn')} <bdi>{dupes.join(' · ')}</bdi></p>
      {/if}
      {#if plan}
        <p class="note">{$t('import.reorderSummary', { m: plan.matched, n: plan.newNames.length, k: plan.missing })}</p>
      {/if}
      <ol class="preview flip-list">
        {#each parsed.names as n, i (i)}
          <li><span class="i num ltr-num">{i + 1}</span><span class="nm flip-text" dir="auto">{n}</span>
            {#if newSet.has(i)}<span class="tag">{$t('import.new')}</span>{/if}
          </li>
        {/each}
      </ol>
      <div class="form-actions">
        <button class="btn ghost" onclick={() => (step = 'paste')}>{$t('common.back')}</button>
        <button class="btn" onclick={save}>{mode === 'reorder' ? $t('import.reorderSave') : $t('import.save', { n: parsed.names.length })}</button>
      </div>
    </div>
  {/if}
</Sheet>

<style>
  .hint, .count { color: var(--text-2); font-size: .9rem; }
  .count { font-weight: 650; color: var(--accent-strong); }
  .note { color: var(--text-2); font-size: .85rem; background: var(--surface-2); border-radius: var(--r-sm); padding: 8px 12px; }
  .warn { color: var(--warning); font-size: .85rem; font-weight: 600; }
  .preview { list-style: none; margin: 0; padding: 8px 12px; background: var(--surface-2); border-radius: var(--r-md); max-height: 40dvh; overflow: auto; }
  .preview li { display: flex; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--line); align-items: center; }
  .preview li:last-child { border: 0; }
  .i { width: 28px; flex: none; color: var(--text-3); font-size: .85rem; text-align: center; }
  .nm { flex: 1; min-width: 0; overflow-wrap: break-word; }
  .tag { flex: none; font-size: .72rem; font-weight: 700; padding: 2px 8px; border-radius: 999px; background: var(--accent-soft); color: var(--accent-strong); }
</style>
