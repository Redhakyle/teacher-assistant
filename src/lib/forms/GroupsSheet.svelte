<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import StudentChip from '../ui/StudentChip.svelte';
  import { t } from '../i18n';
  import { groups, students } from '../stores/data';
  import { addGroup, renameGroup, deleteGroup, updateStudent } from '../domain/school';
  import { closeSheet } from '../stores/sheets';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';

  let { classId }: { classId: string } = $props();
  let newName = $state('');
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let classStudents = $derived($students.filter((s) => s.classId === classId));

  async function add(e: Event) {
    e.preventDefault();
    if (!newName.trim()) return;
    await addGroup(classId, newName.trim());
    newName = '';
  }
  async function remove(id: string, name: string) {
    if (!(await askConfirm($t('group.deleteQ', { name }), $t('common.delete'), { text: $t('group.deleteText') }))) return;
    const undo = await deleteGroup(id);
    toast($t('group.deleted', { name }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={$t('group.manage')} onclose={closeSheet}>
  <div class="form">
    <p class="hint">{$t('group.hint')}</p>
    {#each classGroups as g (g.id)}
      <div class="grow flip-list">
        <input class="input" dir="auto" value={g.name} maxlength="20" aria-label={$t('group.name')}
          onchange={(e) => renameGroup(g.id, (e.target as HTMLInputElement).value.trim() || g.name)} />
        <span class="n num ltr-num">{classStudents.filter((s) => s.groupId === g.id).length}</span>
        <button class="icon-btn" aria-label={$t('common.delete')} onclick={() => remove(g.id, g.name)}><Icon name="close" size={20} /></button>
      </div>
    {/each}
    <form class="grow flip-list" onsubmit={add}>
      <input class="input" dir="auto" bind:value={newName} maxlength="20" placeholder={$t('group.newPh')} aria-label={$t('group.name')} />
      <button class="icon-btn" type="submit" aria-label={$t('group.add')}><Icon name="plus" size={20} /></button>
    </form>

    {#if classGroups.length}
      <h3>{$t('group.assign')}</h3>
      <ul class="assign flip-list">
        {#each classStudents as s (s.id)}
          <li>
            <StudentChip name={s.name} photo={s.photo} size={32} />
            <select class="input sm" value={s.groupId ?? ''} aria-label={$t('student.group')}
              onchange={(e) => updateStudent(s.id, { groupId: (e.target as HTMLSelectElement).value || undefined })}>
              <option value="">—</option>
              {#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
            </select>
          </li>
        {/each}
      </ul>
    {/if}
  </div>
</Sheet>

<style>
  .hint { color: var(--text-2); font-size: .9rem; }
  .grow { display: flex; align-items: center; gap: 10px; }
  .n { min-width: 28px; text-align: center; color: var(--text-2); font-weight: 700; }
  .assign { list-style: none; margin: 0; padding: 0; max-height: 45dvh; overflow: auto; }
  .assign li { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 6px 0; border-bottom: 1px solid var(--line); }
  .assign li > :global(.sc) { --chip-gap: 8px; }
  .sm { flex: none; width: auto; min-width: 90px; min-height: 44px; }
</style>
