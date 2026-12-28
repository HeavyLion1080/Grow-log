---
paths:
  - "app/hunts/**"
---

# Pheno hunts

- **Hunts** (T305, `app/hunts`, in Pages): the batches compared to find the best pheno, from seeds or cuts. `hunts` only has a name (unique, ignoring capitals). `hunt_batches` says which batches are in it, since when (`joined_at`), and which are controls (`is_control`), known plants to compare against. Not a run (T15): a hunt can last over several, and a batch can be in more than one.
- A batch can go in at any stage, also dried or archived, on the hunt's page, or with Add batch and Pop seeds, which can start a hunt too. Going in or out, or becoming a control, saves an `edited` event (`huntEditText`, `controlEditText`).
- A save that brings in a second strain asks once and is never blocked (`strainQuestion` in `save-hunt.ts`). It has its own field, `acceptedStrains`, apart from `acceptedWarning`, or a yes to one question brings the other back.
- A returned error doesn't undo a transaction, so a new hunt goes in last: call `join` from `openHunt` after every check that can refuse.
- **Backup** (`backupsOf` in `hunt-checks.ts`): what still keeps a pheno alive after the chop: any other living plant of it that wasn't put to flower, in the hunt or not (Abdul, Dec 28). A batch is never its own backup, unless it's a mother. Males, dropped phenos and autoflowers aren't asked about. Today names a pheno in veg or flower that had a backup which died or was archived and has none now (T322, `lostBackup`), also when the hunt has nothing left to ask. An archived batch goes by the stage it was in before, so last run's dried plant is no lost backup.
- A split's new batches stay in every hunt of the original, with its control mark and `joined_at` (`copyHunts`), and the hunt lists them instead of the original (`countsInRun`). A hunt can be removed once its page lists no batches.
- Locks: the strains, then the hunt with `no key update`, then the batches in ID order.
- Code from before T305 leaves a split's new batches out of the hunt, so don't split while its deploy builds, or after rolling back past it.
- Hunts load with `loadHunts`, not in `loadBatches`, which every page uses.
- **Compare plants** (T308, `/hunts/[id]/compare`): one row for each pheno, only from its batches in the hunt. The rules are with the chart in `strains-and-phenos.md`.
- **Scoring walk** (T307, `/hunts/[id]/score`, rules in `score-walk.ts`): the hunt's growing plants by room, one card open at a time. Until the grower picks, each plant is asked what fits its stage and flower week (`startingScores`), and never for buds before flower.
- What's typed lives in the screen, not in the boxes, and in `localStorage` with the day it's for, so a room switch, a reload or no signal loses nothing. So its cards aren't forms, and `ReloadOnReturn` doesn't wait for them.
- A score the plant already had that day when it was typed goes through `fixDetails`. Anything else is new, through `seeBatches`, so two phones both count. After no answer, or a database failure (`isUnsure`), only the very same send goes again, with the same IDs. A fix sent twice is refused, and `settled` sees from the reloaded scores that it was saved.
- A draft only goes once its save was answered, or `settled` sees it was saved, also from what's on the device, or it comes back on another day. Until the reloaded scores are in, a saved plant is "landing": it counts as scored and is locked, since Next holds the page back until the last save is answered. The guessed-start question is only said yes to from the card that shows it, never from the bar.
- An emptied box means "leave it": the smell goes along with a changed terps score.
- **Weekly questions** (T310, `hunt-questions.ts`, on the hunt's page and Today): what each plant still has to have answered, by its own stage week, worked out in the browser from what's logged and never stored. Scores are `startingScores` without cuts, plus trichomes from flower day 50. A score or height from the last 2 days counts for this week too. Node spacing and branching (`BUILD`) are asked from veg day 15, once for the whole of veg. Only add a question if some event or field answers it, or it would be asked forever: that's why pests, mold and herms are a line of text. "Don't ask" is in `skipped`, on the hunt or on its `hunt_batches` row, which a split copies.
- The walk opened with `?week=1` asks `weekScoresToAsk`: this week's scores that weren't given before that day. So today's scores never take a box off a card. It starts over for the other link or on another day, and stays as it was back from a batch. Only narrow what's asked there, never `plants`, or a typed draft would look like its plant left the hunt.
