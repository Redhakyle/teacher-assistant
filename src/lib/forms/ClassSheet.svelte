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
  import ColorField from '../ui/ColorField.svelte';
  import { classes } from '../stores/data';
  import { privStudents } from '../stores/private';
  import { openSheet } from '../stores/sheets';
  import { nextPresetColor, isHex } from '../domain/schedule';
  import { toast } from '../stores/toast';

  let { id }: { id?: string } = $props();

  let name = $state('');
  let level = $state<'1' | '2' | '3'>('1');
  let stream = $state('');
  let hours = $state(3);
  let split = $state(false);
  let gA = $state('A');
  let gB = $state('B');
  let subject = $state('');
  let notes = $state('');
  let color = $state('');
  let colorTouched = false;
  // New class: first unused preset (same rule as the P1 migration) until the teacher picks one.
  $effect(() => {
    if (id || colorTouched) return;
    color = nextPresetColor([...$classes.map((c) => c.color), ...$privStudents.map((s) => s.color)]);
  });

  $effect(() => {
    if (!id) return;
    db.classes.get(id).then((c) => {
      if (!c) return;
      name = c.name; level = String(c.level) as '1' | '2' | '3'; stream = c.stream; hours = c.weeklyHours;
      subject = c.subject ?? ''; notes = c.notes ?? '';
      color = c.color && isHex(c.color) ? c.color.toUpperCase() : nextPresetColor([...$classes.map((x) => x.color), ...$privStudents.map((x) => x.color)]);
    });
  });

  let valid = $derived(name.trim().length > 0);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: name.trim(), level: Number(level) as Level, stream: stream.trim(), weeklyHours: Math.max(0, Number(hours) || 0),
      subject: subject.trim() || undefined, notes: notes.trim() || undefined, ...(isHex(color) ? { color } : {})
    };
    if (id) await updateClass(id, data);
    else {
      const c = await createClass(data, split ? [gA.trim() || 'A', gB.trim() || 'B'] : []);
      go('class/' + c.id);
    }
    closeSheet();
  }

  // Edit: a picked color is saved at once (synced like any change), without waiting for Save.
  async function saveColor(hex: string) {
    colorTouched = true;
    if (!id) return;
    await updateClass(id, { color: hex });
    toast($t('color.saved'));
  }
  // Group / VIP is chosen on creation only: VIP rows live in the Private section, so switch to its form.
  let type = $state<'group' | 'vip'>('group');
  $effect(() => { if (!id && type === 'vip') openSheet({ kind: 'privStudent', fromClass: true }); });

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
    // The dialog lists the class's timetable sessions too: they go with it (no orphan sessions).
    let item;
    try {
      item = await confirmTrash({ kind: 'class', classId: id }, {
        title: $t('del.classQ', { name: saved }), ok: $t('common.delete'), requireName: saved, done: () => $t('del.classMoved', { name: saved })
      });
    } catch (e) { console.error(e); toast($t('session.errSave')); return; }
    if (!item) return;
    closeSheet();
    go('classes');
  }
</script>

<Sheet open={true} title={id ? $t('class.edit') : $t('class.add')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    {#if !id}
      <div class="field"><span class="lbl">{$t('class.type')}</span>
        <Segmented label={$t('class.type')} bind:value={type} options={[{ value: 'group', label: $t('class.typeGroup') }, { value: 'vip', label: $t('class.typeVip') }]} />
      </div>
    {:else}
      <p class="locked"><Icon name="lock" size={16} />{$t('class.typeLocked', { type: $t('class.typeGroup') })}</p>
    {/if}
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
    <label class="field"><span>{$t('class.subject')}</span>
      <input class="input" dir="auto" bind:value={subject} maxlength="40" placeholder={$t('class.subjectPh')} />
    </label>
    <ColorField bind:color label={name} selfId={id} onpick={saveColor} />
    <label class="field"><span>{$t('class.notes')}</span>
      <textarea class="input" dir="auto" rows="2" bind:value={notes} maxlength="500"></textarea>
    </label>
    {#if id}
      <button type="button" class="studs" onclick={() => { closeSheet(); go('class/' + id); }}>
        <Icon name="users" size={18} /><span>{$t('class.studentList')}</span><b>{$t('class.nStudents', { n: count })}</b><Icon name="chevron" size={18} />
      </button>
    {/if}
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
  .lbl { font-weight: 650; }
  .locked { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-size: .85rem; margin: 0; }
  textarea.input { padding-block: 10px; min-height: 64px; }
  .studs { display: flex; align-items: center; gap: 10px; min-height: 48px; padding: 0 12px; border: 1.5px solid var(--line); border-radius: var(--r-md); background: var(--surface-2); text-align: start; font-weight: 650; }
  .studs span { flex: 1; }
  .studs b { color: var(--text-2); font-weight: 600; font-size: .88rem; }
  .two { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .zone { margin-top: 22px; padding: 14px; border: 1.5px solid color-mix(in srgb, var(--danger) 40%, transparent); border-radius: var(--r-md); display: flex; flex-direction: column; gap: 8px; }
  .zone h3 { display: flex; align-items: center; gap: 8px; color: var(--danger); font-size: 1rem; }
  .zone .btn { width: 100%; }
  .zone .hint { color: var(--text-2); font-size: .82rem; margin: 0 0 6px; }
  .solid-danger { background: var(--danger); color: var(--on-strong); }
  .linkbtn { align-self: center; border: 0; background: none; color: var(--accent-strong); font-weight: 650; min-height: 44px; padding: 0 12px; }
</style>
