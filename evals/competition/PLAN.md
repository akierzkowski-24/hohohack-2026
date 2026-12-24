# Plan: beat the competition, and prove it

Goal: an accessibility audit that finds more real barriers with fewer false alarms than any other engine, without AI wherever a rule can decide. AI is measured separately, on the same pages.

## Fairness rules

1. **Twins.** Every test is two pages: one with a single barrier, one fixed and otherwise the same. A tool catches a barrier only if it reports a confirmed failure at that place on the bad page and not on the good one. Anything it reports on a good page is a false alarm.
2. **Blind.** The author of the test pages does not read our rules. The authors of the rules do not read the test pages.
3. **Held out.** Half the pages are `holdout`. Misses there are counted, never used for tuning.
4. **First run is kept.** The blind first score is reported next to the score after tuning.
5. **A test we did not write.** The W3C ACT Rules test cases are run too.
6. **Everyone gets the same page**, the same browser, the same viewport and their own confirmed failures only ("needs review" is counted separately).

## Layout (each owner writes only their own files)

| Files | Owner |
|---|---|
| `evals/competition/cases/<id>/{bad,good}.html`, `cases/cases.json` | Test author |
| `evals/competition/{run,engines,act}.mjs`, `package.json` | Harness |
| `contrib/e2e-to-be-accessible/rules/behaviour.mjs` + `behaviour.test.mjs` | Keyboard and widgets |
| `contrib/e2e-to-be-accessible/rules/visual.mjs` + `visual.test.mjs` | Pixels and layout |
| `contrib/e2e-to-be-accessible/rules/content.mjs` + `content.test.mjs` | Forms, ARIA, links, time, several pages |

Not to be edited: `audit.mjs`, the patch, `evals/results/*`, `docs/*`, `app/*` (another session is working there).

## Contract: `cases.json`

```json
[{ "id": "neutral-slug", "split": "dev|holdout", "kind": "rule|judgement", "wcag": "2.1.1", "target": "css selector of the barrier on both pages",
   "barrier": "what is wrong", "who": "who is blocked", "source": "WCAG failure or technique, or the Understanding page" }]
```
`kind`: `rule` when a program can decide it by looking at or using the page, `judgement` when it takes understanding of meaning.
Pages are self-contained, look like real product pages, and hold no hint (no comment, title, class or file text naming the barrier).

## Contract: rule modules

```js
export const rules = [{ id: 'kebab-name', wcag: '2.1.1', mutates: true, run: async (page, { signal }) => findings }];
// finding: { rule, wcag, selector, element, detail, certainty: 'fail' | 'review' }
```
`page` is a playwright-core page, already loaded. `mutates: true` means the rule clicks, types or changes the page, so the caller gives it a fresh page. `selector` is a unique CSS selector; `detail` tells a developer what is wrong and how to fix it. `review` is for anything not certain; a wrong `fail` is worse than a miss. No AI, no new dependency. A rule must never submit data: abort any non-GET request while probing.

## Phases

1. In parallel: test pages, harness, three rule modules.
2. First blind run of everything. Keep the score.
3. In parallel: tune on `dev` misses and false alarms; blind AI judges on the same pages (shuffled, no labels).
4. Final run, held-out score, real-site false-alarm check, write-up.

## Status (for other sessions; updated as modules finish)

"Finished" means its own test passes and its real-site false alarms were checked. Until then, treat a file as changing.

| Module | State | Covers, so don't write it twice |
|---|---|---|
| `rules/behaviour.mjs` | its author reports the test passes (66/66, 23.12); not re-run by a second party yet, may still be tuned | keyboard traps, custom controls that ignore keys, dialogs and focus return, stale or missing state, action on press, hover content, drag only, silent messages, `states(page)` (up to 12). Checked on gov.uk, Wikipedia and BBC only. Slow: 15-40 s a page. Leaves out forms and buttons named like buy, delete or accept unless the page is local. No iframes |
| `rules/visual.mjs` | test passes (55/55, re-run 23.12 13:24); may still be tuned after the first benchmark | contrast from pixels (pictures, blends, hover, focus, dark mode), non-text and focus-ring contrast, 200% text, loss at 320 px, overlapping text, reading order, links told apart only by colour, flashing. Main frame, Chromium only. Slow: 10-43 s a page |
| `rules/content.mjs` | test passes (137 pages, 23.12 13:21); may still be tuned after the first benchmark | form errors, broken ARIA references, group names, lists/tables/headings made of divs, bad alt text, language, titles, repeated names, instructions by colour or place, timeouts, media, several pages (`siteRules`). No shadow DOM; `siteRules` and `form-errors` not tried on real sites |

Not covered here: label-in-name (2.5.3), shadow DOM in the patch, hand checks of real-site findings, more sites and inner pages. The "token-heavy jobs" run owns those.
Paths stay in the main folder, uncommitted for now: a separate worktree has to read them from there.

**23.12: tuning is finished.** All three modules pass their tests (145, 66 and 83 pages, re-run after the last change) and `audit.mjs --deep` runs them. Scores: [`RESULTS.md`](RESULTS.md). The states in the table above are from before tuning.

For whoever owns the patch: on 225 W3C ACT examples our 24 rules wrongly failed 16 good pages, 12 of them through `landmarks` (axe-core: 1 of 115 good pages). Many examples are fragments, not whole pages, so decide first whether that is a fault. To see it: `node act.mjs` in this folder. Not being worked on here.

## Phase 2, from 24.12.2026: catch by rule what AI catches

**Why.** On 15 real pages AI judges found 185 confirmed barriers and our rules 93; 112 were found by AI only (night job of 23-24.12, every claim checked by hand). Few of the 112 need an understanding of meaning. Most can be decided by using the page: names and roles inside opened menus and dialogs, toggles that never say whether they are open, focus that disappears when tabbing backwards, content shown on hover that Escape does not close, headings that are only bold text. 99 of the 112 sit on pages where a rule ran out of time.

**What.** New files only, because the night job is changing `behaviour.mjs`, `visual.mjs`, `content.mjs` and the patch in its own worktree:

| File | Finds |
|---|---|
| `rules/walk.mjs` | what Tab and Shift+Tab show: focus hidden, invisible, off screen or sent to hidden elements |
| `rules/opened.mjs` | opens menus, dialogs and toggles, then checks name, role, state, focus and Escape; controls only a mouse can use; messages nobody announces |
| `rules/looks.mjs` | contrast of placeholders, badges, icons and see-through layers, text cut at 320 px or with wider spacing, links told apart by colour, endless movement |
| `rules/texts.mjs` | fake headings, icons and pictures without text, names that are placeholders, file names or symbols, visible words missing from the name, text in another language |
| `rules/meaning.mjs` and `audit.mjs --ai` | Haiku, only for what is left: text inside pictures, labels that say something else, and a yes or no on findings a rule marks `review` |

**How it is measured.** Five of the 15 pages (32 of the 112 barriers) are kept from the authors. Scores: barriers caught on the ten open pages (tuned), on the five closed pages (blind), new false alarms on the closed pages checked by hand, and one run on the held-out half of `cases/`, which stays unopened. Haiku runs as a subagent; the project's API key is not used without the user's yes, since it costs money.

**Order.** 1. The four rule files, in parallel. 2. Connect them. 3. Haiku on what is left. 4. Scores, then `RESULTS.md`. 5. Merge with the night job's branch: only `audit.mjs` and the contrib `README.md` overlap.
