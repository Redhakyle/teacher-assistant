# LESSON_TIMER.md — Lesson Timer for Teacher Assistant

Read `CONTEXT.md` first (stack, conventions, working rules), then this file. Written 2026-12-30 from commit 22fd6b8.
Built and released the same day: section 6 shows what is done and what is still to check by hand.

## 1. Goal

A timer that divides my lesson into stages and stays visible while I teach, in class or online.

**Setup**
- Two modes: "One timer" (a single countdown) and "Lesson plan" (several stages).
- Each stage has a name, minutes, colour and icon.
- I can type any stages I want and start right away without saving.
- I can save a lesson as a reusable template (e.g. Reading lesson, Grammar lesson), then edit, duplicate, rename or delete it.
- Opening a template lets me change stages and minutes for today without changing the saved template, unless I choose to save.
- Add, remove and reorder stages; drag the borders between slices to change minutes; show a preview circle and the total time.

**Running screen**
- A circle divided into slices sized by minutes; time used up fades from the current slice.
- Large countdown, current stage, next stage, and the list of stages with finished ones crossed out.
- Buttons: pause/resume, skip to next, +1 minute, restart, big screen, float, edit.
- A sound at the end of each stage and a different one at the end of the lesson, with mute.
- Readable from the back of a classroom.
- Buttons must never cover the stage list.

**Laptop (Windows)**
- "Float" opens a small always-on-top window (Document Picture-in-Picture) with the circle, stage name and time, so it stays over my slides and other apps. Hide the button where unsupported.

**Phone (Android)**
- Keep the screen awake while the timer runs (Screen Wake Lock).
- No lock screen widget: a web app cannot do that.

**Rules**
- Works fully offline; free services only.
- Templates sync between laptop and phone with the app's existing Firebase setup.
- Time is calculated from real timestamps, so it stays accurate when minimised, and a running timer survives a page refresh.
- Match the app's existing look and both languages.
- Do not break or restructure existing features.

The screenshots of another timer ("Slices") only explain the features. Do not copy its design. Its fault to avoid: its button bar floats over the stage list.

## 2. What the app is today

| Area | Finding |
|---|---|
| Installable web app? | **Yes, a PWA.** Manifest (`display: standalone`, icons, 192/512/maskable), service worker, HTTPS on GitHub Pages. Installs on Windows (Chrome/Edge) and Android. |
| Framework | Svelte 5 (runes) + TypeScript, Vite 8. No UI library. |
| Navigation | Own hash router (`stores/router.ts`: `route`, `go`, `back`). Screens are an `{#if}` chain in `App.svelte`, inside a `{#key}` that destroys a screen when you leave it. Phone: floating pill bar at the bottom, already full (5 items and +). From 900 px: 248 px sidebar. Secondary screens open from `routes/More.svelte`. |
| Styling | Plain scoped CSS, tokens in `styles/tokens.css` (cream background, white cards, calm green, light and dark), shared classes in `styles/base.css`. Own line icons in `ui/Icon.svelte`, no emoji. Fonts Inter and Cairo are bundled. |
| Languages | `i18n/en.ts` and `i18n/ar.ts` need the same keys (tested). Arabic sets `<html dir="rtl">`; CSS uses logical properties. Western digits in both. |
| Data and sync | Dexie (IndexedDB), schema now **version 4**. All writes go through `db/repo.ts`, which also fills the `outbox`; `sync/engine.ts` pushes and pulls. Newest `updatedAt` wins. Firestore path `users/{uid}/{table}/{id}`. `firestore.rules` has a whitelist of table names. |
| Offline | `src/sw.ts` precaches the whole build. New code is included automatically; no service worker change needed. |
| Updates | `ui/UpdatePrompt.svelte` shows "A new version is ready"; its button reloads the page. |
| Deployment | A push to `main` runs tests and build, then publishes. **There is no staging site: pushing = live.** Rules are deployed separately. |
| Existing timer parts | None: no sound, wake lock, full screen or floating window anywhere in `src`. |
| Checks on 2026-12-30 | 268 tests passed, 1 skipped; type check 0 errors, 0 warnings. |

## 3. Design

### Where it lives
- New screen, route `timer`: a row in More, a "Lesson timer" tile in the + quick actions, `timer: 'more'` in Nav's `owner` map.
- While a timer runs, the other screens show a slim bar at the top (stage, time, tap to return). It sits in the page flow like `ReminderBanner`, so it covers nothing.

### Data
**Template** (synced, new table `lessonTemplates`):
`BaseRecord` + `name` (≤ 80), `stages: { id, name (≤ 60), minutes, color (#RRGGBB), icon (key) }[]`.
Whole minutes, 1–180 per stage, up to 12 stages. An unknown icon key shows a default icon.

**Running timer** (this device only, localStorage `ta.timer.v1`):
`{ v, mode, title, templateId?, stages[{…, ms}], index, stageElapsed, runningSince | null }`

- Position is always computed by one pure function from `Date.now()`; ticks only redraw. Refresh, minimise and sleep cannot make it drift.
- The running state lives in a store module, not in the screen, because leaving a screen destroys it.
- Starting copies the stages, so nothing done while running changes the template.
- Other small keys, also this device only: `ta.timer.draft` (unsaved setup), `ta.timer.mute`.

### Behaviour decided
- At the end of a stage the next one starts by itself.
- Skip ends the current stage now, so the lesson ends earlier. +1 minute lengthens the current stage, so it ends later. After the end, +1 minute reopens the last stage.
- Restart asks: this stage, or the whole lesson.
- Edit while running: finished stages are locked, and the current stage cannot be shorter than the time already used. The timer keeps running until the changes are applied.
- Dragging a border moves whole minutes between the two neighbouring stages; the total does not change. − / + buttons do the same job for touch and keyboard.
- If the app was closed past the end of several stages, it opens at the right place and does not play the missed sounds.
- Deleting a template is a soft delete with Undo in a toast, as for timetable slots.

### Screen
- Laptop: circle on one side; countdown, stage, next and list on the other. Phone: one column.
- The buttons have their own row in the layout (never `position: fixed` or `absolute` over content). The list scrolls inside its own area. Check at 1366×768 with browser bars, and on a 360 px wide phone.
- Big screen: a full-window view above the sidebar and bottom bar, plus browser full screen. It stays below sheets (z-index 60) so Edit and Restart still open.
- Colours: the 12 existing `PRESET_COLORS` with `textColorFor` for the text on them. The pastel tile colours are too pale for the back of a class. `ColorField` itself is not reused, because it warns about colours similar to *classes*; the timer gets a small swatch row.
- New line icons are added to `Icon.svelte` (play, pause, skip, restart, big screen, float, sound, mute, edit, duplicate, and stage icons).
- The countdown is always left to right, tabular digits. The circle runs clockwise in both languages, like a clock.
- Very thin slices hide their icon.

### Sound, screen, float
- Sounds are generated with Web Audio: no files, works offline. They are scheduled ahead on the audio clock, because browsers slow down page timers in the background. If two tabs are open, only one plays (Web Locks).
- Wake lock while running and visible; requested again when the app returns to the front. Used on the laptop too, so the projector does not go dark.
- Float: `documentPictureInPicture.requestWindow()`. Copy the styles, `lang`, `dir` and `data-theme` into the new window. Redraw using that window's own timer. The button shows only if the API exists.

### Files
New: `lib/domain/lessonTimer.ts` (pure time and slice maths), `lib/domain/lessonTemplates.ts`, `lib/stores/lessonTimer.ts`, `lib/timer/` (circle, sounds, wake lock, float, running view, setup view, mini bar), `routes/Timer.svelte`, and tests.

Small additions to existing files:
- `db/types.ts`: the template type. `db/db.ts`: a new `version(5)` (never edit versions 1–4) and `lessonTemplates` in `SHARED_TABLES`, which brings sync, backup and data wipe with it.
- `firestore.rules`: add `lessonTemplates` to `knownTable`.
- `App.svelte`, `Nav.svelte`, `More.svelte`, `QuickActions.svelte`, `Icon.svelte`, `en.ts`, `ar.ts`.
- `UpdatePrompt.svelte`: hold the prompt back while a timer runs.
- `tests/sync-merge.test.ts` expects exactly 19 synced tables: becomes 20. Add cases to `tests-emulator/`.

No new dependency.

## 4. What the app or the browser makes difficult

1. **Security rules must be deployed before the new version is pushed.** Otherwise Firebase refuses the templates, the app drops them from its send queue, and sync shows an error. Command: `npx firebase deploy --only firestore:rules --project teacher-assistant-953f6`.
2. **The floating window does not reopen by itself.** Browsers require a click to open it, and it closes if the app's tab or window is closed or refreshed. The timer itself continues. Holding back the update prompt avoids one cause.
3. **Float is for the laptop.** Chrome and Edge 116+, and recent desktop Firefox. Not Chrome on Android, so the button is hidden there.
4. **Online lessons: students may not see the float.** Sharing one window or one tab shows only that window. Sharing the entire screen should include it. To test with the meeting app actually used.
5. **Phone in the background.** If I lock the phone or switch app, Android may pause the page, so the end sound can be late or missing. The time is still correct on return. The wake lock avoids this while the timer is on screen; battery saver can refuse it.
6. **Sound after a refresh** may stay blocked until the first tap or click. The screen must show this ("Tap to turn sound on").
7. **The installed app is locked to portrait on Android.** For a wide view, Big screen asks for landscape on the phone. The manifest stays unchanged, because changing it would affect every screen.
8. **Existing layers can cover the timer:** the phone's bottom bar, toasts, the reminder banner. Big screen must sit above the bar and hide the banner.
9. **The running timer is not shared between devices.** Only templates sync. A timer started on the laptop does not appear on the phone.
10. **Editing one template on both devices while offline:** the newest save wins as a whole, as elsewhere in the app.

## 5. Build plan

Each phase ends with type check, tests, build and a short manual test, then stops for approval. Commit locally; do not push before Phase 5.

- **Phase 1 — Logic and data (nothing visible).** Time maths, slice maths, template save/edit/duplicate/rename/delete, Dexie version 5, rules file, tests (skip, +1, pause, refresh, long sleep, several stages missed).
- **Phase 2 — Setup screen.** Both modes, stage editor, reorder, preview circle with draggable borders, total, templates, "today only" changes, menu entries, both languages.
- **Phase 3 — Running screen.** Circle, countdown, list, all buttons except Float, sounds and mute, wake lock, big screen, survives refresh, editing while running.
- **Phase 4 — Float and mini bar.** Floating window, slim bar on the other screens, update prompt held back.
- **Phase 5 — Full check and release.** Arabic, dark mode, phone sizes, 1366×768, offline, old backup restore, emulator sync test, existing features. Then, with approval: deploy rules, push, test on the real laptop (over PowerPoint, and in a meeting) and the real phone. Update `CONTEXT.md`.

## 6. Progress

- [x] Study and plan (2026-12-30)
- [x] Phase 1 — Logic and data (2026-12-30), except pause, skip and +1 minute, which move to Phase 3
- [x] Phase 2 — Setup screen (2026-12-30)
- [x] Phase 3 — Running screen (2026-12-30)
- [x] Phase 4 — Float and mini bar (2026-12-30)
- [x] Phase 5 — Full check and release (2026-12-30). **Left:** the checks by hand on the real laptop, projector and phone (lists below)

Released 2026-12-30: rules deployed first, then pushed to `main`.

### Phases 1 and 2 — what was done
- **Page:** route `timer` (`routes/Timer.svelte`), opened from More and from the + quick actions, as planned (the phone bar is full).
- **Setup:** "One timer" and "Lesson plan"; stages with name, minutes (1–180), 12 colours, 16 icons; add, remove, move up/down; circle with total and draggable borders (mouse, touch, arrow keys). Each mode keeps its own stages. The setup survives leaving the page and closing the app.
- **Start without saving:** works in both modes.
- **Templates:** save as, open, edit, duplicate, rename, delete with Undo. Changes to an opened template are "for today only" until "Save changes to template". Opening or clearing over unsaved stages offers Undo.
- **New files:** `lib/domain/lessonTimer.ts` (pure logic), `lib/domain/lessonTemplates.ts`, `lib/stores/lessonTimer.ts` (`draft`, `run`), `lib/timer/` (`StageCircle`, `StageEditor`, `StageRow`, `LookSheet`, `NameSheet`, `TemplatesSheet`, `RunView`, `icons.ts`, `text.ts`), `routes/Timer.svelte`, `tests/lessonTimer.test.ts`.
- **Edited:** `db/types.ts`, `db/db.ts` (version 5), `stores/data.ts`, `firestore.rules`, `App`, `Nav`, `More`, `QuickActions`, `Icon`, `en.ts`, `ar.ts`, `tests/sync-merge.test.ts` (20 tables), both files in `tests-emulator/`.

### Decisions
- `RunView.svelte` was a placeholder in Phase 2; Phase 3 replaced it.
- Saving a template that was deleted meanwhile on another device creates it again as a new one.
- Templates belong to "Lesson plan" only. "One timer" remembers its last setting instead.
- Icon keys in `lib/timer/icons.ts` are stored in templates: add keys, never rename them.

### Tests (2026-12-30)
- 288 unit tests passed, 1 skipped (20 new); type check 0 errors, 0 warnings; build OK.
- Emulator: 15 passed, including a template made offline on one device, then edited on the second and deleted on the first; another account cannot read it.
- By hand in the built app: 1366×680 and 360×740, English and Arabic, dark and light, 12 stages, server switched off (page loads, timer continues after a reload, template saved). The other main screens still open.

### Still to do or to check
- Not tried on a real phone: dragging the borders with a finger, and the keyboard over the forms.
- Not tried with the real Firebase account, only with the emulator: save a template on the laptop and see it on the phone.

### Float and wake lock (2026-12-30) — what was done
- **Float:** button on the running screen, only where `documentPictureInPicture` exists. Opens at 300×380, resizable: circle, time, stage, next stage, pause, skip. A wide window puts the text beside the circle.
- It belongs to the app, not to the timer screen, so it stays open on every page. It closes with Stop, "Close float", its own X, or when the app is closed or refreshed. The timer goes on in the last three cases.
- **Same second everywhere:** `now` / `tick` in `stores/lessonTimer.ts` is one clock for all views. The float ticks it from its own window, because the main window is slowed down behind other apps. New views must use `$now`, not their own clock.
- **Pause and skip** also added to the running screen (otherwise a timer paused in the float could not be resumed after closing it). A paused timer stays paused after a skip; skipping the last stage ends the lesson.
- **Wake lock:** started in `App.svelte`, so it works on every page. Held only while counting down and visible; released on pause, stop and end; asked again on return. "The screen stays on" is shown only while the lock is really held.
- **New files:** `lib/timer/float.ts`, `FloatView.svelte`, `wakeLock.ts`. **Edited:** `domain/lessonTimer.ts`, `stores/lessonTimer.ts`, `RunView`, `Icon`, `App`, `en.ts`, `ar.ts`, `tests/lessonTimer.test.ts`.

**Tests:** 290 unit tests passed, 1 skipped (2 new); type check 0 errors; build OK. 25 checks on the built app in real Chrome on Windows (temporary profile): both windows show the same second, pause/resume/skip from either side, other pages, app minimised, lock given back and taken again, dark and right-to-left, three window sizes, end of lesson, reopening, and both features missing (buttons and messages hidden, timer works). The emulator tests were not run again (no data change).

**Known limits**
- When the app is covered or minimised on the laptop, the browser drops the wake lock even if the float is open. The laptop may then go dark by its own power settings. The float window could hold its own lock; not done.
- Testing note: with the float open, Chrome marks the app "hidden" as soon as another window covers it. Automated tests need `--disable-features=CalculateNativeWinOcclusion`.

**To check by hand**
- [ ] Laptop: float stays above PowerPoint in slide show mode
- [ ] Laptop: float in the installed app, and in Edge if used
- [ ] Laptop: float visible to students when sharing the entire screen in the meeting app
- [ ] Phone (needs HTTPS, so only after release): no Float button; "The screen stays on" is shown; the screen stays lit longer than the phone's screen timeout, also on another page of the app
- [ ] Phone: after switching app and back, the time is right and the message returns; after Pause, the screen turns off normally
- [ ] Phone: with battery saver on

### Phase 3, running screen (2026-12-30) — what was done
- **Screen:** laptop = circle on one side; time, stage, next and stage list on the other; buttons in their own row below. Phone = one column, time inside the circle. The buttons never lie over the list. On the laptop and in big screen only the list scrolls, and it follows the current stage.
- **Circle:** the used part of the current slice fades (main screen and float).
- **+1 minute:** also after the end, where it reopens the last stage. Up to 180 minutes per stage.
- **Restart:** asks "This stage" or "Whole lesson". Keeps today's changed minutes. A paused timer stays paused; a finished one runs again.
- **Sounds:** a two-note bell at the end of a stage, a longer melody at the end of the lesson, on every page of the app. Skip makes no sound. Mute is remembered on this device. With two tabs, only the tab touched last plays.
- **Big screen:** fills the window, plus the browser's full screen; asks for landscape on phones. Esc, the back gesture or "Small screen" leaves it.
- **Edit while running:** finished stages are locked; the current one keeps its place and cannot be shorter than the time used (whole minutes, rounded up). Nothing changes until Apply; closing with changes asks first. If the timer reaches the next stage meanwhile, that one is protected too. Templates are never changed.
- Hidden where the device lacks it: Mute (no Web Audio), Float. Big screen still fills the window without full screen support.
- **New files:** `lib/timer/sound.ts`, `RunEditSheet.svelte`. **Edited:** `RunView` (rewritten), `StageCircle` (`used`), `StageRow` (`min`, `up`, `down`, `removable`), `LookSheet` (`z`), `FloatView`, `Icon`, `App`, `domain/lessonTimer.ts`, `stores/lessonTimer.ts`, `en.ts`, `ar.ts`, tests.

**Tests:** 295 unit tests passed, 1 skipped (5 new); type check 0 errors; build OK. In real Chrome on the built app: every button, 1 to 12 stages, 1366×650, 900×600, 1920×950, 360×740 and phone landscape, English and Arabic, real full screen, two tabs, sounds within 20 ms of the right time, mute, and missing sound / full screen. The float checks were run again. Emulator tests not run again (no data change).

**Known limits**
- After a refresh, browsers keep the sound off until the first tap or click. The screen shows "Tap to turn sound on".
- Border dragging is not in the edit window; minutes are changed with − / + or typed.

**To check by hand**
- [ ] Laptop and classroom speakers: are both sounds loud enough and easy to tell apart?
- [ ] Projector: is Big screen readable from the back?
- [ ] Phone (after release): sounds, Big screen turning to landscape, back gesture, typing in the edit window

### Phases 4 and 5, full check and release (2026-12-30) — what was done
**Added (the rest of Phase 4)**
- **Slim bar** (`lib/timer/MiniBar.svelte`, in `App.svelte`): stage and time on every other page, tap to return. In the page flow, so it covers nothing. After the end it says "Lesson finished" and has a close button.
- **Update message** (`UpdatePrompt.svelte`): held back while the timer counts down. Shown when it is paused, stopped or finished.

**Faults found and fixed**
- Escape in "Color and icon" also closed the edit window under it. Fixed in the shared `ui/Sheet.svelte`: Escape closes only the top window, on every page of the app.
- Laptop window about 900 px wide: the stage list was squeezed to almost nothing and the circle touched the buttons. The list now always has room for at least two stages.
- Phone on its side, normal view: the time was wider than the hole of the circle.
- Arabic: "+1" was shown as "1+".
- The restore preview did not count the templates.

**Checked on the built app in real Chrome**
- **Minimised, Chrome's normal slowing-down active:** both bells within 0.1 s of the right time; right stage and time on return; the float counts on; the screen lock is taken again.
- **Offline, server off:** page opens, template saved, timer continues after a reload.
- **Sync, two separate browser profiles, one account, local emulator:** a template reaches the other device; an edit made offline arrives later; a deletion too; today's stages and the running timer stay on their own device.
- **Layouts:** 7 sizes from 360×740 to 1920×950, English and Arabic, light and dark, 3 and 12 stages: nothing overlaps or is cut off.
- **Existing app:** updated from the previous version with the demo data: every record kept, and 22 existing pages show the same text as before. Backup and restore work.
- 295 unit tests passed, 1 skipped; emulator 15 passed; type check 0 errors.

**Not checked:** a real phone, a projector, real speakers, PowerPoint, a meeting app, the real Firebase account.
