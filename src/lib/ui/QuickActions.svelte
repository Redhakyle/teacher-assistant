<script lang="ts">
  import Sheet from './Sheet.svelte';
  import Icon, { type IconName } from './Icon.svelte';
  import { t, type Key } from '../i18n';
  import { go } from '../stores/router';
  import { toast } from '../stores/toast';
  import { route } from '../stores/router';
  import { openSheet } from '../stores/sheets';
  import { get } from 'svelte/store';
  import { locked } from '../stores/private';

  let { open = $bindable(false) }: { open: boolean } = $props();

  // Targets get wired to real forms in Phases 2, 5 and 6.
  const actions: { key: Key; icon: IconName; tone: string; to: string; ready: boolean }[] = [
    { key: 'quick.addClass', icon: 'classes', tone: 'mint', to: 'classes', ready: true },
    { key: 'quick.addStudent', icon: 'user', tone: 'blue', to: 'classes', ready: true },
    { key: 'quick.addReminder', icon: 'bell', tone: 'lilac', to: 'calendar', ready: true },
    { key: 'quick.addSession', icon: 'clock', tone: 'yellow', to: 'private', ready: true },
    { key: 'quick.recordPayment', icon: 'payment', tone: 'orange', to: 'private', ready: true },
    { key: 'quick.timer', icon: 'timer', tone: 'teal', to: 'timer', ready: true }
  ];
  function pick(a: (typeof actions)[number]) {
    open = false;
    if (a.key === 'quick.addClass') return openSheet({ kind: 'class' });
    if (a.key === 'quick.addReminder') return openSheet({ kind: 'calendar' });
    if (a.key === 'quick.addSession' || a.key === 'quick.recordPayment') {
      // Private forms open only once the Private section is unlocked (when a PIN is set).
      if (get(locked)) { go('private'); return toast($t('pin.unlockFirst')); }
      const sid = $route.path === 'vip' ? $route.parts[1] : undefined;
      if ($route.path !== 'vip') go('private');
      return openSheet({ kind: a.key === 'quick.addSession' ? 'privSession' : 'privPayment', studentId: sid });
    }
    if (a.key === 'quick.addStudent') {
      // On a class page, the new student goes into that class.
      return openSheet({ kind: 'student', classId: $route.path === 'class' ? $route.parts[1] : undefined });
    }
    go(a.to);
    if (!a.ready) toast($t('common.comingSoon'));
  }
</script>

<Sheet bind:open title={$t('quick.title')}>
  <div class="grid">
    {#each actions as a (a.key)}
      <button class="qa" style="--tile:var(--{a.tone}); --ink:var(--{a.tone}-ink)" onclick={() => pick(a)}>
        <span class="b"><Icon name={a.icon} size={22} /></span>
        <span class="l">{$t(a.key)}</span>
        {#if a.key === 'quick.addSession' || a.key === 'quick.recordPayment'}<span class="vip"><Icon name="private" size={14} /></span>{/if}
      </button>
    {/each}
  </div>
</Sheet>

<style>
  .grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
  .qa {
    position: relative; min-height: 88px; border: 0; border-radius: var(--r-md); background: var(--tile); color: var(--text);
    display: flex; flex-direction: column; align-items: flex-start; justify-content: space-between; gap: 10px; padding: 14px; text-align: start; font-weight: 650;
    transition: transform var(--dur) var(--ease);
  }
  .qa:active { transform: scale(.97); }
  .b { width: 40px; height: 40px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; }
  .vip { position: absolute; top: 12px; inset-inline-end: 12px; color: var(--gold); }
</style>
