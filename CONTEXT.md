# CONTEXT.md — Teacher Assistant

Compact working notes for feature phases. Read this first; open source files only where a phase needs them.

## Stack and commands
- Svelte 5 (runes: `$state`, `$derived`, `$props`, `$effect`) + TypeScript, Vite 8, `vite-plugin-pwa` (injectManifest, `src/sw.ts`, update = prompt).
- Local DB: Dexie 4 (IndexedDB). Cloud: Firebase 13 (Auth email/password + Firestore), lazy-loaded only after sign-in.
- Exports: own XLSX writer (`zip.ts`), `pdf-lib` + `@pdf-lib/fontkit` + Cairo TTF for Arabic PDFs, `bidi-js`.
- Hash router, `base: './'` (works on GitHub Pages, custom domain, APK wrapper).
- `npm run dev` (5173) · `npm run build` → `dist/` · `npm run preview` (4173) · `npm run check` (svelte-check = type check; there is NO eslint) · `npm test` (vitest, `tests/**`) · `npm run test:emulator` (Firestore rules + sync vs emulator, needs Java) · `npm run deploy:rules` (Firestore rules).
- Build CSS target: `build.cssTarget` in `vite.config.ts` = Chrome/Edge 89, Firefox 89, Safari 15, so logical properties stay native (the old default lowered them to left/right by `:lang(ar)`, ignoring `direction`). JS target stays es2020.
- Deploy: push to `main` → `.github/workflows/deploy.yml` runs `npm ci`, `npm test`, `npm run build` (Firebase keys from repo secrets), copies `index.html` to `404.html`, publishes to GitHub Pages (redhakyle.github.io/teacher-assistant).
- Preview servers for the in-app browser: `.claude/launch.json` (`dev`, `preview`).
- Baseline (2026-12-15, tag `pre-updates` on 3713933): check 0 errors / 0 warnings; tests 85 passed, 1 skipped (13 files + 1 skipped); build OK. After Phase 3: tests 96 passed, 1 skipped (15 files + 1 skipped). Current baseline (2026-12-16, after Phase 5): check 0 errors / 0 warnings (394 files); tests 163 passed, 1 skipped (19 files + 1 skipped); emulator 12 passed; build OK (PWA, 30 precache entries). After Phase 6 gap pass: tests 165 passed, 1 skipped; check 0/0; build OK.

## File map
- `index.html` — reads `ta.prefs` before first paint to set `lang`/`dir`/`data-theme`.
- `src/main.ts` — fonts, CSS, `initSettings()` + `ensureSchoolYear()`, mounts App, `initSync()`, `watchStudentOrder()` (debounced `ensureStudentOrder` whenever a student without `order` appears).
- `src/App.svelte` — shell, route switch (`$route.path`), global sheets/confirm/toasts, applies doc prefs.
- `src/sw.ts` — service worker (precache, reminder background check).
- `src/styles/tokens.css` — design tokens (light/dark, `.section-private` gold). `base.css` — reusable classes.
- `src/lib/db/` — `types.ts` (all entity types), `db.ts` (Dexie schema v1–v3, table lists), `repo.ts` (ALL writes: save/saveMany/patch/softDelete/restore/`putAll` (several tables, one transaction) + outbox), `ulid.ts`.
- `src/lib/domain/` — pure logic + write helpers: `scoring.ts` (CA "start at full" formula), `continuousAssessment.ts` (CA average-of-nets used by Marks/Grades CA), `assessment.ts` (taps, attendance), `grades.ts` (tests/exams/projects, `parseMark`), `results.ts` (CA base formula `caResult`, `saveImport` + undo, `setCaBase`/`clearCaBase`, `colStats`), `resultsImport.ts` (paste parser `parsePaste`, name matcher `matchName`/`matchRows`, preview `review`; pure), `semesters.ts`, `school.ts` (classes/groups/students), `seating.ts`, `private.ts`, `calendar.ts`, `reminders.ts`, `dashboard.ts`, `names.ts` (`parseNames` (old deduping parser, unused by the UI now), `normName`, `initials`), `trash.ts` (Recently deleted: `previewTrash`, `moveToTrash`, `restoreTrash`, `purgeTrash`, `purgeExpired`, `daysLeft`), `studentOrder.ts` (list order: `getListOrder`, `sortStudents`, `parseClassList`, `planMissingOrders`, `planReorder`, `planMove`; pure), `settings.ts` (`AppSettings`, defaults), `categories.ts` (tone/icon per category), `labels.ts`, `demo.ts`, `timetable.ts`.
- `src/lib/stores/` — `settings.ts` (settings store + `ta.prefs` mirror + `applyDocumentPrefs`), `data.ts` (`live()` Dexie→Svelte store; classes/groups/`listStudents` (pure list order)/`students` (display-sorted)/semesters/currentSemester), `sync.ts` (auth + engine wiring), `router.ts` (`route`, `go`, `back`), `sheets.ts` (which bottom sheet is open), `toast.ts`, `confirm.ts`, `deleteFlow.ts` (`askDelete`, `confirmTrash`, `undoToast`: the one delete confirmation flow), `private.ts` (PIN lock), `display.ts` (device-only display prefs `ta.display.v1`: showAvatars, flipLists, studentSort; sets `<html data-flip>`, `listDir`/`currentListDir`), `reminders.ts`, `online.ts`.
- `src/lib/sync/` — `engine.ts` (push outbox / pull listeners), `merge.ts` (pure LWW rules, `SYNC_TABLES`), `firebase.ts` (SDK boot).
- `src/lib/backup/backup.ts` — JSON backup create/parse/restore (merge|replace). `download.ts` — `downloadBackup()` (Backup screen + delete dialog).
- `src/lib/export/` — `report.ts` (neutral Report model, `download`), `xlsx.ts`, `pdf.ts`, `zip.ts`, `bidi.ts`, `run.ts`, `highSchool.ts` (class report), `marks.ts` (Marks table XLSX/CSV), `private.ts`, `fonts/`.
- `src/lib/i18n/` — `en.ts`, `ar.ts` (737 lines each, same keys), `index.ts` (`t`, `fmt`, `translate`).
- `src/lib/ui/` — `Avatar`, `StudentChip` (avatar + full name), `VirtualList`, `Sheet`, `Segmented`, `Icon`, `Nav`, `QuickActions`, `SemesterChip`, `SyncChip`, `AccountCard`, `PinPad`, `Toasts`, `Confirm`, `BackupNudge`, `ReminderBanner`, `UpdatePrompt`, `DeleteDialog` (global delete confirmation), `longpress.ts`, `markNav.ts` (keyboard nav action for mark entry).
- `src/lib/forms/` — bottom-sheet forms; `Sheets.svelte` switches on `$sheet.kind`.
- `src/routes/` — one file per screen (see sections below). `Results.svelte` (route `results/<classId>`) = class overview; `ResultsImport.svelte` (route `results-paste/<classId>?cat=test|exam|project|ca`) = paste results. Both linked from Grades (Tests & exams). `More.svelte` = menu to Settings/Scoring/Export/Backup/Recently deleted/Timetable/Seating. `Trash.svelte` (route `trash`) = Recently deleted.
- `tests/` unit tests (fake-indexeddb); `tests-emulator/` rules + sync tests.
- `firestore.rules` — per-user rules with a WHITELIST of table names and field limits.
- `README.md`, `SETUP.md` (Firebase setup), `APK.md`.

## Data model and storage
All records: `BaseRecord { id, createdAt, updatedAt, deleted?: 0|1, trashId? }` (soft delete; `trashId` = the Recently deleted item the row went with). Types in `src/lib/db/types.ts`.
IndexedDB `teacher-assistant`, Dexie **schema version 3** (v1 = original stores, v2 adds `caBases`, v3 adds `trash`; indexes in `db.ts`). Firestore path: `users/{uid}/{table}/{id}`, same fields + `_serverAt`.
- `schoolYears` {label} — id `year_<label>` (deterministic).
- `semesters` {yearId, index 1|2|3, name, start?, end?, isCurrent} — id `sem_<label>_<index>`. The "period" for CA = semester.
- `classes` {name, level 1|2|3, stream, weeklyHours}. `groups` {classId, name}.
- `students` {classId, groupId?, name, notes, photo? (data URL, ≤400 KB in rules), active, order?} — `order` = permanent class-list position (pasted/added order, 1..n per class); synced and backed up like any field.
- `assessmentEvents` {studentId, classId, semesterId, category, value (+1/-1), kind 'tap'|'attendance', date, reason?} — append-only taps; the plus/minus store.
- `attendanceRecords` {studentId, classId, semesterId, date, status present|absent|late|justified} — id `att_<studentId>_<date>`.
- `gradedItems` {classId, semesterId, type test|exam|project, title, date}. `gradeEntries` {itemId, studentId, mark?, absent?} — id `grade_<itemId>_<studentId>`. Optional `gradedItems.max` (missing = 20, read via `itemMax()`) and `source` 'manual'|'import'; marks are stored raw out of `max`. GradeItem, Marks and Results validate against `itemMax`.
- `caBases` {classId, semesterId, studentId, value, max, date, source 'import'|'manual', setAt} — id `cabase_<semesterId>_<studentId>`; the CA BASE (pasted/typed total). Soft-delete = back to automatic.
- `trash` {kind 'students'|'class'|'assessment', classId, label (class name ≤80; assessment = its title), names (first 3; assessment = [class name]), studentIds, itemId? (assessment only), counts, seats[{layoutId,index,studentId}] (emptied seats), deletedAt, ended? 'restored'|'purged'} — one row per delete; `deleted: 1` once restored/purged. In `HIGH_SCHOOL_TABLES` (synced, backed up), whitelisted in rules.
- `timetableSlots` {classId, groupId?, day, start, end, room?}. `seatingLayouts` {classId, groupId?, name, rows, cols, seats[{index, studentId}]}. `calendarItems` {type, title, date, time?, classId?, notifyBefore[], sourceItemId?}.
- Private (never mixed with High School): `privateStudents` {name, kind, hourlyRate, package?, notes, active, schedule?[{day,time,end?}]}, `privateSessions`, `privatePayments`.
- `settings` — one row id `app` (`AppSettings`: language, theme, teacherName, weights, maxPenalties, attendanceValues, rounding, thresholds, currency, weekDays, pinHash?, notifications, lastBackupAt?). Synced except `notifications` (device-only).
- `outbox` {seq, table, id, at} — local only, queue of changed records.
- Sync: every write via `repo.ts` adds to `outbox` in the same transaction → engine pushes newest copy in batches (400) → pull listeners per table on `_serverAt > cursor` (cursor in localStorage `ta.sync.cursor.<uid>.<table>`). Conflicts = last-write-wins on `updatedAt` (client and rules); taps never conflict (unique ids). `SYNC_TABLES = HIGH_SCHOOL_TABLES + PRIVATE_TABLES + 'settings'`.
- **Adding a synced table** needs: type in `types.ts`, a NEW Dexie `version(n)` with the store (never edit older versions), add to `HIGH_SCHOOL_TABLES` (→ sync, backup, demo/wipe), add name to `knownTable` in `firestore.rules` AND deploy rules (`npm run deploy:rules`), update `tests-emulator`. Rules also cap docs at 60 fields.
- **Student order** (Phase 4, `domain/studentOrder.ts` + `domain/school.ts`): order comes ONLY from `students.order` (never array/key/Firestore order). `addStudents` appends (max order of the class's LIVE students + 1…, so after "Delete all students" a new list starts at 1), also for the manual add; `updateStudent` moving to another class appends there; `reorderFromPaste` = matched in pasted order, then the class students missing from the paste, then unmatched names added as new (undo restores); `moveStudent` swaps neighbours (ClassView "Reorder" mode, list sort only). `ensureStudentOrder` numbers students without `order` once: a class with none numbered → by name (`Intl.Collator(['ar','en'])`, what the app showed before), otherwise stragglers appended by createdAt; never touches numbered students. Display: `listStudents` store = `getListOrder`; `students` store = `sortStudents(list, $display.studentSort, language)` (list | az | za, accent-insensitive, numeric, ties keep list order). Every roster reads `students`, so row numbers + markNav Up/Down follow the displayed order; High School export (`loadClassData(…, sort, lang)`) and Marks export follow it too. `ResultsImport` uses `listStudents`. Results overview "Sort by name" = display order / reversed. Seating keeps its own positions (tray follows the sort). `privStudents` still sorted by name.
- **Deletion / Recently deleted** (Phase 5, `domain/trash.ts`): every High School student/class delete goes to the trash, never erased. `moveToTrash` soft-deletes, in ONE Dexie transaction (`putAll`, outbox included), the target's live rows and tags them `trashId`; writes one `trash` row. Student cascade (by `studentId` indexes): student, assessmentEvents, attendanceRecords, gradeEntries, caBases; seat removed from every live seatingLayout (layout stays, seat recorded in the item); sub-group = `groupId` kept on the row. Class cascade adds (by classId indexes): class, groups, events/attendance/caBases of the class, gradedItems + their gradeEntries, timetableSlots, seatingLayouts, calendarItems (classId or sourceItemId). Assessment (Phase 6, Results overview column → Delete): the gradedItem, its gradeEntries, its calendar item (sourceItemId); restore brings a deleted class back first. Sub-groups own no assessments (gradedItems have no groupId), so "delete a group" = the class delete. Grades tab `GradeItemSheet` delete still uses `deleteItem` + toast undo (unchanged). `restoreTrash` undoes exactly the rows with that `trashId` (one transaction), puts seats back if still free, keeps each `order` unless a live student has it (then renumbers the item's students at the end), recreates a deleted class first, drops `groupId` only if the group is gone. Purge (`purgeTrash` / `purgeExpired`, 30 days, run 8 s after start and on the Trash screen) = item `deleted:1, ended:'purged'` + students' name/notes/photo erased; rows stay soft-deleted (rules forbid hard deletes). Cloud: the outbox pushes in batches of 400 (each batch atomic); a bigger delete finishes from the durable outbox after a reconnect. UI: `stores/deleteFlow.ts` + `ui/DeleteDialog.svelte` (counts, "Download backup first" with the Private PIN gate, Cancel focused, class = type its name); ClassView "Select" mode (checkbox rows, Select all/Clear/Delete selected/Cancel, Shift+click range over the displayed list); ClassSheet danger zone ("Delete all students (keep class)", "Delete class and everything in it", link to Recently deleted); StudentSheet delete; ImportSheet "Replace existing students" (`replaceStudents`, one transaction, undo). `deleteStudent`/`deleteClass` in `school.ts` are thin wrappers over the trash. Not changed: sub-group delete (`deleteGroup`, students stay in the class), Private deletes, other soft deletes (taps, items, slots, layouts) with toast undo. `students.active = false` hides a student from rosters but keeps them in ClassView.
- localStorage keys (device-only): `ta.display.v1` (display prefs), `ta.prefs` (lang/theme/name mirror), `ta.sync.uid`, `ta.sync.last`, `ta.sync.cursor.*`, `ta.dismissed`, `ta.backup.snooze`, `ta.seating.class`, `ta.seating.layout.<classId>`, `ta.seating.fit`, `ta.seating.flip`. Notified reminders live in Cache Storage.

## Student display
- `src/lib/ui/StudentChip.svelte` (`name`, `photo?`, `size`, `stack?`, snippets `after` = inline after the name, `children` = lines under it) renders `Avatar` + FULL name and honors `$display.showAvatars`. Names wrap (`overflow-wrap: break-word`), never "…". Styled from the parent with CSS vars `--chip-name-size`, `--chip-name-weight`, `--chip-gap`.
- `Avatar.svelte` (`name`, `photo?`, `size`) → photo `<img>` or initials circle (tone hashed from name, `initials()` in `names.ts`).
- Uses StudentChip (toggle applies): ClassView list, Assess list (attendance + all categories), GradeItem list + fast mode, Home search results, Dashboard flagged, Private list, GroupsSheet "Assign students" list (size 32), Seating seats (`stack`), tray chips, drag ghost.
- VirtualList row heights switch with the toggle: ClassView 68/56, Assess 80/74, GradeItem 68/60 (avatars on/off).
- Seating: seats show avatar above the full name; "Whole room" + avatars on = circle only (as before); "Whole room" + avatars off = full name, or plain initials when a seat is narrower than 52px (container query).
- Always show the avatar (single-student views, not lists): StudentView hero, PrivateStudent hero, SeatSheet, StudentSheet photo editor.
- No avatar, name only (wraps, no ellipsis): Marks table `.nm`, Grades CA tab `.carow .nm`, Dashboard table, `ImportSheet` preview, exports.

## Mark entry screens
- Keyboard: shared Svelte action `lib/ui/markNav.ts` (`use:markNav={{ rows, rowHeight?, valid }}` on the inputs' container). Inputs carry `data-nav-row`, `data-nav-col` (grid only), `data-saved` (value for Escape); the row element gets class `nav-row` + `data-nav-rowbox`. Down/Enter next, Up/Shift+Enter previous (skips rows without a field, e.g. absent), Left/Right by visual direction (`getComputedStyle(container).direction`, so RTL + flip work) only at the caret edge or when all text is selected, Escape reverts, no wrap; invalid value blocks moving. Saving stays in each screen's blur/change handler. Select-all on focus except touch taps. Row highlight = `.nav-row:focus-within` in base.css, pointer:fine only. On touch-only devices Enter on the last field still blurs (closes the keyboard) as before. Pure helpers `navKey`/`colStep`/`atEdge` tested in `tests/markNav.test.ts`.
- `routes/GradeItem.svelte` list mode — `<input class="mark num" inputmode="decimal" enterkeyhint="next" data-mark-idx={i}>`, commits on change/blur, markNav on `.listcard` with `rowHeight` (VirtualList: off-screen rows are scrolled into existence). Absent toggle button per row.
- `routes/GradeItem.svelte` fast mode — on-screen keypad + global `keydown` (digits, `.`/`,`, Backspace, Enter/Down = save & next, Up/Shift+Enter = save & previous, Escape = back to saved, via `navKey`); one student at a time; keypad caps at 20.
- `routes/Marks.svelte` — `<table>`, `<input class="cell num" inputmode="decimal" data-cell="{col}-{row}">`, commit on change/blur, markNav on `.scroll` (grid).
- Parsing: `parseMark()` in `domain/grades.ts` (accepts `,` or `.`, max 2 decimals, 0–20; '' = no mark). Not text inputs of type number (avoid locale issues).
- Settings numbers (`routes/Scoring.svelte`): `type="number"` inputs for weights/max penalties/step/attendance values.

## List and table layouts
- VirtualList (absolute-positioned rows, `transform: translateY`, fixed `rowHeight`, `inset-inline: 0`): ClassView (68), Assess (80), GradeItem list (68). Row content inside is flex.
- Flex rows: Home `.rrow`/`.trow`/`.crow`, Dashboard `.frow`/`.grow`, Grades `.item` and CA `.carow` (idx | name flex:1 | value), Private `.list` rows, PrivateStudent `.row`, StudentView `.mrow`/`.hrow`, SeatSheet `.row`.
- Tables: Results overview + paste preview (`<table>`, markNav grid / column), Marks (`<table>`, sticky `.namecol` with `inset-inline-start: 0`, horizontal scroll), Dashboard table view (`<table>`).
- Grid: Seating `.pair` (2 seats), GradeItem keypad, hero stats.
- Seating already has its own flip ("Teacher's view", `ta.seating.flip`) using `row-reverse`/`column-reverse`; independent of any future global flip.
- Direction: layouts use logical properties (`inset-inline`, `margin-inline`, `text-align: start`), so RTL mirrors automatically.
- **Flip list layout** (device-only `display.flipLists`, default off): `stores/display.ts` sets `<html data-flip="true|false">`; never touches `lang`/`dir`. Shared helpers in `styles/base.css`:
  - CSS vars `--doc-dir` (language direction), `--list-dir` (= `--doc-dir`, reversed when flipped), `--list-start` / `--list-end` (physical `left|right` of a row's start/end).
  - `.flip-list` on a list/table CONTAINER sets `direction: var(--list-dir)` → flex rows, logical margins/padding/borders, `text-align: start`, sticky `inset-inline-start`, table column order and horizontal scroll origin all mirror. Never put it on the page, header, nav, sheets' forms or the seating chart.
  - `.flip-text` inside it: text keeping the language's reading order (labels, sentences, dates), aligned to `--list-start`.
  - `.ltr-num`: pure numbers (`direction: ltr; unicode-bidi: isolate`) so "12.5", "-3" never reorder. Do not put it on number+word text ("30 students": use `.flip-text`).
  - Physical alignment inside a list: use `text-align: var(--list-start|--list-end)`, not `:global([dir='rtl'])` selectors (they follow the language, not the flip).
  - Applied to: VirtualList root (ClassView, Assess incl. attendance, GradeItem list), Marks `.scroll` table, Grades `.items` + CA `.calist`, Dashboard `.flags`, `.glist`, table `.tablecard`, Home `.results` + classes `.clist`, Private `.list`, PrivateStudent `.list`, StudentView marks + history cards, GroupsSheet `.grow` rows + `.assign`, ImportSheet `.preview`. StudentChip aligns `.nm` to `--list-start` inside any `.flip-list`.
  - Not flipped (by design): header/nav/tabs, seating chart + SeatSheet, GradeItem fast mode/keypad, hero stats, charts, Home timetable `.trow`.
  - Results overview `.results-grid` and paste preview `.scroll` use `.flip-list`; overview scrolls both ways inside the card (sticky header + sticky name column).
  - Visual direction for keyboard: markNav reads the container's computed direction; `currentListDir()` from `stores/display.ts` returns 'ltr'|'rtl' (pure rule `listDir(docDir, flip)`); or `getComputedStyle(listEl).direction`. In 'rtl' the Right arrow points toward the row START (name side), Left toward the END.

## i18n and RTL
- Language in `settings.language` ('en'|'ar'), changed in Settings via `updateSettings({ language })`, synced. Mirror in `ta.prefs`.
- `applyDocumentPrefs()` (stores/settings.ts, run by App `$effect` and pre-paint in index.html) sets `<html lang dir data-theme>`. CSS: `:root[lang='ar']` font, `[dir='rtl']` flips back/chevron icons; logical CSS properties everywhere.
- Strings: `src/lib/i18n/en.ts` (source of `Key` type) and `ar.ts`; same keys required (test `tests/i18n.test.ts` checks keys, non-empty, same `{placeholders}`).
- Add a string: add `'area.key': 'English {n}'` to `en.ts` and the same key with Arabic text to `ar.ts`; use `$t('area.key', { n })` in components, `translate(lang, key)` in plain TS. String vars are wrapped in Unicode isolates. Names in markup are wrapped in `<bdi>` or `dir="auto"`. Numbers use Western digits; `fmt` store for dates/money.

## Settings
- `AppSettings` in `domain/settings.ts`, defaults `DEFAULT_SETTINGS`; store `settings` + `updateSettings(partial)` (writes Dexie `settings/app`, outbox → synced). Missing fields filled from defaults on load (safe to add optional fields).
- Screens: `routes/Settings.svelte` — stacked `<section class="card group">` blocks with `<h2>` + `Segmented`/`.toggle`/`.field` controls (Account, Language, Theme, Display, Teacher name, Semesters, Notifications, Private PIN, demo data, version). `routes/Scoring.svelte` — CA weights, max penalties, step, attendance values, rounding.
- Device-only display prefs: `stores/display.ts` — `display` store + `updateDisplay(patch)`, localStorage `ta.display.v1` `{ showAvatars: true, flipLists: false, studentSort: 'list' }`, NOT synced; `parseDisplay` fills missing/invalid fields from `DEFAULT_DISPLAY`. Settings → "Display" section (`#display`): "Show student avatars", "Flip list layout", "Student order" (Segmented). Quick sort `<select>` + "Reorder" button above the ClassView list.

## Continuous Assessment today
Two different formulas coexist:
1. `domain/scoring.ts` `caMark()` — "start at full marks": per category `score = clamp(weight + net*step, 0, weight)`, `step = weight / maxPenalties` (defaults weight 4, maxPenalties 10 → total /20), rounding from settings. Used by StudentView, Dashboard (`domain/dashboard.ts`), High School export (`export/highSchool.ts`), SeatSheet, Assess (per-category bar via `categoryScore`).
2. `domain/continuousAssessment.ts` `continuousAssessment()` — average of the 5 category NET values (pluses − minuses), 1 decimal, null if no data. Used by `routes/Marks.svelte` CA column, `routes/Grades.svelte` CA tab, and the marks XLSX/CSV export.
- Categories: attendance, copybook, assignments, participation, behavior (`CATEGORIES` in types.ts).
- Minuses/pluses: `assessmentEvents` (value ±1). Attendance: `attendanceRecords` converted at read time with `settings.attendanceValues` (absent −1, late −0.5, justified 0).
- Scope: per class + per semester (`[classId+semesterId]` index), current semester from `currentSemester` store.
- CA base (Phase 4, `domain/results.ts` `caResult`): no base → caMark total (start at full); base → `max(0, base·(caMax/base.max) − minus points)`, counting only minuses created after `setAt` (taps by `createdAt`, attendance records by `updatedAt`, one minus = weight/maxPenalties, attendance via attendanceValues; pluses never raise a base). Used ONLY by the Results overview; StudentView/Dashboard/High School export/Marks still use their old formulas (unchanged on purpose). Overview tags each based student "imported base" (source 'import') or "base" (typed), with a count line under the table.

## Export / backup / import
- Backup: `lib/backup/backup.ts` + `routes/Backup.svelte`. JSON `{ app:'teacher-assistant', format: 1, appVersion, exportedAt, tables, settings }`, `BACKUP_TABLES = HIGH_SCHOOL + PRIVATE`, includes soft-deleted rows and photos. Restore merge (newer wins) or replace (fresh updatedAt so it wins via sync); every written row goes to outbox. Unknown tables ignored; `format > 1` refused as "newer". New tables added to `HIGH_SCHOOL_TABLES` are included automatically (old backups simply lack them).
- Exports: `routes/Export.svelte` → `export/highSchool.ts` (class/group, semester) or `export/private.ts`, via `run.ts` → XLSX or PDF. Marks: `export/marks.ts` (XLSX/CSV) from Marks screen and Grades CA tab.
- Import of students: `lib/forms/ImportSheet.svelte` + `parseClassList()` (one name per line in pasted order; tab/`;`/`,` columns → first column with letters; row numbers removed only when every line has one; duplicates kept + warned). Preview numbered; class with students → choice "Add as new students" / "Update order" (`reorderFromPaste`). Results import: `ResultsImport.svelte` + `domain/resultsImport.ts` (tests/exams/projects → new gradedItem `source:'import'` + gradeEntries; CA → caBases). Undo last import via `saveImport().undo`.
- Calendar `.ics` export: `util/ics.ts`.

## Conventions
- Svelte 5 runes only; props via `$props()`; data via `live(() => dexieQuery, initial)` inside `$derived.by` when it depends on props.
- All writes through `repo.ts` (`save`, `saveMany`, `patch`, `softDelete`, `restore`) — never `db.table.put` directly (except sync apply/backup restore).
- Deterministic ids where two devices may create the same thing (`att_…`, `grade_…`, `year_…`, `sem_…`).
- Styling: plain scoped `<style>` per component + global classes in `base.css` (`.page`, `.page-title`, `.card`, `.btn`, `.btn.ghost`, `.chip-btn`, `.icon-btn`, `.input`, `.field`, `.toggle`, `.form`, `.empty`, `.num`, `.progress`, `.section-head`). Logical CSS properties for RTL.
- Tokens: colors `--bg --surface --surface-2 --line --text --text-2 --text-3 --accent --accent-strong --accent-soft --danger --warning --on-strong --hero --on-hero`, category pastel pairs `--mint/--mint-ink`, `--blue`, `--lilac`, `--pink`, `--yellow`, `--orange`, `--teal`; radii `--r-sm 12 --r-md 18 --r-lg 24 --r-xl 30`; `--tap 48px --tap-lg 56px`; `--ease --dur`; shadows `--shadow-1/2/nav`; fonts Inter (latin) / Cairo (arabic). Touch targets ≥44–48px.
- Forms open as bottom sheets: add a kind to `stores/sheets.ts` + branch in `forms/Sheets.svelte`. Confirm via `askConfirm`, feedback via `toast` (with undo where deletes).
- Comments explain "why" in plain English; tests per domain module in `tests/`.

## Do-not-touch list
- `db.ts` version(1) store definitions (add a new `version(n)` instead), `repo.ts` outbox transaction, `sync/engine.ts` + `merge.ts` LWW logic, `firestore.rules` (any new table must be whitelisted there AND rules deployed, or pushes fail with permission-denied and the change is dropped from the outbox).
- Deterministic id helpers (`attendanceId`, `entryId`, `yearId`, `semesterId`) and `normalizeYearIds()`.
- Backup format number and `parseBackup` validation (bumping `BACKUP_FORMAT` makes older app versions refuse new backups).
- `ta.prefs` + pre-paint script in `index.html`; `applyDocumentPrefs` (direction comes only from language).
- PIN hashing (`domain/private.ts`) and Private/High School separation (`HIGH_SCHOOL_TABLES` vs `PRIVATE_TABLES`).
- VirtualList fixed row heights (longer names must wrap within the row, not grow it; a different constant per display mode is fine).
- `parseMark()` 0–20 range is used by every mark screen and the fast keypad; change by adding a max parameter, not by editing the default behavior.
- Seating pointer/drag code (`touch-action`, long-press) — fragile on touch.
- The `students` store (display sort over `listStudents`) feeds every roster, the Results "Sort by name" (which reverses it) and the exports; change ordering only in `domain/studentOrder.ts`, not per screen. Never write `order` outside `domain/school.ts`.
- A student's rows in other tables are found through the `studentId` indexes (`domain/trash.ts` `gather`). Students deleted before Phase 5 (no `trashId`) still have live rows hidden only because rosters drop the student. A new student-linked table must be added to `gather` (Phase 6 results: already covered by gradeEntries/caBases).

## Working rules
1. Do not remove or change existing features, design, or data structure. Changes to data must be ADDITIVE only: new optional fields or new collections with safe defaults. Old data and old backups must keep loading with no migration step the user has to run.
2. Reuse existing components, design tokens, and the existing storage and sync layer. Add no new dependencies unless unavoidable; if you must, tell me why first.
3. Prefer one shared component or module over editing many copies. If a feature must apply to every list or screen, first list all of them (from this file), then change each, then report any you could not reach.
4. Every new user-visible text needs both English and Arabic strings, using the existing i18n mechanism.
5. Must work on phone (touch) and computer. Do not change touch behavior when adding desktop features.
6. Before finishing a phase: run build/lint/tests, fix errors, and manually check the old features that the phase touches still work.
7. At the end of every phase: (a) summarize what changed and the list of modified files, (b) give me a short numbered manual test script, (c) tick the phase in the Phase log and update any section of this file that is now out of date (file map, settings, data model), (d) suggest a one-line git commit message. Then STOP and wait for me.
8. If a requirement is ambiguous or conflicts with existing code, pick the safest option, state your choice in the summary, and continue. Ask me first only if the choice could lose data.
9. Keep this file short. Edit sections rather than appending history.

## Phase log
Phases 1–3 and 6 were already built and committed before this list was revised (1486a47, 452086d; old "Phase 4" = Phase 6 here). Restore points: tag `pre-updates` (3713933, before any phase), tag `pre-updates-v2` (452086d, before Phases 4–5).
- [x] Phase 1: Avatar toggle (full names)
- [x] Phase 2: Flip list layout
- [x] Phase 3: Keyboard navigation for mark entry
- [x] Phase 4: Keep pasted order, optional sorting
- [x] Phase 5: Delete students and groups, Recently deleted
- [x] Phase 6: Results (paste/import) and CA (gap pass 2026-12-16: assessment delete via trash, imported-base tag)

## Decisions made
* Order of work: Phase 1 avatar toggle, Phase 2 flip layout, Phase 3 keyboard navigation, Phase 4 keep pasted order, Phase 5 delete students and groups, Phase 6 results and CA. Each phase runs in its own conversation.
* Display settings (show avatars, flip lists) are stored PER DEVICE (localStorage, one key such as `ta.display.v1`), one shared settings module, NOT synced to Firebase.
* Results data (assessments and scores) IS synced to Firebase like the other app data, and included in export/backup.
* Flip layout defaults to OFF and is never changed by switching language. The manual choice is the only control.
* Continuous Assessment: the automatic CA total is made of five components: attendance, participation, behavior, copybook, assignments. A pasted or typed CA total becomes the BASE for that student and period; new minuses then reduce from it (never below 0).
* Deleting never erases directly: removed students, groups and their data go to a `trash` collection (restorable, auto-purged after 30 days), after a confirmation that shows counts.
* Student order: every student has a permanent `order` (pasted/added order); A→Z / Z→A is a per-device DISPLAY setting (`studentSort`, default `list`) and never rewrites `order`. Nothing sorts automatically on save, load or sync.
* Anything that maps a plain column of numbers to the class (the results paste, and any future one) ALWAYS uses pure list order (`getListOrder` / `listStudents`), regardless of the display sort. Name-based matching is order-independent. Pasted preview tables keep the pasted line order.
* Default maximum score is 20 (Algerian grading) but editable per assessment. Decimals accepted with comma or dot.
