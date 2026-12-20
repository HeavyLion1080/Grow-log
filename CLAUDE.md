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
- `npm run db:reset` – wipe the database in `DATABASE_URL` and rerun every migration (`scripts/reset-db.mts`). Deletes all data. Only runs on the dev branch: the endpoint must match `DEV_DATABASE_ENDPOINT` in `.env.local`. It shows the database and asks you to type its Neon endpoint ID, so run it yourself in a terminal. Never part of a build or deploy. Needs Node 22.18 or later, which runs TypeScript directly.
- `npm run db:backup` – save a dump of the live database to `backups/` (`scripts/backup-db.mts`). Asks for live's direct connection string at a hidden prompt. Needs Docker Desktop running. Run it yourself in a terminal. See "Backups" below.
- `npm run db:restore-check backups/<file>.dump` – restore a dump into a throwaway Neon branch and check its rows match (`scripts/restore-check.mts`). Never restores into live or dev.
- `npm run db:import -- backups/<file>.xlsx` – one-time import of the T14 entry sheet (`scripts/import-grow.mts`, T14a). Asks for the connection string at a hidden prompt and shows what would be added. Add `--save` to save it, all in one transaction, after typing the endpoint ID. Refuses unless the database holds only the proof room and its first table. Run it yourself in a terminal: dev first, then live.

Run lint, tests and build before every commit.

## Core design: everything is an event
- We store events, not dates or durations. An event has: id, type, timestamp, batch, user, notes, and a location on moves.
- Events are append-only. Never edit or delete them in normal use.
- To fix an event's date, void it and log the same event on the right date in one transaction (`fixEventDate` in `app/batches/actions.ts`). This covers the start (sown or cloned), stage events, moves and losses. A start can't be voided, only re-dated. It can't go after any other event, is saved before everything else that day, and takes the batch's first move along if that came right after it on the same day (`moveFollowsStart` in `app/batches/existing-steps.ts`; a move date the grower gave for a batch added while growing stays put). If a fixed stage event lands on a day that already has later stages, its `occurred_at` is 1 ms before the first of them, so the day stays in grow order.
- To fix a move's zone, void it and log the same move with the right zone in one transaction (`fixMoveZone` in `app/batches/actions.ts`). It works on every move, also a batch's only one, but not on a batch that was split. The date, notes and "estimated" tag stay. Other events are left alone: if one after it has the exact same time, the move goes 1 ms before it. If one before it has that time too (e.g. the start), the move keeps its time and the old move's `created_at` instead, so it never goes before the start (`zoneFixPlace` in `app/batches/zone-fix.ts`).
- A plain note (`note`) is an event with a date and required text. The database refuses one without text. It never changes the stage, zone, plant count or day counts. Log it with "Log event" (Note), or with "Add note" on the batch page, a shortcut to the same form. It can be voided ("Remove note") or get another date, and its text stays.
- Notes follow the same date rules as other events, so a start can't go after one, a split can't go before one, and a split can't be undone once a new batch has one. The one difference: if a note goes before a guessed start, the app warns first, since moving the start back changes the day counts (`noteWarning` in `app/batches/actions.ts`).
- Only moves save a `zone_id`, and every move has one. The database refuses anything else (`events_zone_only_on_moves`).
- To undo an event, save a `voided` event that points to it (`voids_event_id`). Run a batch's events through `activeEvents` in `app/batches/batch-status.ts` before working anything out from them, so voided ones are ignored. Unarchiving a batch voids its archive event.
- A batch's pheno, label, starting plant count and mother tag are saved on the batch, and `updateBatch` in `app/batches/edit-actions.ts` changes them. In the same transaction it saves an `edited` event on every batch that changed, with a sentence on what changed and the grower's reason in its notes. The database refuses one without text. `activeEvents` drops these, so they never count towards anything or block a date fix or undoing a split, and they can't be voided: edit again instead. The timeline shows them on their own batch only.
- Editing works on archived batches and split originals too, but not on batches from an undone split. The form sends the batch as it was when it opened, and whether it was split (`batchValues` in `app/batches/batch-edit.ts`), and the save is refused if any of that changed since. Everything the grower has to confirm goes in one warning (`editWarning`), which names every batch that changes along.
- Always sort events by `occurred_at`, then `created_at`.
- Event time: if the picked date is today (in the device's time zone), `occurred_at` is the current time. An earlier date is stored as noon UTC, or at the time of the batch's latest event that day if that is later, so the newest entry still sorts last. Future dates are rejected. Use `pickedTime` in `app/batches/event-time.ts`.
- `is_estimated` on an event means its date is a guess. Show `EstimatedTag` (`app/batches/estimated-tag.tsx`) next to every date or day count that's based on one. Giving the event its exact date with `fixEventDate` clears it, along with the note on how it was guessed. Giving it another guess ("about X days ago" or "about X weeks ago") keeps it. `guessPreview` in `app/batches/guess-preview.ts` shows what a guess comes out to before it's saved. It must match the day count on the list.
- The note on how a date was guessed is always the last line of an estimated event's notes, under the grower's own notes. Change it with `withGuess` in `app/batches/existing-steps.ts`, which leaves the grower's notes alone.
- When a start becomes a guess, the first move that goes along with it becomes one too ("Move date goes with the start."). From then on it follows the start, also when the start moves back by itself, and an exact start date clears both.
- A move with no known date follows when the stage event it was saved on gets a new date (`moveSavedOnStage`), and stays estimated. It stays put if it would pass another move, since that could change the batch's zone, and on a split original.
- A batch added when it's already growing (`existingEvents` in `app/batches/existing-steps.ts`) gets no event for a rooted or veg date that isn't known, so those day counts stay empty instead of wrong. An unknown start goes on the earliest known day and an unknown move on the day the current stage started, both estimated. A guessed start never blocks an earlier event: it moves back to just before it, in the same transaction, and stays estimated. It doesn't move forward again if that event is voided. Steps on the same day are saved 1 second apart in grow order, with the move last, so a date fix (1 ms before the next step) fits in between.
- Durations (days to root, days in veg, days in flower) are calculated from events, never stored.
- The day a stage starts is day 1, for every stage. Flipped today is flower day 1; flipped 20 days ago is flower day 21.
- Weeks follow the day number: days 1 to 7 are week 1, so days 22 to 28 are week 4 (`weekNumber` in `app/batches/day-counter.ts`). A guess of 3 weeks ago is day 22. Only veg and flower show the week, e.g. "Flower day 22 (week 4)". Seedling, clone and drying show days only. Write it with `stageDayLabel` in `app/batches/day-counter.ts`, on every page and in the guess preview.
- Autoflowers also show their total age from veg until harvest, e.g. "Day 60 since sown (week 9)" (`ageStart` and `ageLabel` in `app/batches/day-counter.ts`). The day it was sown is day 1. Seedlings don't show it, since their day count is already their age. A guessed sown date gets the "estimated" tag. If the sown date is unknown, or it was grown from a clone, the age is left out.
- The day the next stage starts belongs to the next stage, so no day counts twice: veg on Dec 1 and flip on Dec 29 is 28 days in veg. Days to root is a length of time, so it doesn't count the first day: cloned Dec 1 and rooted Dec 11 is 10 days.
- Autoflowers (`is_autoflower` on the strain) flower by age, so they log `flowering` ("Started flowering", the day most plants show their first pistils) instead of `flipped`. Both start the Flower stage at day 1. `flipped` always means a switch to 12/12. The server refuses the wrong one for the strain. Get a batch's steps from `stepsFor` in `app/batches/stage-order.ts`.
- Changing a strain's autoflower checkbox (`updateStrain` in `app/strains/actions.ts`) turns every flip on its batches into `flowering`, or the other way round, in the same transaction and only after the grower confirms. Archived batches and split originals are included. Date, notes, "estimated" tag and `created_at` stay, so the event keeps its place among others at the same time (`changeFlowerEvents` in `app/batches/flower-event.ts`). Voided events stay as they are. The form also sends the strain as it was when it opened (`strainValues` in `app/strains/strain-values.ts`), and the save is refused if anything on it changed since.
- Lock a strain before its batches, never after, and several batches in ID order, or two saves can wait on each other. Adding a batch locks its strain, so the checkbox can't change halfway.
- A batch form sends which flower date it asked for (`flowerStep`). If the strain changed since the form opened, the save is refused and the form asks for the right date.
- While a batch is in its first stage and its start date is unknown, no page shows a day number, since the saved date only stands in for the real one. It says "Clone (start date unknown)" instead (`stageStartedAt` in `app/batches/day-counter.ts`). The number comes back once the start gets a date or a guess. Check for an unknown start with `isUnknownStart` in the same file.
- The batch page (`app/batches/[id]`) has the same buttons as the list: a current batch gets Move, Log event, Add note and Split (2 or more plants), and an archived one gets Unarchive. Which batches count as current or archived is decided by `isCurrent` and `isArchivedBatch` in `app/batches/batch-status.ts`, on both pages.
- The batch page (`app/batches/[id]`) shows every day count, from `app/batches/stage-lengths.ts`. If a stage was never logged, its days are combined with the stage before it, e.g. "Clone and veg: 55 days". A count from an unknown start says "Unknown". The total since sown or cloned stops at harvest, or at a split or archive before that. A split original's days stop on the day of the split. A count is estimated if either end of it is.
- Anything that voids an event and logs it again must link the new event to the old one with `replaces_event_id`, in the same transaction. The database only takes a link to a voided event on the same batch, and only one per event. Date fixes and strain changes go through `replaceInBatches` in `app/batches/saved-events.ts`, which does this.
- What a fix was is worked out from that link, never stored (`fixKind` in `app/batches/timeline.ts`): a move that got another zone says "Zone changed", a flip that became "Started flowering" (or the other way round) says "Event changed", any other event that was logged again says "Date changed", and one with no link says "Marked as a mistake". Fixes from before T44 have no link. If the app changes a date by itself, the reason it saves says so, e.g. "Date went along with the start." The grower's reason stays on the event they picked.
- The batch page's timeline (`timelineOf` in `app/batches/timeline.ts`) also has the events from before a split, without losses. Voided events are hidden until the grower asks for them.
- The home page shows what's growing or drying right now, by stage (`stageGroups` in `app/batches/stage-groups.ts`). It leaves out split originals, undone splits, and archived and dried batches. The longest in the stage comes first, so the highest flower day is on top. Batches with an unknown start date go after those with a day number. In clone and veg, mothers go last.
- Every page except home and unlock starts with a Home button (`HomeLink`, or `HomeAndBack` with a link back, in `app/home-link.tsx`), not-found pages too, since the app on an iPhone's home screen has no back button (T76). `app/home-link.test.ts` fails if a page leaves it out.
- Pages that show batches load them with `loadBatches` in `app/batches/batch-data.ts`, so their numbers match.
- Days follow the calendar on the grower's device, so work out day counts in the browser, not on the server. Use the functions in `app/batches/day-counter.ts`.
- Current location = the latest move event. No cached location field.
- Event IDs are UUIDs generated on the device, not by the database. This keeps offline sync possible later.
- Every event has a `user_id`. There is a real `users` table from day one with one default user.

## Data model
- **Hierarchy:** room → table → zone → batch. A zone has no link to its room: that's its table's room. Load them with `loadRooms` in `app/rooms/room-data.ts`.
- **Room types:** clone, veg, flower and drying (`ROOM_TYPES` in `db/room-types.ts`, T56). A type is only a label: it never changes a batch's stage or day counts, so moving a batch into a drying room doesn't log a harvest. Postgres can't easily drop an enum value, so add a type only when a real need shows up.
- **Tables:** anything in a room that plants stand on or in, also a shelf, rack, tent or tray. A room is always added with its first table. A table's name is unique within its room, ignoring capitals. A room's name is unique too, ignoring capitals (`rooms_name_unique` on `lower(name)`).
- **Zones** are labeled from the rows and columns the grower enters (`zoneLabels` in `app/rooms/zone-labels.ts`): rows are letters, columns are numbers, so 2 rows of 4 is A1 to A4 and B1 to B4. Up to 26 rows and 200 zones per table. Zones from before T13 keep their hand-typed labels.
- **Editing rooms and tables** (`app/rooms/actions.ts`) fixes them, so a new name or room type shows on past entries too. A table's rows and columns are worked out from its labels (`gridOf` in `app/rooms/zone-labels.ts`), never stored. A bigger grid adds the missing zones, and existing zones keep their ID and label. A smaller one deletes the zones outside it, only if no event (voided ones too) points to any of them, otherwise it's refused and names them. A table or room can only be removed if no event points to its zones. Zone labels can't be typed by hand. The forms send the room or table as it was when they opened (`app/rooms/room-values.ts`), and the save is refused if it changed since. Lock a room, then its tables, then their zones, each in ID order.
- Every table can have an A1, so always name a zone with its room and table, e.g. "Flower room 1 · Table 2 · A1" (`zoneName` in `app/rooms/zone-names.ts`). Sort zones with `byLabel` in the same file, so A2 comes before A10.
- **Strain** → **pheno** → **batch**. A batch has a yes/no `is_mother` flag.
- **Keepers:** a pheno's `is_keeper` tick is changed with `updateKeepers` in `app/strains/actions.ts`. It's not an event, since events belong to a batch, and it leaves the mother tag alone. The form only sends the boxes the grower changed (`keeperDiff` in `app/strains/keepers.ts`), so a tick changed on another device on another pheno stays. The phenos are locked in ID order before they change.
- **Splits:** splitting a batch saves a `split` event on the original, and each new batch points to it (`split_event_id`). All the plants go to the new batches, so the original is done: nothing more can be logged on it, and it leaves the main list. The one exception is fixing its dates, stages and notes: stage events (rooted, to veg, flip, started flowering, harvested, dry done) and notes can be voided or given the right date with `fixEventDate`, and so can the start's date, which takes the first move along. Other moves and losses on it stay locked, and so do the zones of its moves. A new batch's history is the original's events (through `carriedOver` in `app/batches/batch-status.ts`, which leaves out losses), then its own. Voiding the `split` event undoes the split, and the new batches stop counting.
- **Editing after a split:** batches from the same split are the same plants, so a new strain or pheno goes to all of them, originals included, but not to batches from an undone split. If the new strain is the other kind (autoflower or not), their flips become `flowering` or the other way round, like when the strain's checkbox changes. A new starting count on a batch made by a split changes the batches it was split from by the same number (`originalCounts` in `app/batches/batch-edit.ts`), so they still add up. A split original's own count and mother tag can't be edited. A count can't go below the losses logged. A pheno left with no batches stays.
- **Seed pops:** every batch made by one "Pop seeds" has the same `seed_pop_id`, set once. Batches popped before T40 don't have one. "Fix a mistake" can change the sown date of the whole pop in one transaction (`fixPopStart` in `app/batches/actions.ts`). Batches with a guessed sown date always go along. An exact one only goes along if the picked batch's date is exact too and on the same day, so a guess never overwrites an exact date (`goesAlong` in `app/batches/seed-pop.ts`). If the new date doesn't work for one of them, none change. Changing the pheno or strain of one batch leaves the rest of the pop alone, and it stays in the pop.
- **Readings:** one table for all sensor data. Each row points to a room or a reservoir and has a time, a source (`manual`, `ac_infinity`), and optional values: temp, humidity, CO2, EC, pH, water temp, runoff EC/pH. Daily highs and lows are just readings.
- **Calculated, never stored:** VPD, DLI, stretch ratio (height at end of stretch ÷ height at flip, or at the start of flowering for autoflowers).
- **Light schedule** is an event on a room (e.g. "switched to 12/12").
- **Reservoirs** (from T20) are their own table with a capacity, and tables point to one, so several tables can share a reservoir. Don't put a capacity on tables. A reservoir fill is an event that references a **recipe** (saved nutrient mix, e.g. Athena per gallon).
- A batch picks up environment data from whatever room it was in on those days, based on its move events.

## Version 1 (MVP) scope
Rooms, tables, zones, strains, phenos, batches, move events, day counter. Nothing else until these work.

## Later (do not build yet)
PPFD readings, plant height, 1–10 ratings (vigor, leafiness, training response), follow-up prompts after training/defoliation events, photos and video attached to events or entities, weekly photo reminders, trichome logs at harvest, AC Infinity import, logins and multiple users, offline mode, push notifications.

## Access
- The app is locked with one shared password, `SITE_PASSWORD` (T74), until logins (T34). The unlock page (`app/unlock`) checks it and keeps the device unlocked with a cookie that holds a signature made with the password, never the password itself (`app/access/access.ts`).
- The real lock is in the code, not the proxy: every server action starts with `accessError()` and returns its message, and every page calls `requirePageAccess()` right after `connection()` (`app/access/require-access.ts`). A server action can be posted to any path, including `/unlock`, so `proxy.ts` only sends locked pages to `/unlock` and renews the cookie. `app/access/coverage.test.ts` fails if an action or page skips the check. Only `unlock` itself may.
- Set `SITE_PASSWORD` in Vercel for Production and Preview before merging T74, and redeploy if it was added after. Without it, the app stays locked everywhere except `npm run dev`. Vercel only reads it on a new deploy, so after changing it, redeploy: that signs out every device. Use a long passphrase (4 or more random words), since nothing limits guesses yet.
- Every page starts with a strip that says which database the app is on (T13c10, `databaseBadge` in `app/database-badge.ts`, read when the page opens): amber "Test database" on `dev`, nothing on live, red if the setting is missing or the database isn't `dev`. The dev check comes first, so a production build on `dev` still shows it. Set `DEV_DATABASE_ENDPOINT` in Vercel for Production and Preview (all branches), then redeploy. Without it, previews show the red strip, and a live site pointed at `dev` by mistake shows nothing instead of amber. Preview's `DATABASE_URL` is set to the `dev` branch in Vercel, apart from Production's. Never put the URL or endpoint in the strip.
- On iPhone, the app added to the home screen keeps its own cookies, so it needs unlocking once more there.
- Never link the live site from the repo or the README.

## Test data and the database
- Two Neon branches: `main` is the live database, used only by Vercel Production. `dev` is for building and testing, used by `.env.local` on both computers and by Vercel Preview. Test only on `dev`. Never point `.env.local` at live. `.env.example` shows what goes in `.env.local`.
- The real grow goes in at T14, loaded from the entry sheet with `npm run db:import` (T14a): on dev with the real file first, then on live. Everything on `dev` is test data. The sheet holds the real grow: keep it in `backups/`, never commit it.
- Migrations: change `db/schema.ts`, run `npx drizzle-kit generate`, then `npx drizzle-kit migrate` on `dev` while building. Live migrates itself when the pull request is merged into `main`: Vercel's production build runs `scripts/migrate.mts` after `next build`. If the build fails, live isn't touched. If a migration fails, the deploy fails and the old version stays live.
- Drizzle runs all pending migrations in one transaction, so a migration must work inside one: no `CREATE INDEX CONCURRENTLY`, and a new enum value can't be used in the same migration that adds it. Preview builds skip migrating, so a preview only shows that the new code works on dev's schema, not that live's migrate step works. After merging, check that the production build log's "migrations applied in total" went up by the number of new files in `drizzle/`, and that live has the change (T13c4).
- **Backups:** two kinds, since a branch lives in the same Neon project as live and a dump file doesn't.
  - **Backup branch:** in the Neon console, make a branch from `main` named `backup-<date>-<ticket>`, e.g. `backup-2026-12-17-t14`. The first backup after the real grow is imported is `backup-<date>-t14-data`, and the ones made every 3 days during T14's week are `backup-<date>-routine`. Keep both T14 backups for good. Of the others, keep the last 3 and delete older ones: the free plan has 10 branches. Abdul deletes them in the Neon console.
  - **Dump file:** `npm run db:backup`. It runs `pg_dump` in Docker's `postgres:18` image (the same Postgres version as Neon) and saves `backups/live-<date>-<time>.dump` with a `.counts.txt` of row counts next to it. A failed dump leaves no file. `backups/` only syncs off the computer where it's in OneDrive; on the other one it doesn't, so copy each new dump and its `.counts.txt`, and the entry sheet, to a second place by hand (e.g. an encrypted USB drive). Dumps hold the real grow: never commit them (`backups/` is gitignored). Keep the monthly ones for good.
  - **When:** before entering real data in T14, before merging every pull request with a new file in `drizzle/`, before harvest and dry days, before a big split, and once a month. Make a branch and a dump each time.
  - **Check a dump:** in the Neon console, make a throwaway branch from `main` (e.g. `restore-check`; from `dev` it would have dev-only tables), run `npm run db:restore-check` on the dump, then delete the branch. The restore is one transaction, so a failed one changes nothing.
  - **Restoring live:** a mistake in the last 6 hours: restore `main` to a point in time in the Neon console (the free plan's history window). Older: make a new branch from the backup branch, or restore the dump into a new branch with `db:restore-check`. Then set Vercel Production's `DATABASE_URL` and `DATABASE_URL_UNPOOLED` to that branch and redeploy, since Vercel only reads them on a new deploy. Restoring `main` in place makes Neon keep a `main_old_...` branch, which counts towards the 10.
- Local tools only touch `dev` (`devUrlRefusal` in `db/dev-database.mts`): drizzle-kit (`drizzle.config.ts`) and `npm run dev` (`db/index.ts`) refuse any database whose endpoint isn't `DEV_DATABASE_ENDPOINT`. The app checks only under `next dev` (`NODE_ENV` is `development`), not `npm start` on a computer, so don't run that against live. `VERCEL` and `VERCEL_ENV` can't tell a computer from Vercel, since `vercel env pull` writes them into `.env.local`.
- Never run `vercel env pull` or `vercel build` with production settings on a computer. `vercel env pull` overwrites `.env.local`. A production build stops before migrating if `.env.local` is in the folder (`migrateUrl` in `scripts/migrate-target.mts`), since Vercel's build never has it.
- Live runs the old code on the new schema while a deploy builds, and Vercel's Instant Rollback runs old code on the newer schema too. So a migration must still work with the code before it. Removing a column takes two steps, like in T13: first deploy code that no longer uses it, then drop it in a later ticket.

## Rules
- Plan first. Lay out the plan and wait for approval before writing code.
- After writing a plan, and again after building, run the plan-reviewer agent. Fix its must-fix items before showing me, and include its verdict and suggestions.
- One ticket at a time. Keep changes small.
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
