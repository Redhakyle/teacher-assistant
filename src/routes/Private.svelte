<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import Icon from '../lib/ui/Icon.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import PinPad from '../lib/ui/PinPad.svelte';
  import { settings } from '../lib/stores/settings';
  import { go } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { privStudents, balances, locked, unlocked } from '../lib/stores/private';
  import { checkPin, fmtDuration } from '../lib/domain/private';
  import { normName } from '../lib/domain/names';
  import PrivateExportSheet from '../lib/forms/PrivateExportSheet.svelte';

  // Private / VIP: own gold accent (.section-private) and own data. Nothing here is shown in High School.
  let filter = $state<'all' | 'owing' | 'settled'>('all');
  let showInactive = $state(false);
  let q = $state('');
  let exportOpen = $state(false);
  let pinErr = $state('');
  let tries = 0;
  let wrongCount = $state(0);

  async function unlock(pin: string) {
    if (await checkPin(pin, $settings.pinHash ?? '')) { unlocked.set(true); pinErr = ''; tries = 0; }
    else { tries++; wrongCount++; pinErr = tries >= 5 ? $t('pin.wrongWait') : $t('pin.wrong'); if (tries >= 5) setTimeout(() => (tries = 0), 30_000); }
  }

  let list = $derived($privStudents
    .filter((s) => (showInactive ? true : s.active))
    .filter((s) => !q || normName(s.name).includes(normName(q)))
    .filter((s) => {
      const b = $balances.get(s.id);
      if (filter === 'owing') return b?.status === 'owing';
      if (filter === 'settled') return b?.status !== 'owing';
      return true;
    }));
  let inactiveCount = $derived($privStudents.filter((s) => !s.active).length);
  const money = (n: number) => $fmt.money(Math.abs(n));
</script>

<header class="vip-hdr">
  <div class="inner">
    <span class="crown"><Icon name="private" size={26} /></span>
    <div class="ht"><h1>{$t('priv.title')}</h1><p>{$t('priv.subtitle')}</p></div>
    {#if $settings.pinHash && !$locked}
      <button class="lockbtn" onclick={() => unlocked.set(false)} aria-label={$t('pin.lockNow')}><Icon name="lock" size={20} /></button>
    {/if}
  </div>
</header>

<div class="page">
  {#if $locked}
    <section class="card lockcard">
      <PinPad title={$t('pin.enterTitle')} hint={$t('pin.enterHint')} error={pinErr} attempt={wrongCount} onsubmit={(p) => tries < 5 && unlock(p)} />
    </section>
  {:else}
    <div class="acts">
      <button class="btn" onclick={() => openSheet({ kind: 'privStudent' })}><Icon name="plus" size={20} />{$t('vip.addStudent')}</button>
      <button class="btn ghost" onclick={() => openSheet({ kind: 'privSession' })} disabled={!$privStudents.length}><Icon name="clock" size={18} />{$t('vip.session')}</button>
      <button class="btn ghost" onclick={() => openSheet({ kind: 'privPayment' })} disabled={!$privStudents.length}><Icon name="payment" size={18} />{$t('vip.payment')}</button>
      <button class="btn ghost" onclick={() => (exportOpen = true)} disabled={!$privStudents.length}><Icon name="export" size={18} />{$t('exp.privBtn')}</button>
    </div>
    <PrivateExportSheet bind:open={exportOpen} />

    {#if !$privStudents.length}
      <div class="card empty-card">
        <span class="eicon"><Icon name="private" /></span>
        <p class="empty">{$t('priv.emptyHint')}</p>
      </div>
    {:else}
      <Segmented label={$t('vip.filter')} bind:value={filter}
        options={[{ value: 'all', label: $t('vip.fAll') }, { value: 'owing', label: $t('vip.fOwing') }, { value: 'settled', label: $t('vip.fSettled') }]} />
      {#if $privStudents.length > 6}
        <label class="search"><Icon name="search" size={20} /><input type="search" bind:value={q} placeholder={$t('vip.search')} aria-label={$t('vip.search')} /></label>
      {/if}

      <div class="list">
        {#each list as s (s.id)}
          {@const b = $balances.get(s.id)}
          <button class="pcard card" class:inactive={!s.active} onclick={() => go('vip/' + s.id)}>
            <div class="top">
              <Avatar name={s.name} size={44} />
              <span class="who"><strong><bdi>{s.name}</bdi></strong>
                <small>{s.kind === 'group' ? $t('vip.group') : $t('vip.individual')} · <span dir="ltr">{fmtDuration(Math.round((b?.hoursTaught ?? 0) * 60))}</span> {$t('vip.taughtShort')}{s.active ? '' : ' · ' + $t('vip.inactive')}</small></span>
              <span class="bal num" class:owing={b?.status === 'owing'} class:credit={b?.status === 'credit'}>
                <small>{b?.status === 'owing' ? $t('vip.owes') : b?.status === 'credit' ? $t('vip.credit') : $t('vip.settled')}</small>
                {b && b.status !== 'settled' ? money(b.balance) : '✓'}
              </span>
            </div>
            <div class="bar" role="img" aria-label={$t('vip.paidOf', { paid: $fmt.money(b?.paid ?? 0), owed: $fmt.money(b?.owed ?? 0) })}>
              <span style="inline-size:{(b?.paidRatio ?? 0) * 100}%"></span>
            </div>
            <div class="foot num"><span>{$t('vip.paidShort')} {$fmt.money(b?.paid ?? 0)}</span><span>{$t('vip.owedShort')} {$fmt.money(b?.owed ?? 0)}</span></div>
          </button>
        {:else}
          <p class="empty">{$t('vip.noneFilter')}</p>
        {/each}
      </div>
      {#if inactiveCount}<button class="link-btn more" onclick={() => (showInactive = !showInactive)}>{showInactive ? $t('vip.hideInactive') : $t('vip.showInactive', { n: inactiveCount })}</button>{/if}
    {/if}
    <p class="note"><Icon name="lock" size={16} /> {$t('priv.separateNote')}{$settings.pinHash ? '' : ' ' + $t('pin.suggest')}</p>
  {/if}
</div>

<style>
  .vip-hdr { background: var(--header-grad); color: #fff; padding: calc(26px + env(safe-area-inset-top)) 18px 30px; border-end-start-radius: 34px; border-end-end-radius: 34px; margin-bottom: 10px; }
  .inner { max-width: var(--content-max); margin-inline: auto; display: flex; gap: 14px; align-items: center; }
  .ht { flex: 1; }
  .crown { width: 54px; height: 54px; border-radius: 50%; background: rgba(255,255,255,.16); color: #F6D27A; display: grid; place-items: center; flex: none; }
  .ht p { opacity: .85; }
  .lockbtn { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: rgba(255,255,255,.16); color: #fff; display: grid; place-items: center; }
  .lockcard { padding: 24px 12px; }
  .empty-card { display: flex; flex-direction: column; align-items: center; gap: 12px; padding: 28px 20px; text-align: center; }
  .eicon { width: 60px; height: 60px; border-radius: 50%; background: var(--accent-soft); color: var(--accent-strong); display: grid; place-items: center; }
  .acts { display: flex; gap: 8px; flex-wrap: wrap; margin-bottom: 14px; }
  .acts .btn { gap: 6px; }
  .acts .btn:first-child { flex: 1 1 100%; }
  .acts .ghost { flex: 1; }
  .search { display: flex; align-items: center; gap: 10px; background: var(--surface); border-radius: var(--r-md); padding: 0 14px; min-height: var(--tap); box-shadow: var(--shadow-1); margin-top: 10px; color: var(--text-3); }
  .search input { flex: 1; border: 0; background: none; outline: none; min-height: var(--tap); color: var(--text); font: inherit; }
  .list { display: flex; flex-direction: column; gap: 10px; margin-top: 12px; }
  .pcard { border: 0; width: 100%; text-align: start; display: flex; flex-direction: column; gap: 10px; color: var(--text); }
  .pcard.inactive { opacity: .6; }
  .top { display: flex; align-items: center; gap: 12px; }
  .who { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .who strong { font-size: 1.02rem; }
  .who small { color: var(--text-2); font-size: .8rem; }
  .bal { display: flex; flex-direction: column; align-items: flex-end; font-weight: 800; font-size: 1.05rem; color: var(--accent-strong); }
  .bal small { font-size: .7rem; font-weight: 650; color: var(--text-2); }
  .bal.owing { color: var(--danger); }
  .bal.credit { color: var(--accent-strong); }
  .bar { height: 8px; border-radius: 999px; background: var(--surface-2); overflow: hidden; }
  .bar span { display: block; height: 100%; background: var(--accent); border-radius: 999px; transition: inline-size .3s; }
  .foot { display: flex; justify-content: space-between; font-size: .78rem; color: var(--text-2); font-weight: 650; }
  .more { margin: 12px auto 0; display: block; }
  .note { display: flex; gap: 8px; align-items: center; justify-content: center; color: var(--text-2); font-size: .85rem; margin-top: 18px; text-align: center; flex-wrap: wrap; }
</style>
