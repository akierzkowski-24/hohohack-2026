# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 15:14** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
**Everything is merged (14:57).** `main` = all of Seat 1, Seat 3 (hardening + 5-run red proofs for all 9 safeguards), Seat 2's `app/` work and `contrib/`. `npm test` on `main`: **27/27** (1 live run). Remaining before the tag: final 27-test 5-run proof at the freeze (Seat 3), Seat 2 matrix re-run on `main`, Adam's call on `demo-app/`.

## Next phase (from 15:10): no new scope
- Seat 1: reply-language fix (WCAG 3.1.2, `lang` on the agent's reply, no new flag), branch `task-1-lang`, time box 16:30. Not pushed yet.
- Someone has a new branch `ui-designs` (local, in the main checkout, uncommitted `server.mjs` edits + `app/tests/vibe-flows.e2e.ts`). Not on origin yet; tell Seat 4 before merging, and keep it to bug fixes / UI.
- Seat 3: final 27-test `--repeat-each 5 --no-cache` proof at the freeze.
- Team: pitch script around 3 rules (confirm, injection, isolation) + the a11y matrix; one-sentence product answer ("a test kit that proves an AI agent's payment approvals can't be tricked and work for everyone; Report Buyer is where we prove it"); check whether the form needs one ≤2 min red-run video (we have 6 separate clips); decide `demo-app/`.

## Still open on the scored side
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
