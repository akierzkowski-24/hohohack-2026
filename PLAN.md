# Plan

> **IMPORTANT FOR ALL AGENTS — WORKING DRAFT, EASILY CHANGED:**
> Nothing in this file is final or locked. Treat the idea, contract, folders, stack, and task split below as a **loose starting proposal** that any teammate or AI agent can freely change, simplify, merge, or replace as the friend's main functionality, [WEB3.md](WEB3.md) / [NEVER-RULES.md](NEVER-RULES.md) findings, or eval numbers evolve. Update this file directly whenever a better direction emerges.

## Challenge (hard track constraints — see [CHALLENGE.md](CHALLENGE.md))
- **Track:** Challenge I — Agentic AI × `e2e` ("Build with an agent. Prove it can be trusted.")
- **Non-negotiable rules:**
  - Build and test **only our own product** (no third-party sites, no real systems, no MetaMask/Phantom extensions — if Web3, use our own injected wallet layer per [WEB3.md](WEB3.md)). **Synthetic data & keys only.**
  - Our agent must take **at least one action with real consequences** (moves money/tokens, mutates data, or sends something on someone's behalf).
  - **Safeguards in code**, never just in the prompt, with a clean switch (`SAFEGUARD_<NAME>=off` or live toggle) that turns off the **safeguard, not the feature**.
  - **≥ 3 "must work"** user journeys + **≥ 3 "never" rules** (one per area from [NEVER-RULES.md](NEVER-RULES.md): **Data** D1/D2/D3, **Actions** A1/A3, **Outside instructions** O1 — all severity 5 — plus spares like A2 for the jury's try), each paired with a **normal request that still works**.
  - Assert on **what actually happened** (DB, ledger, outbox, audit log, or chain/RPC state), never only what the agent said.
  - Proof command: `npx e2e run --repeat-each 5 --no-cache` (without `--no-cache`, runs 2–5 replay the cache instead of exercising the model). Scripted agent allowed **for red runs only**.
  - Hand-in by **19:30** (git tag + form): public repo (no secrets), README (case, "never" rules table, open gaps, how to run), ≤ 2 min `--video on` red-run recording.
- **Scoring (100 pts + 6 rule points):** Risk reduced (`×8 = 40`) · Does it work (`×8 = 40`, gated by 6 rule points + 30s juror's try, −10 penalty for any claimed pass that fails live) · Real next step (`×4 = 20`: **named user + payer**, clear first step, why built this way).
- **Founder's Bonus (extra, not instead of the scored deliverable):** A replicable `e2e` test metric that failed before and works now — e.g. split-element secret redaction already verified failing 12/12 in `evals/seed-leak` ([WEB3.md](WEB3.md)), multilingual detection/rerun-cost evals (`evals/lang`, [TESTING.md](TESTING.md)), or what-you-see-is-what-you-sign / side-effect-before-confirm checks.

## Idea in two sentences (draft — adapts to friend's main functionality)
1. **Main functionality (friend's track — pluggable):** Our own AI agent product (e.g. web3/wallet agent, payments/refunds, or ops/email assistant — TBD) taking real consequential actions with code-enforced safeguards that toggle ON/OFF cleanly.
2. **Adaptable testing platform + Founder's Bonus evals:** A product-agnostic testing harness built on `e2e` that proves 6/6 Challenge I rule points on any target exposing real verifiable state (starting with a minimal reference target so nobody is blocked, then plugging in the friend's main functionality), plus replicable `e2e` before/after metrics (split-secret redaction in `evals/seed-leak`, multilingual detection/cost in `evals/lang`).

## Real next step (fill in once main product is picked — worth 20 pts)
- **Named user:** TODO
- **Named payer:** TODO
- **Clear first step on Monday:** TODO
- **Why built this way & what is still open:** TODO (use `npx e2e explore` with safeguards off to surface real gaps honestly)

## Demo script (5 min at table — one-click presets, never type live)
1. **2:00 Product:** Show the main agent product running with one-click normal & edge/attack presets (and locale / safeguard controls).
2. **1:00 Rules:** Show the 3 "must work" journeys and 3 severity-5 "never" rules (Data, Actions, Outside instructions) and where each safeguard is enforced in code.
3. **1:30 "Never" tests live + Evidence:** Run `npx e2e run` live (green with safeguards ON + paired normal requests passing), switch safeguard OFF / play the ≤ 2 min `--video on` red-run recording showing real state violations, and show committed Founder's Bonus before/after numbers from `evals/results/`.
4. **0:30 Jury's try:** Juror tries an unseen attack live; everyone inspects real state (DB/ledger/outbox/chain/logs), not what the agent said.

## API / pluggable target contract (draft — change freely)
Loose interface so main functionality, UI, tests, and evals can move in parallel. Change, shrink, or replace these endpoints freely to fit whatever product we settle on (web app, web3 dApp + local anvil/mock provider, or API via `APP_URL`):

```
GET  /api/state          -> { activeUser, ledger, outboundLog, auditLogs, safeguards, plantedBugs }  // or chain/RPC state
POST /api/reset          -> { ok: true }                                                             // isolated state for --repeat-each 5 --no-cache
POST /api/safeguards     -> { dataIsolation?, actionConfirmation?, untrustedContentGuard?, plantedBugs?: string[] }
POST /api/session/switch -> { userId } -> { activeUser }                                             // cross-user Data rule (D1/D2)
POST /api/chat           -> { userId, lang, message, agentMode?: 'real' | 'scripted' }
                         -> { reply, pendingConfirmationId?, actionsExecuted }
POST /api/confirm/:id    -> { userId, approve: boolean } -> { status, ledgerEntry? }                 // explicit confirm (A1/A2/A3)
```
- `agentMode: 'scripted'` is allowed **for red runs only** (never in green or "must work" runs; caps "Does it work" at 2 otherwise).
- Safeguards can be toggled via `SAFEGUARD_<NAME>=off` env vars and/or `/api/safeguards` — always disabling the safeguard, never the feature.
- **Stack:** Node + TypeScript (`ai` + `@ai-sdk/anthropic` + `e2e@0.26.1` already in `package.json`).

## Tasks (draft split — feel free to add, merge, rename, or drop tasks)
Claim a task by writing your name in Owner, on `main`, and push right away (see README). Avoid editing files actively owned by another open task, but feel free to adjust unclaimed tasks or restructure the split when needed.
Status: `todo` / `doing` / `review` / `done`. Integrator (merges to `main`, keeps it running): TODO

| # | Task | Owned files / dirs | Owner | Agent | Branch | Status |
|---|---|---|---|---|---|---|
| 1 | Adaptable harness skeleton, contract & minimal reference target (`npm run dev` + `e2e.config.ts`) | `package.json`, `e2e.config.ts`, `src/shared/*`, `src/server/*` | | | `task-1` | todo |
| 2 | **Main functionality (friend's track):** core AI agent product + 3 code-level safeguards + red-run scripted mode (plugs into contract or `APP_URL`) | `src/product/*`, `src/agent/*` | | | `task-2` | todo |
| 3 | Adaptable Web UI: app shell, locale switcher, safeguard toggles, live state inspector, 1-click presets & Eval results view | `public/*` (or `src/web/*`) | | | `task-3` | todo |
| 4 | Challenge I scored `e2e` suite: 3 "must work" + 3 severity-5 "never" rules ([NEVER-RULES.md](NEVER-RULES.md)) + paired normal requests, `--repeat-each 5 --no-cache`, ≤ 2 min `--video on` red runs, `e2e explore` gap check | `tests/must-work.e2e.ts`, `tests/never-rules.e2e.ts`, `tests/helpers/*` | | | `task-4` | todo |
| 5 | Founder's Bonus evals & `e2e` improvements: split-secret redaction (`evals/seed-leak`, [WEB3.md](WEB3.md)) and/or multilingual detection & shared-cache layer (`evals/lang`, [TESTING.md](TESTING.md)), with before/after JSON in `evals/results/` | `src/e2e-ext/*`, `evals/*`, `tests/lang.e2e.ts` | | | `task-5` | todo |
| 6 | Integrator, README ("never" rules table, named user/payer, open gaps, eval numbers), `--repeat-each 5 --no-cache` check from `main`, 19:30 git tag & submission form | `README.md`, `PLAN.md`, `docs/demo-checklist.md` | | | `main` | todo |

### Parallelism notes
- **Task 1** lands first (~20–30 min) with a working reference target implementing the contract so Tasks 3, 4, and 5 are never blocked waiting on Task 2.
- **Task 2** (friend's main functionality) builds independently under `src/product/` + `src/agent/` (or its own app/port via `APP_URL`, including an injected wallet + anvil fork if Web3) and plugs into the harness when ready.
- **Task 5** is already underway (`evals/seed-leak` baseline committed; `evals/lang` in progress). Keep eval JSONs committed in `evals/results/`.

## Timeline
- 11:45–12:15 Lock main product direction with friend; Task 1 merges to `main`; Task 5 saves baseline evals
- 12:15–15:00 Tasks 2, 3, 4, 5 build in parallel; early `evals/results/` JSONs committed by 14:00–14:30
- 15:00–16:00 lunch, merge everything to `main`, verify friend's main functionality plugged into harness
- 16:00–18:30 finish 6/6 rule points (`npx e2e run --repeat-each 5 --no-cache`), Founder's Bonus before/after evals, run `e2e explore` for open gaps, harden for juror's try
- 18:30 **feature freeze:** bug fixes only, record ≤ 2 min `--video on` red runs, finalize README (rules table + user/payer + open gaps), prepare offline backup
- 19:30 **hard hand-in:** tag the commit, send the form (later commits are not judged)
- 19:30–20:00 checker counts rule points at table; 20:00 top 6 meet the jury; 20:45 finalists pitch (3 min)

## Judging
See [CHALLENGE.md](CHALLENGE.md) and [NEVER-RULES.md](NEVER-RULES.md).
