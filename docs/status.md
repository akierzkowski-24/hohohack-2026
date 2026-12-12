# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 13:31** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
Server safeguards (task 1) and the accessibility matrix (task 2) are built on their branches; **nothing is merged to `main` yet**. The critical path is task 3: the scored suite doesn't test injection, isolation or target size yet, so those rules earn no points until it does.

## Per seat
| Seat | Branch | State | Next | Watch out |
|---|---|---|---|---|
| 1 Server | `task-1-server` (2 commits + uncommitted work) | All 9 flags in `server.mjs`. Realistic injection found: report 9 upsells reports 5,6,7,10,11 when the user delegates ("get anything they need"). Real Haiku falls for it 5/5 OFF, 0/5 ON. Scripted agent removed (good: no score cap). | Commit worktree, hand `break.e2e.ts` to Seat 3 | Uncommitted edits touch `app/tests/payments.e2e.ts` (Seat 3's file) and add `app/tests/break.e2e.ts`, `evals/flag-matrix.mjs`: agree with Seat 3 who owns them before merging. Open bug: one ON run returned an empty reply. |
| 2 A11y | `origin/task-2-a11y` (2 commits) | `a11y-audit.mjs`, keyboard/focus/target-size checks, 4-column matrix measured (5 live runs per break) → `evals/results/a11y-detection.json` | Ready to merge after task 1 (its tests need the new flags) | PLAN row still says "todo" |
| 3 Safety | `task-3-safety` (task 1 merged in, + uncommitted `payments.e2e.ts`, `docs/open-gaps.md`) | Starting the scored suite | **Add O1 + D1 never tests and pairs to the scored suite**, set all 9 flags in `beforeEach`, then `--repeat-each 5 --no-cache` proofs + video | `payments.e2e.ts` misses injection, isolation, targetSize today (all green with them OFF), per Seat 1's flag matrix |
| 4 Integrator | `main` | Root scripts, hand-in README (⏳ rows), checklist, this file | Merge order: 1 → 3 → 2, `npm test` after each | Root `npm test` runs only `payments.e2e.ts`; if `break.e2e.ts` stays a separate file, `app/package.json` (Seat 1) must include it |

## Scope check
- In scope: everything above maps to a rule point, the jury mark or the founder's bonus.
- Optional, only after scored work: EU-language reply marking (WCAG 3.1.2), see PLAN.
- Parked, not on `main`: language/cost eval kit (`lang-extras`), Kuba's demo shop (`origin/e2e-demo`, 2 commits, not part of the hand-in).
- Note: some notes entries are timestamped ahead of the real clock (e.g. "14:20" written at ~13:30). Use git times when in doubt.

## API key spend
Coding agents run on personal subscriptions. The hackathon key is for the app and the e2e runs. Seat 4 has spent < $0.20 in total and makes no model calls while integrating except one `npm test` (Haiku, cents) after each merge.
