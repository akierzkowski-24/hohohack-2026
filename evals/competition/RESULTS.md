# Results, 23.12.2026

How it was tested, and why it is fair: [`PLAN.md`](PLAN.md). Re-run: `npm install && node run.mjs` here (about 15 minutes). No AI in any row except the AI ones.

## 48 barriers, each on a bad page and a fixed twin

| Tool | Caught | Tuning half | Held-out half | A rule can decide | Needs judgement | False alarms on 48 good pages |
|---|--:|--:|--:|--:|--:|--:|
| **Ours, `--deep`, after tuning** (30 since 31.12, [why](#the-rules-made-simpler-3112)) | **31** | 21/24 | 10/24 | 24/32 | 7/16 | 1 |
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

- **Pairs** (removed since): code picks a label and what it belongs to (title and headings, heading and its text, picture and alt, field, link and address). Haiku gets short numbered lines and one sheet of thumbnails, and answers by number.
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

The script for the pairs is gone since 31.12, because one question about the whole page does better ("One question instead of two" below). `node outline.mjs ask|score` here repeats that one with any model. The command calls none itself; `audit.mjs --ai` asks Haiku.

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

## Phase 2: catch by rule what AI catches (24.12)

**Where the target comes from.** Eight AI judges and our audit looked at the same 15 real pages; five checkers judged every claim by hand without knowing whose it was. 205 real barriers: 73 found by both, 20 by our rules only, **112 by AI only**. About 147,000 new tokens a page for the judges. Few of the 112 need an understanding of meaning.

**What was built.** Four rule files (`walk`, `opened`, `looks`, `texts`), written from the 80 AI-only barriers on ten of the pages. The other five pages (32 barriers) were kept from the authors.

| AI-only barriers now found | As `fail` | As `review` | Missed |
|---|--:|--:|--:|
| Ten pages the rules were written from (reported by the authors, not all re-run on the final code) | 55 of 80 | 6 | 19 |
| **Five pages kept from the authors, first run** | **7 of 32** | 1 | 24 |
| The same five, after repairs made with them in view (no longer blind) | 6 of 32 | 2 | 24 |
| The same five, Haiku with the outline, alone | 4 of 32 | 2 | 26 |
| **The same five, first-run rules and Haiku together** | **10 of 32** | 2 | 20 |

| Held-out half of the 48 cases (run once, blind) | Caught of 24 | False alarms |
|---|--:|--:|
| Rules before phase 2 | 10 | 1 |
| **Rules now** | **11** | 1 |
| Rules now, with Haiku's answers of 23.12 (whole page source and label pairs) | 19 | 1 |

- **Rules learn instances better than kinds.** 69% on pages they were written from, 22% on others. More rules of this sort will bring less and less.
- **Haiku adds what rules cannot see**, for about a tenth of a cent a page at the list price (7,500 to 15,000 tokens): an offer printed inside a picture, card titles that are no headings, a Spanish alt text on an English page.
- Matching was by criterion and element, read through by the session that built this, not by a second party. `fail`s outside the 32 were only glanced at, so the share of false alarms on these pages is not known. One was wrong (text measured behind a see-through header, repaired), and one of the 7 above gave a wrong reason (Python.org's slide numbers "take focus"; they do not). With that repaired, the rule no longer reports them, which is why the second run finds fewer.
- One page (NPR) stopped answering after a key press in the `opened` rule, whose clean-up then waited for ever. Repaired: the audit now finishes there in 107 s.
- The tuning half was not run again, so the 31 of 48 above stands for the rules before phase 2.
- `--ai` has never made a paid call: Haiku was tried through subagents, and the request code only with a stubbed answer.

## Phase 3: five pages nobody had tuned for (24.12, midday)

Rules and outline were frozen first, then run once on one page each of canada.ca, muji.eu, rijksmuseum.nl, uj.edu.pl and nos.nl. A separate checker (Sonnet) tried every claim in a browser, all mixed, without knowing which tool made it. Findings alike on a page count once; axe-core's and the patch's own findings are not in here.

| Who said `fail` | Claims | Real | Arguable | Wrong |
|---|--:|--:|--:|--:|
| **Haiku with the new outline** | 8 | 7 | 1 | **0** |
| **Rules of `--deep`** | 38 | 23 | 3 | **12** |
| Haiku's `review` (never shown) | 13 | 5 | 4 | 4 |

27 different real barriers: 15 found by the rules only, 8 by Haiku only (6 of them as `fail`), 4 by both.

- **The rules' weak side on new sites is false alarms: about one in three.** Two came from a newsletter window that opened by the clock and was blamed on the control in use; others from slider arrows, a tooltip, a skip link clipped out of sight.
- **Afterwards** seven of the twelve causes were repaired, each with a test page. Four remain. One was no false alarm: MUJI does lay a layer over the whole page behind its cookie bar, which the checker missed. How many false alarms are left on new sites has not been measured again.
- **What the outline gained:** what opens when controls are pressed, what visible frames hold, pictures taken after the cookie window is gone, and labels like `e12`. Before those labels Haiku often pointed at the wrong element, because it mixed up two sets of line numbers.
- **Small sample.** Five pages, eight claims. Nobody looked for what both missed, so this says nothing about how much is found.
- Le Monde was on the list but answered with a CAPTCHA, so the university page took its place before anything was judged.

### Menus and pop-ups again (24.12, afternoon; tuned, not blind)

`rules/opened.mjs` was written from 32 barriers on nine pages, but caught only 16 of them there. It now catches **28 of 32** (27 as a finding, one "to check by hand"), counted by hand on the live pages. These are the pages it is tuned on, so this says nothing about new sites.

- **We had blamed the time limit. That was wrong:** with 100 s instead of 22 s per rule it caught one more. The other causes were blind spots: hover handlers of React pages, text already in a search field, solid black layers taken for see-through, carousels that speak while a count changes, menus inside menus, controls that wait for the mouse, fields that open a window.
- **Not caught:** the chosen days in Hostelworld's calendar and the newsletter errors at Smyk. TVN24's cookie window now has a dialog role inside it. Smyk's search suggestions do answer the arrow keys once something is typed, so that claim was too broad.
- **Eight more pages, first run** (IKEA, visitBerlin, DR, Empik, Thomann, Stripe, NS, Atlassian; Thomann turned the later runs away): 13 firm findings, **at least 4 of them wrong**. The other nine were not checked one by one. So the false alarms are not solved: this is no better than the one in three above. All four causes are repaired since, three of them older than this change.
- Two findings came and went from run to run. Both causes (a header that slides away, a cookie window that comes late) are repaired; TVN24 then gave the same answer six times out of six, Smyk three out of three.

### Phase 4: false alarms (24.12, evening)

The whole `--deep` report this time, axe-core and the patch's rules included. Rules frozen (`ad09757`) and run on eight sites that appear nowhere else here; then 14 causes repaired; then the old and the repaired rules run on eight more unseen sites, the same pages for both. Findings alike on a page count once. Separate Sonnet checkers tried every claim in a browser without being told the rule or the version, usually on the first of several alike. "Petty": wrong by the letter, hardly in anyone's way.

| Unseen sites | Claims | Right | Petty | Wrong |
|---|---|---|---|---|
| Old rules, first eight sites | 49 | 30 | 10 | 9 (18%) |
| Old rules, second eight sites | 70 | 46 | 13 | 11 (16%) |
| **Repaired rules, second eight sites** | 71 | 46 | 13 | **12 (17%)** |

- **The repairs did not lower the share on new sites.** 68 of the 73 claims there came from both versions. The repaired findings are gone on the pages they came from, no more than that.
- **Why:** the 20 wrong claims of the old rules come from 16 different rules, none with more than two. There is no big cause left to repair, so more single repairs will not move this number. By our reading about 7 of the 20 depended on the moment (a page still changing its theme, a card still sliding in, a window lying on top), and about 10 can be seen to be wrong in a picture (a brand-red button taken for an error, readable text called unreadable). All verdicts: [`evals/results/phase4/verdicts.json`](../results/phase4/verdicts.json).
- **About one in six, not one in three.** The earlier "one in three" came from 38 and 13 claims of the `--deep` rules alone. Here those rules have 13 wrong of 80 (16%), axe-core and the patch 7 of 39 (18%). These samples are small too: 12 of 71 may as well be 10% or 27%. The [larger check](../results/fresh/RESULTS.md) counts every finding, not every kind, so its 10% is no contradiction.
- **Stanford turned us away** (HTTP 429): a deep audit loads the page about 22 times. It now waits and tries again, or stops and says so. Its claims come from the few rules that ran. berlin.de refused us and is not counted.
- **PDFs:** a new rule reads up to three linked PDFs and reports those without tags. On four public sites it named three untagged files, and a second PDF reader agreed on all three; on the unseen sites it made one claim, which was right.

**Haiku on doubtful findings** (as subagents, no API call). A picture or link that a rule marks "to check by hand", answered from a crop and the text around it, against a checker in a browser:

| | Doubtful | Real | Haiku found | Haiku missed | Wrongly called real | Unsure |
|---|---|---|---|---|---|---|
| Six sites, trial question | 23 | 4 | 3 | 0 | 0 | 2 (one of them real) |
| Six new sites, the product's question (blind) | 13 | 2 | 1 | 1 | 0 | 2 |

The product's question now allows "unsure", which leaves the finding for a person. The one missed: a wine offer whose picture holds terms its label leaves out. Haiku also saw what no rule had: links read out as `Umbraco.Web.PublishedCache…` on polregio.pl. A rule finds that now, without AI. That rule, a longer wait before the second look at a hover menu, and a step that keeps cookie windows out of Haiku's pictures came after the measurement and are not in its numbers.

**Can Haiku throw out the wrong findings?** Not well enough. It got each judged claim with facts from the page and up to four pictures (at rest, with keyboard focus before and after the cookie window is gone, with the mouse on it), and was told to refute a claim only when the evidence proves it wrong. As subagents, no API call, not told the verdicts. The question was revised once after the first round and then frozen; the sites of the second round had not been used for it.

| | Claims | Wrong ones thrown out | Right ones thrown out | Petty ones thrown out | Share wrong, before and after |
|---|---|---|---|---|---|
| First round, trial question | 49 | 2 of 9 | 0 of 30 | 1 of 10 | 18% to 15% |
| **Second round, final question (blind)** | 73 | **4 of 12** | **3 of 48** | 0 of 13 | **16% to 12%** |

- **So it is not built in.** For every four false alarms it removes it hides about three real barriers. The numbers are small, but nothing here speaks for letting it delete findings.
- **Two of the three lost barriers were lost by our pictures, not by Haiku's judgement:** one showed another moment than the claim (a link hidden only while tabbing backwards), and in one our own cookie-window helper (`pastBanner`) had hidden the moving element. The third, a button without a name, it got wrong itself.
- **Of the eight wrong claims it kept,** three it was unsure about, and two had no picture of the moment they were about. Pictures taken by the rule itself, when it sees the fault, would repair that; whether Haiku then does better is not tested.
- Every answer, and both questions: [`second-look.json`](../results/phase4/second-look.json).

### Pictures from the moment, and cheap against stronger AI (24.12, night)

A rule that uses the page now keeps a picture from when it sees the fault: the menu open, the mouse on it, the page 320 px wide. Taken only for `HTML=`, without AI. With and without pictures the audit found the same on wwf.org.uk (22 and 22) and nationalgallery.org.uk (32 and 32), and one more with them on oxfam.org.uk (28 and 27: a focus colour that came and went between runs with pictures too). The run time differed by 9 seconds at most (94 against 85).

**The trial.** `--deep` on four home pages never used here (nationalgallery.org.uk, oxfam.org.uk, wwf.org.uk, swissinfo.ch) made 61 kinds of firm claims. Haiku and Sonnet got the same thing for each: the claim, the code, the picture and a card with the rule (what is asked, what excuses it, what would show a mistake). Question and cards were frozen before any claim was seen. Two other Sonnet agents tried every claim in a browser. No API call.

| | Claims | Wrong ones thrown out | Right ones thrown out | Petty ones thrown out |
|---|---|---|---|---|
| Audit alone | 61: 36 right, 17 petty, 8 wrong (13%) | | | |
| **Haiku with rule cards** | 61 | 4 of 8 | **3 of 36** | 0 of 17 |
| Sonnet with the same | 61 | 2 of 8 (5 more "unsure") | 0 of 36 | 0 of 17 |

- **Haiku is still not safe to let delete findings.** It is no better than without cards (4 of 12 and 3 of 48 above). Two of its three losses read "name, role or state" on a card as "any one of them will do"; the third took a link's usual underline for a sign of focus.
- **A plain rule did more than either model.** Three of the eight wrong claims had one cause: text under the soft edge of a carousel that a script moves. The rule now leaves those for a person to check. That repair was made with these pages in view, so it is no blind result. Of the other five, Haiku threw out one and Sonnet two.
- **Worth trying next:** Haiku first, and Sonnet only on the 7 claims Haiku calls wrong. Sonnet called all three right ones among them right, and none of the four wrong ones. Seen only afterwards, on 61 claims, so it needs new sites.
- **The pictures were not at their best here.** In this trial, rules that prove a fault twice still took theirs after the menu had closed again. That is repaired since. 17 claims had no picture, mostly in iframes or waiting off screen.
- **A picture can change what it shows.** Asking Chromium for a cut-out of the window told wwf.org.uk that the mouse had left, and its menu shut. The whole window is pictured without one now. This probably caused one of the eight wrong claims (WWF's "Learn" menu "for the mouse only"): it came only in a run with such pictures, and is gone.
- Every claim, verdict and answer, with the question and the cards: [`moments.json`](../results/phase4/moments.json).

### Haiku first, Sonnet on its doubts (24.12, late night; blind)

The idea from the trial above, on eight home pages never used here (nationalrail.co.uk, dw.com, vam.ac.uk, edinburghzoo.org.uk, helsinki.fi, bbcgoodfood.com, wien.gv.at, ordnancesurvey.co.uk). Question, rule cards and decision rule were frozen before the sites were audited; the two cards Haiku had misread were made clearer first. 53 claims: 33 right, 12 petty, 8 wrong (15%). Subagents only, no API call.

| Thrown out by | Wrong (of 8) | Right (of 33) | Petty (of 12) |
|---|--:|--:|--:|
| **Both steps, the frozen rule** (Haiku says wrong, Sonnet does not say right) | **2** | **1** | 3 |
| Haiku alone | 2 | 4 | 3 |
| Sonnet alone, every claim | 7 | 2 | 4 |

- **It failed, so it is not built in.** Asked for beforehand: no right claim lost and a third of the wrong ones gone. The second reader does save three of the four right claims Haiku would have lost, but it cannot bring back the wrong ones Haiku lets pass: Haiku called four of the eight right, and was unsure of two.
- **Sonnet alone caught most, but is not safe either.** Over both trials it threw out 9 of 16 wrong claims and 2 of 69 right ones; Haiku 6 of 16 and 7 of 69.
- **It saves nothing yet:** Haiku and the second reader used about 339,000 tokens together, Sonnet alone on every claim 142,000. These count the agents' own overhead, and Haiku's tokens cost less.
- **The clearer cards did not help Haiku:** 3 of 36 right claims lost before, 4 of 33 now.
- **Again the largest cause needs no AI.** Three of the eight come from one fault: dw.com leaves out the layout of parts that are off screen (`content-visibility: auto`), and axe-core then takes the footer's background for text that is not on it.
- Every claim, verdict and answer: [`two-step.json`](../results/phase4/two-step.json).

### Repaired after these trials (29.12)

Seven causes behind wrong claims of the two trials, each with a test that fails on the old rules. The pages were in view while repairing, so this is no blind result and no new share of wrong findings.

| Wrong claim | Cause | Now |
|---|---|---|
| dw.com, 3 claims: contrast | axe-core reads the footer's background for text in parts not laid out yet (`content-visibility: auto`) | such parts are laid out first |
| wien.gv.at: "Menü" for the mouse only | the words are handed to a button inside a web component | the way up goes through the slot |
| nationalrail.co.uk: two fields, one label | both fields are switched off | left out |
| vam.ac.uk: error not in words | the message stands above the form's box for the field | in a form with one text field, an error is about that field |
| edinburghzoo.org.uk: focus goes behind the menu | the cookie layer covered the button, not the menu | only what the opened thing covers counts |
| wwf.org.uk: "Confirm My Choices" looks chosen | "Reject All" had put both buttons away | buttons that are gone are not compared |
| nationalgallery.org.uk: `aria-expanded=false`, but shown | the closed panel is parked above the page | what no scrolling reaches is not shown (in the patch) |

Repaired on 31.12, each seen gone on the live site: a brand-red submit button taken for an error (polregio.pl), carousel dots with large arrows beside them (coursera.org, trello.com), a carousel that can be dragged but also has dots (trello.com), and the blank layer over a YouTube film (wwf.org.uk). The small link's spacing (wwf.org.uk) is no longer reported.

Focus hidden while a cookie window loads (bbcgoodfood.com) was repaired later that day, see below.

### Measured again on new sites (31.12)

Rules frozen (`cce0c99`, after all repairs above), `--deep`, on nine sites that appear nowhere else here. The list was fixed before any result was seen, with spare sites added as others refused us (nine did). Four Sonnet checkers, each with its own sites, tried every firm claim in a browser without being told the rule.

| | Claims | Right | Petty | Wrong |
|---|---|---|---|---|
| Repaired rules, 24.12 | 71 | 46 | 13 | 12 (17%) |
| **Nine new sites, 31.12** | 94 | 63 | 13 | **18 (19%)** |

- **The repairs since 24.12 did not lower the share on new sites**, as before. With samples this small, 19% may as well be 12% or 28%, so it is no proof of getting worse either.
- **This time ten of the 18 came from three causes**, which are repaired since, each with a test that fails on the old rules: the next slide of a carousel called "cut off" (4, on one site with named arrows beside it, repaired; on gdansk.pl the arrows are gone at that width, so that one stays), large text taken for a heading (3: a figure whose sentence goes on below it, a temperature, a line kept for screen readers alone), and colours read through a cookie window's dimming that `::before` paints (3).
- The other eight have eight causes, repaired too ("The single causes" below). No new blind number exists for the rules after these repairs.
- **"Not finished":** on most of these sites a rule or two ran out of time. Part of it was our own load (redcross.org.uk finishes when nothing else runs). `controls`, `moving-around` and `messages` now get up to 46 s in place of 23. In a trial with slightly longer limits on five of the sites, 12 of 15 checks finished in place of 8, for at most 10 s more each.
- **ceneo.pl** answered with Cloudflare's bot check, and the audit judged that page. It now says that it did not see the site.
- Every claim and verdict: [`new-sites.json`](../results/phase4/new-sites.json).

### The single causes (31.12)

**Later the same day** the repairs that helped one page only were taken out again, or their cases moved to "check by hand": see "The rules made simpler" below. The "Now" column tells what each repair did, not what the rules do today.

Every cause still open, each with a test that fails on the old rules. Again with the pages in view, so no new share of wrong findings.

| Wrong claim | Cause | Now |
|---|---|---|
| eff.org: "Donate" for the mouse only | **after a reload the behaviour rules took one element for another**, as they went by numbers given before it | a number from before a reload names nothing, and the element is looked up again. The fault also made the rules skip menus, so real barriers were missed |
| visitcopenhagen.com: focus not moved into "Close" | the dark sheet behind a menu is itself the button to close it, and was taken for a dialog | such a sheet is no dialog |
| visitcopenhagen.com: photo credit for the mouse only | the layer lies over a button of the same size that does the same | left out when it says nothing to a screen reader |
| nobelprize.org: `aria-expanded=false`, but shown | focus opens the menu and sets the state; the rule compared with the state before focus | what focus opens is not judged as always open |
| gdansk.pl: "Powered by" and no name | the logo's link has its name in `title` | read |
| visitscotland.com: "On" in white on grey | the knob of the switch lies on the word | text under a solid box beside it is not judged |
| cam.ac.uk: faint focus ring | a pink ring is faint on the bar, but clear against the white button it touches | to check by hand, no longer a firm finding |
| eff.org: first lines of an article gone at 320 px | the title still leads to the whole text | to check by hand |
| trello.com: dots too small | as many large tabs beside them do the same | left out, in axe-core's findings too |
| bbcgoodfood.com: focus hidden | the cookie window opened while Tab was already walking the page | a consent window that came later is not blamed on the page |

Then the full audit again on these eight sites: every claim above is gone. bbcgoodfood.com and trello.com have no saved report from before to compare with. It also brought claims the old rules had not made, each looked at by hand:

- **Right:** nobelprize.org's menu covers the page on hover and Escape does not close it; on gdansk.pl focus goes to slides 1,500 px beside the window.
- **Wrong, repaired the same way:** a link drawn inside an SVG taken for hidden (cam.ac.uk), a list that is drawn anew at every press taken for one that opens and closes (gdansk.pl), and buttons blamed for staying out of view while the cookie window keeps the page from scrolling (bbcgoodfood.com).

What disabled people themselves name, and which of it the audit finds: [`docs/what-people-say.md`](../../docs/what-people-say.md).

## One question instead of two (31.12)

`--ai` used to send Haiku two requests a page: one with pairs of labels and what they label, one with the outline of the whole page. Now it sends the outline only, with pictures of 600 px in place of 1000 px, and a first question that says what to compare each label with. The closer look at what a rule doubted (pictures with text, vague links) is still asked apart, and only when there is a doubt.

| Haiku alone, no rules | Two requests | **One request** |
|---|--:|--:|
| Barriers caught, of 48 | 15 | **17** |
| of these on the held-out half, of 24 | 7 | **8** |
| `fail`s on the 48 good pages | 2 | **1** |
| Firm claims on eight real home pages: right, petty, wrong | 14, 5, 1 | 13, 5, 1 |
| Tokens read on a real page (estimate, mean of eight) | 15,700 | **8,600** |

- **The label request had found next to nothing on real pages:** one claim in 303 labels on these eight pages (not checked), none in 179 on four others. On the benchmark it caught two pages the outline missed, a title and a heading that name something else. Saying so in the first question got back most of that: the label request would still add one.
- **Smaller pictures cost nothing here:** 13 of 48 with either size, before the question was reworded. The outline has the words; the pictures only show how things look.
- The question was reworded once, knowing which kinds of label the tuning half had missed, then frozen. One run each, so a difference of one or two pages is noise. The honest reading: no worse, for a little over half the tokens and one request.
- Haiku ran as subagents, 24 pages to an agent, bad and good twin never with the same one. A Sonnet agent checked the 26 different claims in a browser without knowing which version made them. The tokens the model thinks with are not counted.
- What is left of `--ai` has still never made a paid call. Every claim and verdict: [`one-question.json`](../results/phase4/one-question.json). To repeat it: `node outline.mjs ask <dir> cases`.

## The rules made simpler (31.12)

Two weeks of repairs had left many exceptions made for one page each. The exceptions were tried on other sites: one stayed if it fired there or states a general fact, and went if not. Rules that asked the same thing twice were merged. What a rule cannot know goes to "check by hand" in place of another special case.

| | Before | After |
|---|--:|--:|
| Lines of code and tests, net | | about 870 fewer |
| The 48 barriers: caught, of these held out | 31, 11 | **30, 10** |
| False alarms on their 48 good pages | 1 | 1 |
| Firm findings on six new sites, `--deep` | 192 | 188 |

- **The new sites** (nps.gov, tudelft.nl, rspca.org.uk, wroclaw.pl, zdf.de, uni-heidelberg.de) appear nowhere else here and were chosen before any result was seen; the old and the new rules ran on the same morning. The lists to check by hand got shorter as well, from 101 to 80 entries.
- **The barrier that is lost** is still pointed at, but as one to check by hand (`hover-only`): that claim had been wrong both times it was checked on real sites.
- **Blind check:** two Sonnet agents tried the 62 different claims in a browser: 41 right, 9 petty, **12 wrong (19%; 11% to 31% is possible)**. The old rules had made every one of the 62 too, so the exceptions taken out had kept nothing wrong off these pages, and the share is the same as on the nine sites before. Every claim and verdict: [`simpler-rules.json`](../results/phase4/simpler-rules.json).
- **Then, from all claims checked so far:** four rules were mostly wrong on real sites every time, 1 right of 15 (`state` 0 of 6, `errors` 1 of 5, `silent-picture` and `popup-order` 0 of 2 each), and no benchmark case needs them. The audit now lists what they say to be checked by hand (`UNPROVEN` in `audit.mjs`). In e2e tests `toBeAccessible()` still fails on `state` and `errors`, as they do find the planted bugs of the demo shop.
- **Five general mistakes** behind the 12 are corrected, each with a test page: text in exactly the colour of its background, a link explained by the list item around its list (W3C technique H81), a box that names its own value as what it controls (Select2), a list of streets taken for the visitor's address, and "Plan your visit" taken for half a sentence. The bot check of Radware is now recognised.
- **With all that in,** a third checker found none of 13 claims wrong on two more new sites, leeds.gov.uk and amnesty.nl (11 right, 2 petty). That is no proof of a lower share: 13 claims allow for up to 23%, and the old rules made the same 13.
- **Lost with it:** hover is no longer tried inside iframes. bbcgoodfood.com and gdansk.pl may again show wrong claims that had a repair of their own (5 and 1 when last tried).

## Ten more sites (31.12)

The four open points of the section above, then the count again. First the repairs, each with a test page that fails on the old rules:

| Open point | Cause | Now |
|---|---|---|
| Slides, tiles and a header taken for menus a button opened (zdf.de, uni-heidelberg.de) | whatever came into view after a press counted as opened, also what the page draws as it scrolls | only what was not there when the page loaded, shuts again, and opens a second time |
| Focus called hidden on a slide (uni-heidelberg.de) | the rule put focus there by script; the carousel turns to a slide for the Tab key only | focus is brought with Tab |
| Shift+Tab said to leave the search window (tudelft.nl) | the same: focus was placed by script, and with real keys it stays in | seen again with keys alone before it is reported |
| Three W3C keyboard-trap examples "ran out of time" | they never did: Tab goes round a few controls for ever, and the walk gave up after 0.3 s without saying why | such a ring is a finding of its own (2.1.2); one to check by hand when the page names the key that leads out, or Escape or Shift+Tab gets out |
| The mix-up of elements after a reload had no test | it needs a dialog first (which makes the rule reload) and the barrier on the second control | it has one |

**`instructions` stays.** It found nothing on 50 real pages, so nothing wrong either, and it catches one of the 48 barriers that no other rule does.

**The count.** Rules frozen, `--deep`, ten sites that appear nowhere else here, listed with spares before any result was seen: metoffice.gov.uk, start.stockholm, rnib.org.uk, toronto.ca, hamburg.de, barcelona.cat, nhm.ac.uk, and the spares uu.se, tcd.ie and unicef.org for three that refused us. Three Sonnet agents tried every claim in a browser without being told the rule.

| | Claims | Right | Petty | Wrong |
|---|---|---|---|---|
| Nine sites, before the rules were made simpler | 94 | 63 | 13 | 18 (19%) |
| Seven sites, after | 62 | 41 | 9 | 12 (19%) |
| **These ten sites** | 66 | 49 | 11 | **6 (9%)** |

- **Better, but no proof yet:** with 66 claims anything from 4% to 18% is possible, and a difference as large as this one to the 19% before still comes up by chance now and then. These are also other sites.
- **On seven of the ten some rules did not finish** (three audits ran at a time). `controls`, where the slides and menus were, stopped short on three. What a rule does not get to, it cannot get wrong either.
- **One claim is demoted, not repaired:** "takes a click but cannot take keyboard focus" was right once in the five times it was checked on real sites. The rule sees the click, not whether something else does the same. The audit now lists it to be checked by hand; with `--deep`, `mouse-only` makes the click and compares. In e2e tests `toBeAccessible()` still fails on it.
- **Two causes of the six are general and are corrected after the count,** each with a test: an arrow between two slides taken for a toggle (barcelona.cat), and a link in a shadow root not seen beside a clickable card (toronto.ca). The other three (a cookie layer's see-through dimming on nhm.ac.uk, twice, and a zoom button's icon on barcelona.cat) are left as they are: one site each.
- **The 48 barriers, run with the frozen rules:** 30 caught, 10 of them held out, 1 false alarm, as before. Not run again since the corrections that followed the count.
- Every claim and verdict: [`ten-sites.json`](../results/phase4/ten-sites.json).

## Real sites with `--deep`

GOV.UK: 0 findings. Intercity and Ryanair: 5 findings the normal audit does not have, all checked by hand and real: Intercity's "Deny" button fades to 3.8:1 on hover; Ryanair's "ONE MORE TRIP?" (1.98:1) and "CAR HIRE" (2.42:1) tab labels, a privacy link told apart only by colour (1.6:1), and a page 1060 px wide on a 320 px screen. Some rules ran out of time on both, and the 35 "check by hand" items on the three sites were not reviewed.

## W3C ACT examples (a test we did not write; sample of 225 of 610, without the new rules)

| Tool | Real failures caught (of 110) | Good pages wrongly failed (of 115) |
|---|--:|--:|
| Ours with axe-core, 31.12 | 60 | 7 |
| Ours with axe-core, 23.12 | 64 | 17 |
| QualWeb | 63 | 12 |
| Alfa | 59 | 1 |
| SureA11y | 58 | 2 |
| axe-core | 57 | 1 |
| IBM | 51 | 5 |
| All rivals together | 74 | 38 |

The repairs since 23.12 took away 10 of our 17 false alarms and 4 catches, so we now catch a little less than QualWeb (60 against 63) and wrongly fail fewer pages (7 against 12). The three keyboard-trap examples said to have run out of time on 31.12 finish now ("Ten more sites" above). They brought the seventh false alarm: a page where only a help link inside the trap tells the way out. The runner also counted what we list to check by hand as a failure; it no longer does, which changed two of those three pages and no other.

## What AI did that rules did not

It read what an event handler changes and compared that with what should change; it noticed a missing `:focus` style; it compared meaning (picture and alt text, heading and section, title and page). The first two are partly rules now. The third stays with AI or a person.

## Known faults

- A page that navigates by itself can break the audit ("Execution context was destroyed").
- `images-of-text` flags the numbers in a chart drawn as SVG.
- The deep audit takes one to two minutes a page, and on heavy pages some rules run out of time; it then names them.
- The rules in `walk`, `opened` (hover menus among them), `looks`, `texts` and `documents` do not look inside iframes; the others use the first three with controls.
