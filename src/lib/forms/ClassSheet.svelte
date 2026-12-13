<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n';
  import { db } from '../db/db';
  import { createClass, updateClass, deleteClass } from '../domain/school';
  import { closeSheet } from '../stores/sheets';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';
  import type { Level } from '../db/types';

  let { id }: { id?: string } = $props();

  let name = $state('');
  let level = $state<'1' | '2' | '3'>('1');
  let stream = $state('');
  let hours = $state(3);
  let split = $state(false);
  let gA = $state('A');
  let gB = $state('B');

  $effect(() => {
    if (!id) return;
    db.classes.get(id).then((c) => {
      if (!c) return;
      name = c.name; level = String(c.level) as '1' | '2' | '3'; stream = c.stream; hours = c.weeklyHours;
    });
  });

  let valid = $derived(name.trim().length > 0);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data = { name: name.trim(), level: Number(level) as Level, stream: stream.trim(), weeklyHours: Math.max(0, Number(hours) || 0) };
    if (id) await updateClass(id, data);
    else {
      const c = await createClass(data, split ? [gA.trim() || 'A', gB.trim() || 'B'] : []);
      go('class/' + c.id);
    }
    closeSheet();
  }

  async function remove() {
    if (!id) return;
    const ok = await askConfirm($t('class.deleteQ', { name }), $t('common.delete'), { text: $t('class.deleteText') });
    if (!ok) return;
    const undo = await deleteClass(id);
    closeSheet();
    go('classes');
    toast($t('class.deleted', { name }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('class.edit') : $t('class.add')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    <label class="field"><span>{$t('class.name')}</span>
      <input class="input" dir="auto" bind:value={name} maxlength="40" placeholder={$t('class.namePh')} required />
    </label>
    <div class="field"><span class="lbl">{$t('class.level')}</span>
      <Segmented label={$t('class.level')} bind:value={level}
        options={[{ value: '1', label: $t('level.1') }, { value: '2', label: $t('level.2') }, { value: '3', label: $t('level.3') }]} />
    </div>
    <label class="field"><span>{$t('class.stream')}</span>
      <input class="input" dir="auto" bind:value={stream} maxlength="40" placeholder={$t('class.streamPh')} />
    </label>
    <label class="field"><span>{$t('class.hours')}</span>
      <input class="input num" type="number" inputmode="numeric" min="0" max="30" bind:value={hours} />
    </label>
    {#if !id}
      <label class="toggle"><span>{$t('class.split')}</span><input type="checkbox" bind:checked={split} /></label>
      {#if split}
        <div class="two">
          <label class="field"><span>{$t('group.first')}</span><input class="input" dir="auto" bind:value={gA} maxlength="20" /></label>
          <label class="field"><span>{$t('group.second')}</span><input class="input" dir="auto" bind:value={gB} maxlength="20" /></label>
        </div>
      {/if}
    {/if}
    <div class="form-actions">
      {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
      <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
    </div>
  </form>
</Sheet>

<style>
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
</style>
