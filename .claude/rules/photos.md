---
paths:
  - "app/photos/**"
---

# Photos

- A photo (T31) belongs to a batch and a day, and can also go with one event (`event_id`, the event's first version, T335) or be of one plant (`plant_id`, T319). Its row is in `photos`, its two files (the photo and a small copy) in the Neon branch's object storage, a private bucket, named by the row's ID (`app/photos/storage.ts`). Without `PHOTOS_*` in the environment the app works, only without photos.
- The device draws every photo again before sending (`shrink.ts`): that makes it smaller, turns HEIC into JPEG and leaves out the GPS location phones write into a file. Never send the original file. `longSideFor` picks the size by the stage on the day it was taken: 1280 px before flower, 1920 in flower, full size from flower day 43 and from the harvest on.
- The device sends the files straight to storage with links from `startPhoto`, each signed for one JPEG of one size, then `savePhoto` checks they arrived and adds the row. The ID comes from the device, so trying again saves once. `startPhoto` never gives a link for a saved ID, or the photo could be swapped.
- Lists show the small copy (`/photos/<id>?small`) and load the full one only once it's opened: the free plan has 5 GB of downloads a month, shared with the database, and 5 GB of files. Uploads stop at 4 GB (`MAX_TOTAL_BYTES`).
- Only a photo's day, text and event can change (T331, T335). It's never deleted, only removed once (`photos_only_removed`), and its file stays. A split can't be undone while a new batch has a photo: `savePhoto` and `undoSplit` lock the same batch.
- `startPhoto` notes each ID in `photo_uploads` and `savePhoto` takes it out. Files still in there after a day were never saved, and are deleted the next time a photo is started (`cleanUploads`). Never clean up by listing the bucket: a wrong setting would delete another database's photos.
- The Photos page (T319, `photo-desk.tsx`) keeps photos in the device's own database (`waiting.ts`) until they're sent, so nothing needs a signal and nothing is lost when the app closes. What was said is matched by `matchSpoken`, only against what stands on the picked table: it never guesses, and a word it doesn't know means no match. Every way in sends through `sendPhoto`.
- Weekly photos (T32, `weekly.ts`) go by the week of flower, counted from the flip or the start of flowering. Before flower is week 0, and nothing is asked for then.
- A database dump doesn't have the files: `npm run photos:backup` copies them to `backups/photos/` (T330).
