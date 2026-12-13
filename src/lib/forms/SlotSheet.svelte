<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import { t, fmt } from '../i18n';
  import { db } from '../db/db';
  import { classes, groups } from '../stores/data';
  import { settings } from '../stores/settings';
  import { addSlot, updateSlot, deleteSlot, validRange } from '../domain/timetable';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';

  let { id, day: initialDay }: { id?: string; day?: number } = $props();
  // svelte-ignore state_referenced_locally
  let day = $state(String(initialDay ?? $settings.weekDays[0] ?? 0));
  let classId = $state('');
  let groupId = $state('');
  let start = $state('08:00');
  let end = $state('09:00');
  let room = $state('');

  $effect(() => { if (!classId && $classes.length) classId = $classes[0].id; });
  $effect(() => {
    if (!id) return;
    db.timetableSlots.get(id).then((s) => {
      if (!s) return;
      day = String(s.day); classId = s.classId; groupId = s.groupId ?? ''; start = s.start; end = s.end; room = s.room ?? '';
    });
  });
  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let valid = $derived(!!classId && validRange(start, end));

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data = { classId, groupId: classGroups.some((g) => g.id === groupId) ? groupId : undefined, day: Number(day), start, end, room: room.trim() || undefined };
    if (id) await updateSlot(id, data); else await addSlot(data);
    closeSheet();
  }
  async function remove() {
    if (!id) return;
    const undo = await deleteSlot(id);
    closeSheet();
    toast($t('tt.deleted'), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('tt.edit') : $t('tt.add')} onclose={closeSheet}>
  {#if !$classes.length}
    <p class="empty">{$t('student.needClass')}</p>
  {:else}
    <form class="form" onsubmit={submit}>
      <label class="field"><span>{$t('tt.day')}</span>
        <select class="input" bind:value={day}>
          {#each [0, 1, 2, 3, 4, 5, 6] as d (d)}<option value={String(d)}>{$fmt.weekday(d)}</option>{/each}
        </select>
      </label>
      <label class="field"><span>{$t('student.class')}</span>
        <select class="input" bind:value={classId} dir="auto">{#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
      </label>
      {#if classGroups.length}
        <label class="field"><span>{$t('student.group')}</span>
          <select class="input" bind:value={groupId}><option value="">{$t('group.all')}</option>{#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select>
        </label>
      {/if}
      <div class="two">
        <label class="field"><span>{$t('tt.start')}</span><input class="input num" type="time" bind:value={start} required /></label>
        <label class="field"><span>{$t('tt.end')}</span><input class="input num" type="time" bind:value={end} required /></label>
      </div>
      {#if !validRange(start, end)}<p class="err">{$t('tt.badRange')}</p>{/if}
      <label class="field"><span>{$t('tt.room')}</span><input class="input" dir="auto" bind:value={room} maxlength="20" /></label>
      <div class="form-actions">
        {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .two .input { min-width: 0; }
  .err { color: var(--danger); font-size: .88rem; }
</style>
