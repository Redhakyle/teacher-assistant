<script lang="ts">
  import { route } from './lib/stores/router';
  import { settings, applyDocumentPrefs } from './lib/stores/settings';
  import Nav from './lib/ui/Nav.svelte';
  import QuickActions from './lib/ui/QuickActions.svelte';
  import Toasts from './lib/ui/Toasts.svelte';
  import UpdatePrompt from './lib/ui/UpdatePrompt.svelte';
  import Home from './routes/Home.svelte';
  import Dashboard from './routes/Dashboard.svelte';
  import Analytics from './routes/Analytics.svelte';
  import Calendar from './routes/Calendar.svelte';
  import Private from './routes/Private.svelte';
  import More from './routes/More.svelte';
  import Settings from './routes/Settings.svelte';
  import Assess from './routes/Assess.svelte';
  import AssessPick from './routes/AssessPick.svelte';
  import Scoring from './routes/Scoring.svelte';
  import Export from './routes/Export.svelte';
  import Backup from './routes/Backup.svelte';
  import Grades from './routes/Grades.svelte';
  import GradeItem from './routes/GradeItem.svelte';
  import Marks from './routes/Marks.svelte';
  import Results from './routes/Results.svelte';
  import ResultsImport from './routes/ResultsImport.svelte';
  import Timetable from './routes/Timetable.svelte';
  import ClassView from './routes/ClassView.svelte';
  import StudentView from './routes/StudentView.svelte';
  import Sheets from './lib/forms/Sheets.svelte';
  import Confirm from './lib/ui/Confirm.svelte';
  import DeleteDialog from './lib/ui/DeleteDialog.svelte';
  import Trash from './routes/Trash.svelte';
  import ReminderBanner from './lib/ui/ReminderBanner.svelte';
  import Timer from './routes/Timer.svelte';
  import MiniBar from './lib/timer/MiniBar.svelte';
  import { startSounds } from './lib/timer/sound';
  import { keepAwake } from './lib/timer/wakeLock';
  import Seating from './routes/Seating.svelte';
  import PrivateStudent from './routes/PrivateStudent.svelte';
  import { t } from './lib/i18n';
  import { get } from 'svelte/store';
  import { startReminderNotifier, registerBackgroundCheck, notifyStatus } from './lib/stores/reminders';

  // Reminders: system notifications for newly due items while the app is open; refresh the background check.
  $effect(() => startReminderNotifier((k) => get(t)(k)));
  $effect(() => { if ($settings.notifications.enabled && notifyStatus() === 'granted') registerBackgroundCheck(); });

  // Lesson Timer: the screen stays on and the sounds play while it runs, on every page of the app.
  $effect(() => keepAwake());
  $effect(() => startSounds());

  let quickOpen = $state(false);

  // Keep <html lang/dir/data-theme> in sync; also follow OS theme changes when theme = system.
  $effect(() => applyDocumentPrefs($settings));
  $effect(() => {
    const mq = matchMedia('(prefers-color-scheme: dark)');
    const h = () => applyDocumentPrefs($settings);
    mq.addEventListener('change', h);
    return () => mq.removeEventListener('change', h);
  });
</script>

<div class="shell" class:section-private={$route.path === 'private' || $route.path === 'vip'}>
  <Nav onplus={() => (quickOpen = true)} />
  <main>
    <MiniBar />
    <ReminderBanner />
    {#key $route.path + '/' + ($route.parts[1] ?? '')}
      <div class="view">
        {#if $route.path === 'classes'}<Home />
        {:else if $route.path === 'dashboard'}<Dashboard />
        {:else if $route.path === 'analytics'}<Analytics />
        {:else if $route.path === 'calendar'}<Calendar />
        {:else if $route.path === 'private'}<Private />
        {:else if $route.path === 'vip' && $route.parts[1]}<PrivateStudent id={$route.parts[1]} />
        {:else if $route.path === 'more'}<More />
        {:else if $route.path === 'settings'}<Settings />
        {:else if $route.path === 'scoring'}<Scoring />
        {:else if $route.path === 'assess' && $route.parts[1]}<Assess classId={$route.parts[1]} />
        {:else if $route.path === 'assess'}<AssessPick />
        {:else if $route.path === 'class' && $route.parts[1]}<ClassView id={$route.parts[1]} />
        {:else if $route.path === 'student' && $route.parts[1]}<StudentView id={$route.parts[1]} />
        {:else if $route.path === 'seating'}<Seating />
        {:else if $route.path === 'timer'}<Timer />
        {:else if $route.path === 'timetable'}<Timetable />
        {:else if $route.path === 'grades' && $route.parts[1]}<Grades classId={$route.parts[1]} />
        {:else if $route.path === 'grades'}<AssessPick />
        {:else if $route.path === 'grade' && $route.parts[1]}<GradeItem id={$route.parts[1]} />
        {:else if $route.path === 'marks' && $route.parts[1]}<Marks classId={$route.parts[1]} />
        {:else if $route.path === 'results' && $route.parts[1]}<Results classId={$route.parts[1]} />
        {:else if $route.path === 'results-paste'}<ResultsImport classId={$route.parts[1]} />
        {:else if $route.path === 'export'}<Export />
        {:else if $route.path === 'backup'}<Backup />
        {:else if $route.path === 'trash'}<Trash />
        {:else}<Home />{/if}
      </div>
    {/key}
  </main>
  <QuickActions bind:open={quickOpen} />
  <Sheets />
  <Confirm />
  <DeleteDialog />
  <Toasts />
  <UpdatePrompt />
</div>

<style>
  .shell { min-height: 100dvh; }
  .view { animation: in 220ms var(--ease); }
  @keyframes in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }
  @media (min-width: 900px) {
    main { margin-inline-start: var(--sidebar-w); }
    .shell { --nav-h: 0px; }
  }
</style>
