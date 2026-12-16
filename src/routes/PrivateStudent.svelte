<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import Icon from '../lib/ui/Icon.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import { settings } from '../lib/stores/settings';
  import { back, go } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { toast } from '../lib/stores/toast';
  import { privStudents, privSessions, privPayments, balances, locked } from '../lib/stores/private';
  import { fmtDuration, addSession, remove } from '../lib/domain/private';
  import { todayISO } from '../lib/domain/assessment';
  import PrivateExportSheet from '../lib/forms/PrivateExportSheet.svelte';

  let { id }: { id: string } = $props();
  // The PIN also guards direct links into a student.
  $effect(() => { if ($locked) go('private'); });

  let s = $derived($privStudents.find((x) => x.id === id));
  let b = $derived($balances.get(id));
  let sessions = $derived($privSessions.filter((x) => x.studentId === id));
  let payments = $derived($privPayments.filter((x) => x.studentId === id));
  let tab = $state<'sessions' | 'payments'>('sessions');
  let exportOpen = $state(false);
  const d = (iso: string) => $fmt.date(iso + 'T12:00', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  const h = (x: number) => (Math.round(x * 100) / 100).toString();

  /** One tap: log a taught session today with the usual length (the last one's, or 1h30). */
  async function quickTaught() {
    const minutes = sessions.find((x) => x.status === 'taught')?.durationMinutes ?? 90;
    const created = await addSession({ studentId: id, date: todayISO(), durationMinutes: minutes, status: 'taught' });
    toast($t('vip.quickLogged', { d: fmtDuration(minutes) }), { actionLabel: $t('common.undo'), action: () => remove('privateSessions', created.id) });
  }
</script>

{#if s && !$locked}
  <div class="page">
    <div class="topbar">
      <button class="icon-btn" onclick={() => back('private')} aria-label={$t('common.back')}><Icon name="back" /></button>
      <div class="tr">
        <button class="icon-btn" onclick={() => (exportOpen = true)} aria-label={$t('exp.privSheetTitle')}><Icon name="export" size={22} /></button>
        <button class="icon-btn" onclick={() => openSheet({ kind: 'privStudent', id })} aria-label={$t('vip.editStudent')}><Icon name="settings" size={22} /></button>
      </div>
    </div>
    <PrivateExportSheet bind:open={exportOpen} studentId={id} name={s.name} />

    <section class="hero">
      <div class="who">
        <Avatar name={s.name} size={52} />
        <div><h1><bdi>{s.name}</bdi></h1>
          <p>{s.kind === 'group' ? $t('vip.group') : $t('vip.individual')} · {$fmt.money(s.hourlyRate)}/{$t('vip.hourShort')}{s.package ? ' · ' + $t('vip.pkgShort', { h: s.package.hours, p: $fmt.money(s.package.price) }) : ''}{s.active ? '' : ' · ' + $t('vip.inactive')}</p></div>
      </div>
      {#if b}
        <div class="balance" class:owing={b.status === 'owing'}>
          <small>{b.status === 'owing' ? $t('vip.owesYou') : b.status === 'credit' ? $t('vip.hasCredit') : $t('vip.allSettled')}</small>
          <strong class="num">{b.status === 'settled' ? $fmt.money(0) : $fmt.money(Math.abs(b.balance))}</strong>
        </div>
        <div class="bar"><span style="inline-size:{b.paidRatio * 100}%"></span></div>
        <div class="stats num">
          <div><small>{$t('vip.hoursTaught')}</small><strong dir="ltr">{h(b.hoursTaught)} h</strong></div>
          <div><small>{$t('vip.hoursPaid')}{b.hoursPaidIsEstimate ? ' ≈' : ''}</small><strong dir="ltr">{h(b.hoursPaid)} h</strong></div>
          <div><small>{$t('vip.owedL')}</small><strong>{$fmt.money(b.owed)}</strong></div>
          <div><small>{$t('vip.paidL')}</small><strong>{$fmt.money(b.paid)}</strong></div>
        </div>
        {#if b.hoursPaidIsEstimate}<p class="est">{$t('vip.estimateNote')}</p>{/if}
      {/if}
    </section>

    <div class="acts">
      <button class="btn" onclick={quickTaught}><Icon name="check" size={18} />{$t('vip.taughtToday')}</button>
      <button class="btn ghost" onclick={() => openSheet({ kind: 'privSession', studentId: id })}><Icon name="clock" size={18} />{$t('vip.session')}</button>
      <button class="btn ghost" onclick={() => openSheet({ kind: 'privPayment', studentId: id })}><Icon name="payment" size={18} />{$t('vip.payment')}</button>
    </div>

    {#if s.schedule?.length}
      <p class="sched"><Icon name="clock" size={16} />{#each s.schedule as x, i (i)}{i ? ' · ' : ''}{$fmt.weekday(x.day)} <bdi dir="ltr">{x.time}{x.end ? '–' + x.end : ''}</bdi>{/each}</p>
    {/if}
    {#if s.notes}<p class="notes" dir="auto">{s.notes}</p>{/if}

    <Segmented label={$t('vip.history')} bind:value={tab}
      options={[{ value: 'sessions', label: $t('vip.sessionsN', { n: sessions.length }) }, { value: 'payments', label: $t('vip.paymentsN', { n: payments.length }) }]} />

    <div class="card list flip-list">
      {#if tab === 'sessions'}
        {#each sessions as x (x.id)}
          <button class="row" onclick={() => openSheet({ kind: 'privSession', id: x.id })}>
            <span class="st" class:cancel={x.status === 'cancelled'}><Icon name={x.status === 'cancelled' ? 'close' : 'check'} size={16} /></span>
            <span class="body"><strong class="flip-text">{d(x.date)}</strong>
              <small class="flip-text">{x.status === 'cancelled' ? $t('vip.cancelled') : $t('vip.taught')}{x.reason ? ' · ' : ''}{#if x.reason}<bdi>{x.reason}</bdi>{/if}{x.rescheduledTo ? ' · ' + $t('vip.movedTo', { d: d(x.rescheduledTo) }) : ''}</small></span>
            <span class="dur num" class:strike={x.status === 'cancelled'} dir="ltr">{fmtDuration(x.durationMinutes)}</span>
          </button>
        {:else}<p class="empty">{$t('vip.noSessions')}</p>{/each}
      {:else}
        {#each payments as p (p.id)}
          <button class="row" onclick={() => openSheet({ kind: 'privPayment', id: p.id })}>
            <span class="st pay"><Icon name="payment" size={16} /></span>
            <span class="body"><strong class="flip-text">{d(p.date)}</strong>{#if p.note}<small class="flip-text"><bdi>{p.note}</bdi></small>{/if}</span>
            <span class="dur num">{$fmt.money(p.amount)}</span>
          </button>
        {:else}<p class="empty">{$t('vip.noPayments')}</p>{/each}
      {/if}
    </div>
  </div>
{:else if !$locked}
  <div class="page"><p class="empty">{$t('vip.notFound')}</p></div>
{/if}

<style>
  .topbar { display: flex; justify-content: space-between; margin: 8px 0 14px; }
  .tr { display: flex; gap: 8px; }
  .hero { background: var(--header-grad); color: #fff; border-radius: var(--r-lg); padding: 18px 20px; display: flex; flex-direction: column; gap: 12px; box-shadow: var(--shadow-2); }
  .who { display: flex; align-items: center; gap: 12px; }
  .who h1 { font-size: 1.3rem; overflow-wrap: anywhere; }
  .who p { opacity: .8; font-size: .82rem; }
  .balance { display: flex; flex-direction: column; }
  .balance small { opacity: .8; font-size: .8rem; }
  .balance strong { font-size: 2rem; font-weight: 800; color: #F6D27A; }
  .balance.owing strong { color: #FFB4A8; }
  .bar { height: 8px; border-radius: 999px; background: rgba(255,255,255,.18); overflow: hidden; }
  .bar span { display: block; height: 100%; background: #F6D27A; border-radius: 999px; }
  .stats { display: grid; grid-template-columns: repeat(2, 1fr); gap: 10px 14px; }
  .stats small { display: block; opacity: .7; font-size: .72rem; }
  .stats strong { font-size: 1.1rem; font-weight: 800; }
  .est { font-size: .75rem; opacity: .75; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin: 14px 0; }
  .acts .btn:first-child { grid-column: 1 / -1; }
  .acts .btn { gap: 6px; }
  .sched, .notes { color: var(--text-2); font-size: .85rem; margin: 0 4px 10px; display: flex; gap: 6px; align-items: center; flex-wrap: wrap; }
  .list { margin-top: 12px; padding: 4px 10px; }
  .row { width: 100%; border: 0; background: none; display: flex; align-items: center; gap: 12px; padding: 10px 2px; border-bottom: 1px solid var(--line); text-align: start; color: var(--text); min-height: 56px; }
  .row:last-child { border-bottom: 0; }
  .st { width: 32px; height: 32px; border-radius: 50%; background: var(--accent-soft); color: var(--accent-strong); display: grid; place-items: center; flex: none; }
  .st.cancel { background: var(--surface-2); color: var(--danger); }
  .body { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .body strong { font-size: .92rem; }
  .body small { color: var(--text-2); font-size: .78rem; }
  .dur { font-weight: 800; }
  .strike { text-decoration: line-through; color: var(--text-3); }
</style>
