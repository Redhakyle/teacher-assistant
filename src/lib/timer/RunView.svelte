<script lang="ts">
  import { innerWidth, innerHeight } from 'svelte/reactivity/window';
  import { t } from '../i18n';
  import Icon, { type IconName } from '../ui/Icon.svelte';
  import Sheet from '../ui/Sheet.svelte';
  import { askConfirm } from '../stores/confirm';
  import { sheetsOpen } from '../stores/sheets';
  import { toast } from '../stores/toast';
  import { now, tick, stop, togglePause, skip, plusMinute, restart, muted } from '../stores/lessonTimer';
  import { position, clockText, canAddMinute, type TimerRun } from '../domain/lessonTimer';
  import { textColorFor } from '../domain/schedule';
  import StageCircle from './StageCircle.svelte';
  import RunEditSheet from './RunEditSheet.svelte';
  import { stageIcon } from './icons';
  import { minText, stageLabel } from './text';
  import { floatSupported, floatOpen, openFloat, closeFloat } from './float';
  import { soundBlocked, soundSupported } from './sound';
  import { awake } from './wakeLock';

  // The running lesson. The buttons have their own place in the layout: nothing ever lies over the stage list.
  let { run }: { run: TimerRun } = $props();
  $effect(() => {
    tick();
    const h = setInterval(tick, 250);
    document.addEventListener('visibilitychange', tick);
    return () => { clearInterval(h); document.removeEventListener('visibilitychange', tick); };
  });
  let pos = $derived(position(run, $now));
  let next = $derived(run.stages[pos.index + 1]);
  let paused = $derived(run.runningSince === null && !pos.ended);
  let time = $derived(clockText(pos.left));
  let restarting = $state(false);
  let editing = $state(false);

  async function float() {
    if ($floatOpen) closeFloat();
    else if (!(await openFloat())) toast($t('timer.floatFailed'));
  }
  async function end() { if (pos.ended || (await askConfirm($t('timer.stopQ'), $t('timer.stop')))) stop(); }
  async function askRestart() {
    if (run.stages.length > 1) restarting = true;
    else if (await askConfirm($t('timer.restartQ'), $t('timer.restart'), { danger: false })) restart('all');
  }
  function doRestart(what: 'stage' | 'all') { restart(what); restarting = false; }

  // ---------- big screen: fills the window, plus the browser's full screen where it exists ----------
  let big = $state(false);
  let wide = $derived((innerWidth.current ?? 0) >= 900 || (big && (innerWidth.current ?? 0) > (innerHeight.current ?? 0)));
  async function toggleBig() {
    big = !big;
    try {
      if (!big) { if (document.fullscreenElement) await document.exitFullscreen(); return; }
      await document.documentElement.requestFullscreen?.(); // the whole page, so sheets still open above it
      // The installed app is locked to portrait: ask for a wide view on phones.
      if (matchMedia('(pointer: coarse)').matches) await (screen.orientation as ScreenOrientation & { lock?: (o: string) => Promise<void> })?.lock?.('landscape');
    } catch { /* not allowed on this device: the window is still filled */ }
  }
  $effect(() => {
    // Leaving full screen with Esc or the phone's back gesture.
    const h = () => { if (!document.fullscreenElement) big = false; };
    document.addEventListener('fullscreenchange', h);
    return () => { document.removeEventListener('fullscreenchange', h); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); };
  });
  function onkey(e: KeyboardEvent) { if (e.key === 'Escape' && big && !$sheetsOpen && !document.fullscreenElement) big = false; }

  // Keep the current stage in view, scrolling only the list and never the page.
  let list: HTMLOListElement | undefined = $state();
  $effect(() => {
    const el = list?.children[pos.index] as HTMLElement | undefined;
    void wide; void big;
    if (list && el) list.scrollTop = el.offsetTop - (list.clientHeight - el.offsetHeight) / 2;
  });
</script>

<svelte:window onkeydown={onkey} />

{#snippet tool(icon: IconName, label: string, onclick: () => void)}
  <button class="tool" {onclick}><Icon name={icon} size={22} /><span>{label}</span></button>
{/snippet}

<section class="run" class:card={!big} class:big class:wide class:single={run.stages.length === 1}>
  <div class="circle"><StageCircle stages={run.stages} active={pos.ended ? run.stages.length : pos.index} used={pos.elapsed / run.stages[pos.index].ms} /></div>
  <strong class="clock num" class:long={time.length > 5} class:paused dir="ltr" role="timer" aria-label={$t('timer.left')}>{time}</strong>
  <div class="txt" aria-live="polite">
    {#if run.title}<p class="ttl" dir="auto">{run.title}</p>{/if}
    {#if pos.ended}<h2>{$t('timer.done')}</h2>
    {:else}
      <h2 dir="auto">{$stageLabel(run.stages[pos.index], pos.index)}</h2>
      {#if run.mode === 'plan'}<p>{next ? $t('timer.next', { name: $stageLabel(next, pos.index + 1) }) : $t('timer.last')}</p>{/if}
    {/if}
  </div>

  <div class="btns">
    <div class="main">
      {#if !pos.ended}
        <button class="btn" onclick={togglePause}><Icon name={paused ? 'play' : 'pause'} size={20} />{$t(paused ? 'timer.resume' : 'timer.pause')}</button>
        <button class="btn ghost" onclick={skip}><Icon name="skip" size={20} />{$t('timer.skip')}</button>
      {/if}
      <button class="btn ghost" onclick={plusMinute} disabled={!canAddMinute(run, $now)} aria-label={$t('timer.plus1Long')} title={$t('timer.plus1Long')}>{$t('timer.plus1')}</button>
    </div>
    <div class="tools">
      {@render tool('restart', $t('timer.restart'), askRestart)}
      {#if soundSupported}{@render tool($muted ? 'mute' : 'sound', $t($muted ? 'timer.unmute' : 'timer.mute'), () => muted.set(!$muted))}{/if}
      {@render tool(big ? 'shrink' : 'expand', $t(big ? 'timer.bigClose' : 'timer.big'), toggleBig)}
      {#if floatSupported && (!pos.ended || $floatOpen)}{@render tool('float', $t($floatOpen ? 'timer.floatClose' : 'timer.float'), float)}{/if}
      {#if !pos.ended}{@render tool('edit', $t('timer.edit'), () => (editing = true))}{/if}
      {@render tool(pos.ended ? 'back' : 'stop', $t(pos.ended ? 'timer.backSetup' : 'timer.stop'), end)}
    </div>
    <!-- Any tap or click turns the sound on; the text only says so. -->
    <p class="note">{#if $soundBlocked && !pos.ended}<strong>{$t('timer.soundTap')}</strong>{:else if paused}{$t('timer.paused')}{:else if $awake}{$t('timer.awake')}{/if}</p>
  </div>

  {#if run.stages.length > 1}
    <ol class="list" bind:this={list} aria-label={$t('timer.stages')}>
      {#each run.stages as s, i (s.id)}
        {@const done = pos.ended || i < pos.index}
        <li class:done class:on={!pos.ended && i === pos.index} aria-current={!pos.ended && i === pos.index ? 'step' : undefined}>
          <span class="ic" style="background:{s.color}; color:{textColorFor(s.color)}"><Icon name={done ? 'check' : stageIcon(s.icon)} size={18} /></span>
          <span class="nm"><bdi>{$stageLabel(s, i)}</bdi></span>
          {#if done}<span class="sr-only">{$t('timer.finished')}</span>{/if}
          <span class="mn">{$minText(s.minutes)}</span>
        </li>
      {/each}
    </ol>
  {/if}
</section>

{#if restarting}
  <Sheet open={true} title={$t('timer.restartQ')} onclose={() => (restarting = false)}>
    <div class="form-actions">
      <button class="btn ghost" onclick={() => doRestart('stage')}>{$t('timer.restartStage')}</button>
      <button class="btn ghost" onclick={() => doRestart('all')}>{$t('timer.restartAll')}</button>
    </div>
  </Sheet>
{/if}
{#if editing}<RunEditSheet {run} onclose={() => (editing = false)} />{/if}

<style>
  /* Phone: one column, the time inside the circle. */
  .run { display: grid; gap: 12px; justify-items: center; text-align: center; grid-template: 'circle' auto 'txt' auto 'btns' auto 'list' auto / minmax(0, 1fr); }
  .circle { grid-area: circle; width: min(100%, 210px, 40vh); }
  .clock { grid-area: circle; place-self: center; font-size: min(2.3rem, 6.6vh); line-height: 1; font-weight: 800; pointer-events: none; }
  .clock.long { font-size: min(1.6rem, 4.6vh); }
  .clock.paused { opacity: .5; }
  .txt { grid-area: txt; min-width: 0; max-width: 100%; }
  .ttl { color: var(--text-2); font-weight: 650; font-size: .9rem; overflow-wrap: anywhere; }
  h2 { font-size: 1.6rem; line-height: 1.2; overflow-wrap: anywhere; }
  .txt p:not(.ttl) { color: var(--text-2); font-size: 1.05rem; margin-top: 4px; overflow-wrap: anywhere; }

  .btns { grid-area: btns; width: 100%; display: flex; flex-direction: column; align-items: center; gap: 8px; }
  .main, .tools { display: flex; flex-wrap: wrap; justify-content: center; gap: 8px; }
  .main { gap: 6px; }
  .main .btn { padding: 0 13px; gap: 6px; font-size: .95rem; }
  .tools { gap: 0; flex-wrap: nowrap; width: 100%; max-width: 420px; }
  .tool { flex: 1 1 0; min-width: 0; min-height: 52px; padding: 4px 1px; border: 0; border-radius: 14px; background: none; color: var(--text); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 3px; font-size: .7rem; font-weight: 650; }
  .tool:hover { background: var(--surface-2); }
  .note { color: var(--text-2); font-size: .85rem; min-height: 1.45em; }
  .note strong { color: var(--accent); }

  .list { grid-area: list; position: relative; list-style: none; margin: 0; padding: 0; width: 100%; text-align: start; }
  li { display: flex; align-items: center; gap: 12px; padding: 7px 10px; border-radius: 14px; }
  li.on { background: var(--accent-soft); font-weight: 750; }
  .ic { width: 32px; height: 32px; border-radius: 10px; display: grid; place-items: center; flex: none; }
  .nm { flex: 1; min-width: 0; overflow-wrap: anywhere; }
  .mn { color: var(--text-2); white-space: nowrap; font-size: .9em; }
  .done .ic { opacity: .4; }
  .done .nm { text-decoration: line-through; color: var(--text-2); }

  /* Laptop: circle on one side, time and list on the other, the buttons in their own row below. Only the list scrolls. */
  .wide { grid-template: 'circle clock' auto 'circle txt' auto 'circle list' minmax(118px, 1fr) 'btns btns' auto / minmax(0, 1fr) minmax(0, 1.1fr); column-gap: 28px; min-height: max(420px, calc(100dvh - 152px)); }
  .wide .circle { align-self: center; width: min(100%, 100dvh - 312px); }
  .wide .clock { grid-area: clock; font-size: min(8vw, 17vh); }
  .wide .clock.long { font-size: min(6vw, 17vh); }
  .wide .list { overflow-y: auto; align-self: stretch; contain: size; } /* takes the room that is left, at least two stages */
  .wide.single { grid-template-rows: 1fr auto 1fr auto; }
  .wide.single .clock { align-self: end; }
  .wide .main { gap: 8px; }
  .wide .main .btn { padding: 0 20px; gap: 8px; font-size: 1rem; }
  .wide .tools { width: auto; max-width: none; flex-wrap: wrap; gap: 2px; }
  .wide .tool { flex: none; flex-direction: row; gap: 7px; min-height: 44px; padding: 0 12px; border-radius: 999px; font-size: .9rem; }

  /* Narrow window: small labels under the icons keep the tools on one row. */
  @media (max-width: 1099px) {
    .wide:not(.big) .tools { width: 100%; max-width: 560px; flex-wrap: nowrap; }
    .wide:not(.big) .tool { flex: 1 1 0; flex-direction: column; gap: 3px; min-height: 52px; padding: 4px 1px; border-radius: 14px; font-size: .75rem; }
  }

  /* Above the side bar (40) and the phone's bottom bar (50), below the sheets (60). */
  .big { position: fixed; inset: 0; z-index: 55; min-height: 0; background: var(--surface); overflow: hidden;
    padding: calc(14px + env(safe-area-inset-top)) calc(18px + env(safe-area-inset-right)) calc(10px + env(safe-area-inset-bottom)) calc(18px + env(safe-area-inset-left)); }
  .big:not(.wide) { grid-template-rows: auto auto auto minmax(0, 1fr); }
  .big:not(.wide) .circle { width: min(100%, 38vh); }
  .big:not(.wide) .clock { font-size: min(13vw, 6.4vh); }
  .big:not(.wide) .clock.long { font-size: min(9vw, 4.4vh); }
  .big .list { overflow-y: auto; align-self: stretch; }
  .big.wide { row-gap: 1vh; grid-template-rows: auto auto minmax(0, 1fr) auto; }
  .big.wide.single { grid-template-rows: 1fr auto 1fr auto; }
  .big.wide .circle { width: min(100%, 100dvh - 150px); }
  .big.wide .clock { font-size: min(15vw, 30vh); }
  .big.wide .clock.long { font-size: min(11vw, 30vh); }
  .big.wide h2 { font-size: clamp(1.3rem, 6vh, 4rem); }
  .big.wide .txt p:not(.ttl) { font-size: clamp(.95rem, 3.4vh, 2rem); margin: 0; }
  .big.wide .list { font-size: clamp(.95rem, 3vh, 1.7rem); }
  /* A phone on its side is very low: one row of buttons, icons only. */
  @media (max-height: 480px) {
    .big.wide .circle { width: min(100%, 100dvh - 90px); }
    .big.wide .btns { flex-direction: row; justify-content: center; }
    .big.wide .tool span, .big.wide .ttl { display: none; }
    .big.wide .main, .big.wide .tools { flex-wrap: nowrap; }
    .big.wide .main .btn { min-height: 44px; }
    .big.wide .tool { min-width: 44px; padding: 0 10px; }
    .big.wide .note { display: none; }
  }
</style>
