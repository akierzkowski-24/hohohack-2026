# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 15:34** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
`main` (`96ed251`): everything merged incl. `task-1-lang` (reply `lang`, WCAG 3.1.2 + thinking-signature fix). `npm test` **28/28**. Flag matrix re-run on `main`: each safeguard red only on its own never test. Plan grew at 15:15 (`34d6d7b`): 3 more branches before 17:30, see `docs/demo-checklist.md`.

## Waiting to merge (each: rebased on `main`, `npm test` green, Adam's go)
- `ui-designs` (dark wallet main page, `test:flows` 40/40): reports 28/28 + 24/24 + 40/40 on `main`; a11y matrix re-run on the restyled page, verdicts identical (Seat 4 checked). **Local only, waiting for Adam's go to push.**
- `task-3-hardening2` (CSRF, EIP-3009 expiry/nonce, Unicode/taint, body guard): due 15:45, not pushed.
- `task-1-ui` (audit log + UI polish) and `task-2-a11y-final` (matrix re-run on `main`, label-in-name 2.5.3, `contrib/` EN summary): due 17:30, not pushed.
- Rule: anything not green by 17:30 stays out. Seat 3's final 5× proof must include `OFF=injection` (the taint-lockout changed after its last red proof).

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
