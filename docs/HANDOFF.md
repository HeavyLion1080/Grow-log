# Where the work stands

Dec 28, 2026, afternoon. For a new Claude Code session on another computer. Delete this file once its branches are merged and the next batch is under way. If it disagrees with git or `gh pr list`, those are right.

## State

- The branch `t338-review-gaps` holds everything: 106 tickets built overnight and on the day run of Dec 28, on stacked branches. Nothing is merged, there are no pull requests, and nothing is live.
- None of it is confirmed by Abdul. Each ticket in `docs/BACKLOG.md` marked "Built, not confirmed" says what was picked.
- The `dev` database is at migration `0074`. The next one is `0075`, and the next ticket is T339.
- To go back to before the day run: tag `restore-2026-12-28-before-day-run`.
- Lint, 1,443 unit tests, 83 save tests and the build passed on the last code commit, 9c68940.

## Now: Abdul tests, step by step

Abdul does these and sends notes by step number. Nothing has been reported back yet, so start by asking which step they're on. At each step: did I know what to tap, and was any word odd?

1. **Load the sample grow.** Abdul runs `npm run db:reset`, then `npm run db:seed`, in a terminal. This wipes `dev` only. Then they open the newest Vercel preview of `t338-review-gaps` on their phone. Good if: the seed ends with "Done" and Home opens.
2. **Score plants.** Pages > Pheno hunts > Winter hunt > Score plants. Score two, a third in airplane mode, then turn it off and save again. Good if: nothing typed is lost and it saves once.
3. **Check the ranking.** Back on Winter hunt, then Compare plants > Change what counts. Good if: the order makes sense and the page says what counts.
4. **Take one batch to the jar.** On Late flower: Log event > Harvested, Dry done, Jars, Smoke review. Then on its pheno's page, Keep it or drop it > Keeper. Good if: each next step is easy to find and it shows under Keepers.
5. **Daily things.** Home, Today, a watering twice with different amounts and then a third, a move, Notes. Good if: the third watering offers both amounts and the zone picker shows who is where.
6. **New things.** A plant's spot and what's different about it, a room chore ticked on Today, day and night targets, Settings > Codes to scan (only look), and Pollinated, then Pages > Breeding.
7. **Photos, last.** First the three `PHOTOS_*` settings go into Vercel, for Preview only, and the preview is redeployed. Then Add photos on a batch's page, and photos table by table on the Photos page.

## Not checked yet

- No real phone, voice or printer was used.
- The plan-reviewer hasn't looked at the photo group (T335, T319, T32, T330, T311), T336, or the fixes in 9cdc181 and 9c68940.
- The older browser checks weren't all run again on the top branch.
- In 9c68940 these have no save test and weren't tried in a browser: pollen dates, a pheno as its own parent, the question about reversed plants, and refusing a reservoir fill.

## After the test

1. Fix what Abdul found, small fixes bundled together.
2. Going live needs Abdul's yes, a Neon backup branch and a dump, both named in the pull requests, since migrations `0044` to `0074` are new.
3. Still buildable: the rest of T338 (a cross, pollen and seeds in the sample grow), T84, T78, T230, T42, T38, T36 (needs keys from Abdul), T35 (big), then units (T224, T250, T281, T246).
4. Waiting on parts, paid AI, logins or Abdul: T141 to T149, T302, T326, T104 to T107, T110, T111, T312, T34, T130, T132, T263, T37, T33, T14, T39, T333, T140, T13c11, T13c12. Abdul said no to T279.

## To remind Abdul of

- The Neon `dev` branch is set to expire on Jan 18, 2027, unless that's turned off in the Neon console.
- `APP_ADDRESS` has to be set in Vercel before any codes are printed to keep.
- Photo files aren't in a database dump: `npm run photos:backup` saves them.
- Taps are only counted where this version runs, so not on live until it's merged.

## How Abdul likes to work

- Short, simple replies, one question and one job at a time. Call tickets by what they do.
- A plain "yes" or "sounds good" is approval. Don't ask twice.
- The grower decides: settings rather than hard stops for growing practices.
- Never merge into `main` without a yes. Keep sessions small, since the weekly usage limit was close on Dec 28.

## On the other computer

- `git fetch`, `git switch t338-review-gaps`, `git pull`, then `npm install`. Node must be 24 (`node -v`).
- `.env.local` isn't in git. It must point at `dev`. Both computers use the same `dev` database, so a reset on one resets it for both.
- The hooks in `.claude/settings.json` come with the repo. Claude Code may ask to trust the folder first.
- Only on the desktop: Claude's memory, the browser and save checks, `backups/`, and the photo keys in `D:\claude-tmp\grow-log\photos.env`. The test doesn't need the first three. The keys are only needed for step 7.
- Port 3000 is Abdul's own dev server. Test builds run on 3107.
- Run the unit tests from a path with a capital drive letter (`C:\`), or every test file fails to load on Windows.
