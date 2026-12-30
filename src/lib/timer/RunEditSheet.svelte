<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t } from '../i18n';
  import { askConfirm } from '../stores/confirm';
  import { now, saveEdit } from '../stores/lessonTimer';
  import { MAX_STAGES, clockText, mergeEdit, moveStage, newStage, position, sameStages, setStage, type TimerRun } from '../domain/lessonTimer';
  import type { LessonStage } from '../db/types';
  import StageRow from './StageRow.svelte';
  import LookSheet from './LookSheet.svelte';
  import { stageLabel } from './text';

  // Change today's lesson while it runs. The timer goes on with the old stages until Apply; templates are not touched.
  let { run, onclose }: { run: TimerRun; onclose: () => void } = $props();
  // svelte-ignore state_referenced_locally
  const first: LessonStage[] = run.stages.slice(position(run, Date.now()).index).map(({ ms: _, ...s }) => s);
  let edited = $state.raw(first);
  let open = $state(true);
  let lookId = $state<string | null>(null);

  let pos = $derived(position(run, $now));
  let m = $derived(mergeEdit(run, edited, $now));
  let count = $derived(m.done.length + (m.current ? 1 : 0) + m.rest.length);
  let look = $derived([m.current, ...m.rest].find((s) => s && s.id === lookId));

  const change = (id: string) => (ch: Partial<LessonStage>) => { edited = setStage(edited, id, ch); };
  const withRest = (rest: LessonStage[]) => { edited = [...(m.current ? [m.current] : []), ...rest]; };
  const add = () => withRest([...m.rest, newStage([...m.done, ...edited])]);
  function apply() { saveEdit(edited); onclose(); }
  async function leave() {
    if (sameStages(edited, first) || (await askConfirm($t('timer.discardQ'), $t('timer.discard')))) onclose();
    else open = true; // the sheet closed itself: bring it back with the changes
  }
</script>

<Sheet bind:open title={$t('timer.editRun')} onclose={leave}>
  <p class="hint">{$t('timer.editHint')}</p>
  <ul>
    {#each m.done as s, i (s.id)}<li class="done"><s dir="auto">{$stageLabel(s, i)}</s><span class="sr-only">{$t('timer.finished')}</span></li>{/each}
    {#if m.current}
      {@const cur = m.current}
      <li>
        <p class="now">{$t('timer.now')} · <span class="num" dir="ltr">{clockText(pos.left)}</span></p>
        <StageRow stage={cur} index={m.done.length} {count} min={m.minMinutes} up={false} down={false} removable={false} onedit={change(cur.id)} onlook={() => (lookId = cur.id)}
                  onmove={run.mode === 'plan' ? () => {} : undefined} />
        {#if cur.minutes <= m.minMinutes && m.minMinutes > 1}<p class="hint">{$t('timer.editMin', { n: m.minMinutes })}</p>{/if}
      </li>
    {/if}
    {#each m.rest as s, i (s.id)}
      <li><StageRow stage={s} index={count - m.rest.length + i} {count} up={i > 0} removable={!!m.current || m.rest.length > 1} onedit={change(s.id)} onlook={() => (lookId = s.id)}
                    onmove={(d) => withRest(moveStage(m.rest, s.id, d))} onremove={() => withRest(m.rest.filter((x) => x.id !== s.id))} /></li>
    {/each}
  </ul>
  {#if run.mode === 'plan'}
    {#if count < MAX_STAGES}<button type="button" class="btn ghost add" onclick={add}><Icon name="plus" size={18} />{$t('timer.add')}</button>
    {:else}<p class="hint">{$t('timer.max', { n: MAX_STAGES })}</p>{/if}
  {/if}
  <div class="form-actions foot">
    <button type="button" class="btn ghost" onclick={leave}>{$t('common.cancel')}</button>
    <button type="button" class="btn" onclick={apply}>{$t('timer.apply')}</button>
  </div>
</Sheet>
{#if look}<LookSheet z={62} stage={look} onpick={change(look.id)} onclose={() => (lookId = null)} />{/if}

<style>
  .hint { color: var(--text-2); font-size: .88rem; }
  ul { list-style: none; margin: 8px 0 0; padding: 0; }
  li { padding: 12px 0; border-bottom: 1px solid var(--line); }
  .done { color: var(--text-2); overflow-wrap: anywhere; }
  .now { color: var(--accent); font-weight: 700; font-size: .88rem; margin-bottom: 6px; }
  .add { width: 100%; margin-top: 14px; }
  .foot { margin-top: 14px; }
</style>
