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

| Pull request | Branch | Migrations |
| --- | --- | --- |
| #141 Runs | `t15-runs` | yes |
| #142 Schedules and daily tasks | `t17-schedules` | yes |
| #143 Room climate | `t21-room-climate` | `0029` |
| #144 Notes, and the guard and check hooks | `t59-notes` | `0030` |
| #145 Docs: shorter CLAUDE.md, with worker agents | `docs-lean-claude` | none |
| PRNUM Growth dates and height | `t25-growth` | `0031` |

- Migrations up to `0031` are already on the shared `dev` database.
- Before the first merge, Abdul makes one backup branch and one dump of live, and each pull request with a migration names both.
- None of them has been tried on a real phone.

## Next

1. Start "What you see and do" (T116, T26, T27) on a new branch from `t25-growth`. Settle T116 against note tags (T61) first.
2. Then Dry and trim, and Pheno profile and keepers.
3. Before Abdul's first bulk date fix on live, remind them to back up live.

## On the other computer

- `git fetch`, then `git checkout t25-growth` and `npm install`. Node must be 24 (`node -v`).
- `.env.local` isn't in git. It must point at `dev`.
- The hooks in `.claude/settings.json` come with the branch. Claude Code may ask to trust the folder first.
- Claude's memory and the browser checks are only on the laptop, in `.claude/projects/<this project>/` in the user folder: `memory/` and `handoff/`. Copy `handoff/` over by hand, without `node_modules`, or write new checks. They run the built app on port 3107 against a throwaway database, never on `dev`'s own tables. Port 3000 is Abdul's own dev server.
- Run the unit tests from a path with a capital drive letter (`C:\`), or every test file fails to load on Windows.
