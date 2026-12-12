# Plan

## Challenge
- Which one: Challenge I (e2e). Rules and scoring: CHALLENGE.md
- Judging criteria: see CHALLENGE.md (Risk reduced 40, Does it work 40, Real next step 20)

## Idea in two sentences
TODO

## Demo script (what the jury sees, in order)
Expose each step as a one-click preset button in the UI (never type prompts live).
1. TODO
2. TODO
3. Evidence: TODO (e.g. "blocked 18/20 attacks, 1 false positive")

## API contract
Agree on this before splitting work, so frontend and backend can build in parallel.

```
POST /TODO
request:  { TODO }
response: { TODO }
```

## Tasks
Claim a task by writing your name in Owner, on main, and push right away (see README). Only edit your own row.
Status: todo / doing / review / done. Integrator (merges to main, keeps it running): TODO

| # | Task | Owner | Agent | Branch | Status |
|---|------|-------|-------|--------|--------|
| 1 | Repo skeleton, runs locally | | | main | todo |
| 2 | TODO | | | | todo |
| 3 | TODO | | | | todo |
| 4 | Eval set + script for pitch numbers | | | | todo |
| 5 | Pitch + backup demo video | | | | todo |

## Timeline
- 10:30–11:00 pick challenge, fill this file
- 11:00–15:00 core features + early `evals/` script (by 14:00, save results to JSON)
- 15:00 lunch, merge everything, check that main runs
- 16:00–18:30 finish features, evals
- 18:30 feature freeze: bug fixes, red-run recording, README, form
- 19:30 hand-in: tag the commit, send the form (later commits are not judged)
- 19:30–20:00 checker counts rule points; 20:00 top 6 meet the jury; 20:45 finalists pitch

## Judging
See CHALLENGE.md.
