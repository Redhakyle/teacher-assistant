<script lang="ts">
  import { t, fmt, type Key } from '../i18n';
  import Icon from './Icon.svelte';
  import { askConfirm } from '../stores/confirm';
  import { toast } from '../stores/toast';
  import { online } from '../stores/online';
  import {
    auth, syncConfigured, syncStatus, syncError, lastSync, rejected, signIn, signUp, resetPassword, signOutDevice,
    useThisAccount, syncNow, errText
  } from '../stores/sync';

  // Account and sync: sign in once on each device with the same email; changes then flow both ways.
  let email = $state('');
  let password = $state('');
  let mode = $state<'in' | 'up'>('in');
  let busy = $state(false);
  let err = $state('');
  let st = $derived($syncStatus);

  async function submit(e: Event) {
    e.preventDefault();
    err = '';
    if (mode === 'up' && password.length < 8) { err = $t('sync.err.weak'); return; }
    busy = true;
    try { await (mode === 'in' ? signIn(email, password) : signUp(email, password)); password = ''; }
    catch (x) { err = $t(errText(x) as Key); }
    finally { busy = false; }
  }
  async function forgot() {
    err = '';
    if (!email.includes('@')) { err = $t('sync.err.email'); return; }
    try { await resetPassword(email); toast($t('sync.resetSent', { email })); } catch (x) { err = $t(errText(x) as Key); }
  }
  async function out(removeData: boolean) {
    const ok = removeData
      ? await askConfirm($t('sync.removeQ'), $t('sync.removeOk'), { text: st.pending ? $t('sync.removeWarnPending', { n: st.pending }) : $t('sync.removeText') })
      : await askConfirm($t('sync.signOutQ'), $t('sync.signOut'), { text: $t('sync.signOutText') });
    if (ok) await signOutDevice(removeData);
  }
  async function replace() {
    if (await askConfirm($t('sync.replaceQ'), $t('sync.replaceOk'), { text: $t('sync.replaceText') })) await useThisAccount();
  }
  const ago = (ms: number) => $fmt.date(new Date(ms).toISOString(), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
</script>

<section class="card group" id="account">
  <h2><Icon name="cloud" size={20} /> {$t('sync.title')}</h2>

  {#if !syncConfigured}
    <p class="hint">{$t('sync.unconfigured')}</p>
  {:else if $auth.state === 'loading'}
    <p class="hint">{$t('sync.loading')}</p>
  {:else if $auth.state === 'signedOut'}
    <p class="hint">{$t('sync.intro')}</p>
    <form class="form" onsubmit={submit}>
      <label class="field"><span>{$t('sync.email')}</span>
        <input class="input" type="email" autocomplete="email" dir="ltr" bind:value={email} required /></label>
      <label class="field"><span>{$t('sync.password')}</span>
        <input class="input" type="password" autocomplete={mode === 'in' ? 'current-password' : 'new-password'} dir="ltr" bind:value={password} required minlength={mode === 'up' ? 8 : 1} /></label>
      {#if err}<p class="err" role="alert">{err}</p>{/if}
      {#if !$online}<p class="hint">{$t('sync.needOnline')}</p>{/if}
      <button class="btn" type="submit" disabled={busy || !$online}>{mode === 'in' ? $t('sync.signIn') : $t('sync.create')}</button>
      <div class="links">
        <button type="button" class="link-btn" onclick={() => { mode = mode === 'in' ? 'up' : 'in'; err = ''; }}>{mode === 'in' ? $t('sync.toCreate') : $t('sync.toSignIn')}</button>
        {#if mode === 'in'}<button type="button" class="link-btn" onclick={forgot}>{$t('sync.forgot')}</button>{/if}
      </div>
    </form>
  {:else if $auth.state === 'mismatch'}
    <p class="warn"><Icon name="alert" size={18} />{$t('sync.mismatch', { email: $auth.email ?? '' })}</p>
    <div class="acts">
      <button class="btn" onclick={replace}>{$t('sync.replaceOk')}</button>
      <button class="btn ghost" onclick={() => signOutDevice(false)}>{$t('sync.signOut')}</button>
    </div>
  {:else}
    <div class="row"><span>{$t('sync.signedInAs')}</span><strong dir="ltr">{$auth.email}</strong></div>
    <div class="row"><span>{$t('sync.status')}</span>
      <strong class="stat" class:bad={st.phase === 'error'}>
        {st.phase === 'synced' ? $t('sync.synced') : st.phase === 'syncing' ? $t('sync.syncing') : st.phase === 'offline' ? $t('sync.offlineWaiting', { n: st.pending }) : $t('sync.problem')}
      </strong></div>
    {#if st.pending}<div class="row"><span>{$t('sync.waiting')}</span><strong class="num">{st.pending}</strong></div>{/if}
    {#if $lastSync}<div class="row"><span>{$t('sync.last')}</span><strong>{ago($lastSync)}</strong></div>{/if}
    {#if $syncError}<p class="err" role="alert">{$t($syncError as Key)}</p>{/if}
    {#if $rejected}<p class="hint">{$t('sync.rejected', { n: $rejected })}</p>{/if}
    <p class="hint">{$t('sync.howItWorks')}</p>
    <div class="acts">
      <button class="btn ghost" onclick={syncNow} disabled={!$online}><Icon name="sync" size={18} />{$t('sync.now')}</button>
      <button class="btn ghost" onclick={() => out(false)}>{$t('sync.signOut')}</button>
    </div>
    <button class="link-btn danger" onclick={() => out(true)}>{$t('sync.removeOk')}</button>
  {/if}
</section>

<style>
  .group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 14px; }
  h2 { display: flex; align-items: center; gap: 8px; }
  .hint { color: var(--text-2); font-size: .85rem; }
  .err { color: var(--danger); font-weight: 650; font-size: .88rem; }
  .warn { display: flex; gap: 8px; align-items: flex-start; color: var(--text); font-weight: 600; font-size: .9rem; }
  .row { display: flex; justify-content: space-between; gap: 12px; align-items: center; min-height: 36px; font-size: .92rem; }
  .row span { color: var(--text-2); }
  .row strong { text-align: end; overflow-wrap: anywhere; }
  .stat.bad { color: var(--danger); }
  .links { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; }
  .acts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; }
  .acts .btn { gap: 6px; }
  .danger { color: var(--danger); align-self: center; }
</style>
