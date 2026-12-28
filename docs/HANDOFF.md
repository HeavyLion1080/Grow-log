# Where the work stands

Dec 27, 2026. For a new Claude Code session on another computer. Delete this file once its pull requests are merged and the next batch is under way. If it disagrees with git or `gh pr list`, those are right.

## What Abdul asked for

- Build the batches under "Next up" in `docs/BACKLOG.md`, in order, until Abdul says stop.
- Their plans are approved ahead of time. Still write each one and run the plan-reviewer on it, and again after building.
- One branch and one pull request per batch, each branch on top of the one before.
- Don't merge anything into `main` without a yes from Abdul.
- Phone reminders are left out.
- Keep replies short and simple, and call tickets by what they do.

## Merged

Pull requests #147 to #177, and T301 with the fixes from Abdul's test, were merged in order from Dec 27, 2026, with migrations `0032` to `0043`. Abdul chose to skip the backup of live for these. Steps 4 to 52 of the test guide were tried in the browser. None of it has been tried on a real phone.

## Next

1. T303 (Home's alert lines and the add forms), then the rest. Phases 2 and 3 are done. Phase 4, in the backlog's order. Its groups are only suggested, so look at them again first.
2. Before Abdul's first bulk date fix on live, remind them to back up live.

## On the other computer

- `git fetch`, then `git checkout main`, `git pull` and `npm install`. Node must be 24 (`node -v`).
- `.env.local` isn't in git. It must point at `dev`.
- The hooks in `.claude/settings.json` come with the repo. Claude Code may ask to trust the folder first.
- Claude's memory and the browser checks are only on the laptop, in `.claude/projects/<this project>/` in the user folder: `memory/` and `handoff/`. Copy `handoff/` over by hand, without `node_modules`, or write new checks. They run the built app on port 3107 against a throwaway database, never on `dev`'s own tables. Port 3000 is Abdul's own dev server.
- Run the unit tests from a path with a capital drive letter (`C:\`), or every test file fails to load on Windows.
