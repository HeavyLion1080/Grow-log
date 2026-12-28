---
paths:
  - "app/codes/**"
  - "app/p/**"
  - "app/t/**"
---

# Codes to scan

- A printed code can't be changed any more, so **`/p/<plant ID>` and `/t/<table ID>` must keep working for good** (T138). They only pass on: to the plant's page, and to the room's Plants page with `?table=`. Never link them inside the app, so a scan can be told from a tap.
- A table carried to another room is a new table (T66), and the old one keeps `moved_to_table_id`, which `/t/` follows. Bringing a table back clears it. Whatever else ends a table has to say where its code goes too.
- `/p/` and `/t/` are pages, never route handlers: right after unlocking, Next shows where a route handler sends you while the address stays on the code, and saves are sent to that address.
- Scanning never logs anything. A plant opens its page with the log buttons at the top, or its log form (`?log`) if the grower set that in Settings (Abdul, Dec 28).
- The app's address for the codes is `APP_ADDRESS`, only ever in Vercel's settings, never in the repo. Until it's set the print page says not to put them up yet.
- `qr.ts` draws the codes without a package. Any change to it has to be checked with an outside scanner first, then the known-good code in `qr.test.ts`. Codes are black on white with an empty edge of 4 squares, in dark mode too.
