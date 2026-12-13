# Teacher Assistant

A free, offline-first Progressive Web App for a high school English teacher in Algeria, in English and
Arabic (full right-to-left). It has two sections that never mix:

- **High School**: classes and groups, students with photos, continuous assessment with one-tap +1 / −1,
  attendance, tests / exams / projects (each mark out of 20, kept separate), seating chart (pairs at
  tables), timetable, calendar with reminders, dashboard.
- **Private / VIP** (optional PIN): private students, sessions, payments, balances in DA.

Everything works with airplane mode on after the first load. Optional sync between phone and laptop
uses your own free Firebase project.

## Guides

| File | For |
|---|---|
| [SETUP.md](SETUP.md) | Putting the app online (GitHub Pages), installing it on your phone, sync between devices, backups |
| [APK.md](APK.md) | Making an Android app (APK) with PWABuilder, or Capacitor |

## Run it

```
npm install
npm run dev            # development server
npm test               # unit tests (Vitest)
npm run check          # TypeScript and Svelte checks
npm run build          # production build in dist/
npm run preview        # serve the production build (service worker active)
npm run test:emulator  # Firestore rules + two-device sync tests (needs Java 21+, see SETUP.md)
```

Pushing to `main` on GitHub builds, tests and deploys to GitHub Pages (`.github/workflows/deploy.yml`).
All asset paths are relative, so the same build works at `https://<user>.github.io/<repo>/`, at a custom
domain and inside an APK.

## Try it with demo data

**More → Settings → Demo data → Load demo data** adds a class of 45 students (Arabic and Latin names)
with marks, attendance, events and one private student. **Delete demo data** removes all of it, and
anything you recorded on it, without touching your own data.

## Scoring (continuous assessment)

Five categories (attendance, copybook, assignments, participation, behavior), each with a weight
(default 4, total 20). Every student starts at full marks:

```
step  = weight / maxPenalties                 (default 4 / 10 = 0.4)
net   = pluses − minuses                      (attendance: absent −1, late −0.5, justified 0)
score = clamp(weight + net × step, 0, weight)
```

Tests, exams and projects are recorded and exported on their own. There is no combined final mark.

## Export, backup and restore

- **More → Export**: a class (or one group) for one semester as **Excel (.xlsx)** or **PDF**. One row per
  student with the five scores, pluses and minuses, CA mark /20, attendance summary and every test,
  exam and project mark in its own column, plus class averages.
- **Private section → Export**: one private student, or all active ones: sessions, hours, payments,
  amount due, paid and balance.
- Exports follow the app language. In Arabic the sheet and the PDF tables run right to left, and the PDF
  embeds the Cairo font (letter shaping and bidi are handled in `src/lib/export/bidi.ts`).
- **More → Backup and restore**: one JSON file with everything (both sections, settings, photos), named
  `teacher-assistant-backup-v1-YYYY-MM-DD-HHMM.json`. Restore shows what is inside, then **Merge** (the
  newer version of each record wins) or **Replace everything** (after an optional safety backup). Home
  shows a gentle reminder when the last backup is more than 30 days old.

The export libraries (pdf-lib, fontkit) and the font load only when you export, so the first load stays
light. The service worker still precaches them, so exporting works offline.

## Privacy

- No analytics, trackers, ads, external fonts or CDNs. Fonts are bundled.
- Data stays in the browser's IndexedDB. With sync, it goes only to **your own** Firebase project, under
  your account, protected by `firestore.rules`. Firebase is not even loaded until you sign in.
- Private data never appears in High School screens, search or exports. A test
  (`tests/private.test.ts`) fails if a High School file reads private tables.

## Folder layout

- `src/lib/db`: data model, Dexie database, repository (every write goes through `repo.ts` and the sync outbox)
- `src/lib/domain`: scoring, grades, attendance, seating, timetable, calendar, private balances, demo data
- `src/lib/export`: report builders (`highSchool.ts`, `private.ts`), `.xlsx` writer, PDF writer, bidi, fonts
- `src/lib/backup`: backup file, validation, merge and replace restore
- `src/lib/sync`: Firebase sync engine (outbox push, changes-only pull, last write wins)
- `src/lib/i18n`: English and Arabic strings
- `src/lib/stores`: Svelte stores (settings, data, router, sync, private, toasts)
- `src/lib/ui`, `src/lib/forms`: reusable components and bottom sheets
- `src/routes`: screens
- `src/sw.ts`: service worker (precache, offline, update prompt, reminder checks)
- `tests`, `tests-emulator`: unit tests and Firebase emulator tests

## Licences

The Cairo font (`src/lib/export/fonts`) is under the SIL Open Font License 1.1 (`OFL.txt` next to it).
