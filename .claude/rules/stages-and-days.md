---
paths:
  - "app/batches/actions.ts"
  - "app/batches/batch-data.ts"
  - "app/batches/batch-status.ts"
  - "app/batches/day-counter*"
  - "app/batches/estimated*"
  - "app/batches/existing-*"
  - "app/batches/first-events*"
  - "app/batches/flower-event*"
  - "app/batches/growth*"
  - "app/batches/guess-preview*"
  - "app/batches/stage-*"
  - "app/batches/moved-start*"
  - "app/batches/*/**"
  - "app/strains/actions*"
  - "app/strains/edit-strain-form*"
---

# Stages, day counts and autoflowers

- A batch added when it's already growing (`existingEvents` in `app/batches/existing-steps.ts`) gets no event for a rooted or veg date that isn't known, so those day counts stay empty instead of wrong. An unknown start goes on the earliest known day and an unknown move on the day the current stage started, both estimated. A guessed start never blocks an earlier event: it moves back to just before it, in the same transaction, and stays estimated. It doesn't move forward again if that event is voided. Steps on the same day are saved 1 second apart in grow order, with the move last, so a date fix (1 ms before the next step) fits in between.
- **First pistils** (`first_pistils`, T25b) on a photoperiod batch is not `flowering`: it never starts a stage, and flower day 1 stays the flip. Once per flip, so a revegged batch can have it again. A flip can still be fixed, undone or turned into `flowering` after it, and then the batch page shows no count instead of a wrong one (`pistilDays`).
- **Stretch ratio** (T25, `stretch` in `app/batches/growth.ts`): the tallest height after the flip, on a later day, over the one closest to the flip (or the start of flowering), at most 3 days from it. "So far" while it's in flower.
- **Sprouted** (T50) never changes the stage or a day count, and an autoflower's age still counts from sown. Days to sprout, days to root and flip to first pistils are lengths of time, so the first day isn't counted. A pop shows how many came up once one sprout date is logged (`popSprouts`): a seed that got to a later stage came up too.
- **Expected harvest** (T47): a strain or pheno's time is a range of day numbers as shown on screen (`FlowerTime` in `app/strains/flower-time.ts`): the flower day, or the day since sown for an autoflower. It's saved with which of the two it is (`flower_days_from_seed`) and ignored while the strain is the other kind (`timeOf`), so nothing has to be cleared when a strain changes kind or a pop moves. `loadBatches` gives `flowerTime`, the pheno's own or else the strain's. The date is worked out in the browser (`expectedHarvest` in `app/batches/harvest-time.ts`), only in flower, and estimated if the day it counts from is. An autoflower's is known in veg too, since it counts from sowing, and the Batches page can sort by it (T276). A pheno without its own time gets the box filled in from its past harvests (`pastHarvestDays`), saved only when the grower saves it.
- Weeks follow the day number: days 1 to 7 are week 1, so days 22 to 28 are week 4 (`weekNumber` in `app/batches/day-counter.ts`). A guess of 3 weeks ago is day 22. Only veg and flower show the week, e.g. "Flower day 22 (week 4)". Seedling, clone and drying show days only. Write it with `stageDayLabel` in `app/batches/day-counter.ts`, on every page and in the guess preview. A range of days, like a folded seed pop, is written with `stageDayRangeLabel`, e.g. "Flower day 20 to 23 (weeks 3 to 4)".
- Autoflowers also show their total age from veg until harvest, e.g. "Day 60 since sown (week 9)" (`ageStart` and `ageLabel` in `app/batches/day-counter.ts`). The day it was sown is day 1. Seedlings don't show it, since their day count is already their age. A guessed sown date gets the "estimated" tag. If the sown date is unknown, or it was grown from a clone, the age is left out.
- Autoflowers (`is_autoflower` on the strain) flower by age, so they log `flowering` ("Started flowering", the day most plants show their first pistils) instead of `flipped`. Both start the Flower stage at day 1. `flipped` always means a switch to 12/12. The server refuses the wrong one for the strain. Get a batch's steps from `stepsFor` in `app/batches/stage-order.ts`.
- Changing a strain's autoflower checkbox (`updateStrain` in `app/strains/actions.ts`) turns every flip on its batches into `flowering`, or the other way round, in the same transaction and only after the grower confirms. Archived batches and split originals are included. Date, notes, "estimated" tag and `created_at` stay, so the event keeps its place among others at the same time (`changeFlowerEvents` in `app/batches/flower-event.ts`). Voided events stay as they are. The form also sends the strain as it was when it opened (`strainValues` in `app/strains/strain-values.ts`), and the save is refused if anything on it changed since.
- A batch form sends which flower date it asked for (`flowerStep`). If the strain changed since the form opened, the save is refused and the form asks for the right date.
- While a batch is in its first stage and its start date is unknown, no page shows a day number, since the saved date only stands in for the real one. It says "Clone (start date unknown)" instead (`stageStartedAt` in `app/batches/day-counter.ts`). The number comes back once the start gets a date or a guess. Check for an unknown start with `isUnknownStart` in the same file.
- The batch page (`app/batches/[id]`) has the same buttons as the list: a current batch gets Move, Log event, Add note and Split (2 or more plants), an archived one gets Unarchive, and a split original gets Undo split (T69), which asks first and names the batches that stop counting (T150). Which batches count as current or archived is decided by `isCurrent` and `isArchivedBatch` in `app/batches/batch-status.ts`, on both pages.
- A rooted clone says how long ago it rooted, e.g. "Rooted 6 days ago" (T55, `RootedTag` in `app/batches/stage-day.tsx`), on the home page, the list and its page, until it leaves the clone stage. It's a length of time, so the day it rooted is "today", not day 1. It also shows when the start date is unknown, and a guess gets the "estimated" tag. A mother only says "Rooted".
- The batch page (`app/batches/[id]`) shows every day count, from `app/batches/stage-lengths.ts`. If a stage was never logged, its days are combined with the stage before it, e.g. "Clone and veg: 55 days". A count from an unknown start says "Unknown". The total since sown or cloned stops at harvest, or at a split or archive before that. A split original's days stop on the day of the split. A count is estimated if either end of it is.
