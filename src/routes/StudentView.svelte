<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { db } from '../lib/db/db';
  import { students, classes, groups, currentSemester, live } from '../lib/stores/data';
  import { settings } from '../lib/stores/settings';
  import { openSheet } from '../lib/stores/sheets';
  import { back } from '../lib/stores/router';
  import { updateStudent } from '../lib/domain/school';
  import { tallyWithAttendance, caMark, attendanceRate } from '../lib/domain/scoring';
  import { undoEvent, redoEvent } from '../lib/domain/assessment';
  import { toast } from '../lib/stores/toast';
  import { CATEGORIES, type Category, type AssessmentEvent, type AttendanceRecord, type GradeEntry, type GradedItem } from '../lib/db/types';
  import Icon, { type IconName } from '../lib/ui/Icon.svelte';
  import Avatar from '../lib/ui/Avatar.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';

  let { id }: { id: string } = $props();
  let s = $derived($students.find((x) => x.id === id));
  let cls = $derived(s && $classes.find((c) => c.id === s.classId));
  let grp = $derived(s?.groupId ? $groups.find((g) => g.id === s.groupId) : undefined);
  let semId = $derived($currentSemester?.id ?? '');

  // Per-student, per-semester data (live).
  type Data = { events: AssessmentEvent[]; att: AttendanceRecord[]; marks: { item: GradedItem; entry: GradeEntry }[] };
  // Read id/semId synchronously so the query is rebuilt when either changes (e.g. semester loads or switches).
  let data = $derived.by(() => { const sid = id, sem = semId; return live<Data>(async () => {
    const events = (await db.assessmentEvents.where('[studentId+semesterId]').equals([sid, sem]).toArray()).filter((e) => !e.deleted);
    const att = (await db.attendanceRecords.where('[studentId+semesterId]').equals([sid, sem]).toArray()).filter((a) => !a.deleted);
    const entries = (await db.gradeEntries.where('studentId').equals(sid).toArray()).filter((e) => !e.deleted);
    const items = await db.gradedItems.bulkGet(entries.map((e) => e.itemId));
    const marks = entries.map((entry, i) => ({ entry, item: items[i]! }))
      .filter((m) => m.item && !m.item.deleted && m.item.semesterId === sem)
      .sort((a, b) => a.item.date.localeCompare(b.item.date));
    return { events: events.sort((a, b) => b.updatedAt - a.updatedAt), att, marks };
  }, { events: [], att: [], marks: [] }); });

  let tallies = $derived(tallyWithAttendance($data.events, $data.att, $settings.attendanceValues));
  let mark = $derived(caMark(tallies, $settings));
  let histFilter = $state<Category | 'all'>('all');
  // History = taps + non-present attendance (attendance values come from Settings), newest first.
  type H = { id: string; category: Category; value: number; reason?: string; at: number; date: string; tapId?: string; status?: string };
  let history = $derived.by(() => {
    const h: H[] = $data.events.map((e) => ({ id: e.id, category: e.category, value: e.value, reason: e.reason, at: e.createdAt, date: e.date, tapId: e.id }));
    for (const a of $data.att) if (a.status !== 'present')
      h.push({ id: a.id, category: 'attendance', value: $settings.attendanceValues[a.status as 'absent' | 'late' | 'justified'], at: a.updatedAt, date: a.date, status: a.status });
    return h.filter((x) => histFilter === 'all' || x.category === histFilter).sort((a, b) => b.at - a.at);
  });
  async function undoTap(id: string) {
    await undoEvent(id);
    toast($t('assess.removed'), { actionLabel: $t('common.undo'), action: () => redoEvent(id) });
  }
  let lastTap = $derived($data.events[0]);
  let attCount = $derived({
    present: $data.att.filter((a) => a.status === 'present').length,
    absent: $data.att.filter((a) => a.status === 'absent').length,
    late: $data.att.filter((a) => a.status === 'late').length,
    justified: $data.att.filter((a) => a.status === 'justified').length
  });
  let attRate = $derived(attendanceRate($data.att));

  const catTone: Record<Category, string> = { attendance: 'blue', copybook: 'yellow', assignments: 'orange', participation: 'mint', behavior: 'lilac' };
  const catIcon: Record<Category, IconName> = { attendance: 'attendance', copybook: 'copybook', assignments: 'assignments', participation: 'participation', behavior: 'behavior' };

  let notes = $state('');
  let notesFor = '';
  $effect(() => { if (s && notesFor !== s.id) { notes = s.notes; notesFor = s.id; } });
  const one = (x: number) => (Math.round(x * 10) / 10).toString();
</script>

{#if s}
  <div class="page">
    <div class="top">
      <button class="icon-btn" onclick={() => back(cls ? 'class/' + cls.id : 'classes')} aria-label={$t('common.back')}><Icon name="back" /></button>
      <SemesterChip />
      <button class="icon-btn" onclick={() => openSheet({ kind: 'student', id })} aria-label={$t('student.edit')}><Icon name="settings" size={22} /></button>
    </div>

    <section class="hero">
      <Avatar name={s.name} photo={s.photo} size={76} />
      <div class="who">
        <h1 dir="auto">{s.name}</h1>
        <p><bdi>{cls?.name ?? ''}</bdi>{grp ? ' · ' : ''}<bdi>{grp?.name ?? ''}</bdi></p>
      </div>
      <div class="ca">
        <span class="lbl">{$t('cat.ca')}</span>
        <span class="v num">{one(mark.total)}<small>/{mark.max}</small></span>
        <div class="progress"><span style="inline-size:{(mark.total / (mark.max || 20)) * 100}%"></span></div>
      </div>
    </section>

    <div class="section-head"><h2>{$t('cat.ca')}</h2></div>
    <div class="cats">
      {#each CATEGORIES as c (c)}
        <div class="cat" style="--tile:var(--{catTone[c]}); --ink:var(--{catTone[c]}-ink)">
          <span class="b"><Icon name={catIcon[c]} size={20} /></span>
          <span class="cn">{$t(`cat.${c}` as Key)}</span>
          <span class="cv num">{one(mark.scores[c])}<small>/{$settings.weights[c]}</small></span>
          <span class="pm num" dir="ltr"><span class="p">+{tallies[c].plus}</span> <span class="m">−{tallies[c].minus}</span></span>
          <div class="progress"><span style="inline-size:{$settings.weights[c] ? (mark.scores[c] / $settings.weights[c]) * 100 : 0}%"></span></div>
        </div>
      {/each}
    </div>

    <div class="section-head"><h2>{$t('student.attendance')}</h2></div>
    <div class="card att">
      <div><span class="num big">{attRate === null ? '—' : attRate + '%'}</span><span class="sub">{$t('student.attRate')}</span></div>
      <div><span class="num">{attCount.absent}</span><span class="sub">{$t('att.absent')}</span></div>
      <div><span class="num">{attCount.late}</span><span class="sub">{$t('att.late')}</span></div>
      <div><span class="num">{attCount.justified}</span><span class="sub">{$t('att.justified')}</span></div>
    </div>

    <div class="section-head"><h2>{$t('student.marks')}</h2></div>
    <div class="card flip-list">
      {#if $data.marks.length}
        {#each $data.marks as m (m.entry.id)}
          <div class="mrow"><span dir="auto">{m.item.title}</span><span class="num">{m.entry.absent ? $t('att.absent') : m.entry.mark ?? '—'}{m.entry.mark !== undefined && !m.entry.absent ? '/20' : ''}</span></div>
        {/each}
      {:else}<p class="empty">{$t('student.noMarks')}</p>{/if}
    </div>

    <div class="section-head">
      <h2>{$t('student.history')}</h2>
      {#if lastTap}<button class="link-btn" onclick={() => undoTap(lastTap.id)}>{$t('assess.undoLast')}</button>{/if}
    </div>
    <div class="filters">
      <button class="chip-btn" class:on={histFilter === 'all'} onclick={() => (histFilter = 'all')}>{$t('group.all')}</button>
      {#each CATEGORIES as c (c)}
        <button class="chip-btn" class:on={histFilter === c} onclick={() => (histFilter = c)}>{$t(`cat.${c}` as Key)}</button>
      {/each}
    </div>
    <div class="card flip-list">
      {#if history.length}
        {#each history as e (e.id)}
          <div class="hrow">
            <span class="hv num" dir="ltr" class:neg={e.value < 0}>{e.value > 0 ? '+' : e.value < 0 ? '−' : ''}{Math.abs(e.value)}</span>
            <span class="hc flip-text">{$t(`cat.${e.category}` as Key)}{#if e.status}<span class="hr"> · {$t(`att.${e.status}` as Key)}</span>{/if}{#if e.reason}<span class="hr"> · <bdi>{e.reason}</bdi></span>{/if}</span>
            <span class="hd flip-text">{e.tapId ? $fmt.date(new Date(e.at), { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : $fmt.date(e.date + 'T12:00', { day: 'numeric', month: 'short' })}</span>
            {#if e.tapId}<button class="hx" onclick={() => undoTap(e.tapId!)} aria-label={$t('assess.removeTap')}><Icon name="undo" size={18} /></button>{/if}
          </div>
        {/each}
      {:else}<p class="empty">{$t('student.noHistory')}</p>{/if}
    </div>

    <div class="section-head"><h2>{$t('student.notes')}</h2></div>
    <textarea class="input notes" dir="auto" bind:value={notes} maxlength="500" placeholder={$t('student.notesPh')}
      aria-label={$t('student.notes')} onchange={() => updateStudent(id, { notes: notes.trim() })}></textarea>
  </div>
{:else}
  <div class="page"><p class="empty">{$t('student.notFound')}</p></div>
{/if}

<style>
  .top { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin: 8px 0 16px; }
  .hero { background: var(--hero); color: var(--on-hero); border-radius: var(--r-lg); padding: 20px; display: grid; grid-template-columns: auto 1fr; gap: 14px 16px; align-items: center; box-shadow: var(--shadow-2); }
  .who h1 { font-size: 1.4rem; overflow-wrap: anywhere; }
  .who p { color: rgba(255,255,255,.7); font-size: .9rem; }
  .ca { grid-column: 1 / -1; display: flex; flex-direction: column; gap: 4px; }
  .ca .lbl { color: rgba(255,255,255,.7); font-size: .85rem; }
  .ca .v { font-size: 2.2rem; font-weight: 800; }
  .ca small { font-size: 1rem; color: rgba(255,255,255,.6); }
  .ca .progress { color: var(--accent); background: rgba(255,255,255,.14); height: 7px; }
  :global([data-theme='dark']) .hero { border: 1px solid var(--line); }
  .cats { display: grid; grid-template-columns: repeat(auto-fill, minmax(150px, 1fr)); gap: 10px; }
  .cat { background: var(--tile); border-radius: var(--r-md); padding: 14px; display: grid; grid-template-columns: auto 1fr; gap: 6px 10px; align-items: center; }
  .cat .b { width: 36px; height: 36px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; }
  .cn { font-weight: 700; font-size: .9rem; }
  .cv { font-size: 1.4rem; font-weight: 800; }
  .cv small { font-size: .8rem; color: var(--text-2); }
  .pm { font-size: .82rem; font-weight: 700; text-align: end; }
  .p { color: var(--mint-ink); } .m { color: var(--danger); }
  .cat .progress { grid-column: 1 / -1; color: var(--ink); }
  .att { display: grid; grid-template-columns: 1.4fr 1fr 1fr 1fr; gap: 8px; text-align: center; }
  .att > div { display: flex; flex-direction: column; }
  .att .num { font-size: 1.3rem; font-weight: 800; }
  .att .big { color: var(--accent); }
  .sub { font-size: .75rem; color: var(--text-2); }
  .mrow, .hrow { display: flex; align-items: center; gap: 10px; padding: 10px 2px; border-bottom: 1px solid var(--line); }
  .mrow:last-child, .hrow:last-child { border: 0; }
  .mrow span:first-child { flex: 1; text-align: var(--list-start); }
  .filters { display: flex; gap: 8px; overflow-x: auto; padding: 2px 2px 12px; scrollbar-width: none; }
  .chip-btn.on { background: var(--accent); color: var(--on-accent); }
  .hv { width: 44px; font-weight: 800; color: var(--mint-ink); }
  .hv.neg { color: var(--danger); }
  .hc { flex: 1; font-weight: 600; }
  .hr { color: var(--text-2); font-weight: 400; }
  .hx { width: 40px; height: 40px; border: 0; border-radius: 50%; background: var(--surface-2); color: var(--text-2); display: grid; place-items: center; flex: none; }
  .hd { color: var(--text-3); font-size: .8rem; }
  .notes { min-height: 110px; }
</style>
