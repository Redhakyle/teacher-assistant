<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import { t } from '../i18n';
  import { db } from '../db/db';
  import { createClass, updateClass } from '../domain/school';
  import { closeSheet } from '../stores/sheets';
  import { confirmTrash } from '../stores/deleteFlow';
  import { listStudents } from '../stores/data';
  import Icon from '../ui/Icon.svelte';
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

  // Danger zone (Phase 5). Both go to Recently deleted, after the shared confirmation with counts.
  let count = $derived(id ? $listStudents.filter((s) => s.classId === id).length : 0);
  async function removeAllStudents() {
    if (!id) return;
    const ids = $listStudents.filter((s) => s.classId === id).map((s) => s.id);
    const item = await confirmTrash({ kind: 'students', classId: id, studentIds: ids }, {
      title: $t('del.allQ', { name }), ok: $t('del.allBtn'), done: (n) => $t('del.moved', { n })
    });
    if (item) closeSheet();
  }
  async function remove() {
    if (!id) return;
    const saved = (await db.classes.get(id))?.name ?? name;
    const item = await confirmTrash({ kind: 'class', classId: id }, {
      title: $t('del.classQ', { name: saved }), ok: $t('common.delete'), requireName: saved, done: () => $t('del.classMoved', { name: saved })
    });
    if (!item) return;
    closeSheet();
    go('classes');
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
      <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
    </div>
  </form>
  {#if id}
    <section class="zone" aria-labelledby="dz">
      <h3 id="dz"><Icon name="trash" size={18} />{$t('del.zone')}</h3>
      <button type="button" class="btn danger-ghost" onclick={removeAllStudents} disabled={!count}>{$t('del.allBtn')}</button>
      <p class="hint">{$t('del.allHint')}</p>
      <button type="button" class="btn solid-danger" onclick={remove}><Icon name="trash" size={18} />{$t('del.classBtn')}</button>
      <p class="hint">{$t('del.classHint')}</p>
      <button type="button" class="linkbtn" onclick={() => { closeSheet(); go('trash'); }}>{$t('trash.title')}</button>
    </section>
  {/if}
</Sheet>

<style>
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .zone { margin-top: 22px; padding: 14px; border: 1.5px solid color-mix(in srgb, var(--danger) 40%, transparent); border-radius: var(--r-md); display: flex; flex-direction: column; gap: 8px; }
  .zone h3 { display: flex; align-items: center; gap: 8px; color: var(--danger); font-size: 1rem; }
  .zone .btn { width: 100%; }
  .zone .hint { color: var(--text-2); font-size: .82rem; margin: 0 0 6px; }
  .solid-danger { background: var(--danger); color: var(--on-strong); }
  .linkbtn { align-self: center; border: 0; background: none; color: var(--accent-strong); font-weight: 650; min-height: 44px; padding: 0 12px; }
</style>
