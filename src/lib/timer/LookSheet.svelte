<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { PRESET_COLORS, textColorFor } from '../domain/schedule';
  import type { LessonStage } from '../db/types';
  import { STAGE_ICONS, STAGE_ICON_KEYS, iconLabel } from './icons';
  // Color and icon of one stage. Applied at once; the sheet stays open so both can be chosen.
  let { stage, onpick, onclose, z = 60 }: { z?: number; stage: LessonStage; onpick: (ch: { color?: string; icon?: string }) => void; onclose: () => void } = $props();
</script>

<Sheet open={true} title={$t('timer.look')} {onclose} {z}>
  <h3 id="tl-c">{$t('timer.color')}</h3>
  <div class="grid" role="group" aria-labelledby="tl-c">
    {#each PRESET_COLORS as c, i (c)}
      <button type="button" class="sw" aria-pressed={stage.color.toUpperCase() === c} aria-label={$t('color.preset', { n: i + 1 })}
              style="background:{c}; color:{textColorFor(c)}" onclick={() => onpick({ color: c })}>
        {#if stage.color.toUpperCase() === c}<Icon name="check" size={18} />{/if}
      </button>
    {/each}
  </div>
  <h3 id="tl-i">{$t('timer.icon')}</h3>
  <div class="grid" role="group" aria-labelledby="tl-i">
    {#each STAGE_ICON_KEYS as k (k)}
      <button type="button" class="ic" aria-pressed={stage.icon === k} aria-label={$t(iconLabel(k))} title={$t(iconLabel(k))} onclick={() => onpick({ icon: k })}>
        <Icon name={STAGE_ICONS[k]} />
      </button>
    {/each}
  </div>
</Sheet>

<style>
  h3 { font-size: .86rem; color: var(--text-2); margin: 10px 2px 8px; }
  .grid { display: grid; grid-template-columns: repeat(auto-fill, minmax(44px, 1fr)); gap: 10px; max-width: 420px; }
  button { aspect-ratio: 1; min-height: 44px; border: 0; padding: 0; display: grid; place-items: center; }
  .sw { border-radius: 50%; }
  .ic { border-radius: 14px; background: var(--surface-2); color: var(--text); }
  button[aria-pressed='true'] { outline: 3px solid var(--text); outline-offset: 2px; }
</style>
