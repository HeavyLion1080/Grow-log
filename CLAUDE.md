# Grow Log

A grow-tracking app for cannabis cultivation. Tracks plants from clone to harvest so a grower can compare strains, phenotypes and techniques run over run. Built for a home grow first, designed so it can grow into a commercial tool.

## Stack
- TypeScript everywhere
- Next.js (App Router) + React for screens and backend
- Postgres, hosted on Neon
- Drizzle ORM for schema and migrations
- Hosted on Vercel, auto-deploys from GitHub

## Commands
- `npm run dev` – start the app locally at localhost:3000. Only runs on the dev branch (`DEV_DATABASE_ENDPOINT`).
- `npm run lint` – check the code for problems
- `npm test` – run the unit tests (Vitest)
- `npm run build` – make sure the app compiles. On Vercel's production build it then migrates the live database (`scripts/migrate.mts`). Everywhere else it skips that.
- `npx drizzle-kit generate` – create a migration after changing the schema. drizzle-kit only runs on the dev branch, like `npm run dev`.
- `npx drizzle-kit migrate` – apply migrations to the database in `.env.local` (the dev branch)
- `npm run db:reset` – wipe the database in `DATABASE_URL` and rerun every migration (`scripts/reset-db.mts`). Deletes all data. Only runs on the dev branch: the endpoint must match `DEV_DATABASE_ENDPOINT` in `.env.local`. It shows the database and asks you to type its Neon endpoint ID, so run it yourself in a terminal. Never part of a build or deploy. Needs Node 24, which runs TypeScript directly.
- `npm run db:seed` – fill an empty dev database with a sample grow (`scripts/seed-dev.mts`, T13c2), right after `npm run db:reset`. Only runs on the dev branch, and refuses if it holds anything but the default user. Saves everything in one transaction, after checking every batch's stage, day number, zone and plants. `npm run db:seed -- --fail-before-commit` shows that a failed run keeps nothing.
- `npm run db:backup` – save a dump of the live database to `backups/` (`scripts/backup-db.mts`). Asks for live's direct connection string at a hidden prompt. Needs Docker Desktop running. Run it yourself in a terminal. See "Backups" below.
- `npm run db:restore-check backups/<file>.dump` – restore a dump into a throwaway Neon branch and check its rows match (`scripts/restore-check.mts`). Never restores into live or dev.
- `npm run photos:backup` – copy every photo file from the storage into `backups/photos/` (`scripts/backup-photos.mts`), or with `-- --put-back` send back the ones it lost. Asks for the storage's address and keys. Run it yourself in a terminal.

Node is pinned to 24 (T13c6): `engines.node` is `24.x` in `package.json` and `package-lock.json`, and `.nvmrc` says 24. The production build runs `scripts/migrate.mts` with plain `node`, which needs Node's built-in TypeScript stripping, so change these together, with the Vercel project's Node.js Version setting, never one alone. npm only warns about engines, so each computer needs Node 24 installed by hand (`node -v`).

Run lint, tests and build before every commit.

## Rules by topic
The details are in `.claude/rules/`, one file per topic. Each loads by itself when a file it's about is read. Before planning a ticket, or changing something without opening its files, read the ones it touches. Put a new rule in its topic's file, and only here if it goes for the whole app.

- `events-and-fixes.md`: fixing, undoing, noting and splitting events
- `stages-and-days.md`: stages, day counts and autoflowers
- `home-and-lists.md`: home, the Batches page and the Strains page
- `forms-and-pickers.md`: zone, strain and batch pickers, and adding batches
- `harvest-and-weights.md`: weights, harvests and moves into a drying room
- `strains-and-phenos.md`: strains, phenos, pheno numbers and sex
- `rooms-and-climate.md`: rooms, tables, zones, readings and targets
- `runs-and-tasks.md`: runs, flipping a run, schedules and tasks
- `hunts.md`: pheno hunts, controls and backups
- `breeding.md`: crosses, pollen, seeds, traits and the family tree
- `setup-and-settings.md`: settings, setting up and importing a sheet
- `photos.md`: photos, their sizes and their storage
- `plants.md`: plant IDs, spots and what's different about one plant
- `codes.md`: printed codes for tables and plants, and what a scan opens
- `database.md`: migrations, the sample grow and backups
- `access.md`: the password lock and the test database strip

Always, even without them open:
- Never edit or delete an event: void it, and link what replaces it. Run events through `activeEvents` first.
- Never reword a sentence in `app/batches/app-reasons.ts`, `MALE_ARCHIVE_NOTE` or `editText`: the app reads them back.
- Before merging a new file in `drizzle/`, or restoring anything, read `database.md`.

## Core design: everything is an event
- We store events, not dates or durations. An event has: id, type, timestamp, batch, user, notes, and a location on moves.
- Events are append-only. Never edit or delete them in normal use.
- Only moves save a `zone_id`, and every move has one. The database refuses anything else (`events_zone_only_on_moves`).
- Always sort events by `occurred_at`, then `created_at`.
- Event time: if the picked date is today (in the device's time zone), `occurred_at` is the current time. An earlier date is stored as noon UTC, or at the time of the batch's latest event that day if that is later, so the newest entry still sorts last. Future dates are rejected. Use `pickedTime` in `app/batches/event-time.ts`.
- Durations (days to root, days in veg, days in flower) are calculated from events, never stored.
- The day a stage starts is day 1, for every stage. Flipped today is flower day 1; flipped 20 days ago is flower day 21.
- The day the next stage starts belongs to the next stage, so no day counts twice: veg on Dec 1 and flip on Dec 29 is 28 days in veg. Days to root is a length of time, so it doesn't count the first day: cloned Dec 1 and rooted Dec 11 is 10 days.
- Lock a strain before its batches, never after, and several batches in ID order, or two saves can wait on each other. Adding a batch locks its strain, so the checkbox can't change halfway.
- Next keeps the last few pages that were left, with their state, and shows one again for another link to the same page. So anything a page does "on opening", like reading its link, goes in an effect, which runs on every visit, not in `useState`, which only runs on the first (T208).
- **Dates are written one way** (T211): "Dec 3, 2026", always with the year, from `app/batches/format-day.ts`, with a time as "Dec 3, 2026, 6:40 PM". `format-day.test.ts` fails if another file formats its own. `formatDay` follows the device, so call it in the browser. For a calendar day (YYYY-MM-DD) use `formatCalendarDay`, which also works on the server. The one exception is the "Dec 24: " that "Add to notes" starts with.
- Every page except home and unlock starts with a Home button (`HomeLink`, or `HomeAndBack` with a link back, in `app/home-link.tsx`), not-found pages and the error page (`app/error.tsx`, T39) too, since the app on an iPhone's home screen has no back button (T76). Next to it, "Pages" opens every other page (T303, `PAGES` in the same file): add a new page there. `app/home-link.test.ts` fails if a page leaves it out.
- Every button, dropdown and fold-open row is at least 44 px tall and every button 44 px wide, from a base-layer rule in `app/globals.css`, and Save (a button that submits) 48 px (T209). So are Move, Log event, Add note, Split, Move several and Harvest several (`min-h-12`). Text boxes are at least 44 px tall too, and a checkbox or radio is 20 px with its whole label row, at least 44 px, to tap (T213). The rule only reaches a box right inside its `<label>`, and one whose text can wrap uses `items-start` with `py-3`. A link is inline, so it uses `tapLinkClass` (`app/tap-size.ts`, a plain file so server pages read it as a string), and `app/tap-size.test.ts` fails if one doesn't. Buttons side by side get a real gap, and a confirm like "Undo harvest" goes on its own line. Fix a mistake's choices are bordered boxes, filled in once picked.
- A field that's `undefined` in what a server page passes to a client component doesn't reach the browser, so never check whether a key is there: read its value (from the T162 review).
- Pages that show batches load them with `loadBatches` in `app/batches/batch-data.ts`, so their numbers match.
- Days follow the calendar on the grower's device, so work out day counts in the browser, not on the server. Use the functions in `app/batches/day-counter.ts`.
- Current location = the latest move event. No cached location field.
- Event IDs are UUIDs generated on the device, not by the database. This keeps offline sync possible later.
- Every event has a `user_id`. There is a real `users` table from day one with one default user.

## Data model
- **Hierarchy:** room → table → zone → batch. A zone has no link to its room: that's its table's room. Load them with `loadRooms` in `app/rooms/room-data.ts`.
- **Strain** → **pheno** → **batch**. A batch has a yes/no `is_mother` flag. Whether a pheno is kept, and why, is in `pheno_decisions`, rows that are only added.
- **Plant** (T320): one of a batch's plants, with its own number that follows it through moves and splits. The batch's count still comes from its events.
- **Hunt** ↔ **batch** (T305): the batches compared to find the best pheno, in `hunt_batches`. A batch can be in more than one.
- **Readings:** one table for all sensor data. Each row points to a room or a reservoir and has a time, a source (`manual`, `ac_infinity`), and optional values: temp, humidity, CO2, EC, pH, water temp, runoff EC/pH. Daily highs and lows are just readings.
- **Calculated, never stored:** VPD, dew point, DLI, stretch ratio (height at end of stretch ÷ height at flip, or at the start of flowering for autoflowers).
- A batch picks up environment data from whatever room it was in on those days, based on its move events.

## Version 1 (MVP) scope
Rooms, tables, zones, strains, phenos, batches, move events, day counter. Nothing else until these work.

## Later (do not build yet)
PPFD readings, 1–10 ratings (vigor, leafiness, training response), follow-up prompts after training/defoliation events, photos and video attached to events or entities, weekly photo reminders, trichome logs at harvest, AC Infinity import, automation (sensors, alerts and equipment control, planned in `docs/AUTOMATION.md`), logins and multiple users, offline mode, push notifications.

## Access
- The app is locked with one shared password, `SITE_PASSWORD` (T74), until logins (T34). The unlock page (`app/unlock`) checks it and keeps the device unlocked with a cookie that holds a signature made with the password, never the password itself (`app/access/access.ts`).
- The real lock is in the code, not the proxy: every server action starts with `accessError()` and returns its message, and every page calls `requirePageAccess()` right after `connection()` (`app/access/require-access.ts`). A server action can be posted to any path, including `/unlock`, so `proxy.ts` only sends locked pages to `/unlock` and renews the cookie. `app/access/coverage.test.ts` fails if an action or page skips the check. Only `unlock` itself may.
- Never link the live site from the repo or the README.

## Test data and the database
- Two Neon branches: `main` is the live database, used only by Vercel Production. `dev` is for building and testing, used by `.env.local` on both computers and by Vercel Preview. Test only on `dev`. Never point `.env.local` at live. `.env.example` shows what goes in `.env.local`.
- The real grow is on live (T14a). Everything on `dev` is test data. The filled-in entry sheet holds the real grow: keep it in `backups/`, never commit it.
- Local tools only touch `dev` (`devUrlRefusal` in `db/dev-database.mts`): drizzle-kit (`drizzle.config.ts`) and `npm run dev` (`db/index.ts`) refuse any database whose endpoint isn't `DEV_DATABASE_ENDPOINT`. The app checks under `next dev`, and under `npm start` on a computer too (T13c13, `isOnComputer`): a computer has an `.env.local` and Vercel never does. `VERCEL` and `VERCEL_ENV` can't tell a computer from Vercel, since `vercel env pull` writes them into `.env.local`.
- Never run `vercel env pull` or `vercel build` with production settings on a computer. `vercel env pull` overwrites `.env.local`. A production build stops before migrating if `.env.local` is in the folder (`migrateUrl` in `scripts/migrate-target.mts`), since Vercel's build never has it.
- Live runs the old code on the new schema while a deploy builds, and Vercel's Instant Rollback runs old code on the newer schema too. So a migration must still work with the code before it. Removing a column takes two steps, like in T13: first deploy code that no longer uses it, then drop it in a later ticket.

## Rules
- Plan first. Lay out the plan and wait for approval before writing code.
- After writing a plan, and again after building, run the plan-reviewer agent. Fix its must-fix items before showing me, and include its verdict and suggestions.
- One ticket at a time. Keep changes small.
- Write the least code that does the job. Before writing any, look for a function, component or test already here that does it, then for something built into TypeScript, React, Next or Postgres. No options, layers or files for later. Never save on checks, tests, transactions or accessibility.
- Workers: plan, review and touch anything that saves events or migrates yourself. Hand a clear, separate piece to `builder` (Sonnet), and small lookups, renames and doc edits to `helper` (Haiku), when that saves more than explaining it costs. Say exactly which files and what counts as done, and check what comes back: read the diff and run the tests.
- Small commits with clear messages. Follow "Commit and pull request format" below.
- When a ticket is approved as done: tick it off in `docs/BACKLOG.md`, commit, push its branch and open a pull request into `main`. Once its checks pass, and for a pull request with a new file in `drizzle/` once Abdul confirms its backup branch and dump exist and the pull request names both (T13c9), merge it with a merge commit, check that the Vercel deploy worked, and give Abdul the pull request link to review. If a check fails, don't merge; say what failed.
- Write inserts that touch more than one table inside a database transaction.
- Never store a value that can be calculated from events or readings.
- Ask before adding a new dependency.

## Commit and pull request format
- **Branch:** ticket number + short name, e.g. `t09-move-batch`. Without a ticket: `docs-` or `fix-` + short name.
- **Commit message:** one line that starts with a verb, e.g. "Add move batch form". Capital first letter, no period, no ticket number.
- **Pull request title:** the ticket number and title exactly as in `docs/BACKLOG.md`, e.g. "T9: Move a batch" (not "T09"). Without a ticket: "Docs: ..." or "Fix: ...".
- **Pull request description:** laid out like the T7 pull request (#4), in plain words. Skip the optional paragraph if there's nothing to say.

```md
One or two sentences on what the app does now. No heading above it.

- One bullet per notable change or decision, with the reason if it isn't obvious.
- Last bullet: what changed in the docs or backlog.

No migration and no new dependencies. (Or say which ones.)

Optional: anything to know or watch out for.

## Testing
- Lint, tests and build pass.
- What was tried in the app, and what happened.
- What has not been tested yet, and why.
```
