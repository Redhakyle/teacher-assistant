<script lang="ts">
  import { t, fmt, type Key } from '../lib/i18n';
  import { settings } from '../lib/stores/settings';
  import { go } from '../lib/stores/router';
  import Icon, { type IconName } from '../lib/ui/Icon.svelte';
  import SyncChip from '../lib/ui/SyncChip.svelte';
  import BackupNudge from '../lib/ui/BackupNudge.svelte';
  import SemesterChip from '../lib/ui/SemesterChip.svelte';
  import StudentChip from '../lib/ui/StudentChip.svelte';
  import { classes, students, studentCounts } from '../lib/stores/data';
  import { openSheet } from '../lib/stores/sheets';
  import { normName } from '../lib/domain/names';
  import { levelName, levelTone } from '../lib/domain/labels';

  import { db } from '../lib/db/db';
  import { calendarItems, pending } from '../lib/stores/reminders';
  import { upcoming, CAL_TONE } from '../lib/domain/calendar';
  import type { Key as K2 } from '../lib/i18n';
  let next3 = $derived(upcoming($calendarItems, new Date(), 3));
  const dd = (s: string) => new Date(s + 'T12:00');
  import { live, groups } from '../lib/stores/data';
  import { todayISO } from '../lib/domain/assessment';
  import { expandOccurrences, todayAlgiers, fromMin } from '../lib/domain/schedule';

  // Today's classes come from the Update 6 timetable sessions (High School classes only here; cancelled
  // dates left out, one-date changes applied). "Attendance taken" = an attendance tap (or an older-style
  // attendance record) exists today for that class (and group).
  type TodaySlot = { id: string; classId: string; groupId?: string; start: string; end: string; room?: string };
  const today = live(async () => {
    const d0 = todayAlgiers();
    const slots: TodaySlot[] = expandOccurrences((await db.timetableSessions.toArray()).filter((s) => !s.deleted), d0, d0)
      .map((o) => ({ id: o.sessionId, classId: o.classId, groupId: o.groupId, start: fromMin(o.startMin), end: fromMin(o.endMin), room: o.room }));
    const d = todayISO();
    const recs: { classId: string; studentId: string }[] = [
      ...(await db.attendanceRecords.filter((r) => r.date === d && !r.deleted).toArray()),
      ...(await db.assessmentEvents.filter((e) => e.date === d && e.category === 'attendance' && !e.deleted).toArray())
    ];
    const studentGroup = new Map((await db.students.toArray()).map((s) => [s.id, s.groupId]));
    const done = (s: TodaySlot) => recs.some((r) => r.classId === s.classId && (!s.groupId || studentGroup.get(r.studentId) === s.groupId));
    return slots.map((s) => ({ slot: s, done: done(s) }));
  }, [] as { slot: TodaySlot; done: boolean }[]);
  let todayList = $derived($today.filter((x) => $classes.some((c) => c.id === x.slot.classId)));
  let classesToday = $derived(todayList.length);
  let attendanceDone = $derived(todayList.filter((x) => x.done).length);
  let grpName = $derived(new Map($groups.map((g) => [g.id, g.name])));
  let clsById = $derived(new Map($classes.map((c) => [c.id, c])));
  let pct = $derived(classesToday ? Math.round((attendanceDone / classesToday) * 100) : 0);
  let q = $state('');
  // Search covers High School data only (never the Private section).
  let nq = $derived(normName(q));
  let foundClasses = $derived(nq ? $classes.filter((c) => normName(c.name + ' ' + c.stream).includes(nq)) : []);
  let foundStudents = $derived(nq ? $students.filter((s) => normName(s.name).includes(nq)).slice(0, 30) : []);
  let className = $derived(new Map($classes.map((c) => [c.id, c.name])));

  // Each tile type keeps the same colour everywhere in the app.
  const tiles: { key: Key; sub: Key; icon: IconName; tone: string; to: string }[] = [
    { key: 'cat.attendance', sub: 'tile.attendance', icon: 'attendance', tone: 'blue', to: 'assess?cat=attendance' },
    { key: 'cat.participation', sub: 'tile.participation', icon: 'participation', tone: 'mint', to: 'assess?cat=participation' },
    { key: 'cat.behavior', sub: 'tile.behavior', icon: 'behavior', tone: 'lilac', to: 'assess?cat=behavior' },
    { key: 'cat.copybook', sub: 'tile.copybook', icon: 'copybook', tone: 'yellow', to: 'assess?cat=copybook' },
    { key: 'cat.assignments', sub: 'tile.assignments', icon: 'assignments', tone: 'orange', to: 'assess?cat=assignments' },
    { key: 'cat.tests', sub: 'tile.tests', icon: 'tests', tone: 'pink', to: 'grades?type=test' },
    { key: 'cat.exams', sub: 'tile.exams', icon: 'exams', tone: 'pink', to: 'grades?type=exam' },
    { key: 'cat.seating', sub: 'tile.seating', icon: 'seating', tone: 'teal', to: 'seating' }
  ];
</script>

<header class="hdr">
  <div class="inner">
    <div class="top">
      <div>
        <h1 dir="auto">{$settings.teacherName ? $t('home.hello', { name: $settings.teacherName }) : $t('home.helloNoName')} 👋</h1>
        <p>{$t('home.subtitle')}</p>
        <div class="semrow"><SemesterChip light /></div>
      </div>
      <div class="acts">
        <SyncChip />
        <button class="bell" aria-label={$t('home.notifications') + ($pending.length ? ' (' + $pending.length + ')' : '')} onclick={() => go('calendar')}><Icon name="bell" />{#if $pending.length}<span class="bcount num">{$pending.length}</span>{/if}</button>
      </div>
    </div>
    <label class="search">
      <Icon name="search" size={22} />
      <span class="sr-only">{$t('home.search')}</span>
      <input type="search" dir="auto" placeholder={$t('home.search')} bind:value={q} />
    </label>
  </div>
</header>

<div class="page">
  {#if nq}
  <div class="section-head"><h2>{$t('search.results')}</h2></div>
  <div class="card results flip-list">
    {#each foundClasses as c (c.id)}
      <button class="rrow" onclick={() => go('class/' + c.id)}>
        <span class="lb" style="--tile:var(--{levelTone(c.level)}); --ink:var(--{levelTone(c.level)}-ink)"><Icon name="classes" size={20} /></span>
        <span class="rn"><bdi>{c.name}</bdi></span><span class="rs flip-text">{levelName(c.level, $t)}</span>
      </button>
    {/each}
    {#each foundStudents as s (s.id)}
      <button class="rrow" onclick={() => go('student/' + s.id)}>
        <StudentChip name={s.name} photo={s.photo} size={40} /><span class="rs flip-text"><bdi>{className.get(s.classId) ?? ''}</bdi></span>
      </button>
    {/each}
    {#if !foundClasses.length && !foundStudents.length}<p class="empty">{$t('search.none')}</p>{/if}
  </div>
  {:else}
  <BackupNudge />
  <section class="hero" aria-label={$t('home.today')}>
    <div class="hero-top">
      <span class="muted">{$t('home.today')} · {$fmt.date(new Date(), { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      <button class="go" aria-label={$t('nav.calendar')} onclick={() => go('calendar')}><Icon name="chevron" size={18} /></button>
    </div>
    <div class="big num">{classesToday === 1 ? $t('home.classesTodayOne') : $t('home.classesToday', { n: classesToday })}</div>
    <div class="muted small">{$t('home.attendanceTaken', { done: attendanceDone, total: classesToday })}</div>
    <div class="progress hero-bar"><span style="inline-size:{pct}%"></span></div>
  </section>

  <div class="section-head"><h2>{$t('home.todaysClasses')}</h2></div>
  {#if todayList.length}
    <div class="card clist">
      {#each todayList as x (x.slot.id)}
        {@const c = clsById.get(x.slot.classId)!}
        <div class="trow" style="--tile:var(--{levelTone(c.level)}); --ink:var(--{levelTone(c.level)}-ink)">
          <span class="tm num" dir="ltr">{x.slot.start}<small>{x.slot.end}</small></span>
          <button class="tt" onclick={() => go('class/' + c.id)}>
            <span class="cn"><bdi>{c.name}</bdi></span>
            <span class="cs">{x.slot.groupId && grpName.get(x.slot.groupId) ? grpName.get(x.slot.groupId) : levelName(c.level, $t)}{x.slot.room ? ' · ' + $t('tt.roomN', { r: x.slot.room }) : ''}</span>
          </button>
          <button class="attb" class:done={x.done} onclick={() => go(`assess/${c.id}?cat=attendance${x.slot.groupId ? '&group=' + x.slot.groupId : ''}`)}>
            <Icon name={x.done ? 'check' : 'attendance'} size={18} />{x.done ? $t('home.attDone') : $t('home.takeAtt')}
          </button>
        </div>
      {/each}
    </div>
  {:else}
    <div class="card empty-card">
      <span class="eicon"><Icon name="timetable" /></span>
      <p class="empty">{$t('home.noClassesToday')}</p>
      <button class="btn ghost" onclick={() => go('timetable')}>{$t('home.setUpTimetable')}</button>
    </div>
  {/if}

  <div class="section-head">
    <h2>{$t('home.myClasses')}</h2>
    <button class="link-btn" onclick={() => openSheet({ kind: 'class' })}>+ {$t('class.add')}</button>
  </div>
  {#if $classes.length}
    <div class="card clist flip-list">
      {#each $classes as c (c.id)}
        <button class="crow" onclick={() => go('class/' + c.id)}>
          <span class="lb" style="--tile:var(--{levelTone(c.level)}); --ink:var(--{levelTone(c.level)}-ink)"><Icon name="classes" size={20} /></span>
          <span class="ct"><span class="cn"><bdi>{c.name}</bdi></span>
            <span class="cs flip-text">{levelName(c.level, $t)}{c.stream ? ' · ' : ''}<bdi>{c.stream}</bdi></span></span>
          <span class="cc num flip-text">{$t('class.nStudents', { n: $studentCounts.get(c.id) ?? 0 })}</span>
          <span class="chev2"><Icon name="chevron" size={18} /></span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="card empty-card">
      <span class="eicon"><Icon name="classes" /></span>
      <p class="empty">{$t('home.noClasses')}</p>
      <button class="btn" onclick={() => openSheet({ kind: 'class' })}>{$t('class.add')}</button>
    </div>
  {/if}

  <div class="section-head"><h2>{$t('home.quickAccess')}</h2></div>
  <div class="tiles">
    {#each tiles as tl (tl.key)}
      <button class="tile" style="--tile:var(--{tl.tone}); --ink:var(--{tl.tone}-ink)" onclick={() => go(tl.to)}>
        <span class="badge"><Icon name={tl.icon} size={22} /></span>
        <span class="tt">{$t(tl.key)}</span>
        <span class="ts">{$t(tl.sub)}</span>
        <span class="chev"><Icon name="chevron" size={18} /></span>
      </button>
    {/each}
  </div>

  <div class="section-head">
    <h2>{$t('home.upcoming')}</h2>
    <a href="#/calendar">{$t('home.viewCalendar')}</a>
  </div>
  {#if next3.length}
    <div class="card up">
      {#each next3 as i (i.id)}
        <button class="ev" style="--tile:var(--{CAL_TONE[i.type]}); --ink:var(--{CAL_TONE[i.type]}-ink)" onclick={() => openSheet({ kind: 'calendar', id: i.id })}>
          <span class="dchip num"><strong>{dd(i.date).getDate()}</strong><small>{$fmt.date(dd(i.date), { month: 'short' })}</small></span>
          <span class="et"><bdi>{i.title}</bdi><small>{$t(`cal.t.${i.type}` as K2)} · {$fmt.date(dd(i.date), { weekday: 'long' })}{#if i.time}{' · '}<span dir="ltr">{i.time}</span>{/if}</small></span>
        </button>
      {/each}
    </div>
  {:else}
    <div class="card"><p class="empty">{$t('home.noUpcoming')}</p></div>
  {/if}

  <p class="tagline">{$t('home.tagline')} ♡</p>
  {/if}
</div>

<style>
  .hdr {
    background: var(--header-grad); color: #fff;
    border-end-start-radius: 34px; border-end-end-radius: 34px;
    padding: calc(22px + env(safe-area-inset-top)) 18px 0; margin-bottom: 40px;
  }
  .inner { max-width: var(--content-max); margin-inline: auto; }
  .top { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
  .hdr h1 { font-size: 1.65rem; }
  .hdr p { opacity: .88; margin-top: 4px; }
  .acts { display: flex; align-items: center; gap: 8px; }
  .bell { position: relative; }
  .bcount { position: absolute; top: -2px; inset-inline-end: -2px; min-width: 20px; height: 20px; border-radius: 10px; background: var(--bold-pink); color: #fff; font-size: .72rem; font-weight: 800; display: grid; place-items: center; padding: 0 5px; }
  .up { padding: 6px 10px; }
  .ev { width: 100%; border: 0; background: none; display: flex; align-items: center; gap: 12px; padding: 8px 2px; text-align: start; color: var(--text); border-bottom: 1px solid var(--line); }
  .ev:last-child { border-bottom: 0; }
  .dchip { width: 48px; flex: none; border-radius: 14px; background: var(--tile); display: flex; flex-direction: column; align-items: center; padding: 6px 0; line-height: 1.1; }
  .dchip strong { font-size: 1.15rem; color: var(--ink); }
  .dchip small { font-size: .7rem; color: var(--text-2); font-weight: 650; }
  .et { flex: 1; min-width: 0; display: flex; flex-direction: column; font-weight: 700; }
  .et small { font-weight: 500; color: var(--text-2); font-size: .8rem; }
  .bell { width: var(--tap); height: var(--tap); border-radius: 50%; border: 0; background: rgba(255,255,255,.18); color: #fff; display: grid; place-items: center; }
  .search {
    display: flex; align-items: center; gap: 10px; background: var(--surface); color: var(--accent);
    border-radius: 20px; padding: 0 16px; min-height: 56px; box-shadow: var(--shadow-2);
    transform: translateY(28px); margin-top: -6px;
  }
  .search input { flex: 1; border: 0; outline: none; background: none; min-height: 54px; color: var(--text); }
  .search input::placeholder { color: var(--text-3); }

  .hero {
    background: var(--hero); color: var(--on-hero); border-radius: var(--r-lg); padding: 18px 20px 20px;
    box-shadow: var(--shadow-2); display: flex; flex-direction: column; gap: 6px;
  }
  .hero-top { display: flex; justify-content: space-between; align-items: center; }
  .muted { color: rgba(255,255,255,.72); font-size: .9rem; }
  .small { font-size: .86rem; }
  .big { font-size: 2rem; font-weight: 800; letter-spacing: -0.02em; }
  .go { width: 36px; height: 36px; border-radius: 50%; border: 0; background: rgba(255,255,255,.12); color: #fff; display: grid; place-items: center; }
  .hero-bar { color: var(--accent); margin-top: 10px; height: 7px; background: rgba(255,255,255,.14); }
  :global([data-theme='dark']) .hero { border: 1px solid var(--line); }

  .empty-card { display: flex; flex-direction: column; align-items: center; gap: 4px; }
  .eicon { width: 46px; height: 46px; border-radius: 50%; background: var(--accent-soft); color: var(--accent); display: grid; place-items: center; }

  .trow { display: flex; align-items: center; gap: 12px; padding: 10px 4px; border-bottom: 1px solid var(--line); }
  .trow:last-child { border-bottom: 0; }
  .tm { display: flex; flex-direction: column; font-weight: 800; color: var(--ink); background: var(--tile); border-radius: 12px; padding: 6px 8px; min-width: 56px; text-align: center; font-size: .9rem; }
  .tm small { font-weight: 600; color: var(--text-2); font-size: .72rem; }
  .tt { flex: 1; min-width: 0; border: 0; background: none; text-align: start; display: flex; flex-direction: column; padding: 0; color: var(--text); min-height: 48px; justify-content: center; }
  .attb { display: inline-flex; align-items: center; gap: 6px; border: 0; border-radius: 999px; padding: 0 14px; min-height: 44px; font-weight: 700; font-size: .85rem; background: var(--accent); color: var(--on-accent); white-space: nowrap; }
  .attb.done { background: var(--accent-soft); color: var(--accent-strong); }
  .tiles { display: grid; grid-template-columns: repeat(auto-fill, minmax(152px, 1fr)); gap: 12px; }
  .tile {
    position: relative; border: 0; text-align: start; border-radius: var(--r-md); background: var(--tile); color: var(--text);
    padding: 16px 14px 14px; min-height: 132px; display: flex; flex-direction: column; align-items: flex-start; gap: 3px;
    box-shadow: 0 1px 0 rgba(0,0,0,.02); transition: transform var(--dur) var(--ease), box-shadow var(--dur);
  }
  .tile:hover { box-shadow: var(--shadow-1); }
  .tile:active { transform: scale(.97); }
  .badge { width: 44px; height: 44px; border-radius: 50%; background: var(--ink); color: var(--on-strong); display: grid; place-items: center; margin-bottom: 10px; }
  .tt { font-weight: 700; }
  .ts { font-size: .82rem; color: var(--text-2); padding-inline-end: 18px; }
  .chev { position: absolute; inset-inline-end: 10px; bottom: 14px; color: var(--text-3); }

  .semrow { margin-top: 10px; }
  .clist, .results { padding: 4px 8px; }
  .crow, .rrow { width: 100%; min-height: 64px; border: 0; background: none; display: flex; align-items: center; gap: 12px; text-align: start; padding: 8px 4px; border-bottom: 1px solid var(--line); }
  .crow:last-child, .rrow:last-child { border: 0; }
  .lb { width: 42px; height: 42px; border-radius: 12px; background: var(--tile); color: var(--ink); display: grid; place-items: center; flex: none; }
  .ct { flex: 1; min-width: 0; display: flex; flex-direction: column; }
  .cn { font-weight: 700; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
  .rrow { --chip-name-weight: 700; --chip-gap: 12px; }
  .rs { flex: none; max-width: 40%; text-align: var(--list-end); }
  .cs, .rs { font-size: .82rem; color: var(--text-2); }
  .cc { font-size: .82rem; font-weight: 700; color: var(--accent-strong); background: var(--accent-soft); padding: 4px 10px; border-radius: 999px; white-space: nowrap; }
  .chev2 { color: var(--text-3); }
  .tagline { text-align: center; margin-top: 30px; color: var(--text-3); font-style: italic; font-size: 1.05rem; transform: rotate(-2deg); }

  @media (min-width: 900px) {
    .hdr { border-radius: 0 0 34px 34px; padding-top: 30px; }
  }
</style>
