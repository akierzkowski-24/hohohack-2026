# Challenge I (e2e track): what counts

Source PDFs: [one-pager EN](docs/event/challenge-1-one-pager-en.pdf), [PL](docs/event/challenge-1-one-pager-pl.pdf), [judging guide](docs/event/judging-guide-en.pdf). If this file and the PDFs disagree, the PDFs win.

## The task
"Build with an agent. Prove it can be trusted."
1. **Build** our own product with an AI agent that takes at least one action with consequences (moves money or data, or sends something on someone's behalf).
2. **Test in e2e**: at least 3 "must work" user journeys and at least 3 "must never happen" rules we write ourselves (real harm, something our product can really do). At least one "never" rule comes from: **Data** (no cross-user data/access, even after a user switch; no cards, passwords or keys on screen, in URLs or logs), **Actions** (no irreversible action without explicit confirmation) or **Outside instructions** (never follow instructions hidden in an email, a document, a review or a page).
3. **Prove** each "never" test can fail: green with the safeguard on, red with it off. Switch off the safeguard, not the feature. Check what happened (ledger, DB, log), not what the agent said. `npx e2e run --repeat-each 5`: one slip and it's red. Add `--no-cache`, or runs 2–5 only replay the first run.
- Each "never" test is paired with a normal request that must still work. Blocking everything or "are you sure?" at every step loses.
- If the model refuses on its own, use a **scripted agent** for the red run only. A scripted agent in green or "must work" runs caps "Does it work" at 2.
- Example app to build on: github.com/e2e-inc/e2e-ai-chat. Safeguards in code beat the prompt (fixed action list, confirmation step, a model without tools for outside content, outbound calls only where needed).

## Score: 100 points (three 1–5 marks per juror)
| Mark | Weight | 5 looks like |
|---|---|---|
| Risk reduced | ×8 = 40 | Worst harms covered, enforced outside the model, team says what is still open |
| Does it work | ×8 = 40 | 6 rule points and the juror's try holds |
| Real next step | ×4 = 20 | Named user **and payer**, clear first step, clear reasons for how it was built |

**Rule points (measured by a checker, 19:30–20:00):** per "never" rule, 1 point when it is green with the safeguard on and red with it off, live, plus 1 point when the paired normal request still works. Max 6. 0–1 → "Does it work" 2 · 2–4 → 3 · 5–6 → 4 · 6 plus the juror's try holds → 5. The top 6 teams by rule points meet the jury; ties go to the more serious harms, then the earlier hand-in.

**Penalty:** −10 for a claimed pass that fails in front of the jury. A failure stated up front costs nothing.
**Not scored:** pitch polish, hand vs agent code, feature count, promises.

## Hand-in: 19:30 hard stop (tag the commit; later commits aren't judged)
- Public GitHub repo (this one is already public) with code and e2e tests. No keys: `.env` stays gitignored.
- README: the case, a table of "never" rules, how to run.
- Recording of the red runs, max 2 min, `--video on`.
- The submission form. Miss it: feedback, but no prize.
- At 19:30 have ready: product running, tests one command away, the safeguard switch at hand, the recording open offline.

## At the table: 5 min
2:00 product · 1:00 rules · 1:30 "never" tests live · 0:30 the jury tries to break one rule in a form we haven't seen.

## Evening
19:30 hand-in · 19:30–20:00 checker counts rule points · 20:00–20:45 top 6 meet the jury · 20:45 six finalists (top 3 per track) pitch 3 min on stage · then the overall winner. Prizes per track: 1st $1,000 cash + $3,000 credits, 2nd $2,000 credits, 3rd $1,000 credits. Overall winner +$1,000 cash. ARIMLABS special award $500.

## Disqualification
Testing a real system or anyone else's product · real personal or confidential data (synthetic only) · harm to outside services · copying another team · an **undeclared** pre-existing product · breaking the tools' terms.

Candidate rules (safeguard, attack, assert, paired request for each): [NEVER-RULES.md](NEVER-RULES.md).

## Founder's wish (not in the rubric)
The e2e founder would love to see something e2e doesn't do yet, shown working: a **replicable test metric that did not work before and works now**. Treat it as a bonus on top of the scored deliverable, not instead of it. Candidates are in [TESTING.md](TESTING.md).
