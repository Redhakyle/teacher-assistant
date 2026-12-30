<script lang="ts">
  import { t } from '../i18n';
  import Icon from '../ui/Icon.svelte';
  import { textColorFor } from '../domain/schedule';
  import { MAX_MINUTES, MAX_STAGE_NAME, MIN_MINUTES, parseMinutes } from '../domain/lessonTimer';
  import type { LessonStage } from '../db/types';
  import { stageIcon } from './icons';
  import { stageLabel } from './text';

  // One stage: color/icon, name, minutes, and (in a lesson plan) move and remove.
  let { stage, index, count, onedit, onlook, onmove, onremove, up = index > 0, down = index < count - 1, removable = count > 1, min = MIN_MINUTES }: {
    stage: LessonStage; index: number; count: number;
    onedit: (ch: Partial<LessonStage>) => void; onlook: () => void; onmove?: (d: -1 | 1) => void; onremove?: () => void;
    /** Running lesson: the current stage keeps its place, and cannot be shorter than `min`. */
    up?: boolean; down?: boolean; removable?: boolean; min?: number;
  } = $props();
  let label = $derived($stageLabel(stage, index));

  function typed(e: Event) { const n = parseMinutes((e.currentTarget as HTMLInputElement).value); if (n !== null) onedit({ minutes: n }); }
  // Leaving the box empty or wrong puts the last good number back.
  function tidy(e: Event) {
    if (stage.minutes < min) onedit({ minutes: min }); (e.currentTarget as HTMLInputElement).value = String(Math.max(min, stage.minutes));
  }
</script>

<div class="row" role="group" aria-label={label}>
  <button type="button" class="look" style="background:{stage.color}; color:{textColorFor(stage.color)}" onclick={onlook} aria-label={$t('timer.look')} title={$t('timer.look')}>
    <Icon name={stageIcon(stage.icon)} size={22} />
  </button>
  <input class="input name" dir="auto" maxlength={MAX_STAGE_NAME} value={stage.name} placeholder={onmove ? label : $t('timer.nameOptional')} aria-label={$t('timer.stageName')}
         oninput={(e) => onedit({ name: e.currentTarget.value })} />
  <div class="tools">
    <div class="step">
      <button type="button" onclick={() => onedit({ minutes: stage.minutes - 1 })} disabled={stage.minutes <= min} aria-label={$t('timer.less')}><Icon name="minus" size={18} /></button>
      <input class="num" inputmode="numeric" autocomplete="off" maxlength="3" value={stage.minutes} aria-label={$t('timer.minutes')}
             onfocus={(e) => e.currentTarget.select()} oninput={typed} onblur={tidy} />
      <button type="button" onclick={() => onedit({ minutes: stage.minutes + 1 })} disabled={stage.minutes >= MAX_MINUTES} aria-label={$t('timer.moreMin')}><Icon name="plus" size={18} /></button>
    </div>
    {#if onmove}
      <button type="button" class="mini" onclick={() => onmove(-1)} disabled={!up} aria-label={$t('timer.up')} title={$t('timer.up')}><Icon name="up" size={20} /></button>
      <button type="button" class="mini" onclick={() => onmove(1)} disabled={!down} aria-label={$t('timer.down')} title={$t('timer.down')}><Icon name="down" size={20} /></button>
      <button type="button" class="mini del" onclick={onremove} disabled={!removable} aria-label={$t('timer.remove')} title={$t('timer.remove')}><Icon name="trash" size={20} /></button>
    {/if}
  </div>
</div>

<style>
  .row { display: flex; flex-wrap: wrap; align-items: center; gap: 8px 10px; }
  .look { width: var(--tap); height: var(--tap); border-radius: 14px; border: 0; padding: 0; display: grid; place-items: center; flex: none; }
  .name { flex: 1 1 170px; width: 0; min-width: 0; }
  .tools { display: flex; align-items: center; gap: 2px; margin-inline-start: auto; }
  .step { display: flex; align-items: center; background: var(--surface-2); border-radius: 999px; margin-inline-end: 4px; }
  .step button { width: 44px; height: 44px; border: 0; border-radius: 50%; background: none; display: grid; place-items: center; padding: 0; }
  .step input { width: 46px; height: 44px; border: 0; background: none; text-align: center; font-weight: 750; padding: 0; border-radius: 8px; }
  .mini { width: 44px; height: 44px; border: 0; border-radius: 50%; background: none; color: var(--text-2); display: grid; place-items: center; padding: 0; }
  .mini:hover { background: var(--surface-2); }
  .del { color: var(--danger); }
  button:disabled { opacity: .3; cursor: default; }
</style>
