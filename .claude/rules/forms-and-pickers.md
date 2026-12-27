---
paths:
  - "app/batches/batch-form*"
  - "app/batches/batch-forms*"
  - "app/batches/batch-menu*"
  - "app/batches/several-start*"
  - "app/batches/form-pick*"
  - "app/batches/form-start*"
  - "app/batches/hidden-select*"
  - "app/batches/pop-seeds-form*"
  - "app/batches/same-day-cuts*"
  - "app/batches/search-pick*"
  - "app/batches/zone-*"
  - "app/batches/batch-checklist*"
  - "app/batches/batch-count*"
  - "app/batches/checklist-groups*"
  - "app/batches/form-bar*"
  - "app/batches/*-form.tsx"
---

# Zone, strain and batch pickers, and adding batches

- Adding a new clone batch (T181) shows an amber line, never a block, once its pheno has current batches cut on the picked day, with their plants and where they are now, and asks "This looks like a duplicate. Add it anyway?" before saving one into a zone one of them is in now (`cutsOf`, `sameDayCuts` and `duplicateCut` in `app/batches/same-day-cuts.ts`, from `loadBatches`, so the line and the question follow the same rules). A batch with an unknown cut date doesn't count. It's a warning, not a guard: two phones at once can both save. Add existing batch asks the same way when a current batch of the pheno is in the picked stage and zone now, whatever its dates (T183, `duplicateExisting`). Pop seeds doesn't ask.
- **Every zone is picked room by room** (T205, `ZonePick` in `app/batches/zone-pick.tsx`): room, table, zone, in Move, Move several, Wrong zone, Add batch, Add existing batch, Pop seeds and Split. It's open while nothing is picked, a room with one table goes straight to its zones, and they're laid out in the table's rows and columns. Opening another room or table, or typing in it, clears the pick, so Save can't use the old zone by mistake, and "Keep …" brings it back. After Add batch saves, it stays on the last table. Typing narrows the step that's open (T100, `findPlaces` in `app/batches/zone-search.ts`): rooms first, so "apt" lists only rooms, then the open room's tables, then that table's zones. If nothing fits, it looks at the next step, then everywhere, so "bench 2 a1" still goes straight to a zone. Words can be in any order, numbers are never cut in half, so "bench 1" isn't Bench 12 (except on the open table, where "a1" also lists A10), and the words as typed come first. Enter opens the first room or table, but only picks a zone if it's clear which one (`enterTakes`). `app/batches/zone-pick.test.ts` fails if a form gets a plain zone dropdown. It also shows what's in each zone now, "empty" or e.g. "Gelato #4 +2", and how many zones each room and table has free (T217, `zoneUse` in `app/batches/zone-use.ts`, the same rule as Home by room: `usesZone`). It never blocks one, since zones can be shared, and the zone of the batch being moved or split says "here now". The page gives it once with `ZoneUseProvider`, around every part that has a picker, or `zone-use.test.ts` fails. "Wrong zone" doesn't show it, since it corrects the past. Never put it in a place's name, which Enter and the search go by.
- **Strains and phenos in forms** (T100) use `FormPick` (`app/batches/form-pick.tsx`): a plain dropdown up to 8 choices, `SearchPick` above that. A picker made of buttons keeps a real, hidden dropdown in the form and fires its `change` event (`app/batches/hidden-select.tsx`), so what's sent, "required", questions that go away on a change and `stillTyped` all keep working. Use it for any new picker. Typing in a picker's search box isn't a change to the form, only a pick is, or the zone picker letting go of one.
- Both forms start with the fields, then the list (T109): rooms, with their tables folded and the zones folded inside them (`BatchChecklist`, grouped by `groupItems` in `app/batches/checklist-groups.ts`). Folded rows are hidden, not removed, so their ticks are still sent. A table starts open only if it's the only one listed, and what the grower opened stays open when the filter changes. The date fix on several batches uses the same list and starts open, since everything in it is already ticked. Save, Cancel and short messages are in a bar that stays at the bottom of the screen (`FormBar` in `app/batches/form-bar.tsx`). Keep it small: long messages go in the page, in a `KeepInView`.
- Both forms count plants as well as batches (T102), e.g. "Move 6 batches (48 plants)", with `app/batches/batch-count.ts`. Plants are the ones left now, like on the page, also for a backdated save. The button counts the ticked batches that are listed. The message after saving counts what the server saved, inside the transaction, so it can differ from the button. Tables and zones show their plants too (T108), ticked or not, and Harvest several's strains show the ticked ones out of all, e.g. "3 of 5 ticked (24 of 40 plants)". The date fix on several batches only counts batches, so its items have no `plantCount`.
