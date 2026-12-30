<script lang="ts">
  import { t } from '../i18n';
  import { route, go } from '../stores/router';
  import { run, now, tick, stop } from '../stores/lessonTimer';
  import { position, clockText } from '../domain/lessonTimer';
  import { textColorFor } from '../domain/schedule';
  import Icon from '../ui/Icon.svelte';
  import { stageIcon } from './icons';
  import { stageLabel } from './text';

  // A lesson is running and the teacher is on another page: stage and time, tap to go back to the timer.
  // In the page flow like ReminderBanner, so it never covers anything.
  let show = $derived(!!$run && $route.path !== 'timer');
  $effect(() => {
    if (!show) return;
    tick();
    const h = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(h); document.removeEventListener('visibilitychange', tick); };
  });
  let pos = $derived($run && position($run, $now));
</script>

{#if show && $run && pos}
  {@const stage = $run.stages[pos.index]}
  <div class="mini">
    <button class="open" onclick={() => go('timer')} title={$t('timer.openRun')}>
      <span class="ic" style="background:{stage.color}; color:{textColorFor(stage.color)}"><Icon name={pos.ended ? 'check' : $run.runningSince === null ? 'pause' : stageIcon(stage.icon)} size={18} /></span>
      <span class="nm"><bdi>{pos.ended ? $t('timer.done') : $stageLabel(stage, pos.index)}</bdi></span>
      {#if !pos.ended}<strong class="num" class:paused={$run.runningSince === null} dir="ltr">{clockText(pos.left)}</strong>{/if}
      <span class="sr-only">{$t('timer.openRun')}</span>
    </button>
    {#if pos.ended}<button class="x" onclick={stop} aria-label={$t('common.close')}><Icon name="close" size={18} /></button>{/if}
  </div>
{/if}

<style>
  .mini { margin: calc(8px + env(safe-area-inset-top)) 12px 0; max-width: 640px; display: flex; align-items: center;
    background: var(--surface); border-radius: 999px; box-shadow: var(--shadow-1); }
  @media (min-width: 900px) { .mini { margin-inline: auto; } }
  .open { flex: 1; min-width: 0; min-height: 44px; border: 0; background: none; border-radius: 999px; padding: 0 18px 0 6px; padding-inline: 6px 18px;
    display: flex; align-items: center; gap: 10px; text-align: start; }
  .ic { width: 32px; height: 32px; border-radius: 50%; display: grid; place-items: center; flex: none; }
  .nm { flex: 1; min-width: 0; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; font-weight: 650; }
  strong { font-size: 1.1rem; }
  .paused { opacity: .5; }
  .x { width: 44px; height: 44px; border-radius: 50%; border: 0; background: none; display: grid; place-items: center; flex: none; }
</style>
