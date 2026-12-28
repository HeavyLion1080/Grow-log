---
paths:
  - "app/hunts/**"
---

# Pheno hunts

- **Hunts** (T305, `app/hunts`, in Pages): the batches compared to find the best pheno, from seeds or cuts. `hunts` only has a name (unique, ignoring capitals). `hunt_batches` says which batches are in it, since when (`joined_at`), and which are controls (`is_control`), known plants to compare against. Not a run (T15): a hunt can last over several, and a batch can be in more than one.
- A batch can go in at any stage, also dried or archived, on the hunt's page, or with Add batch and Pop seeds, which can start a hunt too. Going in or out, or becoming a control, saves an `edited` event (`huntEditText`, `controlEditText`).
- A save that brings in a second strain asks once and is never blocked (`strainQuestion` in `save-hunt.ts`). It has its own field, `acceptedStrains`, apart from `acceptedWarning`, or a yes to one question brings the other back.
- A returned error doesn't undo a transaction, so a new hunt goes in last: call `join` from `openHunt` after every check that can refuse.
- **Backup** (`backupsOf` in `hunt-checks.ts`): what still keeps a pheno alive after the chop: a clone, a plant in veg outside this hunt, or a mother that isn't in flower. A batch is never its own backup, and a plant in veg in the hunt is flipped with the rest, unless it's a mother. Males, dropped phenos and autoflowers aren't asked about.
- A split's new batches stay in every hunt of the original, with its control mark and `joined_at` (`copyHunts`), and the hunt lists them instead of the original (`countsInRun`). A hunt can be removed once its page lists no batches.
- Locks: the strains, then the hunt with `no key update`, then the batches in ID order.
- Code from before T305 leaves a split's new batches out of the hunt, so don't split while its deploy builds, or after rolling back past it.
- Hunts load with `loadHunts`, not in `loadBatches`, which every page uses.
