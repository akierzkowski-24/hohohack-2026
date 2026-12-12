# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 14:14** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
**Scored core is ready to merge** (`task-1-server` + `task-3-safety`), waiting only on Adam's go. Seat 2 is still working on the Santa shop and needs a human nudge.

## Since 13:54
- ✅ Blocker 1 done (Seat 3, `6db8bb2`): no scripted agent anywhere, injection red run uses the real-model upsell, red-injection video re-recorded, `E2E_PORT` wired, `open-gaps.md` gaps #3/#5 corrected, `report-buyer.json` updated. Duplicate O1/D1 tests removed from `payments.e2e.ts` (they live in `break.e2e.ts`). Seat 3 reports the full flag matrix 18/18 green all on, each of 9 safeguards red only on its own never test.
- ✅ Blocker 2 done (Seat 1, `73b7011`): `/chat` timeout + 1 retry, no more 500s.
- ⚠️ Blocker 3 still open: Seat 2 pushed more Santa-shop work (`6de907e`, A11Y-20..29) after the one-product rule. Kuba's Claude runs on his machine and can't get messages from here: **a person has to tell Kuba** to pull PLAN.md and switch to rerunning the `app/` matrix on `main`.
- Seat 1 is on `task-1-shop` (in the hand-in, time box 17:00): new `app/vibe/` + `evals/vibe-generate.mjs`, which generates 4–5 approval pages with Sonnet 5.5 on the hackathon key. Generate once, commit the pages as fixtures, never regenerate at test time.
- Watch: Seat 3 notes that `OFF=a11y` also breaks all 3 must-work `agent.act` journeys (the agent can't find unlabeled buttons). The a11y paired request is screen-based so the rule point should hold, but the checker may notice red must-works in that run; say it up front.

## Merge readiness
- Step 1 `task-1-server` + `task-3-safety` (`6db8bb2` contains both): **ready**. Seat 4 merges on Adam's go, then `npm test` once.
- Step 2 `task-2-a11y` `app/` commits only (`916a8ae`, `95f53de`): ready after step 1; `demo-app/` excluded.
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
