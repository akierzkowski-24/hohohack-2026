# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 15:55** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
`main` (`2f75013`): everything merged incl. `task-1-lang`. `npm test` **28/28**. 15:55 clean-up: off-product research (`WEB3.md`, `e2e-analysis.md`, `evals/seed-leak/`) moved to branch `archive/research`; AGENTS.md TODOs filled; README/PLAN/submission claims aligned with the result files.

## Waiting to merge (each: rebased on `main`, `npm test` green, Adam's go)
- `ui-designs` (dark wallet main page, `test:flows` 40/40): rebased locally onto `9b3cccc` (`4040699`, keeps `main`'s status.md), merges clean onto `2f75013`. **Not pushed; Adam holds it until Kuba posts.**
- `task-3-hardening2` (CSRF, EIP-3009 expiry/nonce, Unicode/taint, body guard): **due 15:45, no commits yet** (branch sits at `9b3cccc`, worktree clean).
- `task-1-ui` (audit log + UI polish) and `task-2-a11y-final` (matrix re-run on `main`, label-in-name 2.5.3, `contrib/` EN summary): due 17:30, not pushed.
- Rule: anything not green by 17:30 stays out. Seat 3's final 5× proof must include `OFF=injection` (the taint-lockout changed after its last red proof).

## Scope watch
- Seat 1 has a new local branch `task-1-wiring` (uncommitted `evals/ui-wiring.mjs` + `test:wiring`, Playwright, ~24 Haiku calls): checks that the 8 storefronts + 4 vibe pages work through their own controls. **Overlaps `ui-designs`' `test:flows` (4 vibe pages, 40/40) and isn't in PLAN.** The planned Seat 1 item is `task-1-ui` (audit log + bait-and-switch toggle, 17:30). Finish that first; wiring only if it reuses `test:flows`.
- Seat 2 (Kuba): nothing since `221e5a2` (~15:15). No `task-2-a11y-final` branch. Kuba can't get messages from here; a person has to ask. The README ⏳ on the a11y matrix waits on his re-run on `main` (or on merging `ui-designs`, which carries an identical re-run).
- Notes: no new `notes/task-*.md` entries since 14:55.

## Still open on the scored side
- Final 5× `--no-cache` proof of the full suite on frozen `main` (Seat 3, 18:00), incl. `OFF=injection`.
- Single ≤ 2 min red-run video `docs/videos/red-run-demo.webm` (Seat 3, 18:00).
- `docs/submission.md` field 7: the EAA fine figure (~81k PLN / 10% turnover) is not backed by any file in the repo. Check it or drop it before submitting.
- Seat 3: update `docs/open-gaps.md` gap #6 (empty reply is fixed).
- Adam: `demo-app/` stays as the `contrib/` test bed or goes; `lang-extras` / `e2e-demo` branches.

## Time
2h35m to the 18:30 freeze, ~3h15m to the 19:10 tag. Core is done and green; everything left is optional polish plus the final proof and video.

## API key spend
Coding agents run on personal subscriptions. Seat 4: < $0.30 today, no calls this tick.
