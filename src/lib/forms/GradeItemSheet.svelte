<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n';
  import { db } from '../db/db';
  import { currentSemester } from '../stores/data';
  import { createItem, updateItem, deleteItem, type GradeType } from '../domain/grades';
  import { todayISO } from '../domain/assessment';
  import { closeSheet } from '../stores/sheets';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';

  let { classId, id, type: initialType }: { classId: string; id?: string; type?: GradeType } = $props();
  // svelte-ignore state_referenced_locally
  let type = $state<GradeType>(initialType ?? 'test');
  let title = $state('');
  let date = $state(todayISO());
  let toCalendar = $state(true);
  let touchedTitle = false;

  $effect(() => {
    if (!id) return;
    db.gradedItems.get(id).then((i) => { if (i) { type = i.type; title = i.title; date = i.date; touchedTitle = true; } });
  });
  // Suggest "Test 1", "Exam", "Project: ..." until the teacher types their own title.
  $effect(() => {
    if (id || touchedTitle) return;
    const sem = $currentSemester?.id;
    db.gradedItems.where('[classId+semesterId]').equals([classId, sem ?? '']).toArray().then((items) => {
      if (touchedTitle) return;
      const n = items.filter((i) => !i.deleted && i.type === type).length + 1;
      title = type === 'test' ? $t('grades.defTest', { n }) : type === 'exam' ? $t('grades.defExam') : $t('grades.defProject');
    });
  });

  let valid = $derived(title.trim().length > 0 && /^\d{4}-\d\d-\d\d$/.test(date) && !!$currentSemester);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    if (id) await updateItem(id, { type, title: title.trim(), date });
    else {
      const item = await createItem({ classId, semesterId: $currentSemester!.id, type, title: title.trim(), date }, toCalendar);
      go('grade/' + item.id);
    }
    closeSheet();
  }
  async function remove() {
    if (!id) return;
    if (!(await askConfirm($t('grades.deleteQ', { name: title }), $t('common.delete'), { text: $t('grades.deleteText') }))) return;
    const undo = await deleteItem(id);
    closeSheet();
    go('grades/' + classId);
    toast($t('grades.deleted', { name: title }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('grades.edit') : $t('grades.new')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    <div class="field"><span class="lbl">{$t('grades.type')}</span>
      <Segmented label={$t('grades.type')} bind:value={type}
        options={[{ value: 'test', label: $t('grades.test') }, { value: 'exam', label: $t('grades.exam') }, { value: 'project', label: $t('grades.project') }]} />
    </div>
    <label class="field"><span>{$t('grades.title')}</span>
      <input class="input" dir="auto" bind:value={title} maxlength="80" oninput={() => (touchedTitle = true)} required />
    </label>
    <label class="field"><span>{$t('grades.date')}</span><input class="input" type="date" bind:value={date} required /></label>
    {#if !id}<label class="toggle"><span>{$t('grades.toCalendar')}</span><input type="checkbox" bind:checked={toCalendar} /></label>{/if}
    <div class="form-actions">
      {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
      <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
    </div>
  </form>
</Sheet>
