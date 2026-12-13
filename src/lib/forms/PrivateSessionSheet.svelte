<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { db } from '../db/db';
  import { privStudents } from '../stores/private';
  import { saveSession, remove, QUICK_DURATIONS, DURATION_STEP, fmtDuration } from '../domain/private';
  import { todayISO } from '../domain/assessment';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';
  import type { PrivateSession } from '../db/types';

  let { id, studentId: sid0 }: { id?: string; studentId?: string } = $props();
  // svelte-ignore state_referenced_locally
  let studentId = $state(sid0 ?? '');
  let date = $state(todayISO());
  let minutes = $state(60);
  let status = $state<PrivateSession['status']>('taught');
  let reason = $state('');
  let resched = $state('');
  $effect(() => { if (!studentId && $privStudents.length) studentId = ($privStudents.find((s) => s.active) ?? $privStudents[0]).id; });
  $effect(() => {
    if (!id) return;
    db.privateSessions.get(id).then((s) => {
      if (!s) return;
      studentId = s.studentId; date = s.date; minutes = s.durationMinutes; status = s.status; reason = s.reason ?? ''; resched = s.rescheduledTo ?? '';
    });
  });
  let valid = $derived(!!studentId && /^\d{4}-\d\d-\d\d$/.test(date) && minutes >= DURATION_STEP);

  async function submit(e: Event) {
    e.preventDefault();
    if (!valid) return;
    const cancelled = status === 'cancelled';
    await saveSession({ id, studentId, date, durationMinutes: minutes, status, reason: cancelled && reason.trim() ? reason.trim() : undefined, rescheduledTo: cancelled && resched ? resched : undefined });
    closeSheet();
    toast(id ? $t('vip.sessionUpdated') : $t('vip.sessionAdded'));
  }
  async function del() {
    if (!id) return;
    const undo = await remove('privateSessions', id);
    closeSheet();
    toast($t('vip.sessionDeleted'), { actionLabel: $t('common.undo'), action: undo });
  }
</script>

<Sheet open={true} title={id ? $t('vip.editSession') : $t('quick.addSession')} onclose={closeSheet}>
  {#if !$privStudents.length}
    <p class="empty">{$t('vip.needStudent')}</p>
  {:else}
    <form class="form" onsubmit={submit}>
      <label class="field"><span>{$t('vip.student')}</span>
        <select class="input" bind:value={studentId} dir="auto">{#each $privStudents.filter((s) => s.active || s.id === studentId) as s (s.id)}<option value={s.id}>{s.name}</option>{/each}</select>
      </label>
      <label class="field"><span>{$t('grades.date')}</span><input class="input" type="date" bind:value={date} required /></label>
      <div class="field"><span class="lbl">{$t('vip.duration')}</span>
        <div class="dur">
          {#each QUICK_DURATIONS as d (d)}
            <button type="button" class="chip-btn" class:on={minutes === d} aria-pressed={minutes === d} onclick={() => (minutes = d)} dir="ltr">{fmtDuration(d)}</button>
          {/each}
          <div class="stp">
            <button type="button" class="icon-btn" onclick={() => (minutes = Math.max(DURATION_STEP, minutes - DURATION_STEP))} aria-label={$t('vip.less15')}><Icon name="minus" size={18} /></button>
            <span class="num" dir="ltr">{fmtDuration(minutes)}</span>
            <button type="button" class="icon-btn" onclick={() => (minutes = Math.min(600, minutes + DURATION_STEP))} aria-label={$t('vip.more15')}><Icon name="plus" size={18} /></button>
          </div>
        </div>
      </div>
      <div class="field"><span class="lbl">{$t('vip.status')}</span>
        <Segmented label={$t('vip.status')} bind:value={status} options={[{ value: 'taught', label: $t('vip.taught') }, { value: 'cancelled', label: $t('vip.cancelled') }]} />
      </div>
      {#if status === 'cancelled'}
        <p class="note"><Icon name="check" size={16} />{$t('vip.cancelNote')}</p>
        <label class="field"><span>{$t('vip.reason')}</span><input class="input" dir="auto" bind:value={reason} maxlength="120" /></label>
        <label class="field"><span>{$t('vip.rescheduled')}</span><input class="input" type="date" bind:value={resched} /></label>
      {/if}
      <div class="form-actions">
        {#if id}<button type="button" class="btn danger-ghost" onclick={del}>{$t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={!valid}>{$t('common.save')}</button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  .lbl { font-weight: 650; }
  .dur { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
  .dur .chip-btn { box-shadow: none; background: var(--surface-2); min-width: 64px; justify-content: center; }
  .dur .chip-btn.on { background: var(--accent); color: var(--on-accent, #fff); }
  .stp { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
  .stp .num { min-width: 48px; text-align: center; font-weight: 800; }
  .stp .icon-btn { box-shadow: none; background: var(--surface-2); width: 44px; height: 44px; }
  .note { display: flex; align-items: center; gap: 6px; color: var(--accent-strong); font-size: .85rem; font-weight: 650; }
</style>
