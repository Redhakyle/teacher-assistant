<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { db } from '../db/db';
  import { classes, groups } from '../stores/data';
  import { addStudents, updateStudent } from '../domain/school';
  import { confirmTrash } from '../stores/deleteFlow';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';
  import { resizePhoto } from '../util/image';
  import { MAX_NAME } from '../domain/names';

  let { id, classId: initialClass }: { id?: string; classId?: string } = $props();

  let name = $state('');
  // svelte-ignore state_referenced_locally
  let classId = $state(initialClass ?? ''); // initial value only; the sheet is re-created per open
  let groupId = $state('');
  let notes = $state('');
  let photo = $state<string | undefined>(undefined);
  let active = $state(true);

  $effect(() => { if (!classId && $classes.length) classId = $classes[0].id; });
  $effect(() => {
    if (!id) return;
    db.students.get(id).then((s) => {
      if (!s) return;
      name = s.name; classId = s.classId; groupId = s.groupId ?? ''; notes = s.notes; photo = s.photo; active = s.active;
    });
  });

  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let valid = $derived(name.trim().length > 0 && !!classId);

  async function pickPhoto(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    if (f) photo = await resizePhoto(f);
  }

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const g = classGroups.some((x) => x.id === groupId) ? groupId : undefined;
    if (id) await updateStudent(id, { name: name.trim(), classId, groupId: g, notes: notes.trim(), photo, active });
    else {
      const [s] = await addStudents(classId, [name.trim()], g);
      if (notes.trim() || photo) await updateStudent(s.id, { notes: notes.trim(), photo });
      toast($t('student.added', { name: name.trim() }));
    }
    closeSheet();
  }

  async function remove() {
    if (!id) return;
    // Same flow as every delete: counts, backup, Cancel focused; goes to Recently deleted with Undo.
    const item = await confirmTrash({ kind: 'students', classId, studentIds: [id] }, {
      title: $t('student.deleteQ', { name }), ok: $t('common.delete'), done: () => $t('student.deleted', { name })
    });
    if (!item) return;
    closeSheet();
    go('class/' + classId);
  }
</script>

<Sheet open={true} title={id ? $t('student.edit') : $t('student.add')} onclose={closeSheet}>
  {#if !$classes.length}
    <p class="empty">{$t('student.needClass')}</p>
  {:else}
    <form class="form" onsubmit={submit}>
      <div class="photo">
        <Avatar name={name || '?'} {photo} size={72} />
        <label class="chip-btn"><Icon name="user" size={18} />{photo ? $t('student.changePhoto') : $t('student.addPhoto')}
          <input class="sr-only" type="file" accept="image/*" onchange={pickPhoto} />
        </label>
        {#if photo}<button type="button" class="chip-btn" onclick={() => (photo = undefined)}>{$t('student.removePhoto')}</button>{/if}
      </div>
      <label class="field"><span>{$t('student.name')}</span>
        <input class="input" dir="auto" bind:value={name} maxlength={MAX_NAME} required />
      </label>
      <label class="field"><span>{$t('student.class')}</span>
        <select class="input" bind:value={classId} dir="auto">
          {#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
        </select>
      </label>
      {#if classGroups.length}
        <label class="field"><span>{$t('student.group')}</span>
          <select class="input" bind:value={groupId} dir="auto">
            <option value="">{$t('group.none')}</option>
            {#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}
          </select>
        </label>
      {/if}
      <label class="field"><span>{$t('student.notes')}</span>
        <textarea class="input" dir="auto" bind:value={notes} maxlength="500" rows="3" style="min-height:90px" placeholder={$t('student.notesPh')}></textarea>
      </label>
      {#if id}<label class="toggle"><span>{$t('student.active')}</span><input type="checkbox" bind:checked={active} /></label>{/if}
      <div class="form-actions">
        {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  .photo { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .photo label { cursor: pointer; }
</style>
