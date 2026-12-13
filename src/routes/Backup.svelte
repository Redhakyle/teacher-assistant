<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import { settings, updateSettings, reloadSettings } from '../lib/stores/settings';
  import { back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { askConfirm } from '../lib/stores/confirm';
  import { locked, unlocked } from '../lib/stores/private';
  import { checkPin } from '../lib/domain/private';
  import Segmented from '../lib/ui/Segmented.svelte';
  import PinPad from '../lib/ui/PinPad.svelte';
  import Icon from '../lib/ui/Icon.svelte';
  import { createBackup, parseBackup, restoreBackup, countLive, backupFileName, type BackupFile } from '../lib/backup/backup';
  import { download } from '../lib/export/report';
  import type { Key } from '../lib/i18n';

  const version = __APP_VERSION__;

  // A backup contains Private lessons too, so the PIN (when set) guards this screen.
  let pinErr = $state('');
  let wrong = $state(0);
  async function unlock(pin: string) {
    if (await checkPin(pin, $settings.pinHash ?? '')) { unlocked.set(true); pinErr = ''; }
    else { wrong++; pinErr = $t('pin.wrong'); }
  }

  let saving = $state(false);
  async function saveBackup(silent = false) {
    const b = await createBackup(version);
    const name = backupFileName(b);
    download(JSON.stringify(b), name, 'application/json');
    await updateSettings({ lastBackupAt: b.exportedAt });
    if (!silent) toast($t('bk.saved', { name: '\u200E' + name }));
  }
  async function onBackup() {
    saving = true;
    try { await saveBackup(); } catch (e) { console.error(e); toast($t('exp.failed')); } finally { saving = false; }
  }

  // ---------- restore ----------
  // Raw (not deeply reactive): the records go straight into IndexedDB, which cannot store Svelte proxies.
  let file = $state.raw<BackupFile | null>(null);
  let err = $state('');
  let mode = $state<'merge' | 'replace'>('merge');
  let safety = $state(true);
  let restoring = $state(false);
  let input: HTMLInputElement | undefined = $state();

  async function pick(e: Event) {
    const f = (e.target as HTMLInputElement).files?.[0];
    file = null; err = '';
    if (!f) return;
    const r = parseBackup(await f.text());
    if (r.ok) file = r.backup;
    else err = r.error === 'invalid' ? $t('bk.err.invalid', { detail: r.detail ?? '?' }) : $t(`bk.err.${r.error}` as Key);
  }

  let n = $derived(file ? countLive(file) : null);
  let hsRows = $derived(n ? [
    ['bk.n.classes', n.classes], ['bk.n.students', n.students], ['bk.n.photos', n.photos],
    ['bk.n.events', n.assessmentEvents], ['bk.n.attendance', n.attendanceRecords],
    ['bk.n.items', n.gradedItems], ['bk.n.marks', n.gradeEntries],
    ['bk.n.other', n.timetableSlots + n.seatingLayouts + n.calendarItems]
  ] as [Key, number][] : []);
  let vipRows = $derived(n ? [['bk.n.privStudents', n.privateStudents], ['bk.n.sessions', n.privateSessions], ['bk.n.payments', n.privatePayments]] as [Key, number][] : []);

  async function doRestore() {
    if (!file) return;
    if (mode === 'replace' && !(await askConfirm($t('bk.replaceQ'), $t('bk.replace'), { text: $t('bk.replaceText') }))) return;
    restoring = true;
    try {
      if (mode === 'replace' && safety) await saveBackup(true);
      const r = await restoreBackup(file, mode);
      await reloadSettings();
      toast($t('bk.restored', { n: r.written }));
      file = null;
      if (input) input.value = '';
    } catch (e) {
      console.error(e);
      toast($t('bk.failed'));
    } finally { restoring = false; }
  }
  const when = (ms: number) => $fmt.date(new Date(ms), { day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit' });
</script>

<div class="page">
  <div class="page-title">
    <button class="bk" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('bk.title')}</h1>
  </div>

  {#if $locked}
    <section class="card section-private">
      <p class="hint center">{$t('bk.locked')}</p>
      <PinPad title={$t('pin.enterTitle')} error={pinErr} attempt={wrong} onsubmit={unlock} />
    </section>
  {:else}
    <section class="card group">
      <h2><Icon name="backup" size={20} /> {$t('bk.download')}</h2>
      <p class="hint">{$t('bk.intro')}</p>
      <p class="status">{$settings.lastBackupAt ? $t('bk.last', { d: when($settings.lastBackupAt) }) : $t('bk.never')}</p>
      <button class="btn" onclick={onBackup} disabled={saving} aria-busy={saving}><Icon name="export" size={20} />{$t('bk.download')}</button>
      <p class="hint small">{$t('bk.syncNote')}</p>
    </section>

    <section class="card group">
      <h2><Icon name="sync" size={20} /> {$t('bk.restoreTitle')}</h2>
      <label class="btn ghost filebtn">
        <Icon name="plus" size={18} />{$t('bk.choose')}
        <input bind:this={input} type="file" accept=".json,application/json" onchange={pick} class="sr-only" />
      </label>
      {#if err}<p class="err" role="alert">{err}</p>{/if}

      {#if file && n}
        <div class="preview">
          <h3>{$t('bk.preview')}</h3>
          <p class="hint">{$t('bk.madeOn', { d: when(file.exportedAt) })}</p>
          <div class="cols">
            <div>
              <h4>{$t('bk.hs')}</h4>
              <dl>{#each hsRows as [k, v] (k)}<div><dt>{$t(k)}</dt><dd class="num">{v}</dd></div>{/each}</dl>
            </div>
            <div class="section-private vip">
              <h4><Icon name="private" size={16} /> {$t('bk.vip')}</h4>
              <dl>{#each vipRows as [k, v] (k)}<div><dt>{$t(k)}</dt><dd class="num">{v}</dd></div>{/each}</dl>
            </div>
          </div>
          {#if file.settings}<p class="hint">{$t('bk.settingsIncl')}</p>{/if}
        </div>

        <div class="field"><span class="lbl">{$t('bk.mode')}</span>
          <Segmented label={$t('bk.mode')} bind:value={mode} options={[{ value: 'merge', label: $t('bk.merge') }, { value: 'replace', label: $t('bk.replace') }]} />
        </div>
        <p class="hint" class:warn={mode === 'replace'}>{mode === 'merge' ? $t('bk.mergeHint') : $t('bk.replaceHint')}</p>
        {#if mode === 'replace'}
          <label class="check"><input type="checkbox" bind:checked={safety} /> <span>{$t('bk.safety')}</span></label>
        {/if}
        <button class="btn" class:danger={mode === 'replace'} onclick={doRestore} disabled={restoring} aria-busy={restoring}>
          <Icon name="sync" size={20} />{$t('bk.restore')}
        </button>
      {/if}
    </section>
  {/if}
</div>

<style>
  .bk { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: var(--surface); box-shadow: var(--shadow-1); display: grid; place-items: center; }
  .group { display: flex; flex-direction: column; gap: 12px; margin-bottom: 14px; }
  h2 { display: flex; align-items: center; gap: 8px; }
  .hint { color: var(--text-2); font-size: .88rem; }
  .hint.small { font-size: .82rem; }
  .hint.warn { color: var(--danger); font-weight: 600; }
  .center { text-align: center; margin-bottom: 8px; }
  .status { font-weight: 650; color: var(--accent-strong); }
  .btn { gap: 8px; }
  .btn.danger { background: var(--danger); color: var(--on-strong); }
  .filebtn { cursor: pointer; position: relative; }
  .filebtn:focus-within { outline: 3px solid var(--accent); outline-offset: 2px; }
  .err { color: var(--danger); font-weight: 600; font-size: .9rem; }
  .preview { background: var(--surface-2); border-radius: var(--r-md); padding: 12px; display: flex; flex-direction: column; gap: 8px; }
  .preview h3 { font-size: 1rem; }
  .cols { display: grid; grid-template-columns: repeat(auto-fit, minmax(200px, 1fr)); gap: 10px; }
  h4 { font-size: .9rem; margin-bottom: 4px; display: flex; align-items: center; gap: 6px; }
  .vip h4 { color: var(--accent-strong); }
  dl { margin: 0; display: flex; flex-direction: column; gap: 2px; }
  dl div { display: flex; justify-content: space-between; gap: 8px; font-size: .88rem; }
  dt { color: var(--text-2); }
  dd { margin: 0; font-weight: 700; }
  .check { display: flex; gap: 10px; align-items: center; min-height: 44px; font-size: .92rem; }
  .check input { width: 20px; height: 20px; accent-color: var(--accent); }
</style>
