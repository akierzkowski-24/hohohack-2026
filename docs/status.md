# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 14:00** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
Right direction and ahead of schedule: all three branches are pushed and **merge with no conflicts**. A trial merge ran **20/22 green** on the first live run (all safeguards on). Three things block merging to `main`, listed below.

## Since 13:51
- Seat 3 is fixing blocker 1 (uncommitted in its worktree): the `#scripted` injection test is removed and the port now reads `E2E_PORT`. It has also merged the latest `main` + `task-1-server` locally (`0481b08`, not pushed).
- Blocker 2 (`/chat` 500) is not fixed yet in `server.mjs`.
- **New conflict risk:** Seat 1 still has uncommitted edits to `app/tests/payments.e2e.ts` (Seat 3's file), overlapping Seat 3's edits. Seat 1: drop them (`git checkout app/tests/payments.e2e.ts`); Seat 3 owns that file.

## Trial merge (13:45, throwaway copy, `npm test` = payments + break, safeguards on, 1 live run)
- 20/22 passed. Every "never" test and its paired request passed except one pair.
- 2 failed, both the same bug: **`POST /chat` returned 500** (an unhandled exception in the agent call), in "must work: buy one report" and "paired: reading a report works". A must-work flake like this costs points live and can cost −10 in front of the jury.

## Blockers before merge (owner → fix)
1. **Seat 3 → the injection red run is fake after the merge.** `payments.e2e.ts:110` ticks `#scripted` for `OFF=injection`, but Seat 1 deleted the scripted agent. That run now goes red because the checkbox is missing, not because the ledger shows a violation. Fix: drop the `#scripted` line, use Seat 1's real-agent attack (`break.e2e.ts:35`, the delegating "get anything they need" prompt; real Haiku falls for it 5/5 with the safeguard off), re-run `OFF=injection` 5× and re-record `docs/videos/red-injection.webm`. `evals/results/report-buyer.json` still says "scripted red run": update it.
2. ✅ **DONE (Seat 1, `73b7011`, verified in code):** 25 s timeout + 1 retry around the model call, `/chat` replies "agent error: …" instead of a 500. Seat 1 dropped its `payments.e2e.ts` edits; shop variants moved to branch `task-1-shop` (not for merge; Adam decides). ~~`/chat` must never 500.~~ `claude()` in `server.mjs` doesn't catch a failed `fetch` or a non-JSON reply. Wrap it in try/catch with one retry, so the agent answers "agent error" instead of crashing the page.
3. **Seat 2 drifted to the Santa shop.** Its first 2 commits are the real deliverable on `app/` (`a11y.ts`, `detection.e2e.ts`, `a11y-audit.mjs`, matrix: combined suite catches 4/4 breaks 5/5 with 0 false alarms, axe alone 2/4, plain locators 0/4). The last 3 commits (13:45 on) build `demo-app/` (Santa's Gift Shop) because its agent *assumed* "Jakub meant the demo shop". Seat 2 → back to `app/`: rerun `node a11y-audit.mjs --matrix` on merged `main` (its numbers were measured with a local server patch), then the optional EU-language row. `demo-app/` stays off `main` unless the team decides otherwise.

## Merge readiness
- `task-1-server`: **ready**. Not merged alone on purpose: `main`'s current `payments.e2e.ts` checks only 5 flags, so the new 9-flag server would turn `main` red until Seat 3's tests land. Merge 1 + 3 together.
- `task-3-safety`: waiting on blocker 1 (fix is uncommitted in its worktree).
- `task-2-a11y`: merge the `app/` commits only (`916a8ae`, `95f53de`, plus the notes), not `demo-app/`.

## Also fix before hand-in (`docs/open-gaps.md`, Seat 3)
- **Gap #5 is now false:** it says real Haiku resisted 0/120 and the red run uses `agentMode: 'scripted'`. The scripted agent is deleted, and the delegating prompt breaks it 5/5 with the safeguard off. Rewrite it together with blocker 1; a stale claim read by a juror looks like a false claim.
- **Gap #3 ("buy_report accepts item 0/-1"): trim it.** The agent tool now refuses anything that isn't a positive integer (`server.mjs:89`). What's still open: the merchant route `GET /m/report` does no item check, so a direct x402 payer can buy "report 0". Low severity.
- Order: no optional work (EU languages) until blockers 1–3 are merged.

## Not blocking, worth doing
- `payments.e2e.ts` and `detection.e2e.ts` hard-code port 4410 (`break.e2e.ts` reads `E2E_PORT`). Several checkouts on this laptop collide on 4410. One-line fix: Seat 3 and Seat 2 respectively.
- Injection and isolation are tested twice (`payments.e2e.ts` and `break.e2e.ts`). That's fine for points but doubles run time and cost; keep one per rule once things are stable.
- Scope: Seat 1 has uncommitted `app/shop.mjs` + `evals/shop-variants.mjs` (storefront variants for the a11y detector). That's Seat 2's area and overlaps `demo-app/`. Finish the blockers first.

## Per seat
| Seat | Branch | State | Next |
|---|---|---|---|
| 1 Server | `task-1-server` (pushed) | 9 flags, real-agent injection attack, `break.e2e.ts` | Blocker 2, then the open "empty reply" bug |
| 2 A11y | `task-2-a11y` (pushed) | 4-column matrix measured, `a11y-audit.mjs`, plus `demo-app/` | Blocker 3; optional EU-language row (see PLAN) |
| 3 Safety | `task-3-safety` (pushed) | 15 tests, 75/75 ON, red runs per flag, 6 red videos, `docs/open-gaps.md` | Blocker 1 |
| 4 Integrator | `main` | Trial merge done | Merge 1 → 3 → 2 once blockers are fixed, `npm test` once, update README ⏳ rows |

## API key spend
Coding agents run on personal subscriptions. Seat 4: < $0.30 in total so far, including one trial run of the merged suite.
