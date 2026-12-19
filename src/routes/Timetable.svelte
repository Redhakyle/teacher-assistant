<script lang="ts">
  import { t, fmt } from '../lib/i18n';
  import { classes, groups, students, ttSessions } from '../lib/stores/data';
  import { privStudents, locked } from '../lib/stores/private';
  import { settings, updateSettings } from '../lib/stores/settings';
  import { back } from '../lib/stores/router';
  import { openSheet } from '../lib/stores/sheets';
  import { ttView, updateTtView, type TtFilter } from '../lib/stores/timetableView';
  import {
    expandOccurrences, layoutDay, weekDates, addDays, weekdayOf, todayAlgiers, fromMin, isHex, textColorFor,
    type Occurrence, type ClassKind
  } from '../lib/domain/schedule';
  import Icon from '../lib/ui/Icon.svelte';
  import Sheet from '../lib/ui/Sheet.svelte';
  import Segmented from '../lib/ui/Segmented.svelte';
  import { askConfirm } from '../lib/stores/confirm';
  import { toast } from '../lib/stores/toast';
  import { cancelDate, restoreDate, deleteSession, endSeriesBefore, type Undo } from '../lib/domain/sessions';

  // Update 6 P3: one timetable for High School groups AND VIP sessions. Colors are read from the class
  // on every render (sessions never store one), so a color change repaints every block at once.

  const today = todayAlgiers();
  let anchor = $state(today);
  let weekStart = $derived($settings.weekStart ?? 0);
  let week = $derived(weekDates(anchor, weekStart));

  // ---- classes (group + VIP), keyed by id ----
  type Info = { id: string; name: string; color: string; ink: string; kind: ClassKind; order: number };
  const FALLBACK = '#7F7F7F';
  let infos = $derived.by(() => {
    const m = new Map<string, Info>();
    const put = (id: string, name: string, color: string | undefined, kind: ClassKind, order: number) => {
      const c = color && isHex(color) ? color : FALLBACK;
      m.set(id, { id, name, color: c, ink: textColorFor(c), kind, order });
    };
    $classes.forEach((c, i) => put(c.id, c.name, c.color, 'group', i));
    $privStudents.forEach((p, i) => put(p.id, $locked ? $t('class.typeVip') : p.name, p.color, 'vip', 1000 + i));
    return m;
  });

  // ---- filter (per device) ----
  let filter = $derived<TtFilter>($ttView.filter.startsWith('class:') && !infos.has($ttView.filter.slice(6)) ? 'all' : $ttView.filter);
  const matches = (o: Occurrence, f: TtFilter, info: Info) =>
    f === 'all' || (f === 'vip' && info.kind === 'vip') || (f === 'group' && info.kind === 'group') || f === `class:${o.classId}`;
  const setFilter = (f: TtFilter) => updateTtView({ filter: f });
  const chipTap = (id: string) => setFilter(filter === `class:${id}` ? 'all' : `class:${id}`);

  // Sessions whose class still exists (an orphan never shows, and does not hide the empty state).
  let liveSessions = $derived($ttSessions.filter((s) => infos.has(s.classId)));

  // ---- occurrences of the visible week (cancelled left out, one-date changes applied) ----
  let weekOcc = $derived(expandOccurrences(liveSessions, week[0], week[6]));
  let shown = $derived(weekOcc.filter((o) => matches(o, filter, infos.get(o.classId)!)));
  let byDate = $derived.by(() => {
    const m = new Map<string, Occurrence[]>();
    for (const o of shown) m.set(o.date, [...(m.get(o.date) ?? []), o]);
    return m;
  });

  // Week columns: school days, plus any other day that has a session this week (VIP on a weekend).
  let weekCols = $derived(week.filter((d) => $settings.weekDays.includes(weekdayOf(d)) || byDate.has(d)));
  let mode = $derived($ttView.mode);
  let cols = $derived(mode === 'day' ? [anchor] : weekCols);
  // P4: cancelled single dates are shown (faded, with Restore) in the day view only; the week view hides them.
  let dayCancelled = $derived(mode === 'day'
    ? expandOccurrences(liveSessions, anchor, anchor, { includeCancelled: true }).filter((o) => o.cancelled && matches(o, filter, infos.get(o.classId)!))
    : []);

  // Hour range: 08:00–17:00 at least, stretched to fit every shown session.
  let range = $derived.by(() => {
    const list = cols.flatMap((d) => byDate.get(d) ?? []);
    const lo = Math.min(8 * 60, ...list.map((o) => Math.floor(o.startMin / 60) * 60));
    const hi = Math.max(17 * 60, ...list.map((o) => Math.ceil(o.endMin / 60) * 60));
    return { lo, hi, hours: Array.from({ length: (hi - lo) / 60 }, (_, i) => lo + i * 60) };
  });
  let ppm = $derived(mode === 'day' ? 1.3 : 1); // pixels per minute

  // Side-by-side lanes per visible day (computed once per change, not per block).
  let laid = $derived(new Map(cols.map((d) => [d, layoutDay([...(byDate.get(d) ?? []), ...(mode === 'day' ? dayCancelled : [])])])));
  // Week view: a day with overlapping sessions gets wider (84px a lane) so short names fit (long ones end in …; the full name is in the details).
  let colW = $derived(cols.map((d) => Math.max(1, ...(laid.get(d) ?? []).map((p) => p.cols)) * 84));

  // Legend: every class / VIP that has at least one session.
  let legend = $derived([...new Set(liveSessions.map((s) => s.classId))].map((id) => infos.get(id)).filter((x): x is Info => !!x).sort((a, b) => a.order - b.order));

  // ---- navigation ----
  const step = (n: number) => (anchor = addDays(anchor, mode === 'day' ? n : 7 * n));
  const fmtD = (d: string, o: Intl.DateTimeFormatOptions) => $fmt.date(d + 'T12:00:00', o);
  let rangeLabel = $derived(mode === 'day'
    ? fmtD(anchor, { weekday: 'long', day: 'numeric', month: 'long' })
    : `${fmtD(week[0], { day: 'numeric', month: 'short' })} – ${fmtD(week[6], { day: 'numeric', month: 'short', year: 'numeric' })}`);

  // "Now" line on today's column (Algiers time).
  const nowMin = (() => { const [h, m] = new Intl.DateTimeFormat('en-GB', { timeZone: 'Africa/Algiers', hour: '2-digit', minute: '2-digit', hour12: false }).format(new Date()).split(':').map(Number); return (h % 24) * 60 + m; })();

  // ---- details sheet ----
  let picked = $state<Occurrence | null>(null);
  let pInfo = $derived(picked ? infos.get(picked.classId) : undefined);
  let pClass = $derived(picked && pInfo?.kind === 'group' ? $classes.find((c) => c.id === picked!.classId) : undefined);
  let pVip = $derived(picked && pInfo?.kind === 'vip' ? $privStudents.find((p) => p.id === picked!.classId) : undefined);
  let pGroup = $derived(picked?.groupId ? $groups.find((g) => g.id === picked!.groupId) : undefined);
  let pCount = $derived(pClass ? $students.filter((s) => s.classId === pClass!.id && s.active !== false && (!pGroup || s.groupId === pGroup.id)).length : 0);
  // P4: edit/delete. A weekly session asks first: this date only, this and following, or the whole series.
  let ask = $state<'edit' | 'delete' | null>(null);
  $effect(() => { if (!picked) ask = null; });
  let recurring = $derived(picked?.session.recurrence.type === 'weekly');
  const fail = (e: unknown) => { console.error(e); toast(String(e).includes('session-missing') ? $t('session.errMissing') : $t('session.errSave')); };
  const undoAction = (undo: Undo) => () => { undo().catch(fail); };

  function edit() { if (recurring) ask = 'edit'; else editIn('series'); }
  function remove() { if (recurring) ask = 'delete'; else deleteIn('series'); }
  function editIn(scope: 'one' | 'following' | 'series') {
    const o = picked!;
    picked = null;
    openSheet({ kind: 'session', id: o.sessionId, occ: o.date, scope });
  }
  async function deleteIn(scope: 'one' | 'following' | 'series') {
    const o = picked!;
    if (scope !== 'one') {
      const q = scope === 'following' ? $t('session.delFollowingQ') : recurring ? $t('session.delSeriesQ') : $t('session.delOnceQ');
      if (!(await askConfirm(q, $t('common.delete'), { text: scope === 'following' ? $t('session.delFollowingText') : $t('session.delText') }))) return;
    }
    try {
      const undo = scope === 'one' ? await cancelDate(o.sessionId, o.date) : scope === 'following' ? await endSeriesBefore(o.sessionId, o.date) : await deleteSession(o.sessionId);
      picked = null;
      toast(scope === 'one' ? $t('session.cancelledOne') : $t('session.deleted'), { actionLabel: $t('common.undo'), action: undoAction(undo) });
    } catch (e) { fail(e); }
  }
  async function restoreOcc(o: Occurrence) {
    try { await restoreDate(o.sessionId, o.date); picked = null; toast($t('session.restored')); } catch (e) { fail(e); }
  }

  // On a narrow screen the week scrolls sideways: bring today's column (or the first day) into view.
  let wrap: HTMLDivElement | undefined = $state();
  $effect(() => {
    void week; void mode;
    const el = wrap?.querySelector<HTMLElement>('.colhead.today');
    if (!wrap || mode !== 'week') return;
    wrap.scrollLeft = 0;
    if (!el) return;
    const r = el.getBoundingClientRect(), w = wrap.getBoundingClientRect(); // works in LTR and RTL
    wrap.scrollLeft += r.left + r.width / 2 - (w.left + w.width / 2);
  });

  function toggleDay(d: number) {
    const set = new Set($settings.weekDays);
    if (set.has(d)) { if (set.size > 1) set.delete(d); } else set.add(d);
    updateSettings({ weekDays: [...set].sort((a, b) => a - b) });
  }
</script>

{#snippet block(o: Occurrence, col: number, n: number)}
  {@const info = infos.get(o.classId)!}
  {@const h = (o.endMin - o.startMin) * ppm}
  <button class="blk" class:tiny={h < 44} class:changed={o.changed}
    style="top:{(o.startMin - range.lo) * ppm}px; height:{Math.max(h - 2, 18)}px; inset-inline-start:calc({(col / n) * 100}% + 2px); width:calc({100 / n}% - 4px); background:{info.color}; color:{info.ink}"
    onclick={() => (picked = o)}
    aria-label="{info.name}, {fromMin(o.startMin)}–{fromMin(o.endMin)}, {info.kind === 'vip' ? $t('class.typeVip') : $t('class.typeGroup')}">
    <span class="bn" dir="auto">{info.name}</span>
    <span class="bt num" dir="ltr">{fromMin(o.startMin)}–{fromMin(o.endMin)}</span>
    <span class="badge">{info.kind === 'vip' ? $t('class.typeVip') : $t('class.typeGroup')}</span>
    {#if mode === 'day' && o.room}<span class="br">{$t('tt.roomN', { r: o.room })}</span>{/if}
  </button>
{/snippet}

{#snippet cancelledBlock(o: Occurrence, col: number, n: number)}
  {@const info = infos.get(o.classId)!}
  {@const h = (o.endMin - o.startMin) * ppm}
  <div class="blk cancelled" class:tiny={h < 60}
    style="top:{(o.startMin - range.lo) * ppm}px; height:{Math.max(h - 2, 18)}px; inset-inline-start:calc({(col / n) * 100}% + 2px); width:calc({100 / n}% - 4px); --c:{info.color}">
    <button class="copen" onclick={() => (picked = o)} aria-label="{info.name}, {fromMin(o.startMin)}–{fromMin(o.endMin)}, {$t('session.cancelledLbl')}">
      <span class="bn" dir="auto">{info.name}</span>
      <span class="bt num" dir="ltr">{fromMin(o.startMin)}–{fromMin(o.endMin)}</span>
      <span class="badge">{$t('session.cancelledLbl')}</span>
    </button>
    <button class="btn sm rbtn" onclick={() => restoreOcc(o)}>{$t('session.restore')}</button>
  </div>
{/snippet}

<div class="page">
  <div class="page-title">
    <button class="icon-btn" onclick={() => back('more')} aria-label={$t('common.back')}><Icon name="back" /></button>
    <h1>{$t('more.timetable')}</h1>
    <button class="btn sm addb" aria-label={$t('tt.addSession')} onclick={() => openSheet({ kind: 'session', ...(mode === 'day' ? { weekday: weekdayOf(anchor) } : {}) })}><Icon name="plus" size={18} /><span>{$t('tt.addSession')}</span></button>
  </div>

  {#if !liveSessions.length}
    <section class="card empty">
      <Icon name="calendar" size={40} />
      <h2>{$t('tt.emptyTitle')}</h2>
      <p>{$t('tt.emptyHint')}</p>
      <button class="btn" onclick={() => openSheet({ kind: 'session' })}><Icon name="plus" size={18} />{$t('tt.addSession')}</button>
    </section>
  {:else}
    <section class="bar">
      <div class="seg"><Segmented label={$t('tt.view')} value={mode} onchange={(v) => updateTtView({ mode: v })}
        options={[{ value: 'day', label: $t('tt.dayView') }, { value: 'week', label: $t('tt.weekView') }]} /></div>
      <div class="nav">
        <button class="icon-btn sm" onclick={() => step(-1)} aria-label={$t('tt.prev')}><Icon name="back" size={18} /></button>
        <span class="range">{rangeLabel}</span>
        <button class="icon-btn sm" onclick={() => step(1)} aria-label={$t('tt.next')}><Icon name="chevron" size={18} /></button>
        {#if (mode === 'day' ? anchor !== today : !week.includes(today))}<button class="btn ghost sm" onclick={() => (anchor = today)}>{$t('home.today')}</button>{/if}
      </div>
      <label class="flt"><span>{$t('tt.show')}</span>
        <select class="input" value={filter} onchange={(e) => setFilter((e.currentTarget as HTMLSelectElement).value as TtFilter)}>
          <option value="all">{$t('tt.fAll')}</option>
          <option value="vip">{$t('tt.fVip')}</option>
          <option value="group">{$t('tt.fGroups')}</option>
          {#each legend as l (l.id)}<option value="class:{l.id}">{l.name}</option>{/each}
        </select>
      </label>
    </section>

    {#if legend.length}
      <div class="legend" role="group" aria-label={$t('tt.legend')}>
        {#each legend as l (l.id)}
          <button class="lchip" class:on={filter === `class:${l.id}`} class:dim={filter.startsWith('class:') && filter !== `class:${l.id}`}
            aria-pressed={filter === `class:${l.id}`} onclick={() => chipTap(l.id)}>
            <span class="sw" style="background:{l.color}"></span><bdi>{l.name}</bdi><small>{l.kind === 'vip' ? $t('class.typeVip') : $t('class.typeGroup')}</small>
          </button>
        {/each}
      </div>
    {/if}

    {#if mode === 'day'}
      <div class="strip">
        {#each week as d (d)}
          <button class="sday" class:on={d === anchor} class:today={d === today} onclick={() => (anchor = d)} aria-pressed={d === anchor}>
            <small>{$fmt.weekday(weekdayOf(d), 'short')}</small><b class="num">{Number(d.slice(8))}</b>
            <i class:has={byDate.has(d)} aria-hidden="true"></i>
          </button>
        {/each}
      </div>
    {/if}

    {#if !cols.some((d) => byDate.has(d)) && !dayCancelled.length}
      <p class="none">{mode === 'day' ? $t('tt.noneDay') : $t('tt.noneWeek')}</p>
    {/if}

    <div class="grid-wrap" class:day={mode === 'day'} bind:this={wrap}>
      <div class="grid" style="--cols:{cols.length}; --h:{(range.hi - range.lo) * ppm}px; --hour:{60 * ppm}px; --tpl:{colW.map((w) => `minmax(max(var(--colmin), ${w}px), 1fr)`).join(' ')}; --minw:{colW.reduce((a, w) => a + Math.max(w, 92), 0)}px">
        <div class="corner"></div>
        {#each cols as d (d)}
          <div class="colhead" class:today={d === today}>
            <span>{$fmt.weekday(weekdayOf(d), mode === 'day' ? 'long' : 'short')}</span>
            <b class="num">{fmtD(d, { day: 'numeric', month: 'short' })}</b>
            {#if d === today}<em>{$t('home.today')}</em>{/if}
          </div>
        {/each}
        <div class="axis">
          {#each range.hours as m (m)}<span class="num" dir="ltr" style="top:{(m - range.lo) * ppm}px">{fromMin(m)}</span>{/each}
        </div>
        {#each cols as d (d)}
          <div class="col" class:today={d === today}>
            {#if d === today && nowMin > range.lo && nowMin < range.hi}<div class="now" style="top:{(nowMin - range.lo) * ppm}px" aria-hidden="true"></div>{/if}
            {#each laid.get(d) ?? [] as p (p.item.sessionId + p.item.date)}
              {#if p.item.cancelled}{@render cancelledBlock(p.item, p.col, p.cols)}{:else}{@render block(p.item, p.col, p.cols)}{/if}
            {/each}
          </div>
        {/each}
      </div>
    </div>
  {/if}

  <section class="card daysel">
    <span class="lbl">{$t('tt.schoolDays')}</span>
    <div class="chips">
      {#each [0, 1, 2, 3, 4, 5, 6] as d (d)}
        <button class="chip-btn" class:on={$settings.weekDays.includes(d)} aria-pressed={$settings.weekDays.includes(d)} onclick={() => toggleDay(d)}>{$fmt.weekday(d, 'short')}</button>
      {/each}
    </div>
    <label class="ws"><span class="lbl">{$t('tt.weekStart')}</span>
      <select class="input" value={String(weekStart)} onchange={(e) => updateSettings({ weekStart: Number((e.currentTarget as HTMLSelectElement).value) })}>
        {#each [0, 1, 2, 3, 4, 5, 6] as d (d)}<option value={String(d)}>{$fmt.weekday(d)}</option>{/each}
      </select>
    </label>
  </section>
</div>

<Sheet open={!!picked} title={pInfo?.name ?? ''} onclose={() => (picked = null)}>
  {#if picked && pInfo}
    <div class="det">
      <span class="dchip" style="background:{pInfo.color}; color:{pInfo.ink}"><bdi>{pInfo.name}</bdi><small>{pInfo.kind === 'vip' ? $t('class.typeVip') : $t('class.typeGroup')}</small></span>
      <dl>
        <dt>{$t('tt.kind')}</dt><dd>{pInfo.kind === 'vip' ? $t('class.typeVip') : $t('class.typeGroup')}</dd>
        <dt>{$t('tt.time')}</dt>
        <dd>{fmtD(picked.date, { weekday: 'long', day: 'numeric', month: 'long' })} · <bdi class="num" dir="ltr">{fromMin(picked.startMin)}–{fromMin(picked.endMin)}</bdi>
          {#if picked.cancelled}<br /><strong class="cx">{$t('session.cancelledLbl')}</strong>
          {:else if picked.changed}<br /><small class="muted">{$t('tt.changedDate')}</small>{/if}
          <br /><small class="muted">{recurring ? $t('session.weekly') : $t('session.once')}</small></dd>
        <dt>{$t('tt.roomLbl')}</dt><dd>{picked.room || '—'}</dd>
        <dt>{$t('tt.students')}</dt>
        <dd>
          {#if pClass}{$t('tt.nStudents', { n: pCount })}{#if pGroup} · <bdi>{pGroup.name}</bdi>{/if}
          {:else if pVip && !$locked}<bdi>{pVip.name}</bdi> · {pVip.kind === 'group' ? $t('vip.group') : $t('vip.individual')}
          {:else}—{/if}
        </dd>
        <dt>{$t('tt.notes')}</dt>
        <dd class="notes" dir="auto">{(pInfo.kind === 'vip' && $locked) ? '—' : (picked.notes || pClass?.notes || pVip?.notes || '—')}</dd>
      </dl>
      {#if picked.cancelled}
        <div class="form-actions"><button class="btn" onclick={() => restoreOcc(picked!)}>{$t('session.restore')}</button></div>
      {:else if ask}
        <div class="scopes" role="group" aria-label={ask === 'edit' ? $t('session.askEdit') : $t('session.askDelete')}>
          <p class="lbl">{ask === 'edit' ? $t('session.askEdit') : $t('session.askDelete')}</p>
          {#each (['one', 'following', 'series'] as const) as sc (sc)}
            <button class="btn ghost" class:danger-ghost={ask === 'delete'} onclick={() => (ask === 'edit' ? editIn(sc) : deleteIn(sc))}>
              {sc === 'one' ? $t('session.thisOnly') : sc === 'following' ? $t('session.thisAndFollowing') : $t('session.wholeSeries')}
            </button>
          {/each}
          <button class="btn ghost" onclick={() => (ask = null)}>{$t('common.cancel')}</button>
        </div>
      {:else}
        <div class="form-actions">
          <button class="btn danger-ghost" onclick={remove}>{$t('common.delete')}</button>
          <button class="btn" onclick={edit}>{$t('tt.editSession')}</button>
        </div>
      {/if}
    </div>
  {/if}
</Sheet>

<style>
  .empty { display: flex; flex-direction: column; align-items: center; text-align: center; gap: 10px; padding: 32px 18px; color: var(--text-2); margin-bottom: 14px; }
  .empty h2 { color: var(--text); font-size: 1.1rem; margin: 0; }
  .empty p { margin: 0 0 6px; max-width: 34ch; }

  .bar { display: flex; flex-wrap: wrap; align-items: center; gap: 10px 14px; margin-bottom: 10px; }
  .seg { min-width: 180px; }
  .nav { display: flex; align-items: center; gap: 6px; flex: 1; min-width: 240px; }
  .range { font-weight: 700; font-size: .92rem; text-align: center; flex: 1; }
  .icon-btn.sm { width: 44px; height: 44px; box-shadow: none; background: var(--surface-2); flex: none; }
  .addb { margin-inline-start: auto; white-space: nowrap; }
  .flt { display: flex; align-items: center; gap: 8px; }
  .flt span { font-weight: 650; color: var(--text-2); font-size: .88rem; }
  .flt .input { min-width: 150px; max-width: 220px; }

  .legend { display: flex; gap: 6px; overflow-x: auto; padding: 2px 0 10px; scrollbar-width: thin; }
  .lchip { flex: none; display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px; border-radius: 999px; border: 1px solid var(--line); background: var(--surface); color: var(--text); font-weight: 650; font-size: .85rem; box-shadow: none; }
  .lchip small { color: var(--text-3); font-size: .7rem; font-weight: 700; }
  .lchip.on { border-color: var(--text); box-shadow: 0 0 0 1px var(--text); }
  .lchip.dim { color: var(--text-2); }
  .lchip.dim .sw { opacity: .35; }
  .sw { width: 14px; height: 14px; border-radius: 50%; border: 1px solid color-mix(in srgb, var(--text) 20%, transparent); }

  .strip { display: grid; grid-template-columns: repeat(7, minmax(0, 1fr)); gap: 4px; margin-bottom: 10px; }
  .sday { display: flex; flex-direction: column; align-items: center; gap: 1px; padding: 6px 0; min-height: 56px; border: 0; border-radius: 12px; background: var(--surface-2); color: var(--text-2); box-shadow: none; }
  .sday b { color: var(--text); font-size: 1rem; }
  .sday.today b { color: var(--accent-strong); }
  .sday.on { background: var(--accent); color: var(--on-accent); }
  .sday.on b { color: var(--on-accent); }
  .sday i { width: 5px; height: 5px; border-radius: 50%; }
  .sday i.has { background: currentColor; }

  .none { color: var(--text-3); font-size: .88rem; margin: 0 0 8px; }

  .grid-wrap { overflow-x: auto; border-radius: var(--r-md); background: var(--surface); border: 1px solid var(--line); margin-bottom: 14px; -webkit-overflow-scrolling: touch; }
  .grid { --colmin: 92px; display: grid; grid-template-columns: 48px var(--tpl); grid-template-rows: auto var(--h); min-width: calc(48px + var(--minw)); }
  .day .grid { grid-template-columns: 48px minmax(0, 1fr); min-width: 0; }
  .corner, .colhead { position: sticky; top: 0; background: var(--surface); z-index: 3; border-bottom: 1px solid var(--line); }
  .corner { inset-inline-start: 0; z-index: 4; }
  .colhead { display: flex; flex-direction: column; align-items: center; padding: 6px 2px; font-size: .78rem; color: var(--text-2); }
  .colhead b { color: var(--text); font-size: .85rem; }
  .colhead em { font-style: normal; font-size: .66rem; font-weight: 800; padding: 1px 7px; border-radius: 999px; background: var(--accent); color: var(--on-accent); margin-top: 2px; }
  .colhead.today { background: var(--accent-soft); }
  .colhead.today b { color: var(--accent-strong); }
  .axis { position: sticky; inset-inline-start: 0; z-index: 2; background: var(--surface); border-inline-end: 1px solid var(--line); }
  .axis span { position: absolute; inset-inline-end: 6px; transform: translateY(-50%); font-size: .7rem; color: var(--text-3); }
  .axis span:first-child { transform: none; }
  .col { position: relative; border-inline-end: 1px solid var(--line);
    background-image: repeating-linear-gradient(to bottom, var(--line) 0 1px, transparent 1px var(--hour)); }
  .col:last-child { border-inline-end: 0; }
  .col.today { background-color: color-mix(in srgb, var(--accent) 7%, transparent); }
  .now { position: absolute; inset-inline: 0; height: 2px; background: var(--danger); z-index: 1; }

  .blk { position: absolute; overflow: hidden; border: 0; border-radius: 8px; padding: 4px 6px; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; text-align: start; box-shadow: 0 1px 2px rgb(0 0 0 / .18); font-size: .74rem; line-height: 1.2; z-index: 2; cursor: pointer; }
  .blk:focus-visible { outline: 3px solid var(--text); outline-offset: 1px; }
  .blk.changed { outline: 2px dashed currentColor; outline-offset: -3px; }
  .bn { font-weight: 800; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .bt { font-weight: 600; }
  .badge { font-size: .62rem; font-weight: 800; letter-spacing: .02em; padding: 0 5px; border-radius: 999px; border: 1px solid currentColor; }
  .br { font-size: .72rem; }
  .blk.tiny { flex-direction: row; flex-wrap: wrap; align-items: center; gap: 0 6px; padding: 2px 6px; }
  .blk.tiny .badge { display: none; }
  .day .blk { font-size: .85rem; padding: 6px 10px; }
  .blk.cancelled { background: var(--surface-2); color: var(--text-2); border: 2px dashed var(--c); box-shadow: none; cursor: default; flex-direction: row; flex-wrap: wrap; align-items: flex-start; justify-content: space-between; gap: 4px 6px; }
  .blk.cancelled .bn, .blk.cancelled .bt { text-decoration: line-through; }
  .copen { all: unset; display: flex; flex-direction: column; align-items: flex-start; gap: 1px; min-width: 0; flex: 1 1 84px; cursor: pointer; }
  .copen:focus-visible { outline: 3px solid var(--text); }
  .rbtn { flex: none; min-height: 44px; }
  .blk.cancelled.tiny .copen { flex-direction: row; flex-wrap: wrap; gap: 0 6px; }
  .cx { color: var(--danger); }
  .scopes { display: flex; flex-direction: column; gap: 8px; }
  .scopes .lbl { margin: 0; }

  .daysel { display: flex; flex-direction: column; gap: 10px; margin-bottom: 14px; }
  .lbl { font-weight: 650; color: var(--text-2); font-size: .88rem; }
  .chips { display: flex; flex-wrap: wrap; gap: 6px; }
  .chip-btn { box-shadow: none; background: var(--surface-2); min-width: 56px; justify-content: center; }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
  .ws { display: flex; align-items: center; gap: 10px; flex-wrap: wrap; }
  .ws .input { max-width: 200px; }

  .det { display: flex; flex-direction: column; gap: 12px; }
  .dchip { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 12px; border-radius: 999px; font-weight: 700; max-width: 100%; }
  .dchip small { font-size: .72rem; font-weight: 800; }
  dl { display: grid; grid-template-columns: max-content 1fr; gap: 8px 14px; margin: 0; }
  dt { color: var(--text-2); font-weight: 650; font-size: .88rem; }
  dd { margin: 0; }
  .notes { white-space: pre-wrap; }
  .muted { color: var(--text-2); }

  @media (max-width: 560px) {
    .addb span { display: none; }
    .addb { width: 48px; padding: 0; justify-content: center; }
    .nav { min-width: 0; flex: 1 1 100%; order: 2; }
    .seg { flex: 1; }
    .flt { width: 100%; order: 3; }
    .flt .input { flex: 1; max-width: none; }
    .grid { --colmin: 84px; grid-template-columns: 40px var(--tpl); min-width: calc(40px + var(--minw)); }
    .day .grid { grid-template-columns: 40px minmax(0, 1fr); }
  }
</style>
