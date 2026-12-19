<script lang="ts">
  import Sheet from './Sheet.svelte';
  import Icon from './Icon.svelte';
  import PinPad from './PinPad.svelte';
  import { deleteReq } from '../stores/deleteFlow';
  import { t, type Key } from '../i18n';
  import { settings } from '../stores/settings';
  import { locked, unlocked } from '../stores/private';
  import { checkPin } from '../domain/private';
  import { normName } from '../domain/names';
  import { downloadBackup } from '../backup/download';
  import { toast } from '../stores/toast';
  import type { TrashCounts } from '../db/types';

  // Shared confirmation for every delete (see stores/deleteFlow.ts). Cancel has the focus; nothing is written here.
  let typed = $state('');
  let saved = $state(false);
  let saving = $state(false);
  let askPin = $state(false);
  let pinErr = $state('');
  let wrong = $state(0);
  let cancelBtn: HTMLButtonElement | undefined = $state();

  $effect(() => {
    if (!$deleteReq) return;
    typed = ''; saved = false; askPin = false; pinErr = '';
    // After the sheet focuses its panel (microtask), move focus to Cancel.
    const id = setTimeout(() => cancelBtn?.focus(), 30);
    return () => clearTimeout(id);
  });

  function done(v: boolean) { $deleteReq?.resolve(v); deleteReq.set(null); }

  const ORDER: (keyof TrashCounts)[] = ['groups', 'attendance', 'events', 'marks', 'caBases', 'seats', 'items', 'sessions', 'timetable', 'layouts', 'calendar'];
  let lines = $derived($deleteReq ? ORDER.filter((k) => ($deleteReq!.counts[k] ?? 0) > 0).map((k) => ({ k, n: $deleteReq!.counts[k]! })) : []);
  let nameOk = $derived(!$deleteReq?.requireName || normName(typed) === normName($deleteReq.requireName));

  // The backup holds Private lessons too, so the Private PIN (when set) is asked first, as on the Backup screen.
  async function backup() {
    if ($locked) { askPin = true; return; }
    saving = true;
    try { await downloadBackup(); saved = true; }
    catch (e) { console.error(e); toast($t('exp.failed')); }
    finally { saving = false; }
  }
  async function unlock(pin: string) {
    if (await checkPin(pin, $settings.pinHash ?? '')) { unlocked.set(true); askPin = false; pinErr = ''; await backup(); }
    else { wrong++; pinErr = $t('pin.wrong'); }
  }
</script>

{#if $deleteReq}
  <Sheet z={64} open={true} title={$deleteReq.title} onclose={() => done(false)}>
    <div class="body">
      <p class="lead">{$t('del.willGo')}</p>
      <ul class="what">
        {#if $deleteReq.counts.students}<li><strong>{$t('del.students', { n: $deleteReq.counts.students })}</strong></li>{/if}
        {#each lines as l (l.k)}<li>{$t(`del.${l.k}` as Key, { n: l.n })}</li>{/each}
      </ul>
      {#if $deleteReq.note}<p class="note">{$deleteReq.note}</p>{/if}
      <p class="hint"><Icon name="trash" size={16} /> {$t('del.trashNote')}</p>

      {#if askPin}
        <div class="pin section-private"><PinPad title={$t('pin.enterTitle')} error={pinErr} attempt={wrong} onsubmit={unlock} /></div>
      {:else}
        <button class="btn ghost" onclick={backup} disabled={saving || saved} aria-busy={saving}>
          <Icon name={saved ? 'check' : 'backup'} size={18} />{saved ? $t('del.backupDone') : $t('del.backup')}
        </button>
      {/if}

      {#if $deleteReq.requireName}
        <label class="field"><span>{$t('del.typeName', { name: $deleteReq.requireName })}</span>
          <input class="input" dir="auto" bind:value={typed} autocomplete="off" autocapitalize="off" spellcheck="false" />
        </label>
      {/if}

      <div class="row">
        <button class="btn ghost" bind:this={cancelBtn} onclick={() => done(false)}>{$t('common.cancel')}</button>
        <button class="btn danger" disabled={!nameOk} onclick={() => done(true)}><Icon name="trash" size={18} />{$deleteReq.ok}</button>
      </div>
    </div>
  </Sheet>
{/if}

<style>
  .body { display: flex; flex-direction: column; gap: 12px; }
  .lead { color: var(--text-2); }
  .what { margin: 0; padding-inline-start: 20px; display: flex; flex-direction: column; gap: 4px; }
  .what li::marker { color: var(--danger); }
  .note { color: var(--text-2); font-size: .88rem; background: var(--surface-2); border-radius: var(--r-sm); padding: 8px 12px; }
  .hint { color: var(--text-2); font-size: .85rem; display: flex; align-items: center; gap: 6px; }
  .pin { border-radius: var(--r-md); padding: 8px; }
  .row { display: flex; gap: 10px; margin-top: 4px; }
  .row .btn { flex: 1; }
  .danger { background: var(--danger); color: var(--on-strong); }
  .danger:disabled { opacity: .45; }
</style>
