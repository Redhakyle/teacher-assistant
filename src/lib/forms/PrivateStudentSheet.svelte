<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t, fmt } from '../i18n';
  import { db } from '../db/db';
  import { settings } from '../stores/settings';
  import { privSessions, privPayments } from '../stores/private';
  import { addStudent, updateStudent, deleteStudent } from '../domain/private';
  import { closeSheet } from '../stores/sheets';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';
  import type { PrivateStudent } from '../db/types';

  let { id }: { id?: string } = $props();
  let name = $state('');
  let kind = $state<PrivateStudent['kind']>('individual');
  let rate = $state('');
  let usePkg = $state(false);
  let pkgHours = $state('');
  let pkgPrice = $state('');
  let notes = $state('');
  let active = $state(true);
  let schedule = $state<{ day: number; time: string }[]>([]);

  $effect(() => {
    if (!id) return;
    db.privateStudents.get(id).then((s) => {
      if (!s) return;
      name = s.name; kind = s.kind; rate = String(s.hourlyRate); notes = s.notes; active = s.active;
      usePkg = !!s.package; pkgHours = s.package ? String(s.package.hours) : ''; pkgPrice = s.package ? String(s.package.price) : '';
      schedule = s.schedule ? s.schedule.map((x) => ({ ...x })) : [];
    });
  });
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/\s/g, '').replace(',', '.')));
  let valid = $derived(name.trim().length > 0 && num(rate) >= 0 && (!usePkg || (num(pkgHours) > 0 && num(pkgPrice) >= 0)));
  let pkgRate = $derived(usePkg && num(pkgHours) > 0 && num(pkgPrice) >= 0 ? num(pkgPrice) / num(pkgHours) : null);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: name.trim(), kind, hourlyRate: num(rate), notes: notes.trim(), active,
      package: usePkg ? { hours: num(pkgHours), price: num(pkgPrice) } : undefined,
      schedule: schedule.filter((x) => /^\d\d:\d\d$/.test(x.time)).map((x) => ({ day: Number(x.day), time: x.time }))
    };
    if (id) await updateStudent(id, data);
    else { const s = await addStudent(data); go('vip/' + s.id); }
    closeSheet();
  }
  async function remove() {
    if (!id) return;
    if (!(await askConfirm($t('vip.deleteQ', { name }), $t('common.delete'), { text: $t('vip.deleteText') }))) return;
    const undo = await deleteStudent(id, $privSessions.filter((s) => s.studentId === id).map((s) => s.id), $privPayments.filter((p) => p.studentId === id).map((p) => p.id));
    closeSheet();
    go('private');
    toast($t('vip.deleted', { name }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('vip.editStudent') : $t('vip.addStudent')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    <label class="field"><span>{$t('vip.name')}</span><input class="input" dir="auto" bind:value={name} maxlength="80" required /></label>
    <div class="field"><span class="lbl">{$t('vip.kind')}</span>
      <Segmented label={$t('vip.kind')} bind:value={kind} options={[{ value: 'individual', label: $t('vip.individual') }, { value: 'group', label: $t('vip.group') }]} />
    </div>
    <label class="field"><span>{$t('vip.rate', { cur: $settings.currency })}</span>
      <input class="input num" inputmode="numeric" bind:value={rate} placeholder="1500" required /></label>
    <label class="toggle"><span>{$t('vip.usePackage')}</span><input type="checkbox" bind:checked={usePkg} /></label>
    {#if usePkg}
      <div class="two">
        <label class="field"><span>{$t('vip.pkgHours')}</span><input class="input num" inputmode="decimal" bind:value={pkgHours} placeholder="20" /></label>
        <label class="field"><span>{$t('vip.pkgPrice', { cur: $settings.currency })}</span><input class="input num" inputmode="numeric" bind:value={pkgPrice} placeholder="30000" /></label>
      </div>
      {#if pkgRate !== null}<p class="hint">{$t('vip.pkgExplain', { h: pkgHours, r: $fmt.money(pkgRate), rate: $fmt.money(num(rate) || 0) })}</p>{/if}
    {/if}
    <div class="field"><span class="lbl">{$t('vip.schedule')}</span>
      {#each schedule as sl, i (i)}
        <div class="slot">
          <select class="input" bind:value={sl.day}>{#each [0, 1, 2, 3, 4, 5, 6] as d (d)}<option value={d}>{$fmt.weekday(d)}</option>{/each}</select>
          <input class="input num" type="time" bind:value={sl.time} />
          <button type="button" class="icon-btn" onclick={() => (schedule = schedule.filter((_, j) => j !== i))} aria-label={$t('common.delete')}><Icon name="close" size={18} /></button>
        </div>
      {/each}
      <button type="button" class="link-btn" onclick={() => (schedule = [...schedule, { day: 6, time: '10:00' }])}>+ {$t('vip.addTime')}</button>
      <p class="hint">{$t('vip.scheduleHint')}</p>
    </div>
    <label class="field"><span>{$t('student.notes')}</span><textarea class="input" dir="auto" rows="2" bind:value={notes} maxlength="500"></textarea></label>
    {#if id}<label class="toggle"><span>{$t('student.active')}</span><input type="checkbox" bind:checked={active} /></label>{/if}
    <div class="form-actions">
      {#if id}<button type="button" class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>{/if}
      <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
    </div>
  </form>
</Sheet>

<style>
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .two .input { min-width: 0; }
  .hint { color: var(--text-2); font-size: .82rem; }
  .lbl { font-weight: 650; }
  .slot { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; gap: 8px; align-items: center; }
  .slot .input { min-width: 0; }
  .slot .icon-btn { box-shadow: none; background: var(--surface-2); }
  textarea.input { padding-block: 10px; min-height: 64px; }
</style>
