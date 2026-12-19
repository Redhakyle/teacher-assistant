<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Segmented from '../ui/Segmented.svelte';
  import Icon from '../ui/Icon.svelte';
  import { t, fmt } from '../i18n';
  import { db } from '../db/db';
  import { classes, groups, ttSessions } from '../stores/data';
  import { privStudents, locked } from '../stores/private';
  import { settings } from '../stores/settings';
  import { addSession, updateSession, deleteSession, setException, cancelDate, overrideFor, splitSeries, endSeriesBefore, type Undo } from '../domain/sessions';
  import { toMin, fromMin, todayAlgiers, weekdayOf, isHex, textColorFor, findConflicts, expandOccurrences } from '../domain/schedule';
  import { askConfirm } from '../stores/confirm';
  import type { SessionRecurrence, TimetableSession } from '../db/types';
  import { closeSheet } from '../stores/sheets';
  import { toast } from '../stores/toast';

  /** Update 6 session form (classes AND VIP). A session points to its class by `classId` and never stores a color. */
  // P4: `scope` says what an edit of a recurring session changes. 'one' = only the date `occ` (an entry in
  // `exceptions`), 'following' = `occ` and later (the series is split), 'series' (default) = the session doc.
  let { id, classId: initialClass, weekday: initialDay, date: initialDate, occ, scope = 'series' }:
    { id?: string; classId?: string; weekday?: number; date?: string; occ?: string; scope?: 'one' | 'following' | 'series' } = $props();
  // svelte-ignore state_referenced_locally
  const one = !!id && !!occ && scope === 'one';
  // svelte-ignore state_referenced_locally
  const following = !!id && !!occ && scope === 'following';

  // svelte-ignore state_referenced_locally
  let classId = $state(initialClass ?? '');
  let groupId = $state('');
  // svelte-ignore state_referenced_locally
  let day = $state(String(initialDay ?? (initialDate ? weekdayOf(initialDate) : $settings.weekDays[0] ?? 0)));
  let start = $state('08:00');
  let end = $state('09:00');
  let room = $state('');
  // svelte-ignore state_referenced_locally
  let repeat = $state<'weekly' | 'once'>(initialDate ? 'once' : 'weekly');
  // svelte-ignore state_referenced_locally
  let onceDate = $state(initialDate ?? todayAlgiers());
  let startDate = $state(todayAlgiers());
  let endDate = $state('');
  let notes = $state('');
  let tried = $state(false);
  let busy = $state(false);
  let series = $state<TimetableSession | null>(null);
  let missing = $state(false);

  $effect(() => {
    if (!id) return;
    db.timetableSessions.get(id).then((s) => {
      if (!s || s.deleted) { missing = true; return; }
      series = s;
      classId = s.classId; groupId = s.groupId ?? ''; day = String(s.weekday);
      start = fromMin(s.startMin); end = fromMin(s.endMin); room = s.room ?? ''; notes = s.notes ?? '';
      if (s.recurrence.type === 'once') { repeat = 'once'; onceDate = s.recurrence.date; }
      else { repeat = 'weekly'; startDate = s.recurrence.startDate; endDate = s.recurrence.endDate ?? ''; }
      if (following) startDate = occ!;
      if (one) { // this date as it is now (with its own change, if any)
        const o = expandOccurrences([s], occ!, occ!, { includeCancelled: true })[0];
        if (o) { start = fromMin(o.startMin); end = fromMin(o.endMin); room = o.room ?? ''; notes = o.notes ?? ''; }
      }
    }).catch(() => (missing = true));
  });

  // Every class the session can point to: High School classes, then VIP (active ones, plus the current one).
  // While the Private section is PIN-locked, VIP students are not offered and their names are hidden.
  type Opt = { id: string; name: string; color?: string; vip: boolean };
  const vipName = (n: string) => ($locked ? $t('class.typeVip') : n);
  let schoolOpts = $derived<Opt[]>($classes.map((c) => ({ id: c.id, name: c.name, color: c.color, vip: false })));
  let vipOpts = $derived<Opt[]>($privStudents.filter((s) => s.id === classId || (!$locked && s.active)).map((s) => ({ id: s.id, name: vipName(s.name), color: s.color, vip: true })));
  let byId = $derived(new Map([...schoolOpts, ...vipOpts, ...$privStudents.map((s) => ({ id: s.id, name: vipName(s.name), color: s.color, vip: true }))].map((o) => [o.id, o])));
  let chosen = $derived(byId.get(classId));
  let classGroups = $derived(chosen && !chosen.vip ? $groups.filter((g) => g.classId === classId) : []);

  let sMin = $derived(toMin(start));
  let eMin = $derived(toMin(end));
  let weekday = $derived(one ? weekdayOf(occ!) : repeat === 'once' && /^\d{4}-\d\d-\d\d$/.test(onceDate) ? weekdayOf(onceDate) : Number(day));
  let recurrence = $derived<SessionRecurrence>(one ? { type: 'once', date: occ! } : repeat === 'once' ? { type: 'once', date: onceDate } : { type: 'weekly', startDate, ...(endDate ? { endDate } : {}) });

  // Inline errors (shown as soon as a field is wrong; "class required" after the first Save tap).
  let errClass = $derived(!chosen);
  let errTime = $derived(Number.isNaN(sMin) || Number.isNaN(eMin) || eMin <= sMin);
  let errDate = $derived(one ? false : repeat === 'once' ? !/^\d{4}-\d\d-\d\d$/.test(onceDate) : !/^\d{4}-\d\d-\d\d$/.test(startDate));
  let errEndDate = $derived(repeat === 'weekly' && !!endDate && endDate < startDate);
  let valid = $derived(!errClass && !errTime && !errDate && !errEndDate);

  // Non-blocking: overlapping sessions (any class), listed with class names and times. Saving is still allowed.
  // Run again on every edit; the session being edited is left out (same id), whatever the scope.
  let conflicts = $derived(errTime || errDate ? [] : findConflicts({ id, weekday, startMin: sMin, endMin: eMin, recurrence }, $ttSessions));
  const nameOf = (cid: string) => byId.get(cid)?.name ?? $t('session.unknownClass');

  const fail = (e: unknown) => { console.error(e); toast(String(e).includes('session-missing') ? $t('session.errMissing') : $t('session.errSave')); };
  const undoAction = (undo: Undo) => () => { undo().catch(fail); };

  async function submit(e: Event) {
    e.preventDefault();
    tried = true;
    if (!valid || busy) return;
    if (id && !series) { toast($t('session.errMissing')); return; }
    const data = {
      classId, groupId: classGroups.some((g) => g.id === groupId) ? groupId : undefined,
      weekday, startMin: sMin, endMin: eMin, room: room.trim() || undefined, notes: notes.trim() || undefined, recurrence
    };
    busy = true;
    try {
      if (one) {
        const undo = await setException(id!, occ!, overrideFor(series!, { startMin: sMin, endMin: eMin, room: room.trim(), notes: notes.trim() }));
        toast($t('session.savedOne'), { actionLabel: $t('common.undo'), action: undoAction(undo) });
      } else if (following) {
        const undo = await splitSeries(id!, occ!, data);
        toast($t('session.savedFollowing'), { actionLabel: $t('common.undo'), action: undoAction(undo) });
      } else {
        if (id) await updateSession(id, data); else await addSession(data);
        toast($t('session.saved'));
      }
      closeSheet();
    } catch (err) { fail(err); } finally { busy = false; }
  }
  async function remove() {
    if (!id || busy) return;
    const weekly = series?.recurrence.type === 'weekly';
    // One date of a series: cancelled at once (Undo, and Restore in the day view). Anything bigger asks first.
    if (!one) {
      const q = following ? $t('session.delFollowingQ') : weekly ? $t('session.delSeriesQ') : $t('session.delOnceQ');
      if (!(await askConfirm(q, $t('common.delete'), { text: following ? $t('session.delFollowingText') : $t('session.delText') }))) return;
    }
    busy = true;
    try {
      const undo = one ? await cancelDate(id, occ!) : following ? await endSeriesBefore(id, occ!) : await deleteSession(id);
      closeSheet();
      toast(one ? $t('session.cancelledOne') : $t('session.deleted'), { actionLabel: $t('common.undo'), action: undoAction(undo) });
    } catch (err) { fail(err); } finally { busy = false; }
  }
</script>

<Sheet open={true} title={one ? $t('session.editOne') : following ? $t('session.editFollowing') : id ? $t('session.edit') : $t('session.add')} onclose={closeSheet}>
  {#if missing}
    <p class="empty">{$t('session.errMissing')}</p>
  {:else if !schoolOpts.length && !vipOpts.length}
    <p class="empty">{$t('session.needClass')}</p>
  {:else}
    <form class="form" onsubmit={submit} novalidate>
      {#if one || following}
        <p class="scope" role="note"><Icon name="calendar" size={16} />
          {$t(one ? 'session.scopeOne' : 'session.scopeFollowing', { date: $fmt.date(occ + 'T12:00:00', { weekday: 'long', day: 'numeric', month: 'long' }) })}</p>
      {/if}
      {#if !one}
      <label class="field"><span>{$t('session.class')}</span>
        <span class="pick">
          <span class="dot" style="background:{chosen?.color && isHex(chosen.color) ? chosen.color : 'transparent'}" class:none={!chosen?.color} aria-hidden="true"></span>
          <select class="input" bind:value={classId} dir="auto" aria-invalid={tried && errClass}>
            <option value="" disabled>{$t('session.choose')}</option>
            {#if schoolOpts.length}<optgroup label={$t('class.typeGroup')}>{#each schoolOpts as o (o.id)}<option value={o.id}>{o.name}</option>{/each}</optgroup>{/if}
            {#if vipOpts.length}<optgroup label={$t('class.typeVip')}>{#each vipOpts as o (o.id)}<option value={o.id}>{o.name}</option>{/each}</optgroup>{/if}
          </select>
        </span>
      </label>
      {#if tried && errClass}<p class="err" role="alert">{$t('session.errClass')}</p>{/if}
      {#if chosen}
        <span class="chip" style="background:{chosen.color ?? 'var(--surface-2)'}; color:{chosen.color && isHex(chosen.color) ? textColorFor(chosen.color) : 'var(--text)'}">
          <span dir="auto">{chosen.name}</span>{#if chosen.vip}<small>{$t('class.typeVip')}</small>{/if}
        </span>
      {/if}
      {/if}
      {#if one && chosen}
        <span class="chip" style="background:{chosen.color ?? 'var(--surface-2)'}; color:{chosen.color && isHex(chosen.color) ? textColorFor(chosen.color) : 'var(--text)'}"><span dir="auto">{chosen.name}</span></span>
      {/if}
      {#if classGroups.length && !one}
        <label class="field"><span>{$t('student.group')}</span>
          <select class="input" bind:value={groupId}><option value="">{$t('group.all')}</option>{#each classGroups as g (g.id)}<option value={g.id}>{g.name}</option>{/each}</select>
        </label>
      {/if}

      {#if !one && !following}
      <div class="field"><span class="lbl">{$t('session.repeat')}</span>
        <Segmented label={$t('session.repeat')} bind:value={repeat} options={[{ value: 'weekly', label: $t('session.weekly') }, { value: 'once', label: $t('session.once') }]} />
      </div>
      {/if}
      {#if one}<!-- the date is fixed -->
      {:else if repeat === 'weekly'}
        <label class="field"><span>{$t('tt.day')}</span>
          <select class="input" bind:value={day}>{#each [0, 1, 2, 3, 4, 5, 6] as d (d)}<option value={String(d)}>{$fmt.weekday(d)}</option>{/each}</select>
        </label>
      {:else}
        <label class="field"><span>{$t('session.date')}</span>
          <input class="input num" dir="ltr" type="date" bind:value={onceDate} aria-invalid={errDate} />
          {#if !errDate}<small class="sub">{$fmt.weekday(weekday)}</small>{/if}
        </label>
        {#if errDate}<p class="err" role="alert">{$t('session.errDate')}</p>{/if}
      {/if}

      <div class="two">
        <label class="field"><span>{$t('tt.start')}</span><input class="input num" dir="ltr" type="time" bind:value={start} aria-invalid={errTime} /></label>
        <label class="field"><span>{$t('tt.end')}</span><input class="input num" dir="ltr" type="time" bind:value={end} aria-invalid={errTime} class:bad={errTime} /></label>
      </div>
      {#if errTime}<p class="err" role="alert">{$t('tt.badRange')}</p>{/if}

      <label class="field"><span>{$t('tt.room')}</span><input class="input" dir="auto" bind:value={room} maxlength="20" /></label>
      <label class="field"><span>{$t('tt.notes')}</span><textarea class="input" dir="auto" rows="2" bind:value={notes} maxlength="500"></textarea></label>

      {#if repeat === 'weekly' && !one}
        <div class="two">
          <label class="field"><span>{$t('session.from')}</span><input class="input num" dir="ltr" type="date" bind:value={startDate} aria-invalid={errDate} disabled={following} /></label>
          <label class="field"><span>{$t('session.until')}</span><input class="input num" dir="ltr" type="date" bind:value={endDate} min={startDate} aria-invalid={errEndDate} class:bad={errEndDate} /></label>
        </div>
        {#if errDate}<p class="err" role="alert">{$t('session.errDate')}</p>{/if}
        {#if errEndDate}<p class="err" role="alert">{$t('session.errEndDate')}</p>{/if}
        <p class="hint">{$t('session.untilHint')}</p>
      {/if}

      {#if conflicts.length}
        <div class="warn" role="status">
          <p><Icon name="alert" size={16} />{$t('session.conflicts', { n: conflicts.length })}</p>
          <ul>
            {#each conflicts as c (c.session.id + (c.date ?? ''))}
              {@const col = byId.get(c.session.classId)?.color}
              <li>
                <span class="dot sm" style="background:{col && isHex(col) ? col : 'transparent'}" class:none={!col} aria-hidden="true"></span>
                <b dir="auto">{nameOf(c.session.classId)}</b>
                <span class="num" dir="ltr">{fromMin(c.startMin)}–{fromMin(c.endMin)}</span>
                <small>{c.date ? $fmt.date(c.date + 'T12:00:00', { weekday: 'short', day: 'numeric', month: 'short' }) : $fmt.weekday(c.session.weekday)}</small>
              </li>
            {/each}
          </ul>
          <p class="sub">{$t('session.conflictsHint')}</p>
        </div>
      {/if}

      <div class="form-actions">
        {#if id}<button type="button" class="btn danger-ghost" onclick={remove} disabled={busy}>{one ? $t('session.cancelOne') : $t('common.delete')}</button>{/if}
        <button class="btn" type="submit" disabled={busy} aria-busy={busy}>{$t('common.save')}</button>
      </div>
    </form>
  {/if}
</Sheet>

<style>
  .two { display: grid; grid-template-columns: minmax(0, 1fr) minmax(0, 1fr); gap: 10px; }
  .two .input { min-width: 0; }
  .lbl { font-weight: 650; }
  .pick { display: flex; align-items: center; gap: 10px; }
  .pick .input { flex: 1; min-width: 0; }
  .dot { width: 18px; height: 18px; border-radius: 50%; flex: none; border: 1px solid color-mix(in srgb, var(--text) 20%, transparent); }
  .dot.sm { width: 12px; height: 12px; }
  .dot.none { background: repeating-linear-gradient(45deg, var(--line) 0 3px, transparent 3px 6px) !important; }
  .chip { align-self: flex-start; display: inline-flex; align-items: center; gap: 8px; min-height: 32px; padding: 0 12px; border-radius: 999px; font-weight: 700; max-width: 100%; }
  .chip span { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .chip small { font-size: .72rem; font-weight: 700; opacity: .85; }
  .err { color: var(--danger); font-size: .85rem; font-weight: 650; margin: -4px 0 0; }
  .input.bad, .input[aria-invalid='true'] { border-color: var(--danger); }
  .hint, .sub { color: var(--text-2); font-size: .82rem; margin: 0; }
  .warn { background: color-mix(in srgb, var(--warning) 14%, transparent); border: 1px solid color-mix(in srgb, var(--warning) 45%, transparent); border-radius: var(--r-md); padding: 10px 12px; font-size: .88rem; }
  .warn p { display: flex; align-items: center; gap: 6px; margin: 0; font-weight: 650; }
  .warn p.sub { font-weight: 400; margin-top: 6px; }
  .warn ul { list-style: none; margin: 6px 0 0; padding: 0; display: flex; flex-direction: column; gap: 4px; }
  .warn li { display: flex; align-items: center; gap: 8px; flex-wrap: wrap; }
  .warn li small { color: var(--text-2); }
  .empty { color: var(--text-2); }
  .scope { display: flex; align-items: center; gap: 8px; margin: 0; padding: 8px 12px; border-radius: var(--r-md); background: var(--accent-soft); font-weight: 650; font-size: .9rem; }
</style>
