---
paths:
  - "app/breeding/**"
  - "db/breeding.ts"
---

# Breeding

- **A cross** (T118) is a `pollinated` event on the mother's batch, so its day, notes and undo work like any other event. The father is in its row in `crosses`, by the event's first version (`rootId`), so a fixed date keeps it. It only counts while that event does: read crosses with `loadBreeding`, never straight from the table.
- The father can be a pheno, kept pollen, one of several males, typed, or not known. The kind of seeds (`pollenFromOf`) and how the parents are related (`relation`) are worked out. They're only typed for a father the app doesn't know.
- **A seeded batch stays out of its pheno's averages** (`toProfile` drops its weights and smoke reviews) unless `counts_in_averages` is on, which starts on for "only some branches". Its own page and its run still show the real weights.
- **Pollen** (T119) is a `pollen_collected` event with a row in `pollen`. What's left is its amount minus what crosses that count used, or nothing once it has a `gone_on` day. It's never marked as expired. `reversed` is a female made to grow pollen on purpose: she stays female and it's never a herm.
- Pollen that a cross used, and a cross with seeds, can't be undone (`breedingVoidError`). A pheno that's a father can't be removed (`fathersAmong`).
- **Seeds** (T120) are a row in `seed_lots`, from a cross or bought. Each has a strain, since popping them makes phenos of it. `phenos.seed_lot_id` links a pheno to its seeds, and through them to its parents, so clones share it. What's left is the count minus the phenos popped from it (`seedLotError` locks the lot). Moving a pop to another strain drops the link.
- **Traits** (T121) in `phenos.traits` are only what isn't logged anywhere else. Never ask there for what a rating, a height or a weight already says.
- **Offspring** (T123, T125, `offspring.ts`): parents are ranked by the share of offspring kept, from 5 grown. What a parent passes on is only said from 3 crosses with 3 scored offspring each, when at least 3 in 4 go the same way, compared with crosses that share the other parent if there are any. Always as a hint, with the numbers.
