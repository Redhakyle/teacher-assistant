<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import { settings, updateSettings } from '../lib/stores/settings';
  import { display, updateDisplay } from '../lib/stores/display';
  import { back, go, route } from '../lib/stores/router';
  import AccountCard from '../lib/ui/AccountCard.svelte';
  import { CATEGORIES as CATS } from '../lib/db/types';
  import { pendingChanges } from '../lib/db/repo';
  import Segmented from '../lib/ui/Segmented.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import type { Language, Theme } from '../lib/domain/settings';
  import { semesters, schoolYears, currentSemester } from '../lib/stores/data';
  import { patch } from '../lib/db/repo';
  import { setCurrentSemester, createYear, guessYear } from '../lib/domain/semesters';
  import { askConfirm } from '../lib/stores/confirm';
  import type { Semester, SchoolYear } from '../lib/db/types';
  import { enableNotifications, disableNotifications, notifyStatus, registerBackgroundCheck, calendarItems, type NotifyStatus } from '../lib/stores/reminders';
  import { exportICS } from '../lib/util/ics';
  import { iso } from '../lib/domain/calendar';
  import { classes } from '../lib/stores/data';
  import { toast } from '../lib/stores/toast';
  import type { Key } from '../lib/i18n';

  import { hashPin, checkPin } from '../lib/domain/private';
  import { unlocked } from '../lib/stores/private';
  import PinPad from '../lib/ui/PinPad.svelte';
  import Sheet from '../lib/ui/Sheet.svelte';
  import { loadDemo, deleteDemo, hasDemo } from '../lib/domain/demo';

  // ---------- demo data ----------
  let demo = $state(false);
  let demoBusy = $state(false);
  $effect(() => { hasDemo().then((v) => (demo = v)); });
  async function loadDemoData() {
    demoBusy = true;
    try { await loadDemo($t); demo = true; toast($t('demo.loaded')); } catch (e) { console.error(e); toast($t('exp.failed')); } finally { demoBusy = false; }
  }
  async function deleteDemoData() {
    if (!(await askConfirm($t('demo.deleteQ'), $t('demo.delete'), { text: $t('demo.deleteText') }))) return;
    demoBusy = true;
    try { await deleteDemo(); demo = false; toast($t('demo.deleted')); } finally { demoBusy = false; }
  }

  // ---------- Private section PIN (only its salted hash is stored) ----------
  type PinFlow = { mode: 'set' | 'change' | 'remove'; step: 'current' | 'new' | 'confirm'; first?: string; err?: string };
  let pinFlow = $state<PinFlow | null>(null);
  const startPin = (mode: PinFlow['mode']) => (pinFlow = { mode, step: mode === 'set' ? 'new' : 'current' });
  async function pinStep(pin: string) {
    if (!pinFlow) return;
    const f = pinFlow;
    if (f.step === 'current') {
      if (!(await checkPin(pin, $settings.pinHash ?? ''))) { pinFlow = { ...f, err: $t('pin.wrong') }; return; }
      if (f.mode === 'remove') { await updateSettings({ pinHash: undefined }); pinFlow = null; toast($t('pin.removed')); return; }
      pinFlow = { mode: f.mode, step: 'new' };
    } else if (f.step === 'new') {
      pinFlow = { mode: f.mode, step: 'confirm', first: pin };
    } else {
      if (pin !== f.first) { pinFlow = { mode: f.mode, step: 'new', err: $t('pin.mismatch') }; return; }
      await updateSettings({ pinHash: await hashPin(pin) });
      unlocked.set(false);
      pinFlow = null;
      toast($t('pin.saved'));
    }
  }
  let pinTitle = $derived(!pinFlow ? '' : pinFlow.step === 'current' ? $t('pin.current') : pinFlow.step === 'new' ? $t('pin.new') : $t('pin.confirm'));

  let nStatus = $state<NotifyStatus>(notifyStatus());
  let bg = $state<boolean | null>(null);
  $effect(() => { if ($settings.notifications.enabled && nStatus === 'granted') registerBackgroundCheck().then((v) => (bg = v)); });
  async function toggleNotify() {
    if ($settings.notifications.enabled) { await disableNotifications(); return; }
    nStatus = await enableNotifications();
    if (nStatus === 'denied') toast($t('notify.deniedToast'));
  }
  async function testNotify() {
    const reg = await navigator.serviceWorker.getRegistration();
    const o = { body: $t('notify.testBody'), icon: 'icons/icon-192.png', tag: 'ta-test' };
    if (reg) await reg.showNotification($t('notify.testTitle'), o); else new Notification($t('notify.testTitle'), o);
  }
  function icsAll() {
    const names = new Map($classes.map((c) => [c.id, c.name]));
    const items = $calendarItems.filter((i) => i.date >= iso(new Date()));
    if (!items.length) return toast($t('notify.icsNone'));
    exportICS(items, { className: (id) => names.get(id), typeName: (ty) => $t(`cal.t.${ty}` as Key) });
  }

  // Semester management shows the year of the current semester.
  let yearId = $derived($currentSemester?.yearId ?? $schoolYears[$schoolYears.length - 1]?.id);
  let year = $derived($schoolYears.find((y) => y.id === yearId));
  let yearSems = $derived($semesters.filter((x) => x.yearId === yearId));
  async function newYear() {
    const last = $schoolYears[$schoolYears.length - 1]?.label ?? guessYear().label;
    const m = last.match(/(\d{4})\D+(\d{4})/);
    const label = m ? `${Number(m[1]) + 1}-${Number(m[2]) + 1}` : guessYear().label;
    if (await askConfirm($t('sem.newYearQ', { label }), $t('sem.newYear'), { text: $t('sem.newYearText'), danger: false })) await createYear(label, 1);
  }

  let lang = $state<Language>($settings.language);
  let theme = $state<Theme>($settings.theme);
  let name = $state($settings.teacherName);
  let pending = $state(0);
  $effect(() => { pendingChanges().then((n) => (pending = n)); });
  const version = __APP_VERSION__;
  // The sync chip links here with ?s=account.
  $effect(() => { const s = $route.query.get('s'); if (s) queueMicrotask(() => document.getElementById(s)?.scrollIntoView({ block: 'start' })); });
</script>

<div class="page">
  <div class="page-title">
    <button class="bk" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('settings.title')}</h1>
  </div>

  <AccountCard />

  <section class="card group">
    <h2>{$t('settings.language')}</h2>
    <Segmented label={$t('settings.language')} bind:value={lang}
      options={[{ value: 'en', label: 'English' }, { value: 'ar', label: 'العربية' }]}
      onchange={(v) => updateSettings({ language: v })} />
  </section>

  <section class="card group">
    <h2>{$t('settings.theme')}</h2>
    <Segmented label={$t('settings.theme')} bind:value={theme}
      options={[
        { value: 'light', label: $t('settings.themeLight') },
        { value: 'dark', label: $t('settings.themeDark') },
        { value: 'system', label: $t('settings.themeSystem') }
      ]}
      onchange={(v) => updateSettings({ theme: v })} />
  </section>

  <!-- Device-only display choices (localStorage ta.display.v1, not synced). -->
  <section class="card group" id="display">
    <h2>{$t('display.title')}</h2>
    <label class="toggle"><span>{$t('display.showAvatars')}</span>
      <input type="checkbox" role="switch" checked={$display.showAvatars} onchange={(e) => updateDisplay({ showAvatars: e.currentTarget.checked })} /></label>
    <label class="toggle"><span>{$t('display.flipLists')}<small class="tsub">{$t('display.flipHint')}</small></span>
      <input type="checkbox" role="switch" checked={$display.flipLists} onchange={(e) => updateDisplay({ flipLists: e.currentTarget.checked })} /></label>
    <div class="field"><span>{$t('sort.label')}</span>
      <Segmented label={$t('sort.label')} value={$display.studentSort} onchange={(v) => updateDisplay({ studentSort: v })}
        options={[{ value: 'list', label: $t('sort.list') }, { value: 'az', label: $t('sort.az') }, { value: 'za', label: $t('sort.za') }]} />
      <small class="tsub">{$t('sort.hint')}</small></div>
    <p class="dhint">{$t('display.deviceOnly')}</p>
  </section>

  <section class="card group">
    <label for="tname"><h2>{$t('settings.teacherName')}</h2></label>
    <input id="tname" class="input" dir="auto" bind:value={name} maxlength="40"
      onchange={() => updateSettings({ teacherName: name.trim() })} />
    <p class="hint">{$t('settings.teacherNameHint')}</p>
  </section>

  <section class="card group">
    <h2>{$t('sem.title')}</h2>
    {#if year}
      <label class="field"><span>{$t('sem.yearLabel')}</span>
        <input class="input" value={year.label} maxlength="20"
          onchange={(e) => patch<SchoolYear>('schoolYears', year.id, { label: (e.target as HTMLInputElement).value.trim() || year.label })} />
      </label>
      {#each yearSems as sm (sm.id)}
        <div class="sem" class:cur={sm.isCurrent}>
          <div class="semhead">
            <input class="input" dir="auto" value={sm.name} maxlength="30" placeholder={$t(`sem.default${sm.index}` as any)} aria-label={$t('sem.name')}
              onchange={(e) => patch<Semester>('semesters', sm.id, { name: (e.target as HTMLInputElement).value.trim() })} />
            <button class="chip-btn" class:on={sm.isCurrent} onclick={() => setCurrentSemester(sm.id)} aria-pressed={sm.isCurrent}>
              {sm.isCurrent ? $t('sem.current') : $t('sem.makeCurrent')}
            </button>
          </div>
          <div class="dates">
            <label class="field"><span>{$t('sem.start')}</span><input class="input" type="date" value={sm.start ?? ''}
              onchange={(e) => patch<Semester>('semesters', sm.id, { start: (e.target as HTMLInputElement).value || undefined })} /></label>
            <label class="field"><span>{$t('sem.end')}</span><input class="input" type="date" value={sm.end ?? ''}
              onchange={(e) => patch<Semester>('semesters', sm.id, { end: (e.target as HTMLInputElement).value || undefined })} /></label>
          </div>
        </div>
      {/each}
      <p class="hint">{$t('sem.hint')}</p>
      <button class="btn ghost" onclick={newYear}>{$t('sem.newYear')}</button>
    {/if}
  </section>

  <button class="card linkrow" onclick={() => go('scoring')}>
    <span class="lb"><Icon name="dashboard" size={20} /></span>
    <span class="lt"><strong>{$t('scoring.title')}</strong><span>{$t('scoring.summary', { w: CATS.map((c) => $settings.weights[c]).join(' + '), n: $settings.maxPenalties.behavior })}</span></span>
    <Icon name="chevron" size={18} />
  </button>

  <section class="card group" id="notifications">
    <h2>{$t('notify.title')}</h2>
    <label class="toggle"><span>{$t('notify.enable')}</span>
      <input type="checkbox" checked={$settings.notifications.enabled && nStatus === 'granted'} disabled={nStatus === 'unsupported'} onchange={toggleNotify} /></label>
    <p class="status" class:warn={nStatus === 'denied' || nStatus === 'unsupported'}>
      {#if nStatus === 'unsupported'}{$t('notify.unsupported')}
      {:else if nStatus === 'denied'}{$t('notify.denied')}
      {:else if $settings.notifications.enabled && nStatus === 'granted'}{bg ? $t('notify.onBg') : $t('notify.onNoBg')}
      {:else}{$t('notify.off')}{/if}
    </p>
    <p class="hint">{$t('notify.honest')}</p>
    <div class="nbtns">
      <button class="btn ghost" onclick={icsAll}><Icon name="export" size={18} />{$t('cal.icsBtn')}</button>
      {#if $settings.notifications.enabled && nStatus === 'granted'}<button class="btn ghost" onclick={testNotify}><Icon name="bell" size={18} />{$t('notify.test')}</button>{/if}
    </div>
  </section>

  <section class="card group section-private vipset">
    <h2><Icon name="private" size={20} /> {$t('priv.title')}</h2>
    <div class="row"><span>{$t('pin.title')}</span><strong class="pinst">{$settings.pinHash ? $t('pin.on') : $t('pin.off')}</strong></div>
    <p class="hint">{$t('pin.explain')}</p>
    <div class="nbtns">
      {#if $settings.pinHash}
        <button class="btn ghost" onclick={() => startPin('change')}><Icon name="lock" size={18} />{$t('pin.change')}</button>
        <button class="btn danger-ghost" onclick={() => startPin('remove')}>{$t('pin.remove')}</button>
      {:else}
        <button class="btn" onclick={() => startPin('set')}><Icon name="lock" size={18} />{$t('pin.set')}</button>
      {/if}
    </div>
    <h3>{$t('vip.pricingTitle')}</h3>
    <ul class="pricing"><li>{$t('vip.pricing1')}</li><li>{$t('vip.pricing2')}</li><li>{$t('vip.pricing3')}</li><li>{$t('vip.pricing4')}</li></ul>
  </section>

  {#if pinFlow}
    <Sheet open={true} title={$t('pin.title')} onclose={() => (pinFlow = null)}>
      {#key pinFlow.step + pinFlow.mode}
        <div class="section-private"><PinPad title={pinTitle} hint={pinFlow.step === 'new' ? $t('pin.rule') : ''} error={pinFlow.err ?? ''} onsubmit={pinStep} /></div>
      {/key}
    </Sheet>
  {/if}

  <button class="card linkrow" onclick={() => go('backup')}>
    <span class="lb lilac"><Icon name="backup" size={20} /></span>
    <span class="lt"><strong>{$t('bk.title')}</strong><span>{$settings.lastBackupAt ? $t('bk.last', { d: $fmt.date(new Date($settings.lastBackupAt)) }) : $t('bk.never')}</span></span>
    <Icon name="chevron" size={18} />
  </button>

  <section class="card group" id="demo">
    <h2>{$t('demo.title')}</h2>
    <p class="hint">{$t('demo.hint')}</p>
    {#if demo}<p class="status">{$t('demo.present')}</p>{/if}
    <div class="nbtns">
      <button class="btn ghost" onclick={loadDemoData} disabled={demoBusy}><Icon name="users" size={18} />{$t('demo.load')}</button>
      {#if demo}<button class="btn danger-ghost" onclick={deleteDemoData} disabled={demoBusy}>{$t('demo.delete')}</button>{/if}
    </div>
  </section>

  <section class="card group">
    <h2>{$t('settings.about')}</h2>
    <div class="row"><span>{$t('settings.version')}</span><span class="num">{version}</span></div>
    <div class="row"><span>{$t('settings.storage')}</span><span class="num">{$t('settings.pending', { n: pending })}</span></div>
  </section>
</div>

<style>
  .bk { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: var(--surface); box-shadow: var(--shadow-1); display: grid; place-items: center; }
  .group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 14px; }
  .tsub { display: block; color: var(--text-2); font-size: .8rem; font-weight: 500; margin-top: 2px; }
  .dhint { color: var(--text-2); font-size: .82rem; margin-top: -6px; }
  .hint { color: var(--text-2); font-size: .86rem; }
  .sem { display: flex; flex-direction: column; gap: 8px; padding: 12px; border-radius: var(--r-md); background: var(--surface-2); }
  .sem.cur { outline: 2px solid var(--accent); }
  .semhead { display: flex; gap: 8px; align-items: center; }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
  .dates { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 8px; }
  .dates .input, .semhead .input { min-width: 0; }
  .dates .input { padding: 0 10px; }
  .linkrow { width: 100%; border: 0; display: flex; align-items: center; gap: 12px; text-align: start; margin-bottom: 14px; color: var(--text); }
  .lb.lilac { background: var(--lilac); color: var(--lilac-ink); }
  .lb { width: 40px; height: 40px; border-radius: 12px; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; flex: none; }
  .lt { flex: 1; display: flex; flex-direction: column; }
  .lt span { color: var(--text-2); font-size: .85rem; }
  .vipset h2 { display: flex; align-items: center; gap: 8px; color: var(--accent-strong); }
  .vipset h3 { font-size: .92rem; margin-top: 4px; }
  .pinst { color: var(--accent-strong); }
  .pricing { margin: 0; padding-inline-start: 18px; color: var(--text-2); font-size: .85rem; display: flex; flex-direction: column; gap: 4px; }
  .status { font-weight: 650; font-size: .9rem; color: var(--accent-strong); }
  .status.warn { color: var(--danger); }
  .nbtns { display: flex; flex-wrap: wrap; gap: 8px; }
  .nbtns .btn { gap: 8px; }
  .row { display: flex; justify-content: space-between; gap: 12px; color: var(--text-2); min-height: 32px; align-items: center; }
</style>
