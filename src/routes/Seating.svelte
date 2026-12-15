<script lang="ts">
  import { t } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { classes, groups, students, currentSemester, live } from '../lib/stores/data';
  import { route, back } from '../lib/stores/router';
  import { toast } from '../lib/stores/toast';
  import { askConfirm } from '../lib/stores/confirm';
  import { place, unassign, resize, autofill, clean, createLayout, updateLayout, deleteLayout, MAX_DIM, DEFAULT_ROWS, seatIndex, seatPos, tablesOf, defaultTables, tableNumber, type Seats } from '../lib/domain/seating';
  import type { SeatingLayout, Student } from '../lib/db/types';
  import Icon from '../lib/ui/Icon.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { display } from '../lib/stores/display';
  import { initials } from '../lib/domain/names';
  import Sheet from '../lib/ui/Sheet.svelte';
  import SeatSheet from '../lib/forms/SeatSheet.svelte';

  // ---------- which class / layout ----------
  const LAST = 'ta.seating.class';
  let classId = $state($route.query.get('class') ?? localStorage.getItem(LAST) ?? '');
  $effect(() => { if ($classes.length && !$classes.some((c) => c.id === classId)) classId = $classes[0].id; });
  $effect(() => { if (classId) localStorage.setItem(LAST, classId); });

  let layouts = $derived.by(() => { const c = classId; return live<SeatingLayout[]>(async () =>
    (await db.seatingLayouts.where('classId').equals(c).toArray()).filter((l) => !l.deleted).sort((a, b) => a.createdAt - b.createdAt), []); });
  let layoutId = $state('');
  $effect(() => { const saved = localStorage.getItem('ta.seating.layout.' + classId); if (saved) layoutId = saved; });
  let layout = $derived($layouts.find((l) => l.id === layoutId) ?? $layouts[0]);
  $effect(() => { if (layout) localStorage.setItem('ta.seating.layout.' + classId, layout.id); });
  // Older layouts could have an odd number of seat columns: give them whole 2-seat tables.
  $effect(() => { if (layout && layout.cols % 2) updateLayout(layout.id, { cols: layout.cols + 1, seats: resize(layout.seats, layout.cols, layout.rows, layout.cols + 1) }); });
  let cols = $derived(layout ? layout.cols + (layout.cols % 2) : 2);
  let tables = $derived(tablesOf(cols));
  const range = (n: number) => Array.from({ length: n }, (_, i) => i);

  let classGroups = $derived($groups.filter((g) => g.classId === classId));
  let roster = $derived($students.filter((s) => s.classId === classId && s.active && (!layout?.groupId || s.groupId === layout.groupId)));
  let byId = $derived(new Map(roster.map((s) => [s.id, s])));

  // Optimistic copy of the seats so a drop shows instantly; cleared when the database copy arrives.
  let localSeats = $state<Seats | null>(null);
  $effect(() => { void $layouts; localSeats = null; });
  let seats = $derived(layout ? clean(localSeats ?? layout.seats, new Set(byId.keys()), layout.rows * layout.cols) : []);
  let seatOf = $derived(new Map(seats.map((s) => [s.index, s.studentId])));
  let seated = $derived(new Set(seats.map((s) => s.studentId)));
  let tray = $derived(roster.filter((s) => !seated.has(s.id)));

  function commit(next: Seats) {
    if (!layout) return;
    localSeats = next;
    updateLayout(layout.id, { seats: next });
  }

  // ---------- drag and drop (mouse: drag at once; touch: hold briefly, then drag) ----------
  type Drag = { id: string; from: number | null; x0: number; y0: number; x: number; y: number; active: boolean; touch: boolean; timer?: ReturnType<typeof setTimeout> };
  let drag = $state<Drag | null>(null);
  let over = $state<number | 'tray' | null>(null);
  let picked = $state<string | null>(null);
  let suppressClick = false;
  let scrollTimer: ReturnType<typeof setInterval> | undefined;
  let scroller = $state<HTMLElement | undefined>();
  // Big seats (the room scrolls sideways on a phone) or the whole room at once (small seats).
  let fit = $state(localStorage.getItem('ta.seating.fit') === '1');
  $effect(() => { localStorage.setItem('ta.seating.fit', fit ? '1' : '0'); });
  // Teacher's view: the room turned 180° (desk at the bottom, front row nearest it, left and right swapped).
  // Only the layout order changes, so names stay upright and every seat keeps its own drop target.
  let flip = $state(localStorage.getItem('ta.seating.flip') === '1');
  $effect(() => { localStorage.setItem('ta.seating.flip', flip ? '1' : '0'); });

  function down(e: PointerEvent, id: string, from: number | null) {
    if (e.button !== 0) return;
    const touch = e.pointerType === 'touch';
    drag = { id, from, x0: e.clientX, y0: e.clientY, x: e.clientX, y: e.clientY, active: false, touch };
    if (touch) drag.timer = setTimeout(() => { if (drag) activate(); }, 180);
  }
  function activate() {
    if (!drag) return;
    drag.active = true;
    picked = null;
    navigator.vibrate?.(15);
    // Scroll the page when dragging near the top or bottom edge.
    // Scroll the page near the top or bottom edge, and the room near its side edges.
    scrollTimer = setInterval(() => {
      if (!drag?.active) return;
      if (drag.y < 90) window.scrollBy(0, -12);
      else if (drag.y > innerHeight - 120) window.scrollBy(0, 12);
      const r = scroller?.getBoundingClientRect();
      if (r && drag.y > r.top && drag.y < r.bottom) {
        if (drag.x < r.left + 36) scroller!.scrollBy(-12, 0);
        else if (drag.x > r.right - 36) scroller!.scrollBy(12, 0);
      }
    }, 16);
  }
  function target(x: number, y: number): number | 'tray' | null {
    const el = document.elementFromPoint(x, y) as HTMLElement | null;
    const seat = el?.closest<HTMLElement>('[data-seat]');
    if (seat) return Number(seat.dataset.seat);
    return el?.closest('[data-tray]') ? 'tray' : null;
  }
  function move(e: PointerEvent) {
    if (!drag) return;
    drag.x = e.clientX; drag.y = e.clientY;
    const dist = Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0);
    if (!drag.active) {
      if (drag.touch) { if (dist > 10) end(); } // finger moved before the hold: it's a scroll
      else if (dist > 5) activate();
      return;
    }
    over = target(e.clientX, e.clientY);
  }
  function up() {
    if (!drag) return;
    if (drag.active) {
      suppressClick = true;
      setTimeout(() => (suppressClick = false), 60);
      if (typeof over === 'number') commit(place(seats, drag.id, over));
      else if (over === 'tray' && drag.from !== null) commit(unassign(seats, drag.id));
    }
    end();
  }
  function end() {
    if (drag?.timer) clearTimeout(drag.timer);
    clearInterval(scrollTimer);
    drag = null; over = null;
  }
  // While dragging by touch, stop the page from scrolling (must be a non-passive listener).
  $effect(() => {
    const h = (e: TouchEvent) => { if (drag?.active) e.preventDefault(); };
    window.addEventListener('touchmove', h, { passive: false });
    return () => window.removeEventListener('touchmove', h);
  });

  // ---------- taps: pick a name (in the tray, or "Move or swap" on a seated student), then tap a seat ----------
  let sheetStudent = $state<Student | null>(null);
  let sheetSeat = $state(0);
  const sideName = (side: 0 | 1) => (side === 0 ? $t('seat.side0') : $t('seat.side1'));
  function seatLabel(i: number) {
    const p = seatPos(cols, i);
    return $t('seat.tableSeat', { t: tableNumber(cols, p.row, p.table), side: sideName(p.side) });
  }
  function tapSeat(i: number) {
    if (suppressClick) return;
    if (picked) {
      if (seatOf.get(i) !== picked) commit(place(seats, picked, i));
      picked = null;
      return;
    }
    const sid = seatOf.get(i);
    if (sid && byId.get(sid)) { sheetStudent = byId.get(sid)!; sheetSeat = i; }
    else if (tray.length) toast($t('seat.hintEmpty'), { key: 'seat' });
  }
  function tapTray(id: string) { if (!suppressClick) picked = picked === id ? null : id; }

  // ---------- layouts ----------
  let edit = $state<{ id?: string; name: string; groupId: string; rows: number; tables: number } | null>(null);
  function newLayout() {
    const n = $layouts.length + 1;
    edit = { name: $t('seat.defName', { n }), groupId: '', rows: DEFAULT_ROWS, tables: defaultTables(roster.length) };
  }
  function editLayout() { if (layout) edit = { id: layout.id, name: layout.name, groupId: layout.groupId ?? '', rows: layout.rows, tables }; }
  async function saveLayout(e: Event) {
    e.preventDefault();
    if (!edit || !edit.name.trim()) return;
    const groupId = edit.groupId || undefined;
    const newCols = edit.tables * 2;
    if (edit.id && layout) {
      const kept = resize(layout.seats, cols, edit.rows, newCols);
      const lost = layout.seats.length - kept.length;
      await updateLayout(edit.id, { name: edit.name.trim(), groupId, rows: edit.rows, cols: newCols, seats: kept });
      if (lost > 0) toast($t('seat.lost', { n: lost }));
    } else {
      const l = await createLayout({ classId, groupId, name: edit.name.trim(), rows: edit.rows, cols: newCols, seats: [] });
      layoutId = l.id;
    }
    edit = null;
  }
  async function removeLayout() {
    if (!layout) return;
    const name = layout.name;
    if (!(await askConfirm($t('seat.deleteQ', { name }), $t('common.delete')))) return;
    const undo = await deleteLayout(layout.id);
    edit = null; layoutId = '';
    toast($t('seat.deleted', { name }), { actionLabel: $t('common.undo'), action: undo });
  }
  function fill() { if (layout) commit(autofill(seats, roster.map((s) => s.id), layout.rows, cols)); }
  async function clearAll() {
    if (!seats.length) return;
    const prev = seats;
    commit([]);
    toast($t('seat.cleared'), { actionLabel: $t('common.undo'), action: () => commit(prev) });
  }
  const dragName = $derived(drag?.active ? byId.get(drag.id) : undefined);
  const pickedName = $derived(picked ? byId.get(picked)?.name ?? '' : '');
</script>

<svelte:window onpointermove={move} onpointerup={up} onpointercancel={end} />

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('more.seating')}</h1>
  </div>

  {#if !$classes.length}
    <div class="card empty-card"><p class="empty">{$t('student.needClass')}</p></div>
  {:else}
    <label class="pick"><span class="sr">{$t('student.class')}</span><Icon name="classes" size={20} />
      <select class="input" bind:value={classId} dir="auto">{#each $classes as c (c.id)}<option value={c.id}>{c.name}</option>{/each}</select>
    </label>

    <div class="layouts">
      {#each $layouts as l (l.id)}
        <button class="chip-btn" class:on={layout?.id === l.id} aria-pressed={layout?.id === l.id} onclick={() => { layoutId = l.id; picked = null; }}>
          <bdi>{l.name}</bdi>{#if l.groupId}<small> · {classGroups.find((g) => g.id === l.groupId)?.name}</small>{/if}
        </button>
      {/each}
      <button class="chip-btn ghost" onclick={newLayout}><Icon name="plus" size={16} />{$t('seat.newLayout')}</button>
    </div>

    {#if !layout}
      <div class="card empty-card">
        <span class="eicon"><Icon name="seating" /></span>
        <p class="empty">{$t('seat.none')}</p>
        <button class="btn" onclick={newLayout}>{$t('seat.newLayout')}</button>
      </div>
    {:else}
      <div class="tools">
        <button class="chip-btn" onclick={editLayout}><Icon name="settings" size={16} />{$t('seat.edit')} <span class="num">{$t('seat.sizeShort', { r: layout.rows, t: tables })}</span></button>
        <button class="chip-btn" onclick={() => (fit = !fit)} aria-pressed={fit}><Icon name={fit ? 'plus' : 'minus'} size={16} />{fit ? $t('seat.big') : $t('seat.fit')}</button>
        <button class="chip-btn" class:on={flip} onclick={() => (flip = !flip)} aria-pressed={flip}><Icon name="sync" size={16} />{$t('seat.flip')}</button>
        <button class="chip-btn" onclick={fill} disabled={!tray.length}><Icon name="users" size={16} />{$t('seat.fill')}</button>
        <button class="chip-btn" onclick={clearAll} disabled={!seats.length}><Icon name="close" size={16} />{$t('seat.clear')}</button>
      </div>

      {#if picked}
        <div class="pickbar" role="status">
          <span><bdi>{pickedName}</bdi> · {$t('seat.pickBar')}</span>
          <button class="chip-btn" onclick={() => (picked = null)}>{$t('common.cancel')}</button>
        </div>
      {/if}

      <section class="room card" class:fit class:flip class:noav={!$display.showAvatars}>
        <!-- Rows of 2-seat tables. Nothing is forced left-to-right, so in Arabic the whole room mirrors (table 1 and each first seat on the right). -->
        <div class="desk"><Icon name="user" size={16} />{$t('seat.desk')}</div>
        <div class="scroll" bind:this={scroller}>
          <div class="inner">
            {#each range(layout.rows) as r (r)}
              <div class="row" role="group" aria-label={$t('seat.rowN', { n: r + 1 })}>
                <span class="rlab num" aria-hidden="true">{r + 1}</span>
                {#each range(tables) as tb (tb)}
                  {@const n = tableNumber(cols, r, tb)}
                  <div class="table" role="group" aria-label={$t('seat.tableN', { n })}>
                    <div class="pair">
                      {#each [0, 1] as const as side (side)}
                        {@const i = seatIndex(cols, r, tb, side)}
                        {@const s = seatOf.get(i) ? byId.get(seatOf.get(i)!) : undefined}
                        <button class="seat" data-seat={i} class:taken={!!s} class:over={over === i} class:target={!!picked}
                          class:picked={!!s && picked === s.id} class:dragging={drag?.active && drag.id === s?.id}
                          aria-label={s ? $t('seat.seatWith', { seat: seatLabel(i), name: s.name }) : $t('seat.seatEmpty', { seat: seatLabel(i) })}
                          onpointerdown={(e) => s && down(e, s.id, i)} onclick={() => tapSeat(i)} oncontextmenu={(e) => e.preventDefault()}>
                          {#if s}
                            <!-- Whole-room view with avatars: circle only (as before). Otherwise the FULL name, wrapped, under the avatar. -->
                            {#if fit && $display.showAvatars}<Avatar name={s.name} photo={s.photo} size={22} />
                            {:else}<StudentChip name={s.name} photo={s.photo} size={30} stack />
                              <!-- Whole room without avatars on a narrow screen: seats are too thin for a readable name, so plain initials (full name is in the seat's label and sheet). -->
                              {#if fit}<span class="ini" aria-hidden="true">{initials(s.name)}</span>{/if}{/if}
                          {:else}<Icon name="plus" size={fit ? 12 : 16} />{/if}
                        </button>
                      {/each}
                    </div>
                    <span class="tno num" aria-hidden="true">{n}</span>
                  </div>
                {/each}
              </div>
            {/each}
          </div>
        </div>
      </section>

      <section class="tray card" data-tray class:over={over === 'tray'}>
        <h2>{$t('seat.tray', { n: tray.length })}</h2>
        {#if tray.length}
          <p class="hint">{picked ? $t('seat.hintPicked', { name: byId.get(picked)?.name ?? '' }) : $t('seat.hint')}</p>
          <div class="chips">
            {#each tray as s (s.id)}
              <button class="st" class:picked={picked === s.id} class:dragging={drag?.active && drag.id === s.id} aria-pressed={picked === s.id}
                onpointerdown={(e) => down(e, s.id, null)} onclick={() => tapTray(s.id)} oncontextmenu={(e) => e.preventDefault()}>
                <StudentChip name={s.name} photo={s.photo} size={28} />
              </button>
            {/each}
          </div>
        {:else}
          <p class="hint">{roster.length ? $t('seat.allSeated') : $t('class.noStudents')}</p>
        {/if}
      </section>
    {/if}
  {/if}
</div>

{#if dragName && drag}
  <div class="dragghost" style="left:{drag.x}px; top:{drag.y}px" aria-hidden="true"><StudentChip name={dragName.name} photo={dragName.photo} size={34} /></div>
{/if}

{#if sheetStudent && $currentSemester}
  {@const st = sheetStudent}
  <SeatSheet student={st} semesterId={$currentSemester.id} where={seatLabel(sheetSeat)} onclose={() => (sheetStudent = null)}
    onmove={() => { picked = st.id; sheetStudent = null; }}
    onunseat={() => { commit(unassign(seats, st.id)); sheetStudent = null; }} />
{/if}

{#if edit}
  <Sheet open={true} title={edit.id ? $t('seat.edit') : $t('seat.newLayout')} onclose={() => (edit = null)}>
    <form class="form" onsubmit={saveLayout}>
      <label class="field"><span>{$t('seat.name')}</span><input class="input" dir="auto" bind:value={edit.name} maxlength="40" required /></label>
      {#if classGroups.length}
        <label class="field"><span>{$t('student.group')}</span>
          <select class="input" bind:value={edit.groupId}><option value="">{$t('group.all')}</option>{#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select>
        </label>
      {/if}
      {#each [['rows', 'seat.rows'], ['tables', 'seat.cols']] as const as [k, label] (k)}
        <div class="field stepper"><span>{$t(label)}</span>
          <div class="stp">
            <button type="button" class="icon-btn" onclick={() => edit && (edit[k] = Math.max(1, edit[k] - 1))} aria-label={$t('seat.less', { what: $t(label) })}><Icon name="minus" size={20} /></button>
            <span class="num">{edit[k]}</span>
            <button type="button" class="icon-btn" onclick={() => edit && (edit[k] = Math.min(MAX_DIM, edit[k] + 1))} aria-label={$t('seat.more', { what: $t(label) })}><Icon name="plus" size={20} /></button>
          </div>
        </div>
      {/each}
      <p class="hint" class:warn={edit.rows * edit.tables * 2 < roster.length}>{$t('seat.capacity', { n: edit.rows * edit.tables * 2, t: edit.rows * edit.tables, s: roster.length })}</p>
      <div class="form-actions">
        {#if edit.id}<button type="button" class="btn danger-ghost" onclick={removeLayout}>{$t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={!edit.name.trim()}>{$t('common.save')}</button>
      </div>
    </form>
  </Sheet>
{/if}

<style>
  .pick { display: flex; align-items: center; gap: 10px; background: var(--surface); border-radius: var(--r-md); padding-inline: 14px 4px; box-shadow: var(--shadow-1); margin-bottom: 12px; color: var(--text-2); }
  .pick .input { border: 0; background: transparent; box-shadow: none; flex: 1; min-width: 0; font-weight: 700; color: var(--text); }
  .sr { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0 0 0 0); }
  .layouts, .tools { display: flex; gap: 8px; overflow-x: auto; scrollbar-width: none; padding: 2px 2px 10px; }
  .layouts .chip-btn.on { background: var(--teal-ink); color: var(--on-strong); }
  .chip-btn small { opacity: .75; }
  .chip-btn.ghost { box-shadow: none; background: transparent; border: 1.5px dashed var(--line); }
  .tools .chip-btn { white-space: nowrap; }
  .pickbar { position: sticky; top: 8px; z-index: 5; display: flex; align-items: center; gap: 10px; background: var(--hero); color: var(--on-hero); border-radius: 16px; padding: 8px 8px 8px 14px; padding-inline: 14px 8px; margin-bottom: 10px; box-shadow: var(--shadow-2); font-size: .86rem; font-weight: 650; }
  .pickbar span { flex: 1; min-width: 0; }
  .pickbar .chip-btn { background: rgba(255,255,255,.16); color: inherit; box-shadow: none; }
  .room { padding: 10px 6px 10px; }
  .scroll { overflow-x: auto; overscroll-behavior-x: contain; scrollbar-width: thin; padding: 2px 4px 6px; }
  .inner { display: flex; flex-direction: column; gap: 10px; min-width: min-content; }
  .desk { margin: 0 auto 10px; width: min(60%, 260px); text-align: center; background: var(--teal); color: var(--teal-ink); border-radius: 10px; padding: 8px; font-weight: 750; font-size: .85rem; display: flex; align-items: center; justify-content: center; gap: 6px; }
  .row { display: flex; align-items: stretch; gap: 8px; }
  .rlab { flex: none; width: 16px; display: grid; place-items: center; font-size: .72rem; font-weight: 750; color: var(--text-3); }
  /* A table: a rounded desktop holding two seats, with its number underneath. */
  .table { flex: 1 0 128px; display: flex; flex-direction: column; gap: 3px; padding: 4px; border-radius: 14px; background: var(--surface-2); box-shadow: inset 0 -3px 0 var(--line); }
  .pair { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 4px; }
  .tno { text-align: center; font-size: .62rem; font-weight: 750; color: var(--text-3); line-height: 1.1; padding-bottom: 2px; }
  .seat { min-height: 60px; border-radius: 10px; border: 1.5px dashed var(--line); background: var(--surface); display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 2px; padding: 3px 2px; color: var(--text-3); min-width: 0;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; transition: background-color .15s, transform .1s; }
  .seat:active { transform: scale(.96); }
  .seat.taken { border-style: solid; border-color: transparent; background: var(--teal); color: var(--text); cursor: grab; }
  .seat.target:not(.taken) { border-color: var(--teal-ink); color: var(--teal-ink); }
  .seat.picked { outline: 3px solid var(--teal-ink); outline-offset: 1px; }
  .seat.over { outline: 3px solid var(--accent); outline-offset: 1px; background: var(--accent-soft); }
  .seat.dragging, .st.dragging { opacity: .35; }
  /* Full names wrap inside the seat (2 lines, more for very long names); the row grows with its tallest seat. */
  .seat { --chip-name-size: .62rem; --chip-name-weight: 700; }
  .seat :global(.sc) { flex: none; width: 100%; }
  .seat { overflow: hidden; }
  .noav .seat { min-height: 46px; padding: 4px 3px; }
  /* Whole room: everything fits the width, smaller seats without names. */
  .fit .row { gap: 4px; }
  .fit .rlab { width: 12px; }
  .fit .table { flex: 1 1 0; min-width: 0; padding: 2px; border-radius: 9px; gap: 1px; }
  .fit .pair { gap: 2px; }
  .fit .seat { min-height: 34px; border-radius: 7px; padding: 1px; --chip-name-size: .56rem; container-type: inline-size; }
  .ini { display: none; font-size: .62rem; font-weight: 800; }
  @container (max-width: 52px) {
    .seat :global(.sc) { display: none; }
    .ini { display: block; }
  }
  .fit .tno { font-size: .55rem; }
  /* Flipped (teacher's view): reverse rows, tables and the two seats of each table; desk goes to the bottom. */
  .room.flip { display: flex; flex-direction: column-reverse; }
  .flip .desk { margin: 10px auto 0; }
  .flip .inner { flex-direction: column-reverse; }
  .flip .row { flex-direction: row-reverse; }
  .flip .pair > :first-child { order: 2; }
  .tools .chip-btn.on { background: var(--teal-ink); color: var(--on-strong); }
  .hint.warn { color: var(--danger); font-weight: 650; }
  .tray { margin-top: 12px; display: flex; flex-direction: column; gap: 8px; }
  .tray.over { outline: 3px solid var(--accent); }
  .tray h2 { font-size: 1rem; }
  .hint { color: var(--text-2); font-size: .82rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .st { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 4px 12px 4px 4px; padding-inline: 4px 12px; border-radius: 22px; border: 1.5px solid var(--line); background: var(--surface); max-width: 100%; color: var(--text); --chip-gap: 6px; --chip-name-size: .85rem;
    user-select: none; -webkit-user-select: none; -webkit-touch-callout: none; touch-action: manipulation; cursor: grab; }
  .st.picked { border-color: var(--teal-ink); background: var(--teal); }
  .noav ~ .tray .st { padding-inline: 12px; min-height: 40px; }
  .dragghost { position: fixed; z-index: 80; pointer-events: none; transform: translate(-50%, -120%); display: flex; align-items: center; gap: 6px; background: var(--surface); border-radius: 999px; padding: 4px 12px 4px 4px; padding-inline: 4px 12px; max-width: 240px; box-shadow: var(--shadow-2); --chip-gap: 6px; --chip-name-size: .85rem; --chip-name-weight: 700; }
  .stepper { flex-direction: row; align-items: center; justify-content: space-between; }
  .stp { display: flex; align-items: center; gap: 14px; }
  .stp .num { min-width: 24px; text-align: center; font-weight: 800; font-size: 1.1rem; }
  .stp .icon-btn { box-shadow: none; background: var(--surface-2); }
</style>
