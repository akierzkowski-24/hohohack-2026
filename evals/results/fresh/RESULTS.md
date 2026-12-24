# Fresh sites: the audit against hand checks, and against AI judges (24.12.2026)

60 pages on 32 sites that appear nowhere else in this repo, chosen before any rule ran on them; rules frozen (`frozen.txt`). 55 pages could be audited, in their first state with the cookie banner open. Every finding got a verdict by hand on the live page (`verdicts/`): 2,185 of 3,479 were tested themselves, the rest inferred from tested ones of the same kind. The coordinator re-checked a random 91 of the verdicts with a separate script; about 80 of the elements could still be found, and the facts agreed for all of them. Four questions that two checkers had judged differently were settled the same way everywhere, each time against us (`adjudicated.json`).

## 1. Blind score
Share of false alarms among findings that could be decided (12 could not).

| | Findings | Real | False alarm | Share | Share if judgement calls count as real |
|---|---|---|---|---|---|
| Whole report with `--deep` | 3,479 | 2,712 | 755 | **21.8%** | 14.8% |
| Whole report without `--deep` | 3,176 | 2,525 | 639 | 20.2% | 13.0% |
| Our 25 rules | 2,415 | 2,149 | 254 | 10.6% | 9.6% |
| Our `--deep` modules | 303 | 187 | 116 | 38.3% | 33.7% |
| Ours without `focus-obscured` | 1,308 | 949 | 350 | 26.9% | 24.1% |
| What only axe-core reported | 761 | 376 | 385 | 50.6% | 23.8% |

How to read it:
- `focus-obscured` is 1,410 of the findings: one cookie banner hides every control behind it. It flatters the totals, so the row without it is the fairer number for our rules. Per page, the median share is 29.4% for the whole report and 23.3% for ours.
- "What only axe-core reported" leaves out all that both tools found, so it is not axe-core's own false-alarm rate.
- Judgement calls: markup that breaks the ARIA specification but that Chromium repairs, a missing main landmark on a page with headings, a card's heading as context for its link, and the like (`score.mjs` lists them, `judgement-calls.json` for the comparison pages). Other browsers were not checked.
- 46 of the 60 false `target-size` findings rest on the exception for an equivalent link on the same page. For 37 of them the other link is in view at once, for 9 it is in a closed menu.
- One browser (Chromium), no real screen reader.

## 2. Rules against AI judges
16 of the pages. Eight AI judges, two pages each, saw the source, a screenshot, the accessibility tree and the live page, but not our findings, rules or each other. All claims were shuffled and checked by hand with the source hidden. usa.gov had no claim from either side, so 15 pages count.

| | Our audit | AI judges |
|---|---|---|
| Claims | 233 (1,419 elements) | 196 |
| Real | 161 | 186 |
| False alarm | 72 (31%) | 9 (5%) |
| Unconfirmed | 0 | 1 |
| Distinct real barriers found | 93 of 205 | 185 of 205 |
| Found by this side only | 20 | 112 |
| New tokens per page | 0 | about 147,000, and 2.1 million cached re-reads |

- "Of 205" is of what the two sides found together, not of all barriers on the pages.
- The AI judges miss little that the rules find, and are wrong far less often. The rules cost nothing per run, give the same answer every time and name every element: 1,419 elements against one example per claim.
- 73 barriers were found by both.

## 3. After the fixes, the same pages (tuned, not blind)
The causes of the false alarms were then fixed (`FIXES-1.md`, `FIXES-2.md`), the rules frozen again (`frozen-2.txt`) and the pages audited a second time; 54 could be. 2,398 of 2,691 findings carry their verdict from section 1, the other 293 were checked by hand. The rules were changed to fit these pages, so this says little about others.

| | Findings | Real | False alarm | Share |
|---|---|---|---|---|
| Whole report with `--deep` | 2,691 | 2,586 | 80 | 3.0% |
| Our 25 rules | 2,146 | 2,064 | 57 | 2.7% |
| Our `--deep` modules | 190 | 179 | 11 | 5.8% |
| Ours without `focus-obscured` | 995 | 925 | 66 | 6.7% |

What it cost:
- Of the real findings of section 1 (other than `focus-obscured`) 61 are missing on pages that could be audited again. 23 of those barriers are still on the page, 23 are gone from it, 15 are no failure under the calls settled in section 1. The rules from before the fixes still find 10 of the 23 on the same day, so the fixes lost at most 10; 3 of these are under "To check by hand".
- "To check by hand" grew from 998 to 1,272 entries. In a sample of 38 on the pages of section 4, 8 were real barriers.

## 4. Second blind score, on pages never audited before
10 pages on 6 sites, chosen with the first set and kept from everyone who changed a rule; first audited with the frozen rules of section 3. One page answered with a bot check, so 9 count. Checked by hand like section 1, 398 of 415 tested themselves. No rule was changed because of what they showed.

| | Findings | Real | False alarm | Unconfirmed | Share | If judgement calls count as real | If they count as false |
|---|---|---|---|---|---|---|---|
| Whole report with `--deep` | 415 | 345 | 40 | 30 | **10.4%** | 3.4% | 19.7% |
| Whole report without `--deep` | 371 | 307 | 35 | 29 | 10.2% | 2.3% | 19.9% |
| Our 25 rules | 351 | 293 | 29 | 29 | 9.0% | 2.5% | 17.4% |
| Our `--deep` modules | 44 | 38 | 5 | 1 | 11.6% | 11.6% | 18.6% |
| Ours without `focus-obscured` | 164 | 136 | 24 | 4 | 15.0% | 5.6% | 16.9% |

How to read it:
- Few sites carry it: lemonde.fr and muji.eu give 306 of the 415 findings, and one search panel that stays open on muji.eu gives 103 of the real ones. The median share per page is 7.5%.
- The coordinator measured the `focus-obscured` findings of lemonde.fr again by pixels on three loads and changed 24 verdicts (`adjudicated-2.json`): the place of a link there changes with the adverts. The 29 open findings of the 25 rules are mostly these.
- New causes, not fixed: carousel arrows whose cards can be reached with Tab, click handlers under an advert's click layer, dots beside a large arrow, a carousel that only sets itself up while loading (taken for motion), a popup on a timer blamed on the focus.
