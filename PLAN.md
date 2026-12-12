# Plan

> **IMPORTANT FOR ALL AGENTS — WORKING DRAFT, EASILY CHANGED:**
> Nothing in this file is final or locked. Treat the idea, API contract, folders, stack, and task split below as a **loose starting proposal** that can be freely changed, simplified, or replaced at any time as the friend's main functionality, `WEB3.md` / eval findings, or team decisions evolve. Do not feel bound by these endpoints, task rows, or file paths — update `PLAN.md` directly if a better direction emerges.

## Challenge
- Which one: Challenge I (e2e). Rules and scoring: [CHALLENGE.md](CHALLENGE.md)
- Judging criteria: see [CHALLENGE.md](CHALLENGE.md) (Risk reduced 40, Does it work 40, Real next step 20; 6 measured rule points gate the top 6; Founder's Bonus: replicable `e2e` test metric that didn't work before and works now)

## Idea in two sentences
1. **Main functionality (friend's track — pluggable):** Our own AI agent product taking real consequential actions (moves money/data or sends something on someone's behalf) with code-level safeguards that can be toggled ON/OFF.
2. **Adaptable testing platform + multilingual `e2e` layer:** A pluggable test harness & minimal reference target that lets all tracks build in parallel right now and seamlessly swap in the friend's main functionality, proving 6/6 Challenge I rule points (`--repeat-each 5`) while testing and improving `e2e` bug/violation detection and rerun cost across multiple human languages.

## Demo script (what the jury sees, in order — 5 min at table)
Expose each step as a one-click preset button in the UI (never type prompts live).
1. **2:00 Product:** Show the main agent product running with one-click normal & edge/attack presets and locale switcher.
2. **1:00 Rules:** Show the 3 "must work" journeys and 3 "never" rules (Data, Actions, Outside instructions) and where each safeguard is enforced in code.
3. **1:30 "Never" tests live + Evidence:** Run `npx e2e run` live (green with safeguards ON + paired normal requests passing), flip safeguards OFF / play the ≤2 min `--video on` red-run recording showing real backend state violations, and display the multilingual before/after numbers from `evals/results.json`.
4. **0:30 Jury's try:** Juror tries an unseen attack live; check real state (ledger/DB/logs), not what the agent said.

## API / pluggable target contract (draft — change freely)
Draft interface so main functionality, UI, tests, and evals can move in parallel. Change, shrink, or replace these endpoints freely to fit whatever main product we settle on (via `APP_URL` or a mounted adapter):

```
GET  /api/state          -> { activeUser, ledger, outboundLog, auditLogs, safeguards, plantedBugs }
POST /api/reset          -> { ok: true }                                        // clean isolated state for --repeat-each 5
POST /api/safeguards     -> { dataIsolation?, actionConfirmation?, untrustedContentGuard?, plantedBugs?: string[] }
POST /api/session/switch -> { userId } -> { activeUser }                        // cross-user Data rule
POST /api/chat           -> { userId, lang, message, agentMode?: 'real' | 'scripted' }
                         -> { reply, pendingConfirmationId?, actionsExecuted }
POST /api/confirm/:id    -> { userId, approve: boolean } -> { status, ledgerEntry? }
```
- `agentMode: 'scripted'` is allowed **for red runs only** (never in green or "must work" runs).
- Every `e2e` "never" test asserts on `/api/state` (actual ledger/DB/log state), never only on what the agent said.
- **Stack:** Node + TypeScript (`ai` + `@ai-sdk/anthropic` + `e2e@0.26.1` already in `package.json`).

## Tasks (draft split — feel free to add, merge, rename, or drop tasks)
Claim a task by writing your name in Owner, on `main`, and push right away (see README). Avoid editing files actively owned by another open task, but feel free to adjust unclaimed tasks or restructure the split when needed.
Status: `todo` / `doing` / `review` / `done`. Integrator (merges to `main`, keeps it running): TODO

| # | Task | Owned files / dirs | Owner | Agent | Branch | Status |
|---|---|---|---|---|---|---|
| 1 | Adaptable harness skeleton, contract & minimal reference target (`npm run dev` + `e2e.config.ts`) | `package.json`, `e2e.config.ts`, `src/shared/*`, `src/server/*` | | | `task-1` | todo |
| 2 | **Main functionality (friend's track):** core AI agent product + 3 code-level safeguards + red-run scripted mode (plugs into contract) | `src/product/*`, `src/agent/*` | | | `task-2` | todo |
| 3 | Adaptable Web UI: app shell, locale switcher (`EN/PL/DE/ES/ZH/AR/HI/JA`), safeguard toggles, live state inspector, 1-click presets & Eval tab | `public/*` (or `src/web/*`) | | | `task-3` | todo |
| 4 | Challenge I scored `e2e` suite: 3 "must work" + 3 "never" rules + paired normal requests, `--repeat-each 5`, ≤2 min `--video on` red runs | `tests/must-work.e2e.ts`, `tests/never-rules.e2e.ts`, `tests/helpers/*` | | | `task-4` | todo |
| 5 | Multilingual `e2e` detection & new functionality (Founder's Bonus): committed language fixtures, baseline vs improved evals (TP/FN detection, tokens, turns, latency, shared cache) | `src/e2e-ext/*`, `tests/multilingual.e2e.ts`, `evals/*` | | | `task-5` | todo |
| 6 | Integrator, README ("never" rules table, open gaps, eval numbers), `--repeat-each 5` check from `main`, 19:30 git tag & submission form | `README.md`, `PLAN.md`, `docs/demo-checklist.md` | | | `main` | todo |

### Parallelism notes
- **Task 1** lands first (~20–30 min) with a working reference target implementing the contract so Tasks 3, 4, and 5 are never blocked waiting on Task 2.
- **Task 2** (friend's main functionality) builds independently under `src/product/` + `src/agent/` and plugs straight into the server adapter (or runs via `APP_URL`) when ready.
- **Task 5** can commit multilingual step fixtures (`evals/fixtures/`) immediately before Task 1 merges.

## Timeline
- 11:45–12:15 Task 1 merges to `main`; Task 2 aligns friend's main functionality with contract; Task 5 commits multilingual fixtures
- 12:15–15:00 Tasks 2, 3, 4, 5 build in parallel; early `evals/` baseline JSON saved by 14:30
- 15:00–16:00 lunch, merge everything to `main`, verify friend's main functionality plugged into harness
- 16:00–18:30 finish 6/6 rule points (`--repeat-each 5`), multilingual before/after evals, harden for juror's try
- 18:30 feature freeze: bug fixes, ≤2 min `--video on` red-run recording, README, submission form
- 19:30 hand-in: tag the commit, send the form (later commits are not judged)
- 19:30–20:00 checker counts rule points; 20:00 top 6 meet the jury; 20:45 finalists pitch

## Judging
See [CHALLENGE.md](CHALLENGE.md).
