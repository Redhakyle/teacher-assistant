<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t, type Key } from '../i18n';
  import { db } from '../db/db';
  import { classes } from '../stores/data';
  import { settings } from '../stores/settings';
  import { addItem, updateItem, deleteItem, CAL_TYPES, CAL_TONE, CAL_ICON, type CalType } from '../domain/calendar';
  import { todayISO } from '../domain/assessment';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';
  import type { CalendarItem } from '../db/types';

  let { id, date: initialDate }: { id?: string; date?: string } = $props();
  let type = $state<CalType>('reminder');
  let title = $state('');
  // svelte-ignore state_referenced_locally
  let date = $state(initialDate ?? todayISO());
  let time = $state('');
  let classId = $state('');
  let day = $state(true);
  let week = $state(false);
  let source = $state<string | undefined>();

  $effect(() => {
    if (!id) return;
    db.calendarItems.get(id).then((i) => {
      if (!i) return;
      type = i.type; title = i.title; date = i.date; time = i.time ?? ''; classId = i.classId ?? '';
      day = i.notifyBefore.includes('day'); week = i.notifyBefore.includes('week'); source = i.sourceItemId;
    });
  });
  let valid = $derived(title.trim().length > 0 && /^\d{4}-\d\d-\d\d$/.test(date));

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data: Partial<CalendarItem> = {
      type, title: title.trim(), date, time: time || undefined, classId: classId || undefined,
      notifyBefore: [...(day ? ['day' as const] : []), ...(week ? ['week' as const] : [])]
    };
    if (id) await updateItem(id, data);
    else await addItem(data as Omit<CalendarItem, 'id' | 'createdAt' | 'updatedAt'>);
    closeSheet();
    if ((day || week) && !$settings.notifications.enabled)
      toast($t('cal.savedNoNotify'), { actionLabel: $t('cal.turnOn'), action: () => go('settings') });
  }
  async function remove() {
    if (!id) return;
    const undo = await deleteItem(id);
    closeSheet();
    toast($t('cal.deleted', { name: title }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('cal.edit') : $t('quick.addReminder')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    <div class="field"><span class="lbl">{$t('cal.type')}</span>
      <div class="types" role="radiogroup" aria-label={$t('cal.type')}>
        {#each CAL_TYPES as ty (ty)}
          <button type="button" role="radio" aria-checked={type === ty} class="ty" class:on={type === ty}
            style="--tile:var(--{CAL_TONE[ty]}); --ink:var(--{CAL_TONE[ty]}-ink)" onclick={() => (type = ty)}>
            <Icon name={CAL_ICON[ty]} size={18} />{$t(`cal.t.${ty}` as Key)}
          </button>
        {/each}
      </div>
    </div>
    <label class="field"><span>{$t('cal.titleL')}</span><input class="input" dir="auto" bind:value={title} maxlength="100" required /></label>
    <div class="two">
      <label class="field"><span>{$t('grades.date')}</span><input class="input" type="date" bind:value={date} required /></label>
      <label class="field"><span>{$t('cal.time')}</span><input class="input" type="time" bind:value={time} /></label>
    </div>
    <label class="field"><span>{$t('cal.class')}</span>
      <select class="input" bind:value={classId} dir="auto">
        <option value="">{$t('cal.noClass')}</option>
        {#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}
      </select>
    </label>
    <div class="field"><span class="lbl">{$t('cal.notify')}</span>
      <label class="toggle"><span>{$t('cal.dayBefore')}</span><input type="checkbox" bind:checked={day} /></label>
      <label class="toggle"><span>{$t('cal.weekBefore')}</span><input type="checkbox" bind:checked={week} /></label>
    </div>
    {#if source}<button type="button" class="link-btn" onclick={() => { closeSheet(); go('grade/' + source); }}>{$t('cal.openMarks')}</button>{/if}
    <div class="form-actions">
      {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
      <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
    </div>
  </form>
</Sheet>

<style>
  .types { display: flex; flex-wrap: wrap; gap: 6px; }
  .ty { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 14px; border-radius: 999px; border: 1.5px solid var(--line); background: var(--surface); font-weight: 650; font-size: .88rem; color: var(--text); }
  .ty :global(svg) { color: var(--ink); }
  .ty.on { background: var(--tile); border-color: var(--ink); }
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .two .input { min-width: 0; }
  .lbl { font-weight: 650; }
</style>
