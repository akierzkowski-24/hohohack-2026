# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 14:35** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
**All four merge steps done at 14:30** (core + Seat 2 `app/` + `task-1-shop`). On `main`: `npm test` 18/18, `npm run test:sites` 24/24 (zero-AI checks; setup uses the real agent). README has every number, recomputed from the results files. Kuba pushed `demo-app/` + `contrib/` straight to `main`; Adam is talking to him.

## Still open on the scored side
- **New on `task-3-safety` (not merged):** red-team hardening fixed 3 real bypasses with everything ON: double-click approve paid twice, 3 parallel approves beat the $1 budget ($1.20), and `/chat {userId:'alice'}` while signed in as Bob leaked Alice's report. Plus Polish ranges ("od 1 do 5") in the item parser and 3 regression tests. Proof: **105/105 (21 tests × 5 live, `--no-cache`)**. One small conflict with `task-1-fix` in `server.mjs` (both added an empty-reply fallback; keep main's, it says what was bought). **Seat 4 merges on Adam's go.**
- Seat 3 still has uncommitted edits to `app/server.mjs` (Seat 1's file; Seat 1 is done, so fine, but commit them before the next merge).
- Kuba pushed `contrib/` work to `main` again (`e26c48e`: `toBeAccessible()` 18 rules, 7/7 broken red, 7/7 fixed green). Founder's-bonus material; still no re-run of the `app/` matrix on `main`.
- ✅ 14:35: `task-1-fix` merged (empty-reply bug: thinking used all of `max_tokens: 400`; now 1500 + fallback text). `npm test` on `main` 18/18. **Seat 3: update `docs/open-gaps.md` gap #6**, the empty reply is fixed (keep the preset double-submit part).
- **Injection (O1) has only 2 runs** (on 2/2, off 0/2), not 5. Seat 3: `OFF=injection npm run test:proof` on `main` and update `report-buyer.json`. Same for `targetSize` (red in the 1-run matrix only).
- Seat 2: re-run `cd app && node a11y-audit.mjs --matrix` on `main` (current numbers used a pre-merge server patch).
- Everyone: branch from / rebase onto `main` now (Seat 1's `task-1-shop` too).

## Since 13:54
- ✅ Blocker 1 done (Seat 3, `6db8bb2`): no scripted agent anywhere, injection red run uses the real-model upsell, red-injection video re-recorded, `E2E_PORT` wired, `open-gaps.md` gaps #3/#5 corrected, `report-buyer.json` updated. Duplicate O1/D1 tests removed from `payments.e2e.ts` (they live in `break.e2e.ts`). Seat 3 reports the full flag matrix 18/18 green all on, each of 9 safeguards red only on its own never test.
- ✅ Blocker 2 done (Seat 1, `73b7011`): `/chat` timeout + 1 retry, no more 500s.
- ⚠️ Blocker 3 still open: Seat 2 pushed more Santa-shop work (`6de907e`, A11Y-20..29) after the one-product rule. Kuba's Claude runs on his machine and can't get messages from here: **a person has to tell Kuba** to pull PLAN.md and switch to rerunning the `app/` matrix on `main`.
- Seat 1 is on `task-1-shop` (in the hand-in, time box 17:00): new `app/vibe/` + `evals/vibe-generate.mjs`, which generates 4–5 approval pages with Sonnet 5.5 on the hackathon key. Generate once, commit the pages as fixtures, never regenerate at test time.
- Watch: Seat 3 notes that `OFF=a11y` also breaks all 3 must-work `agent.act` journeys (the agent can't find unlabeled buttons). The a11y paired request is screen-based so the rule point should hold, but the checker may notice red must-works in that run; say it up front.

## Merge readiness
- Steps 1 + 2: ✅ merged.
- Step 3 `task-1-shop`: by 17:00.

## Per seat
| Seat | Branch | State | Next |
|---|---|---|---|
| 1 Server | `task-1-server` done; now `task-1-shop` | 9 flags, real-model injection attack, `break.e2e.ts`, no 500s | Shop variants + vibe pages, hand-verified, merged by 17:00; open "empty reply" bug |
| 2 A11y | `task-2-a11y` | `app/` matrix done (combined 4/4 caught, 0 false alarms); still adding to `demo-app/` | **Stop demo-app**, rerun `node a11y-audit.mjs --matrix` on `main` after step 1, then optional EU-language row |
| 3 Safety | `task-3-safety` | Blocker fixed, matrix 18/18 green, 9 videos/red runs, open-gaps corrected | After merge: final `--repeat-each 5 --no-cache` proof on `main`, jury-try hardening |
| 4 Integrator | `main` | Waiting for Adam's go on step 1 | Merge, `npm test` once, update README ⏳ rows |

## Time
4h15m to the 18:30 freeze, ~5h to the 19:10 tag. Core is on track; shop work is time-boxed to 17:00.

## API key spend
Coding agents run on personal subscriptions. Seat 4: < $0.30 so far. Seat 1's page generator uses Sonnet 5.5 once per page (cents).
