<script lang="ts">
  import Sheet from '../ui/Sheet.svelte';
  import Icon from '../ui/Icon.svelte';
  import Avatar from '../ui/Avatar.svelte';
  import { t, type Key } from '../i18n';
  import { db } from '../db/db';
  import { live } from '../stores/data';
  import { settings } from '../stores/settings';
  import { go } from '../stores/router';
  import { tallyWithAttendance, caMark } from '../domain/scoring';
  import { tap, undoEvent, setAttendance, todayISO, attendanceId } from '../domain/assessment';
  import { CAT_TONE, CAT_ICON } from '../domain/categories';
  import type { AssessmentEvent, AttendanceRecord, AttendanceStatus, Category, Student } from '../db/types';

  // Tapping a seat: quick +/- for the four tap categories, and today's attendance status, with current scores.
  let { student, semesterId, onclose, onunseat, onmove, where = '' }: { student: Student; semesterId: string; onclose: () => void; onunseat?: () => void; onmove?: () => void; where?: string } = $props();
  const TAP_CATS: Category[] = ['participation', 'behavior', 'copybook', 'assignments'];
  const date = todayISO();

  let data = $derived.by(() => { const sid = student.id, sem = semesterId; return live<{ ev: AssessmentEvent[]; rec: AttendanceRecord[] }>(async () => ({
    ev: (await db.assessmentEvents.where('[studentId+semesterId]').equals([sid, sem]).toArray()).filter((e) => !e.deleted),
    rec: (await db.attendanceRecords.where('[studentId+semesterId]').equals([sid, sem]).toArray()).filter((r) => !r.deleted)
  }), { ev: [], rec: [] }); });
  let tal = $derived(tallyWithAttendance($data.ev, $data.rec, $settings.attendanceValues));
  let mark = $derived(caMark(tal, $settings));
  let todayStatus = $derived($data.rec.find((r) => r.id === attendanceId(student.id, date))?.status ?? null);
  const one = (x: number) => (Math.round(x * 10) / 10).toString();

  // Undo lives in the sheet header (a toast would cover the buttons while tapping fast).
  let undos = $state<(() => unknown)[]>([]);
  async function doTap(category: Category, value: 1 | -1) {
    navigator.vibrate?.(8);
    const e = await tap({ studentId: student.id, classId: student.classId, semesterId, category, value, date });
    undos = [...undos, () => undoEvent(e.id)];
  }
  async function att(s: AttendanceStatus) {
    const p = { studentId: student.id, classId: student.classId, semesterId, date };
    const prev = await setAttendance(p, todayStatus === s ? null : s);
    undos = [...undos, () => setAttendance(p, prev)];
  }
  async function undo() { const u = undos.at(-1); undos = undos.slice(0, -1); await u?.(); }
  const STATUSES: AttendanceStatus[] = ['present', 'absent', 'late', 'justified'];
</script>

<Sheet open={true} title={student.name} {onclose}>
  <div class="wrap">
    {#if where}<p class="where"><Icon name="seating" size={16} />{where}</p>{/if}
    <div class="who">
      <Avatar name={student.name} photo={student.photo} size={52} />
      <div class="tot"><span class="v num">{one(mark.total)}<small>/{mark.max}</small></span><span class="l">{$t('seat.caNow')}</span></div>
      {#if undos.length}<button class="undo" onclick={undo} aria-label={$t('assess.undoLast')}><Icon name="undo" size={18} />{$t('common.undo')}</button>{/if}
      <button class="link-btn" onclick={() => { onclose(); go('student/' + student.id); }}>{$t('seat.profile')}</button>
    </div>

    {#each TAP_CATS as c (c)}
      <div class="row" style="--tile:var(--{CAT_TONE[c]}); --ink:var(--{CAT_TONE[c]}-ink)">
        <span class="b"><Icon name={CAT_ICON[c]} size={18} /></span>
        <span class="nm">{$t(`cat.${c}` as Key)}<small class="num" dir="ltr">+{tal[c].plus} −{tal[c].minus}</small></span>
        <span class="sc num">{one(mark.scores[c])}<small>/{$settings.weights[c]}</small></span>
        <button class="pm minus" onclick={() => doTap(c, -1)} aria-label={$t('seat.minus', { cat: $t(`cat.${c}` as Key) })}><Icon name="minus" size={22} /></button>
        <button class="pm plus" onclick={() => doTap(c, 1)} aria-label={$t('seat.plus', { cat: $t(`cat.${c}` as Key) })}><Icon name="plus" size={22} /></button>
      </div>
    {/each}

    <div class="row att" style="--tile:var(--{CAT_TONE.attendance}); --ink:var(--{CAT_TONE.attendance}-ink)">
      <span class="b"><Icon name={CAT_ICON.attendance} size={18} /></span>
      <span class="nm">{$t('cat.attendance')}<small>{$t('seat.today')}</small></span>
      <span class="sc num">{one(mark.scores.attendance)}<small>/{$settings.weights.attendance}</small></span>
      <div class="sts">
        {#each STATUSES as s (s)}
          <button class="st st-{s}" class:on={todayStatus === s} aria-pressed={todayStatus === s} onclick={() => att(s)} aria-label={$t(`att.${s}` as Key)}>{$t(`att.${s}Letter` as Key)}</button>
        {/each}
      </div>
    </div>
    {#if onmove || onunseat}
      <div class="seatacts">
        {#if onmove}<button class="btn ghost" onclick={onmove}><Icon name="users" size={18} />{$t('seat.move')}</button>{/if}
        {#if onunseat}<button class="btn ghost" onclick={onunseat}>{$t('seat.unseat')}</button>{/if}
      </div>
    {/if}
  </div>
</Sheet>

<style>
  .undo { display: inline-flex; align-items: center; gap: 6px; min-height: 44px; padding: 0 12px; border-radius: 999px; border: 0; background: var(--surface-2); font-weight: 700; color: var(--text); }
  .seatacts { display: grid; grid-template-columns: 1fr 1fr; gap: 8px; margin-top: 4px; }
  .seatacts .btn { gap: 6px; padding-inline: 10px; }
  .where { display: flex; align-items: center; gap: 6px; color: var(--text-2); font-size: .85rem; font-weight: 650; margin-top: -4px; }
  .wrap { display: flex; flex-direction: column; gap: 8px; }
  .who { display: flex; align-items: center; gap: 12px; margin-bottom: 4px; }
  .tot { flex: 1; display: flex; flex-direction: column; }
  .tot .v { font-size: 1.5rem; font-weight: 800; }
  .tot small { font-size: .9rem; color: var(--text-3); }
  .tot .l { font-size: .78rem; color: var(--text-2); }
  .row { display: flex; align-items: center; gap: 10px; background: var(--tile); border-radius: 16px; padding: 6px 6px 6px 10px; padding-inline: 10px 6px; flex-wrap: wrap; }
  .b { width: 34px; height: 34px; border-radius: 50%; background: var(--surface); color: var(--ink); display: grid; place-items: center; flex: none; }
  .nm { flex: 1; min-width: 90px; display: flex; flex-direction: column; font-weight: 700; font-size: .92rem; }
  .nm small { font-weight: 600; color: var(--text-2); font-size: .75rem; }
  .sc { font-weight: 800; min-width: 46px; text-align: end; }
  .sc small { color: var(--text-3); font-weight: 600; }
  .pm { width: 52px; height: 52px; border-radius: 14px; border: 0; display: grid; place-items: center; touch-action: manipulation; }
  .minus { background: var(--surface); color: var(--danger); }
  .plus { background: var(--ink); color: var(--on-strong); }
  .pm:active { transform: scale(.94); }
  .sts { display: flex; gap: 4px; width: 100%; }
  .st { flex: 1; min-height: 48px; border-radius: 12px; border: 1.5px solid transparent; background: var(--surface); font-weight: 800; color: var(--text-2); }
  .st.on.st-present { background: var(--accent); color: var(--on-accent); }
  .st.on.st-absent { background: var(--danger); color: var(--on-strong); }
  .st.on.st-late { background: var(--warning); color: var(--on-strong); }
  .st.on.st-justified { background: var(--ink); color: var(--on-strong); }
</style>
