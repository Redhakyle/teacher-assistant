<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import { t, fmt } from '../i18n';
  import { db } from '../db/db';
  import { settings } from '../stores/settings';
  import { privStudents, balances } from '../stores/private';
  import { savePayment, remove } from '../domain/private';
  import { todayISO } from '../domain/assessment';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';

  let { id, studentId: sid0 }: { id?: string; studentId?: string } = $props();
  // svelte-ignore state_referenced_locally
  let studentId = $state(sid0 ?? '');
  let date = $state(todayISO());
  let amount = $state('');
  let note = $state('');
  $effect(() => { if (!studentId && $privStudents.length) studentId = ($privStudents.find((s) => s.active) ?? $privStudents[0]).id; });
  $effect(() => {
    if (!id) return;
    db.privatePayments.get(id).then((p) => { if (p) { studentId = p.studentId; date = p.date; amount = String(p.amount); note = p.note ?? ''; } });
  });
  const num = (s: string) => Number(s.replace(/\s/g, '').replace(',', '.'));
  let valid = $derived(!!studentId && /^\d{4}-\d\d-\d\d$/.test(date) && amount.trim() !== '' && num(amount) > 0);
  let owing = $derived($balances.get(studentId)?.balance ?? 0);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    await savePayment({ id, studentId, date, amount: num(amount), note: note.trim() || undefined });
    closeSheet();
    toast(id ? $t('vip.paymentUpdated') : $t('vip.paymentAdded', { a: $fmt.money(num(amount)) }));
  }
  async function del() {
    if (!id) return;
    const undo = await remove('privatePayments', id);
    closeSheet();
    toast($t('vip.paymentDeleted'), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('vip.editPayment') : $t('quick.recordPayment')} onclose={closeSheet}>
  {#if !$privStudents.length}
    <p class="empty">{$t('vip.needStudent')}</p>
  {:else}
    <form class="form" onsubmit={submit}>
      <label class="field"><span>{$t('vip.student')}</span>
        <select class="input" bind:value={studentId} dir="auto">{#each $privStudents.filter((s) => s.active || s.id === studentId) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
      </label>
      {#if !id && owing >= 1}
        <button type="button" class="link-btn" onclick={() => (amount = String(Math.round(owing)))}>{$t('vip.payAll', { a: $fmt.money(owing) })}</button>
      {/if}
      <label class="field"><span>{$t('vip.amount', { cur: $settings.currency })}</span>
        <input class="input num big" inputmode="numeric" bind:value={amount} placeholder="0" required /></label>
      <label class="field"><span>{$t('grades.date')}</span><input class="input" type="date" bind:value={date} required /></label>
      <label class="field"><span>{$t('vip.note')}</span><input class="input" dir="auto" bind:value={note} maxlength="120" /></label>
      <div class="form-actions">
        {#if id}<button type="button" class="btn danger-ghost" onclick={del}>{$t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  .big { font-size: 1.3rem; font-weight: 800; }
</style>
