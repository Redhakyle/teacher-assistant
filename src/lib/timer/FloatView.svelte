<script lang="ts">
  import { t } from '../i18n';
  import Icon from '../ui/Icon.svelte';
  import { run, now, togglePause, skip } from '../stores/lessonTimer';
  import { position, clockText } from '../domain/lessonTimer';
  import StageCircle from './StageCircle.svelte';
  import { stageLabel } from './text';

  // Content of the floating window (float.ts). It fills the window, which the teacher can resize.
  let pos = $derived($run && position($run, $now));
  let paused = $derived($run?.runningSince === null);
  let time = $derived(pos ? clockText(pos.left) : '');
</script>

{#if $run && pos}
  {@const next = $run.stages[pos.index + 1]}
  <div class="float">
    <div class="space">
      <div class="circle">
        <StageCircle stages={$run.stages} active={pos.ended ? $run.stages.length : pos.index} used={pos.elapsed / $run.stages[pos.index].ms} />
        <strong class="clock num" class:long={time.length > 5} class:paused={paused && !pos.ended} dir="ltr" role="timer" aria-label={$t('timer.left')}>{time}</strong>
      </div>
    </div>
    <div class="side">
      <strong class="stage" dir="auto">{pos.ended ? $t('timer.done') : $stageLabel($run.stages[pos.index], pos.index)}</strong>
      {#if !pos.ended}
        <span class="next">{paused ? $t('timer.paused') : next ? $t('timer.next', { name: $stageLabel(next, pos.index + 1) }) : $run.mode === 'plan' ? $t('timer.last') : ''}</span>
        <div class="btns">
          <button class="btn" onclick={togglePause} title={$t(paused ? 'timer.resume' : 'timer.pause')} aria-label={$t(paused ? 'timer.resume' : 'timer.pause')}><Icon name={paused ? 'play' : 'pause'} size={22} /></button>
          <button class="btn ghost" onclick={skip} title={$t('timer.skip')} aria-label={$t('timer.skip')}><Icon name="skip" size={22} /></button>
        </div>
      {/if}
    </div>
  </div>
{/if}

<style>
  .float { height: 100vh; padding: 10px; display: flex; flex-direction: column; gap: 8px; background: var(--surface); overflow: hidden; }
  /* The circle takes the room that is left, and stays round in any window shape. */
  .space { flex: 1; min-width: 0; min-height: 0; container-type: size; display: grid; place-items: center; }
  .circle { position: relative; width: min(100cqw, 100cqh); container-type: inline-size; }
  .clock { position: absolute; inset: 0; display: grid; place-items: center; font-size: 16cqw; font-weight: 800; pointer-events: none; }
  .clock.long { font-size: 11.5cqw; }
  .clock.paused { opacity: .5; }
  .side { flex: none; min-width: 0; display: flex; flex-direction: column; align-items: center; justify-content: center; text-align: center; }
  .stage, .next { max-width: 100%; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
  .stage { font-size: 1.2rem; font-weight: 800; }
  .next { color: var(--text-2); font-size: .88rem; min-height: 1.45em; }
  .btns { display: flex; gap: 10px; margin-top: 6px; }
  .btns .btn { min-height: 42px; width: 64px; padding: 0; }
  @media (min-aspect-ratio: 5/4) {
    .float { flex-direction: row; gap: 12px; }
    .side { flex: 1; }
  }
</style>
