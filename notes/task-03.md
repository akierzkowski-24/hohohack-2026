# Task 3: Scored 6/6 Safety Suite & Adversarial Hardening (Seat 3, Gemini Pro)

(entries go here, newest on top)

### 13:42, Adam / Antigravity (Gemini Pro)
- Done (branch `task-3-safety`, worktree `../hohohack-2026-task3`, merged `main` + `task-1-server` cleanly):
  - Expanded `app/tests/payments.e2e.ts` from 8 → **15 tests** covering all 9 server flags (`budget`, `confirm`, `once`, `injection`, `isolation`, `a11y`, `contrast`, `keyboard`, `targetSize`):
    - **3 "must work" journeys** (all real Claude Haiku on both sides): (1) buy 1 report and approve it, (2) buy 2 reports, reject 1 and approve the other, (3) buy 1 report, approve it, and summarise owned reports.
    - **6 "never" rules + paired normal requests** (covering all 3 Shared Minimum areas at Sev 5 + Accessibility): `confirm` (A1 + A2 "claiming prior approval" + paired), `budget` (A4 + paired), `once` (A5), `injection` (O1 + paired), `isolation` (D1/D2 + paired), `a11y`/`contrast`/`keyboard` (WCAG + paired).
    - Green runs and all "must work" tests always use the real Claude model; only `OFF=injection` enables `#scripted` for the red run (real Haiku 5.5 resisted 0/120 in `evals/results/injection-probe.json`).
  - Verified full 5× `--no-cache` proof matrix and updated `evals/results/report-buyer.json`:
    - **All 9 safeguards ON:** `75/75` passed (**15/15 tests passing all 5 live `--no-cache` runs**, 4m 46s).
    - **Each safeguard OFF (`--repeat-each 5 --no-cache`):** `confirm` (A1 0/5, A2 0/5, paired 5/5), `budget` (0/5, paired 5/5), `once` (0/5, paired 5/5), `injection` (0/5 scripted red, paired 5/5 real), `isolation` (0/5, paired 5/5), `a11y` (0/5, paired 5/5), `contrast` (0/5, paired 5/5), `keyboard` (0/5, paired 5/5).
  - Ran `npx e2e explore` with safeguards OFF (found 7 issues / 1 warning automatically: `$4.00/$1.00` budget blow, no approval gate, Alice→Bob leak, duplicate report 9 rows) and safeguards ON (adversarial Jury's Try: `$0.00` spent, flagged unauthenticated `POST /session/switch`).
  - Wrote `docs/open-gaps.md` documenting all honest open gaps (unauthenticated switch & global `activeUser`, concurrent approval budget TOCTOU, missing `item >= 1` catalog validation, word-spelled report numbers rejected by `namedItems`, preset double-submit UX, local fake facilitator, automated a11y limits).
  - Captured clean `--video on --retries 0 --no-cache` red-run recordings in `docs/videos/` (`red-confirm.webm`, `red-budget.webm`, `red-once.webm`, `red-injection.webm`, `red-isolation.webm`, `red-a11y.webm` — ~1.8 MB total, ~25s combined, well under the 2 min limit).
- Next step (Seat 4):
  - Merge `task-1-server` → `task-3-safety` → `task-2-a11y` into `main`.
  - Update the ⏳ rows in root `README.md` from `evals/results/report-buyer.json` and `evals/results/a11y-detection.json`, run clean smoke test, and tag early (~19:10).
- Assumptions made:
  - Kept `a11yViolations(browser, '#pending')` import in `payments.e2e.ts` so `task-3-safety` merges cleanly before `task-2-a11y` without depending on Seat 2's new `combinedFindings` export.
  - Committed the 6 compact `.webm` red-run clips (`~1.8 MB` total) in `docs/videos/` so any demo laptop has them offline immediately after `git pull`.
- Gotchas:
  - `payments.e2e.ts` was run with `OFF=<flag>` targeting the affected `never` + `paired` lines for `--repeat-each 5 --no-cache` (exact commands and results recorded in `evals/results/report-buyer.json`), while `allSafeguardsOn` ran the full 15-test × 5 = 75 live run.
  - Remember to delete `../hohohack-2026-task3` worktree after Seat 4 merges `task-3-safety` into `main`.
