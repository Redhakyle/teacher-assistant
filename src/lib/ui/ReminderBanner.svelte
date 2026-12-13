<script lang="ts">
  import { slide } from 'svelte/transition';
  import { t, type Key } from '../i18n';
  import { pending, dismiss } from '../stores/reminders';
  import { route, go } from '../stores/router';
  import Icon from './Icon.svelte';
  // In-app reminder banner: anything due shows when the app opens (and while it stays open).
  // Hidden on the calendar (it has its own list) and in the Private section (High School items stay out of it).
  let show = $derived($pending.length > 0 && $route.path !== 'calendar' && $route.path !== 'private' && $route.path !== 'vip');
  let first = $derived($pending[0]);
</script>

{#if show && first}
  <div class="banner" role="status" transition:slide={{ duration: 200 }}>
    <span class="ic"><Icon name="bell" size={20} /></span>
    <button class="txt" onclick={() => go('calendar')}>
      <strong><bdi>{first.item.title}</bdi></strong>
      <span>{$t(`reminder.${first.kind}` as Key)}{first.item.time ? ' · ' : ''}{#if first.item.time}<span dir="ltr">{first.item.time}</span>{/if}{$pending.length > 1 ? ' · ' + $t('reminder.more', { n: $pending.length - 1 }) : ''}</span>
    </button>
    <button class="x" onclick={() => dismiss($pending.map((r) => r.key))} aria-label={$t('cal.dismissAll')}><Icon name="close" size={18} /></button>
  </div>
{/if}

<style>
  /* In the page flow at the top, so it never covers the header or its buttons. */
  .banner { margin: calc(10px + env(safe-area-inset-top)) 12px 4px; max-width: 640px;
    display: flex; align-items: center; gap: 10px; background: var(--hero); color: var(--on-hero); border-radius: var(--r-md); padding: 8px 8px 8px 12px; box-shadow: var(--shadow-2); }
  @media (min-width: 900px) { .banner { margin-inline: auto; } }
  .ic { width: 36px; height: 36px; border-radius: 50%; background: var(--accent); color: var(--on-accent); display: grid; place-items: center; flex: none; }
  .txt { flex: 1; min-width: 0; border: 0; background: none; color: inherit; text-align: start; display: flex; flex-direction: column; padding: 0; min-height: 44px; justify-content: center; }
  .txt strong { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .txt span { font-size: .8rem; opacity: .8; }
  .x { width: 44px; height: 44px; border-radius: 50%; border: 0; background: rgba(255,255,255,.12); color: inherit; display: grid; place-items: center; flex: none; }
</style>
