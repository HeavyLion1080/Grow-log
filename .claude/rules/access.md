---
paths:
  - "app/access/**"
  - "app/unlock/**"
  - "app/layout.tsx"
  - "app/database-*"
  - "app/batches/test-database*"
  - "proxy.ts"
---

# The password lock and the test database strip

- `APP_ADDRESS` in Vercel, for Production, is the address printed codes open (T138). Set it once the final address is known, then redeploy.
- Set `SITE_PASSWORD` in Vercel for Production and Preview before merging T74, and redeploy if it was added after. Without it, the app stays locked everywhere except `npm run dev`. Vercel only reads it on a new deploy, so after changing it, redeploy: that signs out every device. Use a long passphrase (4 or more random words), since nothing limits guesses yet.
- Every page starts with a strip that says which database the app is on (T13c10, `databaseBadge` in `app/database-badge.ts`, read when the page opens): amber "Test database" on `dev`, nothing on live, red if the setting is missing or the database isn't `dev`. The dev check comes first, so a production build on `dev` still shows it. Set `DEV_DATABASE_ENDPOINT` in Vercel for Production and Preview (all branches), then redeploy. Without it, previews show the red strip, and a live site pointed at `dev` by mistake shows nothing instead of amber. Preview's `DATABASE_URL` is set to the `dev` branch in Vercel, apart from Production's. Never put the URL or endpoint in the strip.
- On `dev`, the tab title is "Grow Log (test)" (T13c14, `generateMetadata` in `app/layout.tsx`), and every form that saves an event says "Test database" above Save (T13c15, `TestDatabaseNote` in `app/batches/test-database.tsx`). It's off unless the page wraps the form in `TestDatabaseProvider`. `app/batches/test-database.test.ts` fails if a batch form leaves it out. Undo split and Unarchive are single buttons without it.
- On iPhone, the app added to the home screen keeps its own cookies, so it needs unlocking once more there.
