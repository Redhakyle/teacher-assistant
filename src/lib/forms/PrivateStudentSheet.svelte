<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t, fmt } from '../i18n';
  import { db } from '../db/db';
  import { settings } from '../stores/settings';
  import { privSessions, privPayments } from '../stores/private';
  import { addStudent, updateStudent, deleteStudent, countTtSessions } from '../domain/private';
  import { closeSheet } from '../stores/sheets';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';
  import { go } from '../stores/router';
  import type { PrivateStudent } from '../db/types';
  import ColorField from '../ui/ColorField.svelte';
  import { classes } from '../stores/data';
  import { privStudents } from '../stores/private';
  import { openSheet } from '../stores/sheets';
  import { nextPresetColor, isHex } from '../domain/schedule';

  // `fromClass`: opened by the Group / VIP switch of the class form, so show the switch here too.
  let { id, fromClass = false }: { id?: string; fromClass?: boolean } = $props();
  let subject = $state('');
  let color = $state('');
  let colorTouched = false;
  $effect(() => {
    if (id || colorTouched) return;
    color = nextPresetColor([...$classes.map((c) => c.color), ...$privStudents.map((s) => s.color)]);
  });
  async function saveColor(hex: string) {
    colorTouched = true;
    if (!id) return;
    await updateStudent(id, { color: hex });
    toast($t('color.saved'));
  }
  let type = $state<'group' | 'vip'>('vip');
  $effect(() => { if (!id && type === 'group') openSheet({ kind: 'class' }); });
  let name = $state('');
  let kind = $state<PrivateStudent['kind']>('individual');
  let rate = $state('');
  let usePkg = $state(false);
  let pkgHours = $state('');
  let pkgPrice = $state('');
  let notes = $state('');
  let active = $state(true);
  let schedule = $state<{ day: number; time: string; end?: string }[]>([]);

  $effect(() => {
    if (!id) return;
    db.privateStudents.get(id).then((s) => {
      if (!s) return;
      name = s.name; kind = s.kind; rate = s.hourlyRate ? String(s.hourlyRate) : ''; notes = s.notes; active = s.active;
      subject = s.subject ?? '';
      color = s.color && isHex(s.color) ? s.color.toUpperCase() : nextPresetColor([...$classes.map((x) => x.color), ...$privStudents.map((x) => x.color)]);
      usePkg = !!s.package; pkgHours = s.package ? String(s.package.hours) : ''; pkgPrice = s.package ? String(s.package.price) : '';
      schedule = s.schedule ? s.schedule.map((x) => ({ ...x, end: x.end ?? '' })) : [];
    });
  });
  const num = (s: string) => (s.trim() === '' ? NaN : Number(s.replace(/\s/g, '').replace(',', '.')));
  const isTime = (x?: string) => !!x && /^\d\d:\d\d$/.test(x);
  // "To" is optional (older entries have none); when given it must be later than "From".
  const badRange = (x: { time: string; end?: string }) => isTime(x.end) && (!isTime(x.time) || x.end! <= x.time);
  let rangeError = $derived(schedule.some(badRange));
  let rateOk = $derived(rate.trim() === '' || num(rate) >= 0);
  let valid = $derived(name.trim().length > 0 && rateOk && (!usePkg || (num(pkgHours) > 0 && num(pkgPrice) >= 0)) && !rangeError);
  let pkgRate = $derived(usePkg && num(pkgHours) > 0 && num(pkgPrice) >= 0 ? num(pkgPrice) / num(pkgHours) : null);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const data = {
      name: name.trim(), kind, hourlyRate: rate.trim() === '' ? 0 : num(rate), notes: notes.trim(), active,
      subject: subject.trim() || undefined, ...(isHex(color) ? { color } : {}),
      package: usePkg ? { hours: num(pkgHours), price: num(pkgPrice) } : undefined,
      schedule: schedule.filter((x) => isTime(x.time)).map((x) => ({ day: Number(x.day), time: x.time, ...(isTime(x.end) ? { end: x.end } : {}) }))
    };
    if (id) await updateStudent(id, data);
    else { const s = await addStudent(data); go('vip/' + s.id); }
    closeSheet();
  }
  async function remove() {
    if (!id) return;
    const n = await countTtSessions(id);
    const text = $t('vip.deleteText') + (n ? ' ' + $t('vip.deleteTt', { n }) : '');
    if (!(await askConfirm($t('vip.deleteQ', { name }), $t('common.delete'), { text }))) return;
    let undo: () => Promise<void>;
    try { undo = await deleteStudent(id, $privSessions.filter((s) => s.studentId === id).map((s) => s.id), $privPayments.filter((p) => p.studentId === id).map((p) => p.id)); }
    catch (e) { console.error(e); toast($t('session.errSave')); return; }
    closeSheet();
    go('private');
    toast($t('vip.deleted', { name }), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('vip.editStudent') : $t('vip.addStudent')} onclose={closeSheet}>
  <form class="form" onsubmit={submit}>
    {#if !id && fromClass}
      <div class="field"><span class="lbl">{$t('class.type')}</span>
        <Segmented label={$t('class.type')} bind:value={type} options={[{ value: 'group', label: $t('class.typeGroup') }, { value: 'vip', label: $t('class.typeVip') }]} />
      </div>
    {:else if id}
      <p class="locked"><Icon name="lock" size={16} />{$t('class.typeLocked', { type: $t('class.typeVip') })}</p>
    {/if}
    <label class="field"><span>{$t('vip.name')}</span><input class="input" dir="auto" bind:value={name} maxlength="80" required /></label>
    <div class="field"><span class="lbl">{$t('vip.kind')}</span>
      <Segmented label={$t('vip.kind')} bind:value={kind} options={[{ value: 'individual', label: $t('vip.individual') }, { value: 'group', label: $t('vip.group') }]} />
    </div>
    <label class="field"><span>{$t('vip.rate', { cur: $settings.currency })}</span>
      <input class="input num" inputmode="numeric" bind:value={rate} placeholder={$t('vip.rateOptional')} aria-invalid={!rateOk} /></label>
    {#if !rateOk}<p class="err" role="alert">{$t('vip.badRate')}</p>{/if}
    <label class="field"><span>{$t('class.subject')}</span>
      <input class="input" dir="auto" bind:value={subject} maxlength="40" placeholder={$t('class.subjectPh')} />
    </label>
    <ColorField bind:color label={name} selfId={id} onpick={saveColor} />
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
          <label class="tm"><small>{$t('vip.from')}</small><input class="input num" type="time" bind:value={sl.time} /></label>
          <label class="tm"><small>{$t('vip.to')}</small><input class="input num" type="time" class:bad={badRange(sl)} aria-invalid={badRange(sl)} bind:value={sl.end} /></label>
          <button type="button" class="icon-btn" onclick={() => (schedule = schedule.filter((_, j) => j !== i))} aria-label={$t('common.delete')}><Icon name="close" size={18} /></button>
        </div>
      {/each}
      {#if rangeError}<p class="err" role="alert">{$t('vip.badRange')}</p>{/if}
      <button type="button" class="link-btn" onclick={() => (schedule = [...schedule, { day: 6, time: '10:00', end: '11:00' }])}>+ {$t('vip.addTime')}</button>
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
  .locked { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-size: .85rem; margin: 0; }
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .two .input { min-width: 0; }
  .hint { color: var(--text-2); font-size: .82rem; }
  .lbl { font-weight: 650; }
  .slot { display: grid; grid-template-columns: minmax(0, 1.2fr) minmax(0, 1fr) minmax(0, 1fr) auto; gap: 6px; align-items: end; }
  .tm { display: flex; flex-direction: column; gap: 2px; min-width: 0; }
  .tm small { font-size: .72rem; font-weight: 650; color: var(--text-2); }
  .tm .input { padding-inline: 6px; }
  .input.bad { border-color: var(--danger); outline-color: var(--danger); }
  .err { color: var(--danger); font-size: .82rem; font-weight: 650; }
  /* Phones: day on its own line, then From | To | delete, so the times are never cut off. */
  @media (max-width: 520px) {
    .slot { grid-template-columns: minmax(0, 1fr) minmax(0, 1fr) auto; }
    .slot select { grid-column: 1 / -1; }
  }
  .slot .input { min-width: 0; }
  .slot .icon-btn { box-shadow: none; background: var(--surface-2); }
  textarea.input { padding-block: 10px; min-height: 64px; }
</style>
