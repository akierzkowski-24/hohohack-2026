# Real sites: what the check finds, and what it misses

Our demo shop and payment app were built with planted bugs, so a check that catches them proves little on its own. Here we ran the audit on real pages and checked its findings by hand, in three steps on 23.12.2026:

1. **16 home pages** the rules had been tuned on (12 could be audited).
2. **39 pages on 24 sites**, many of them inner pages (search, product, basket, fares, forms), that the rules had not been tuned on. They showed new false alarms, which we fixed.
3. **12 more home pages**, unseen, after those fixes. This is the honest measure of how the rules do on a page they do not know.

**Method.** `npm run audit -- <urls> --benchmark` ([`audit.mjs`](../contrib/e2e-to-be-accessible/audit.mjs)) runs axe-core (WCAG 2.0–2.2 A/AA) and the 25 `toBeAccessible()` rules straight from the patch on the same page and merges both into one list. An element both flag for the same criterion counts once. One load per page, headless Chromium, 1280×800, `en-GB`, a first-time visitor from Poland: cookie banners left open, no sign-in, nothing bought or sent. "Checked by hand" means one by one on the live page: an AI agent (Claude) pressed Tab, clicked, measured or looked at screenshots and decided whether it is a real barrier, a false alarm, or not confirmed, and a second one checked a sample. No person has gone through them yet. Where one pattern repeats, a few were tested and the rest inferred; the data files say which. No screen reader was used. Pages change between loads, so counts move.

## How often is it right?

Findings our rules made, alone or together with axe-core:

| Pages | Real barrier | False alarm | Not confirmed | Right |
|---|--:|--:|--:|--:|
| 10 home pages, our rules alone, before the fixes | 54 | 113 | 0 | 32% |
| 39 new pages, before the second round of fixes | 663 | 564 | 14 | 53% |
| **12 unseen home pages, after both rounds** | **321** | **46** | **3** | **87%** |

- **87% was the number to quote for the rules of 23.12;** the table below has newer ones. Counting only what axe-core did not also report, it is 84% (214 of 256). All 95 decided `focus-obscured` findings were right. The most false alarms came from `character-keys` (18; 17 of them one cause, see below), `motion` (9) and `label-in-name` (8). Two kinds of verdict were judgement calls: 9 links are counted as real because only a heading before them says where they lead, and 2 pages without a `<main>` are counted as false alarms because they have headings.
- **The first row was a surprise.** This page used to say we had checked the findings; in fact many had not been, and two thirds were wrong. Fixing the causes removed 111 of the 113 false alarms and kept all 54 real ones. That is a result on pages we tuned on, so it says little about others.
- **The second row leans on one site.** Empik alone gives 346 of the 663. 429 of the 564 false alarms came from one rule, `focus-obscured`, mostly because it took a see-through layer for a cover. After the fixes 568 of the 600 false alarms in the check files are gone. Of the real ones 613 are still reported and 69 are not: the rules from before the fixes miss most of those today as well, so the pages changed, but 3 are lost because of the fixes (a sideways-scrolling Apple page, two Rossmann buttons).
- **Counts are elements, not causes.** One cookie banner that hides the focus gives one finding per hidden control: 76 at IKEA, 28 at ING, 18 at GitHub.
- **Newer blind runs, 24.12.2026,** on sites that appear nowhere else in this repo ([`RESULTS.md`](../evals/results/fresh/RESULTS.md)). Each was measured before any rule was changed for it:

  | Pages | False alarms, our 25 rules | Whole report with `--deep` |
  |---|--:|--:|
  | 55 pages, before the fixes of 24.12 | 10.6% (2,149 real, 254 false) | 21.8% (2,712 real, 755 false) |
  | **9 more pages, after the fixes** | **9.0% (293 real, 29 false)** | **10.4% (345 real, 40 false)** |

  The second row stands on 6 sites, two of which give three quarters of the findings. `focus-obscured` flatters both rows, as one banner gives a finding for every control it hides; without it our rules and modules had 26.9% and 15.0% false alarms.
- **GOV.UK, NHS and National Rail** are clean on every page tried. To make sure the audit was not simply blind there, we planted three defects on two of them, and it found all of them.

## The 16 home pages

| Site | Total | Only ours | Both | Only axe | Rules only we fired | Rules only axe fired |
|---|--:|--:|--:|--:|---|---|
| gov.uk | 0 | 0 | 0 | 0 | | |
| en.wikipedia.org | 0 | 0 | 0 | 0 | | |
| bbc.co.uk | 0 | 0 | 0 | 0 | | |
| github.com | 26 | 21 | 4 | 1 | focus-obscured, link-purpose | target-size |
| stripe.com | 26 | 20 | 3 | 3 | focus-obscured, label-in-name, contrast | label in name |
| apple.com | 7 | 2 | 0 | 5 | focus-obscured | ARIA children, contrast, label in name |
| booking.com | 0 | 0 | 0 | 0 | | |
| ikea.com | 76 | 76 | 0 | 0 | focus-obscured | |
| ryanair.com | 20 | 2 | 16 | 2 | link-purpose, input-purpose | links told apart by colour |
| lidl.pl | 15 | 12 | 1 | 2 | text-spacing, landmarks, name, focus-visible | image alt, scroll region |
| intercity.pl | 18 | 5 | 13 | 0 | keyboard, label-in-name | |
| ing.pl | 29 | 28 | 1 | 0 | focus-obscured | |
| olx.pl, zalando.co.uk, allegro.pl, revolut.com | not audited | | | | HTTP 403: a bot check, an error page or an empty shell. The audit says so instead of scoring it, and we did not try to get round it. | |

Every finding, with a CSS selector: [`real-world.json`](../evals/results/real-world.json). The hand checks of the first run, one by one: [`home-pages.json`](../evals/results/checks/home-pages.json). Findings new in this run (without a `verdict` in the file) were checked by sample only: the controls behind the banners of IKEA and GitHub, and `label-in-name`. Eight more hidden controls at Stripe and one `focus-visible` at Lidl were not.

## Real barriers, checked by hand

These need a keyboard, a real layout or a change of value, which a scan of the page's code cannot see:

- **Focus goes behind the cookie banner** (ING, IKEA, GitHub, Stripe, Rossmann, mBank, Notion, Airbnb). After the banner's buttons, Tab moves on to links and buttons hidden under it, so a keyboard user cannot see where they are until they answer it (2.4.11). At Airbnb, with the banner declined, 0 of 134 stops were hidden; with it, 14 of 140.
- **Ryanair, choosing a flight at 400% zoom:** the page stays 934 px wide in a 320 px window. Sideways scrolling stops after 234 px and leaves all three "Select" buttons off screen (1.4.10). Keyboard focus does bring them into view; a mouse user cannot get there.
- **Ryanair, choosing a fare:** the (i) icons that explain bag sizes open by mouse only (2.1.1).
- **ZUS (Polish social insurance), language list:** with the list focused, pressing "e" jumps straight to the English site. Choosing a value acts at once, without a warning (3.2.2). Wikipedia's "50 items" list and Empik's sort list do the same.
- **Empik, search filters:** the price fields and page arrows have no name, and 32 products have an empty rating button, so a screen reader cannot say what they are (4.1.2).
- **easyJet:** white on orange, about 2.9:1 where 4.5:1 is needed, on "Show flights" and both cookie choices (1.4.3).
- **intercity.pl, the text-size switcher can't be used with the keyboard.** The "A A A" control that enlarges the text is three `<span>`s. Tab never reaches it. The feature built for low-vision users is out of reach for keyboard and switch users.
- **Said one way, shown another** (2.5.3): Ryanair's 16 destination cards show a call to action their spoken name drops; ING's "Poznaj ich sposoby", Intercity's "Kup bilet okresowy" and Stripe's "Read the story" are named something else, so voice control may not find them.

All 39 pages, with a verdict and reason per finding: [`inner-pages.json`](../evals/results/inner-pages.json).
- **PZU (insurer):** 54 controls look exactly the same with and without focus, among them the main menu; in a sample of 14, all pictures were identical (2.4.7).
- **Biedronka:** 19 promotion links have no name, and the submenus open on hover but never from the keyboard (4.1.2, 2.1.1).

The 12 unseen pages, with verdicts: [`blind-pages.json`](../evals/results/blind-pages.json).
## Corrections

An earlier version of this page was wrong on three points, all found by checking again:

- **stripe.com does show focus** on its stats buttons: a 3 px purple ring around the whole card. We had compared only 8 px around the button.
- **ryanair.com's deal tabs can be used with the keyboard:** Tab reaches the open deal, and the arrow keys open the others.
- **lidl.pl's product dots are not mouse-only:** each gets a real link when its slide comes into view, and the audit had looked too early.

## False alarms the real sites showed us, now fixed

The first run ever reported 336 findings on 9 sites, most of them wrong. Each cause below is in the patch with a test that fails without the fix.

| Cause | Where we saw it | Fix |
|---|---|---|
| A see-through layer over the page read as hiding the focus | Rossmann (275), ZUS, easyJet | Covered means nothing of the control shows through |
| Focus kept in a dialog that is not marked modal, and the page behind it walked anyway | ZUS (97) | The Tab walk starts inside any dialog that holds focus |
| Controls behind `pointer-events: none`, or measured while still moving | Shopify (36), mBank, Stripe | Judged by what is painted, and looked at again after a moment |
| Hotspots that get their link only when they come into view | Lidl (33) | Brought into view and tested again |
| A carousel's scroll bar, extra mouse areas beside a real button, tabs worked by arrow keys, empty click handlers | IKEA (22), Booking (9), Ryanair (5) | Left out when a control for the keyboard sits in the same component |
| Text cut to "…" inside a link that leads to the full text | Airbnb (22), Booking, Lidl | Allowed by WCAG 1.4.12; text sliced through is still reported |
| A focus ring drawn by a parent, further out than 8 px | Stripe (7) | Parents and children are compared too |
| Small targets whose real click area is larger, or whose neighbour is hidden or on another layer | Booking, BBC, Intercity | Every candidate is confirmed by hit testing |
| A single key that works only inside a video player, 17 times on one page | Figma | The rule no longer runs inside iframes: 2.1.4 allows keys that need focus there |
| "Learn more" in a sentence or list item that says where it leads | IKEA, Lidl | 2.4.4 accepts that context |
| Text over pictures or painted pseudo-elements, hidden slides, loading skeletons, links in a sentence, `title` tooltips | Ryanair, Apple, Stripe, IKEA, Booking, Wikipedia | See the tests |

Two came from axe-core, and `audit.mjs` leaves them out: names that differ from the label only in punctuation (42), and target size on Apple's keyboard-only menu buttons, which a mouse can never hit (11).

## What it does not catch

- **Anything that needs judgement:** whether alt text is accurate, reading order, plain language, captions, and how a screen reader actually announces the page. Test with VoiceOver or NVDA before a release.
- **Closed shadow roots.** Open ones are read by all rules since 23.12. bahn.de's 11 roots turned out to be empty shells, so the proof on real sites is thin: 6 findings on the unseen pages, 5 of them right (PZU).
- **Keyboard focus inside iframes:** the other rules run there, but visible and hidden focus are only checked on the page itself. With `--deep` the first three iframes with controls are also used by keyboard and mouse.
- **Motion drawn on a canvas,** such as Trainline's falling snow.
- **Menus, tabs and dialogs that are closed** when the page loads. We opened some on a dozen pages: 15 real findings, 31 false alarms, 20 not confirmed, too unreliable to report yet.
- **Names that are leftover code,** such as Intercity's time field "icsearch_aria_godzina".
- **Known false alarms left in from the unseen pages:** a date or product type counted as part of a label (WHO), hidden loading spinners and ad placeholders counted as motion (CNN), thin slider dots beside large arrow buttons (Orange).
- **Known false alarms left in,** because no safe test tells them apart: carousel arrows beside dots or slides that work by keyboard (Intercity, gov.pl), dimmed text of an option that is not available yet (Apple), and cards whose heading and link lead to the same page (mBank).
- **Sites behind bot checks.** Besides the four above: x-kom, Media Expert, Decathlon, Wizz Air, Etsy, H&M, Zara, LOT and others, the results pages of Trainline and Deutsche Bahn, and GitHub's sign-up page.

## Reproduce

```bash
npm install
npx playwright-core install chromium   # once
npm run audit -- https://www.gov.uk https://www.lidl.pl     # add --benchmark for the split above, JSON=out.json to keep every finding
```
