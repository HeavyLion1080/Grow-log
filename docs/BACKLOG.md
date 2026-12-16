# Grow Log ticket backlog

Dec 14, 2026 · @Abdul

## How to work a ticket

Work one ticket at a time, top to bottom: version 1 is done after ticket 14. Every ticket follows the same loop in Claude Code inside VS Code.

1. Pull first: `git pull` so the home computer and the work laptop match.
2. Make a branch: `git checkout -b t04-batches-table` (ticket number + short name).
3. Paste the ticket into Claude Code and say: "Plan this ticket. Don't write code until I approve." Your CLAUDE.md already tells it to plan first.
4. Read the plan. Push back on anything you don't understand, then approve.
5. Test it yourself in the browser with `npm run dev`. The ticket's "Done when" list is your checklist.
6. Run `npm run lint` and `npm run build`. Both must pass.
7. Commit with a clear message, push, merge to main. Vercel deploys it.
8. Tick the ticket off here and come back for the next one.

If a ticket feels too big once Claude Code plans it, split it into two and add the second one right under it.

## Done so far

The foundation is in: Next.js, Drizzle, Neon Postgres and Vercel are set up, with five migrations applied.

- [x] Users table with one default user
- [x] Rooms (clone, veg, flower) with zones, labels entered by hand
- [x] Strains (name, cross, breeder; unique by name + breeder)
- [x] Phenos numbered per strain, keeper flag, quick ranges like 1-10
- [x] Add phenos to an existing strain

## Phase 1: finish version 1

These 13 tickets finish the MVP in CLAUDE.md: batches, events, moves, the day counter, and tables. Batches and events come before tables because zones already exist and a batch can live in a zone today.

- [x] **T4. Batches table** Add a `batches` table: id (UUID from the app), pheno, label, plant count, `is_mother` yes/no, created at. No dates and no location columns; those come from events. Done when: the migration runs on Neon and the table shows up in Drizzle Studio.
- [x] **T5. Events table** Add an `events` table: id (UUID from the app), type, when it happened, batch, user, optional zone, notes. Types to start: cloned, rooted, moved, to veg, flipped, harvested, dry done, archived, note. Done when: the migration runs, and the code has no way to edit or delete an event.
- [x] **T6. Create a batch** A form on a new Batches page: pick strain, then pheno, then plant count, mother yes/no, starting zone, and the date (defaults to today, can be backdated). Saving writes the batch, a "cloned" event and a "moved" event in one transaction. Done when: a new batch shows on the page, and a failed save leaves nothing half-written.
- [x] **T7. Batch list with stage and location** The Batches page lists every batch that isn't archived: strain, pheno number, plant count, current stage, current zone. Stage and zone are worked out from the latest events, never stored. Done when: the list matches what the events say, and nothing new was added to the batches table.
- [x] **T7b. Seed or clone** When adding a new strain, say whether it came from seed or as a clone, and show it on the Strains page. Decide when planning: whether phenos added later can differ from the strain (e.g. a clone of a strain you first grew from seed), and what a seed batch logs as its first event instead of "cloned". Done when: a new strain saves as seed or clone, the Strains page shows which, and existing strains still work.
- [x] **T7c. Pop seeds** A "Pop seeds" button: pick a strain, how many seeds, the date (default today) and the zone. Saving makes one pheno per seed and a batch of 1 plant for each, with its "sown" and "moved" events, all in one transaction. 30 seeds of a new strain makes phenos #1 to #30. Decide when planning: whether a strain that already has phenos carries on from its next free number, and how the batches get their labels. Done when: popping 30 seeds shows 30 new phenos on the Strains page and 30 seedling batches of 1 plant in the right zone, and a failed save leaves nothing half-written.
- [x] **T8. Log a stage event** Buttons on each batch: rooted (clone batches only), to veg, flip, harvested, dry done, archive. Each takes a date (default today) and optional notes. Warn, don't block, if the order looks wrong (flip before veg). Also a "loss" button: how many plants were lost (required) and the reason in notes. Block a loss bigger than the plants the batch has left (starting count minus earlier losses). Done when: logging an event changes the batch's stage on the list, and a loss lowers its current plant count without ever going below 0.
- [x] **T8b. Void an event and unarchive a batch** Two ways to fix a mistake without editing or deleting events. Void: pick a logged event and mark it as a mistake. This saves a new "voided" event that points to it, and from then on the app ignores the original when working out stage, zone, plant count and days. Unarchive: see archived batches and bring one back, with the stage it had before. Decide when planning: whether unarchiving is just voiding the archive event, whether a batch's first event can be voided, and where you pick the event to void, since the timeline only arrives in T11. Done when: voiding a wrong flip puts the batch back in veg, voiding a loss gives the plants back, an unarchived batch is on the list again, and the original events are still in the database.
- [x] **T9. Move a batch** A move button: pick a room, then a zone. Saves a "moved" event. Current location is the latest move. Done when: moving a batch from a veg shelf to a flower zone shows the new zone on the list.
- [x] **T9b. Split a batch** Split one batch into 2 or more, e.g. half moves to one zone and half to another, or one clone is kept as a mother and the rest go into flower. For each new batch pick the label, plant count, mother yes/no and zone. The plant counts must add up to what the batch has left. The split is saved as events in one transaction, and each new batch keeps its link to the original, so its stage and day counts carry on instead of starting over. Done when: splitting a batch of 10 into 1 mother and 9 for flower shows both on the list with the right counts, zones and stage, no plants are counted twice, and a failed split leaves nothing half-written.
- [x] **T9c. Move several batches at once** Tick the batches to move, pick one room, zone and date, and save a "moved" event for each in one transaction. Needed because popping 30 seeds makes 30 batches, which would otherwise be 30 separate moves. Done when: moving 3 ticked batches shows all 3 in the new zone, and a failed save moves none of them.
- [x] **T9d. Fix a split batch's stage dates** After a split the original batch is locked, so a wrong veg or flip date on it can't be fixed once the new batches have moved on. Allow voiding stage events (rooted, to veg, flip, harvested, dry done) on the original after a split, but not moves or losses, since those would change where the plants were or how many there are. Decide when planning: how the right date gets logged, since voiding only removes the wrong one and the original can't take new events. Done when: a wrong flip date on a batch that was already split can be fixed, every batch split from it shows the right stage and day counts, and moves and losses on the original still can't be voided.
- [x] **T9e. Wrong date option for every batch** "Fix a mistake" on a split batch can change an event's date in one step (T9d). On other batches you still have to void the event and log it again. Give them the same "Wrong date" option. Also, on split batches too: when a fixed stage event lands on a day that already has other stage events, put them in grow order (rooted, veg, flip, harvest, dry) instead of putting the fixed one last. Decide when planning: whether it also covers moves and losses, which a split batch keeps locked. Done when: a wrong flip date on a batch that was never split can be fixed in one step, its notes are kept, a failed save changes nothing, and moving "to veg" to the same day as the flip still shows the batch in flower.
- [ ] **T9f. Fix a batch's start date** A batch's first event (sown or cloned) can't be voided, so a wrong start date can't be fixed. T10 counts days from it, so let "Fix a mistake" change its date too. Decide when planning: whether the batch's first move, logged with it, gets the same new date, and how this works for a batch that was split. Done when: a wrong clone or sown date can be fixed in one step, its notes are kept, the new date can't be later than the batch's other events, and a failed save changes nothing.
- [ ] **T10. Day counter** Small functions that take a batch's events and return: days since the batch started (its sown or cloned event), days to root (clone batches only), days in veg, flower day. The day a stage starts is day 1, for every stage: a batch flipped today is on flower day 1, and one flipped 20 days ago is on flower day 21. Add unit tests for them. This needs a test library like Vitest, so Claude Code should ask you before adding it. Decide when planning: whether days to root, which is a length of time and not a stage, also counts the first day. Done when: the tests pass, and flower day shows on the list (e.g. "Flower day 21").
- [ ] **T10b. Add existing batch** A form for plants that are already growing. Pick the strain and pheno, plant count, mother yes/no and current zone, then the stage it's in now: clone, seedling, veg or flower. For each step up to now it asks for the date (e.g. clone date, veg date, flip date): type a date, or say about how many days ago. Saving writes the normal events with those dates in one transaction, so day counts work right away. Steps you don't know are marked as estimated in the notes. Pop seeds gets the same option, so a pheno hunt already in veg can be added in one go. Decide when planning: what date a step gets if you don't know it at all, and what date the move to the current zone gets. Watch out for several steps on the same day, which unknown dates make more likely: earlier dates are all saved at noon, so save the steps in grow order. Also, "Wrong date" (T9e) puts a fixed step 1 ms before the first later stage that day, which can land it before the clone or sown event too. If the later stage is then voided, the batch shows Clone or Seedling instead of Veg. Decide whether to give same-day steps slightly different times to prevent this. Done when: a batch added as "flower, flipped 20 days ago" shows Flower, day 21 (flip day is day 1), in the right zone, with no other edits, and a failed save leaves nothing half-written.
- [ ] **T11. Batch detail page** Click a batch to open its page: strain and pheno, all its day counts, and a timeline of every event, newest first, with notes. Done when: every event logged in T6 to T9 shows on the timeline.
- [ ] **T12. Home dashboard** Replace the two links on the home page with what's in the grow right now: batches grouped by stage (seedling, clone, veg, flower, drying), each with its zone and day count, flower sorted by flower day. Done when: you can open the app in the grow room and see where everything stands without clicking.
- [ ] **T13. Tables** Add `tables` under rooms (name, reservoir capacity in gallons) and move zones under tables: room → table → zone. Migrate the existing zones into one default table per room. Auto-label zones (A1, A2, B1...) from rows and columns you enter. Done when: old zones still work, and a new 4x8 flower table gets its zones labeled for you.
- [ ] **T13b. Dev database reset script** A script that drops everything in the dev database, including Drizzle's migration history, then reruns all the migrations. Needed because the append-only trigger blocks deleting or truncating events. Run it before launch to clear the test data, before entering the real grow in T14. It must show which database it will wipe and ask for confirmation, and never run as part of a build or deploy. Done when: running it leaves empty tables plus the default user, and the app works.
- [ ] **T13c. Separate dev and live databases** Right now the app on your computer and the live Vercel site share one Neon database. Do this right after the T13b wipe and before entering real data in T14. Vercel keeps the main database, and `.env.local` on the home computer and the work laptop points to a Neon `dev` branch. Make the T13b reset script refuse to run against the live database. Write down in CLAUDE.md how migrations run from then on: on dev while building, then on live when merging. Done when: a batch added locally doesn't show on the live site, and the reset script refuses the live database.
- [ ] **T13d. Onboarding** On first launch, ask: new garden or existing garden? Then set up rooms and zones, then strains and phenos. Then ask "Do you have plants growing right now?" If yes, go into Add existing batch (T10b), repeating until you're done. Every step can be skipped and finished later from the normal pages. Comes after the T13b wipe and the T13c database split, so it can be tested on dev and then used to set up the real grow in T14. Decide when planning: what counts as first launch, what the new and existing garden paths do differently, and whether tables (T13) are set up here too. Done when: a new user can go from an empty app to a full room of batches with correct stages and day counts in one sitting.
- [ ] **T14. Version 1 wrap-up** Enter your real grow: rooms, tables, strains, current batches. Fix whatever annoys you. Write a README with what the app does, the stack, screenshots, and how to run it, since this repo is part of your portfolio. Done when: you've used it for a full week in the real grow.

## Phase 2: runs, schedules and daily tasks

This phase fixes the biggest pain point: missing windows like the day 21 defoliation. Start it only after a week of real use in T14.

- [ ] **T15. Runs** A run is everything that flips into flower together. Create a run, add batches to it, and flip the whole run in one step (one flip event per batch, in one transaction). Done when: flipping a run moves every batch in it to flower day 1.
- [ ] **T16. Light schedule events** Log a light change on a room ("switched to 12/12"). Show each room's current schedule from its latest light event. Done when: the room page shows 18/6 or 12/12 correctly after a change.
- [ ] **T17. Schedule templates** A template is a list of tasks tied to a day number, e.g. "Flower day 21: defoliation window starts." Build a template once and attach it to a run. Done when: you can build your flower template and attach it to a run.
- [ ] **T18. Today's tasks** A Today page that lists what's due today for every run, worked out from its flower day and template. Tick a task off and it saves as an event. Done when: a run on day 21 shows the defoliation task, and ticking it logs a defoliation event.
- [ ] **T19. Start, garden time and end-of-day check-ins** Split Today into three check-ins: start of day, garden time, end of day. Anything not ticked by end of day shows as missed. Done when: a missed task shows on tomorrow's list as overdue.

## Phase 3: environment and feeding

This phase tracks rooms and reservoirs, and turns your Athena and IPM rotations into daily tasks.

- [ ] **T20. Readings table** One `readings` table for all sensor data, as in CLAUDE.md: points to a room or a reservoir, time, source (manual for now), and optional temp, humidity, CO2, EC, pH, water temp, runoff EC and pH. Done when: the migration runs and one test reading saves.
- [ ] **T21. Room readings form + VPD** Enter a room's temp and humidity (daily high and low count as readings). Show VPD worked out from them, never stored. Done when: the room page shows today's readings and VPD.
- [ ] **T22. Batch environment history** On the batch page, show the readings from whatever room the batch was in on each day, using its move events. Done when: a batch moved from veg to flower shows veg readings, then flower readings.
- [ ] **T23. Recipes and reservoir fills** Save nutrient recipes (product + amount per gallon). Log a reservoir fill or refill as an event that points to a recipe, plus EC and pH readings. Done when: a table's page shows its last fill, the recipe, and the EC and pH.
- [ ] **T24. Feeding and IPM programs** A program is a rotation (e.g. switch products every 2 to 3 days, dose per gallon). Attach one to a table and its steps show up in Today's tasks. Done when: Today tells you exactly what to mix and how much, for each table.

## Phase 4: plant data, harvest and pheno profiles

This phase builds the strain memory you keep losing, then sums it up per pheno so you can pick keepers.

- [ ] **T25. Plant height + stretch ratio** Log height any time (at flip, end of stretch, or in between). Stretch ratio = height at end of stretch ÷ height at flip, worked out, never stored. Done when: a flowered batch shows its stretch ratio.
- [ ] **T26. Ratings** Rate a batch 1 to 10 on vigor, leafiness and training response. Each rating is an event. Done when: ratings show on the batch timeline.
- [ ] **T27. Training follow-ups** After a training or defoliation event, add a task 2 days later to Today: "How did it respond? 1 to 10." Done when: logging a top on Monday puts a follow-up on Wednesday's list.
- [ ] **T28. Harvest and dry log** At harvest: wet weight. During dry: room temp and humidity (readings). At dry done: dry weight. Days to dry is worked out from events. Done when: a finished batch shows wet and dry weight, dry days, and dry conditions.
- [ ] **T29. Smoke review** A prompt after dry done: bud structure, look, smell, smoke, ash, terps, potency, each 1 to 10, plus notes. Done when: a review saves and shows on the batch page.
- [ ] **T30. Pheno profile page** Worked out from all of a pheno's batches: average days to root, veg speed, stretch ratio, yield, ratings, smoke reviews. Mark keepers from here. Done when: two phenos of the same strain can be compared side by side.

## Phase 5: media, then the later list

These are bigger tickets, so expect to split each one when Claude Code plans it.

- [ ] **T31. Photos and videos on events** Attach photos or videos to any event. Decide on storage first (Google Drive, as you wanted, or a storage service that works with Vercel). A new dependency, so Claude Code should ask first. Done when: a photo shows on the batch timeline.
- [ ] **T32. Weekly flower photo prompts** Today asks for photos before flip, weeks 1 to 3 of stretch, then weekly to harvest, at plant, batch or zone level. Done when: a run's photos line up by week on its page.
- [ ] **T33. Trichome videos at harvest** Attach microscope videos to the harvest event. Done when: the harvest event on the batch page plays its trichome video.
- [ ] **T34. Logins and real users** Replace the default user with real accounts. Do this after your own features are done.
- [ ] **T35. Offline mode** Save events on the phone when there's no signal and sync later. The device-made UUIDs from T4 and T5 make this possible.
- [ ] **T36. Push reminders** Send Today's tasks to your phone instead of waiting for you to open the app.
- [ ] **T37. AC Infinity import** Pull temp and humidity from AC Infinity into readings with source "ac\_infinity".
- [ ] **T38. PPFD and DLI** Log PPFD readings once you have a meter. DLI is worked out from PPFD and light hours.
- [ ] **T39. UI clean-up** Go over every page once the features are in and make the app tidy and easy to use in the grow room, on a phone first. Start with: the tab title still says "Create Next App", there are no links between pages, the add forms push the batch list far down the Batches page, each batch has a row of 4 buttons, and the buttons and inputs are styled separately in every form. Decide when planning: the look (colors, font, light and dark), and whether to split this up by page. Looks and layout only: no new features and no database changes. Done when: every page works on a phone without zooming or scrolling sideways, buttons and forms look the same everywhere, and you can get from any page to any other.
