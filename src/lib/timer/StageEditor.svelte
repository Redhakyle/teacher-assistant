<script lang="ts">
  import type { Snippet } from 'svelte';
  import { flip } from 'svelte/animate';
  import { t } from '../i18n';
  import Icon from '../ui/Icon.svelte';
  import { addStage, removeStage, moveStage, setStage, MAX_STAGES } from '../domain/lessonTimer';
  import type { LessonStage } from '../db/types';
  import StageCircle from './StageCircle.svelte';
  import StageRow from './StageRow.svelte';
  import LookSheet from './LookSheet.svelte';

  /** Circle + stage list, for today's lesson, a template, or (`single`) one plain timer. `action` = buttons under the circle. */
  let { stages, onchange, single = false, action }: { stages: LessonStage[]; onchange: (s: LessonStage[]) => void; single?: boolean; action: Snippet } = $props();

  let lookId = $state<string | null>(null);
  let look = $derived(stages.find((s) => s.id === lookId));
  const QUICK = [5, 10, 15, 20, 30, 45, 60];
  let list: HTMLUListElement | undefined = $state();
  async function add() {
    onchange(addStage(stages));
    await Promise.resolve();
    requestAnimationFrame(() => (list?.querySelector('li:last-child .name') as HTMLInputElement | null)?.focus());
  }
</script>

<div class="cols">
  <section class="card pre">
    <div class="circle"><StageCircle {stages} onchange={single ? undefined : onchange} /></div>
    {@render action()}
    {#if stages.length > 1}<p class="hint">{$t('timer.dragHint')}</p>{/if}
  </section>

  <section class="card">
    {#if single}
      <StageRow stage={stages[0]} index={0} count={1} onedit={(ch) => onchange(setStage(stages, stages[0].id, ch))} onlook={() => (lookId = stages[0].id)} />
      <div class="quick" role="group" aria-label={$t('timer.quick')}>
        {#each QUICK as n (n)}
          <button type="button" class:on={stages[0].minutes === n} aria-pressed={stages[0].minutes === n} onclick={() => onchange(setStage(stages, stages[0].id, { minutes: n }))}>{$t('timer.min', { n })}</button>
        {/each}
      </div>
    {:else}
      <h2>{$t('timer.stages')}</h2>
      <ul bind:this={list}>
        {#each stages as s, i (s.id)}
          <li animate:flip={{ duration: 180 }}>
            <StageRow stage={s} index={i} count={stages.length} onedit={(ch) => onchange(setStage(stages, s.id, ch))} onlook={() => (lookId = s.id)}
                      onmove={(d) => onchange(moveStage(stages, s.id, d))} onremove={() => onchange(removeStage(stages, s.id))} />
          </li>
        {/each}
      </ul>
      {#if stages.length < MAX_STAGES}<button type="button" class="btn ghost add" onclick={add}><Icon name="plus" size={18} />{$t('timer.add')}</button>
      {:else}<p class="hint">{$t('timer.max', { n: MAX_STAGES })}</p>{/if}
    {/if}
  </section>
</div>

{#if look}<LookSheet stage={look} onpick={(ch) => onchange(setStage(stages, look.id, ch))} onclose={() => (lookId = null)} />{/if}

<style>
  .cols { display: grid; gap: 14px; }
  .cols > * { min-width: 0; }
  .pre { display: flex; flex-direction: column; gap: 14px; }
  .circle { width: min(100%, 270px); margin-inline: auto; }
  .hint { color: var(--text-2); font-size: .85rem; text-align: center; }
  ul { list-style: none; margin: 6px 0 0; padding: 0; }
  li { padding: 12px 0; border-bottom: 1px solid var(--line); background: var(--surface); }
  .add { width: 100%; margin-top: 14px; }
  .quick { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 16px; }
  .quick button { min-height: 44px; padding: 0 16px; border-radius: 999px; border: 0; background: var(--surface-2); font-weight: 650; }
  .quick button.on { background: var(--accent-soft); color: var(--accent-strong); }
  @media (min-width: 900px) {
    .cols { grid-template-columns: 320px minmax(0, 1fr); align-items: start; }
    .pre { position: sticky; top: 16px; }
  }
</style>
