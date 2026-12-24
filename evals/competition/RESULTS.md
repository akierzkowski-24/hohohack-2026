# Results, 23.12.2026

How it was tested, and why it is fair: [`PLAN.md`](PLAN.md). Re-run: `npm install && node run.mjs` here (about 15 minutes). No AI in any row except the AI ones.

## 48 barriers, each on a bad page and a fixed twin

| Tool | Caught | Tuning half | Held-out half | A rule can decide | Needs judgement | False alarms on 48 good pages |
|---|--:|--:|--:|--:|--:|--:|
| **Ours, `--deep`, after tuning** | **31** | 21/24 | 10/24 | 24/32 | 7/16 | 1 |
| Ours, `--deep`, blind first run | 26 | 16/24 | 10/24 | 21/32 | 5/16 | 7 |
| Ours without the new rules | 7 | 4/24 | 3/24 | 6/32 | 1/16 | 1 |
| Pour | 7 | 4/24 | 3/24 | 7/32 | 0/16 | 0 |
| QualWeb | 6 | 4/24 | 2/24 | 6/32 | 0/16 | 68 |
| axe-core, IBM Equal Access, SureA11y (each) | 5 | 2/24 | 3/24 | 5/32 | 0/16 | 0 |
| Siteimprove Alfa | 5 | 2/24 | 3/24 | 5/32 | 0/16 | 1 |
| HTML_CodeSniffer (crashed on 10 pages) | 4 | 2/24 | 2/24 | 4/32 | 0/16 | 1 |
| ASLint | 3 | 2/24 | 1/24 | 3/32 | 0/16 | 40 |
| Testaro's own rules, Editoria11y | 0 | 0/24 | 0/24 | 0/32 | 0/16 | 0 |
| All ten rivals together | 8 | 5/24 | 3/24 | 8/32 | 0/16 | 109 |
| AI: Claude Sonnet reading source, screenshot and accessibility tree | 44 | 23/24 | 21/24 | 30/32 | 14/16 | 1 |

- Ours caught everything any rival caught, and 23 barriers no rival did.
- **Tuning did not move the held-out score.** It fixed the five cases it aimed at and most false alarms, not barriers of other kinds. Expect about 40% on unseen barriers of this sort, not 65%.
- The cases are ours. A separate agent wrote them without seeing the rules, but they lean towards barriers that show only in use, where static scanners are weak by design.
- Testaro and Editoria11y tie few rules to WCAG criteria, so they score 0; each pointed at the right spot in 2 cases without naming a criterion.
- AI: the pages are short, readable and hold one barrier each, which suits it. Not tried on real sites. About 680,000 tokens for 96 pages. Everything our rules caught, it caught too.

## A small model instead of Sonnet (23.12, evening)

Claude Haiku, tried in two ways next to our rules. Same scoring; the prompts were fixed before the held-out run, which was done once.

- **Pairs** (`contrib/e2e-to-be-accessible/rules/meaning.mjs`): code picks a label and what it belongs to (title and headings, heading and its text, picture and alt, field, link and address). Haiku gets short numbered lines and one sheet of thumbnails, and answers by number.
- **Whole page**: Haiku gets the source, screenshot and accessibility tree, with the prompt Sonnet had.

| | Held-out half | A rule can decide | Needs judgement | False alarms on 24 good pages | Tokens a page (estimate) |
|---|--:|--:|--:|--:|--:|
| Our rules | 10/24 | 8/16 | 2/8 | 1 | 0 |
| Our rules + Haiku pairs | 11/24 | 8/16 | 3/8 | 1 | 320 |
| Our rules + Haiku whole page | 18/24 | 14/16 | 4/8 | 1 | 2,800 + answer |
| **Our rules + both** | **19/24** | 14/16 | 5/8 | 1 | 3,100 + answer |
| Sonnet whole page (alone, or with our rules) | 21/24 | 14/16 | 7/8 | 0 (1 with our rules) | 2,800 + answer |

- On the tuning half, rules + pairs caught 24/24 (rules alone 21, Sonnet 23) with no new false alarm. The held-out gain is only 1, so pairs alone do not close the gap. Haiku on whole pages was not run on the tuning half.
- Of the 10 held-out barriers that Sonnet caught and rules + pairs did not, 6 were never put to Haiku and 4 it was asked about and passed.
- Tokens are what a request would hold (characters / 3.5, pixels / 750), not a bill. The 680,000 above also counts the agent's own overhead; counted that way Haiku on whole pages used about as many (6,800 a page), at a cheaper model's rate.
- Pairs on the home pages of GOV.UK, Intercity, Ryanair and IKEA: 179 pairs, all answered, none called wrong; about 1,800 to 4,100 tokens a site plus 300 to 600 for the answer. 177 further pairs were over the limit and not judged. So: no false alarm, and nothing found. One miss seen by hand: Intercity's time field is named `icsearch_aria_godzina`, a leftover code name. A rule can catch that.
- One run each, so a point or two is noise. Whole real pages: next section.

`node meaning.mjs ask|score` here repeats it with any model. It calls none itself, and `audit.mjs` does not use it yet.

## Haiku on whole real pages (23.12, night)

A real page with its styles and scripts is about 200,000 to 2,000,000 tokens, so Haiku got an outline (`outline.mjs`): one numbered line per element that says something, repeated items folded, sizes and mouse-only clicks measured, plus up to four screenshots. About 7,000 to 19,000 tokens a page (estimate).

Six home pages, every report checked by hand on the live page (by the session that built this, not by a second party):

| Page | Reported as `fail`: real | Reported as `review`: real | Real and new to our audit, `--deep` included |
|---|--:|--:|--:|
| GOV.UK | 0/0 | 0/0 | 0 |
| Intercity | 4/4 | 1/2 | 2 |
| Ryanair | 3/4 | 0/1 | 3 |
| IKEA | 0/0 | 0/5 | 0 |
| University of Warsaw | 5/5 | 1/1 | 2 |
| visitBerlin | 3/5 | 2/4 | 5 |
| **Together** | **15/18** | **4/13** | **12** |

- New and real, for example: Intercity's time field is announced as `icsearch_aria_godzina` and Ryanair's X link as `accessibility.connect-twitter`; Ryanair's offers and prices, and the subject of Intercity's Warszawa Wschodnia link, exist only inside pictures; three text-size links at the University of Warsaw are all called "A", and its slider moves with no way to stop it; visitBerlin's "Legal notice" in the cookie dialog leads to the privacy statement.
- All 3 wrong `fail`s were the outline's fault, not the model's: it hid a heading's text in a child element, and listed a phone menu that is hidden on desktop. Fixed since. Ryanair and IKEA were run again after the first fixes: Ryanair gave the same 3 real ones and no wrong `fail`; IKEA gave one wrong `fail` (says the menu buttons open nothing; they do).
- `review` is mostly noise. Show only `fail`.
- It does not replace the rules: they found far more on these pages (contrast, keyboard, sizes), which the outline cannot show. University of Warsaw and visitBerlin were first read after the first fixes, so their numbers are the fairer ones.
- Six pages are few, two of them gave nothing, and what Haiku missed was not counted. LOT, Decathlon and ZTM Warszawa refused the browser and were left out.

## Real sites with `--deep`

GOV.UK: 0 findings. Intercity and Ryanair: 5 findings the normal audit does not have, all checked by hand and real: Intercity's "Deny" button fades to 3.8:1 on hover; Ryanair's "ONE MORE TRIP?" (1.98:1) and "CAR HIRE" (2.42:1) tab labels, a privacy link told apart only by colour (1.6:1), and a page 1060 px wide on a 320 px screen. Some rules ran out of time on both, and the 35 "check by hand" items on the three sites were not reviewed.

## W3C ACT examples (a test we did not write; sample of 225 of 610, without the new rules)

| Tool | Real failures caught (of 110) | Good pages wrongly failed (of 115) |
|---|--:|--:|
| Ours with axe-core | 64 | 17 |
| QualWeb | 63 | 12 |
| Alfa | 59 | 1 |
| SureA11y | 58 | 2 |
| axe-core | 57 | 1 |
| IBM | 51 | 5 |
| All rivals together | 74 | 38 |

Here we are level with the best on catching and worse on false alarms: 12 of our 16 come from `landmarks`.

## What AI did that rules did not

It read what an event handler changes and compared that with what should change; it noticed a missing `:focus` style; it compared meaning (picture and alt text, heading and section, title and page). The first two are partly rules now. The third stays with AI or a person.

## Known faults

- A page that navigates by itself can break the audit ("Execution context was destroyed").
- `images-of-text` flags the numbers in a chart drawn as SVG.
- The deep audit takes 20-35 s on the sites tried, and on heavy pages some rules run out of time; it then says there may be more.
- The rules do not look inside iframes or shadow DOM. Several-page checks (`siteRules`) are written but not connected.
