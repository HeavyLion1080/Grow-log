---
paths:
  - "app/plants/**"
---

# Plants

- Every plant has its own ID (T320), a row in `plants` with a short number, "Plant 42", that is never used again. `batch_id` there is the batch it started in. New batches get theirs in `insertBatchList` (`addPlants`), and batches from before that get a button on their page.
- Where a plant is now is its newest row in `plant_places`: its batch, its spot, or that it's gone. Rows in `plants` and `plant_places` are only added. Its zone comes from its batch's moves.
- **The batch's plant count comes from its events, never from the IDs.** If they don't match (a loss, a split, a fixed count), the batch page asks, and nothing is blocked. The app never picks which plant is gone, or which went where in a split, by itself: "It doesn't matter which" is the grower's own choice, and takes plants nothing was said about first.
- Everything that saves something about a plant first calls `lockPlants` with where the page showed it, and refuses if it's elsewhere or gone by now. `PLACES_NOW` (SQL) and `plantsNow` must say the same.
- After a split its plants are "unsorted" until the grower says which new batch they're in. An undone split puts them back by itself (`plantsNow`).
- A spot is one of 3 by 3, 1 is back left and 9 front right. The front is the side nearest to you as you walk into the room (Abdul, Dec 28), whichever way the table is turned. It only counts while the batch is in the zone it was picked in (`zone_id`).
- What's different about one plant is in `plant_marks`, not in `events`: every event on a batch counts for the whole batch, e.g. a height for its stretch ratio, and one plant's must not. A mark is never changed, only removed once.
- A note, problem or herm on one plant is a normal event on its batch, with the plant in `event_plants`, so it's logged once and can be fixed like any other. Find its plant with `loadPlantsOnEvents`, which also follows fixes.
- **At harvest** (T114): every harvest form shows `TaggedQuestion` (`app/plants/tagged-question.tsx`, with `TaggedProvider` on the page) for plants with a mark: count it, leave it out, or its own batch. It never blocks the harvest: one nobody answered for counts, and the batch page keeps asking. Answers are rows in `plant_choices`, only added, the newest counts. Work out weights per plant with `yieldPlants` from `loadBatches`, never `startingPlantCount`: a plant left out is weighed apart. Its own batch is a normal split (`splitOffPlant`), so only before the harvest.
- **Spot or plant** (T115): `findings` in `app/plants/spot-or-plant.ts` works out what keeps coming back in one zone (3 different phenos) or on one pheno (3 zones), by event ID so what's from before a split counts once. It never says it for sure, and shows its numbers. Pests don't count.
