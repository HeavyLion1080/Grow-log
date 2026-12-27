# Where the work stands

Dec 27, 2026. For a new Claude Code session on another computer. Delete this file once its pull requests are merged and the next batch is under way. If it disagrees with git or `gh pr list`, those are right.

## What Abdul asked for

- Build the batches under "Next up" in `docs/BACKLOG.md`, in order, until Abdul says stop.
- Their plans are approved ahead of time. Still write each one and run the plan-reviewer on it, and again after building.
- One branch and one pull request per batch, each branch on top of the one before.
- Don't merge anything into `main` without a yes from Abdul.
- Phone reminders are left out.
- Keep replies short and simple, and call tickets by what they do.

## Open pull requests, in merge order

PRs #141 to #146 are merged and live. New ones, each branch on top of the one before:

| Pull request | Branch | Migrations |
| --- | --- | --- |
| What you see and do (T116, T26, T27), #147 | `t26-see-and-do` | `0032` |
| Dry and trim (T88, T89, T81), #148 | `t81-dry-and-trim` | `0033` |
| Pheno profile and keepers (T30, T71, T72, T73), #149 | `t30-pheno-profile` | `0034` |
| Looking back (T244, T241), #150 | `t244-look-back` | none |
| Smoke review (T29), #151 | `t29-smoke-review` | `0035` |
| Hide and rename zones (T65, T68, T64), #152 | `t65-hide-and-rename-zones` | `0036` |
| Move a table (T66), #153 | `t66-move-a-table` | none |
| Move a seed pop (T62), #154 | `t62-move-a-pop` | none |
| Split and archive notes (T171), #155 | `t171-split-archive-notes` | none |
| Fix several at once (T173, T200), #156 | `t173-fix-several` | none |
| Mother history (T63), #157 | `t63-mothers` | `0037` |
| Expected harvest (T47), #158 | `t47-expected-harvest` | `0038` |
| Home, Weights and coming back (T189, T190, T202, T196, T201), #159 | `t189-home` | none |
| One menu on the Batches page (T185, T187), #160 | `t185-batches-menu` | none |
| Light schedule (T16), #161 | `t16-light-schedule` | `0039` |
| Room page with its plants (T188), #162 | `t188-room-plants` | none |
| Zones that free up soon (T177), #163 | `t177-zones-free-soon` | none |
| Reservoirs, EC and pH (T20), #164 | `t20-reservoirs` | `0040` |
| Recipes and reservoir fills (T23), #165 | `t23-fills` | `0041` |
| Watering by hand (T117), #166 | `t117-water-by-hand` | `0042` |
| Feeding and IPM programs (T24), #167 | `t24-programs` | `0043` |
| Graph a reservoir's EC and pH (T280), #168 | `t280-reservoir-graph` | none |
| Filter by sex, and say a pheno is male (T228, T227), #169 | `t228-sex-filter` | none |
| Pick the days on a reservoir's graph (T291), #170 | `t291-reservoir-days` | none |
| Log training, a problem or a rating on several batches (T251), #171 | `t251-log-several` | none |
| Warn about a male in a flower room, and log on a table from its room (T292, T293), #172 | `t292-male-in-flower` | none |
| Say it before a male is moved into a flower room (T294), #173 | `t294-male-move` | none |
| Quicker hand watering (T285), #174 | `t285-same-watering` | none |
| Say it for a split and a new batch too (T296), #175 | `t296-male-split-add` | none |
| Fix or undo a whole watering (T283), #176 | `t283-fix-watering` | none |
| Fix the date of a whole watering (T299), #177 | `t299-watering-date` | none |

- Migrations up to the last one here are also on the shared `dev` database.
- Before the first merge, Abdul makes one backup branch and one dump of live, and each pull request with a migration names both.
- None of them has been tried on a real phone.

## Next

1. Phases 2 and 3 are done. Phase 4, in the backlog's order. Its groups are only suggested, so look at them again first.
2. Before Abdul's first bulk date fix on live, remind them to back up live.

## On the other computer

- `git fetch`, then `git checkout t299-watering-date` and `npm install`. Node must be 24 (`node -v`).
- `.env.local` isn't in git. It must point at `dev`.
- The hooks in `.claude/settings.json` come with the branch. Claude Code may ask to trust the folder first.
- Claude's memory and the browser checks are only on the laptop, in `.claude/projects/<this project>/` in the user folder: `memory/` and `handoff/`. Copy `handoff/` over by hand, without `node_modules`, or write new checks. They run the built app on port 3107 against a throwaway database, never on `dev`'s own tables. Port 3000 is Abdul's own dev server.
- Run the unit tests from a path with a capital drive letter (`C:\`), or every test file fails to load on Windows.
