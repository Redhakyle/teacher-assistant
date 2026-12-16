<script lang="ts">
  import { fly, fade } from 'svelte/transition';
  import { t, type Key } from '../i18n';
  import { sheetsOpen } from '../stores/sheets';
  import { BANDS, bandRange, type BandId } from './bands';
  import type { MarkRow } from './analytics';
  import { bandStudents, fromTwenty, type ListSort } from './donut';
  import StudentChip from '../ui/StudentChip.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';

  /**
   * Students of one mark band (or the not-graded ones) for one assessment.
   * Phone: bottom sheet, swipe down on its handle/header to close. Laptop (900px+): side panel at the
   * inline end, swipe toward that edge to close. Esc, the close button or the scrim also close it.
   * Focus moves into the panel, Tab stays inside, and focus returns to the control that opened it.
   * Default order = the class's pasted order; "By mark" = highest first. Avatars follow the device toggle.
   */
  type Who = { id: string; name: string; photo?: string; order?: number };
  let { band, title, ids, rows, max, byId, sort = $bindable('list'), onclose }: {
    band: BandId | 'none'; title: string; ids: readonly string[]; rows: readonly MarkRow[]; max: number;
    byId: ReadonlyMap<string, Who>; sort?: ListSort; onclose: () => void;
  } = $props();

  let list = $derived(bandStudents(ids, rows, byId, sort));
  let def = $derived(band === 'none' ? null : BANDS.find((b) => b.id === band)!);
  let heading = $derived(def ? $t(`an.band.${def.id}` as Key) : $t('an.notGradedTitle'));
  const fmt = (x: number) => String(Math.round(x * 100) / 100);

  const wide = matchMedia('(min-width: 900px)').matches;
  const rtl = document.documentElement.dir === 'rtl';
  // The panel slides in from the inline end on a laptop (right in English, left in Arabic), from below on a phone.
  const flyIn = wide ? { x: rtl ? -420 : 420, duration: 220 } : { y: 360, duration: 240 };

  let panel: HTMLDivElement | undefined = $state();
  const opener = document.activeElement as HTMLElement | null;
  $effect(() => {
    sheetsOpen.update((n) => n + 1);
    queueMicrotask(() => panel?.focus());
    return () => { sheetsOpen.update((n) => n - 1); opener?.focus?.(); };
  });

  function onkey(e: KeyboardEvent) {
    if (e.key === 'Escape') { e.preventDefault(); onclose(); return; }
    if (e.key !== 'Tab' || !panel) return;
    // Keep Tab inside the panel (modal).
    const f = [...panel.querySelectorAll<HTMLElement>('button, [href], input, select, [tabindex]:not([tabindex="-1"])')].filter((el) => !el.hasAttribute('disabled'));
    if (!f.length) return;
    const first = f[0], last = f[f.length - 1];
    if (e.shiftKey && (document.activeElement === first || document.activeElement === panel)) { e.preventDefault(); last.focus(); }
    else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
  }

  // Swipe to close: drag the handle/header down (phone) or toward the panel's edge (laptop).
  let drag = $state(0);
  let start: { x: number; y: number; id: number } | null = null;
  function down(e: PointerEvent) {
    if ((e.target as Element).closest('button')) return;
    start = { x: e.clientX, y: e.clientY, id: e.pointerId };
    try { (e.currentTarget as Element).setPointerCapture(e.pointerId); } catch { /* pointer already gone */ }
  }
  function move(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    const d = wide ? (e.clientX - start.x) * (rtl ? -1 : 1) : e.clientY - start.y;
    drag = Math.max(0, d);
  }
  function up(e: PointerEvent) {
    if (!start || e.pointerId !== start.id) return;
    start = null;
    if (drag > 80) onclose(); else drag = 0;
  }
  let dragStyle = $derived(drag ? `transform: translate${wide ? 'X' : 'Y'}(${wide && rtl ? -drag : drag}px); transition: none;` : '');
</script>

<svelte:window onkeydown={onkey} />
<div class="scrim" transition:fade={{ duration: 150 }} onclick={onclose} aria-hidden="true"></div>
<div class="panel" class:wide role="dialog" aria-modal="true" aria-labelledby="bs-h" tabindex="-1" bind:this={panel}
     style={dragStyle} transition:fly={flyIn}>
  <div class="top" onpointerdown={down} onpointermove={move} onpointerup={up} onpointercancel={up} role="presentation">
    <div class="grab" aria-hidden="true"></div>
    <header>
      {#if def}<span class="sw" style="background:var(--band-{def.id})" aria-hidden="true">{def.symbol}</span>{/if}
      <div class="hd">
        <h2 id="bs-h">{heading} <span class="cnt ltr-num">({list.length})</span></h2>
        <p class="sub"><span dir="auto">{title}</span>{#if def}{' · '}<span class="ltr-num">{bandRange(def)}</span>{/if}</p>
      </div>
      <button class="x" onclick={onclose} aria-label={$t('common.close')}><Icon name="close" /></button>
    </header>
  </div>

  {#if band !== 'none' && list.length > 1}
    <div class="sort"><Segmented label={$t('an.sortLabel')} bind:value={sort}
      options={[{ value: 'list', label: $t('an.sortList') }, { value: 'mark', label: $t('an.sortMark') }]} /></div>
  {/if}

  {#if !list.length}
    <p class="empty">{$t('an.bandEmpty')}</p>
  {:else}
    <ol class="list flip-list">
      {#each list as s (s.id)}
        <li>
          <StudentChip name={s.name} photo={s.photo} size={34} />
          {#if s.mark === null}
            <span class="mk none flip-text">{$t('an.noMark')}</span>
          {:else}
            <span class="mk"><b class="ltr-num">{fmt(s.mark)}</b><small class="ltr-num">/20</small>
              {#if max !== 20}<small class="orig ltr-num">{fmt(fromTwenty(s.mark, max))}/{max}</small>{/if}</span>
          {/if}
        </li>
      {/each}
    </ol>
  {/if}
</div>

<style>
  .scrim { position: fixed; inset: 0; background: rgba(10, 12, 10, .38); z-index: 60; backdrop-filter: blur(2px); }
  .panel {
    position: fixed; inset-inline: 0; bottom: 0; z-index: 61; outline: none;
    background: var(--surface); border-radius: var(--r-xl) var(--r-xl) 0 0; box-shadow: var(--shadow-2);
    max-height: 82dvh; display: flex; flex-direction: column;
    padding-bottom: env(safe-area-inset-bottom); transition: transform 180ms var(--ease);
  }
  .panel.wide {
    inset-block: 0; inset-inline-start: auto; inset-inline-end: 0; bottom: 0; inline-size: min(420px, 92vw); max-height: none;
    border-radius: 0; border-start-start-radius: var(--r-xl); border-end-start-radius: var(--r-xl);
  }
  .top { padding: 8px 16px 6px; touch-action: none; cursor: grab; flex: none; }
  .grab { width: 42px; height: 5px; border-radius: 9px; background: var(--line); margin: 2px auto 8px; }
  .wide .grab { display: none; }
  header { display: flex; align-items: center; gap: 10px; }
  .hd { flex: 1; min-width: 0; }
  h2 { font-size: 1.05rem; font-weight: 800; }
  .cnt { color: var(--text-2); font-weight: 650; font-size: .9rem; }
  .sub { color: var(--text-2); font-size: .8rem; margin-top: 2px; overflow-wrap: anywhere; }
  .sw { inline-size: 30px; block-size: 30px; border-radius: 9px; flex: none; display: grid; place-items: center; color: #fff; font-weight: 800; text-shadow: 0 0 2px rgba(0, 0, 0, .6); }
  .x { width: var(--tap); height: var(--tap); border: 0; border-radius: 50%; background: var(--surface-2); display: grid; place-items: center; flex: none; color: var(--text); }
  .x:focus-visible { outline: 2px solid var(--accent); }
  .sort { padding: 4px 16px 8px; flex: none; }
  .list { list-style: none; margin: 0; padding: 0 12px 16px; overflow: auto; flex: 1; min-height: 0; }
  .list li { display: flex; align-items: center; gap: 10px; padding: 8px 4px; border-bottom: 1px solid var(--line); min-height: 52px; }
  .list li:last-child { border-bottom: 0; }
  .mk { flex: none; display: flex; flex-direction: column; align-items: flex-end; line-height: 1.1; }
  .mk b { font-size: 1.05rem; font-weight: 800; }
  .mk small { color: var(--text-3); font-size: .72rem; }
  .mk .orig { color: var(--text-2); }
  .mk.none { color: var(--text-3); font-size: .8rem; }
  .empty { color: var(--text-2); padding: 16px; text-align: center; }
</style>
