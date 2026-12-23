# Real sites: what the check finds, and what it misses

Our demo shop and payment app were built with planted bugs, so a check that catches them proves little on its own. Here we ran the same audit on 16 public home pages and checked the findings by hand.

**Method.** `npm run audit -- <urls> --benchmark` ([`audit.mjs`](../contrib/e2e-to-be-accessible/audit.mjs)) runs axe-core (WCAG 2.0–2.2 A/AA) as the base, then the 24 `toBeAccessible()` rules straight from the patch on the same page, and merges both into one list. An element both tools flag for the same WCAG criterion counts once, and iframes a visitor can see are audited too. (Without `--benchmark` the report does not say which engine found what.) We ran it on 23.12.2026: one load per home page, 1280×800, `en-GB`, as a first-time visitor (cookie banners left open, no sign-in). Home pages change between loads (A/B tests, carousels, consent variants), so the counts move a little from run to run. Every finding, with a CSS selector, is in [`evals/results/real-world.json`](../evals/results/real-world.json). On a fresh load of each page, all 228 selectors found exactly one element, and 226 of them the element described; the other two sit in rotating content.

## Results

| Site | Total | Only ours | Both | Only axe | Rules only we fired | Rules only axe fired |
|---|--:|--:|--:|--:|---|---|
| gov.uk | 0 | 0 | 0 | 0 | | |
| en.wikipedia.org | 0 | 0 | 0 | 0 | | |
| bbc.co.uk | 2 | 2 | 0 | 0 | target-size | |
| github.com | 8 | 3 | 4 | 1 | link-purpose | target-size |
| stripe.com | 22 | 16 | 2 | 4 | link-purpose, contrast, keyboard, focus-visible, focus-obscured | label in name |
| apple.com | 17 | 2 | 11 | 4 | focus-obscured | ARIA children, contrast, label in name |
| booking.com | 17 | 17 | 0 | 0 | keyboard, target-size, text-spacing | |
| ikea.com | 30 | 30 | 0 | 0 | landmarks, link-purpose, keyboard, focus-visible | |
| ryanair.com | 25 | 7 | 0 | 18 | link-purpose, input-purpose, keyboard | label in name, links told apart by colour |
| lidl.pl | 53 | 50 | 1 | 2 | landmarks, name, link-purpose, keyboard, target-size, text-spacing | image alt, scroll region |
| intercity.pl | 22 | 9 | 10 | 3 | name, keyboard, target-size | ARIA attributes, label in name |
| ing.pl | 32 | 31 | 0 | 1 | focus-visible, focus-obscured | label in name |
| olx.pl, zalando.co.uk, allegro.pl, revolut.com | not audited | | | | All four answered HTTP 403 with a bot check, an error page or an empty shell. The audit says so instead of scoring it, and we did not try to get round it. | |

Counts are elements, so one pattern repeated across a page counts once per element. GOV.UK, known for its accessibility work, comes out clean in both tools, which is the check we wanted: no false alarm on a site that does it right.

## Real barriers axe-core reports nothing for (checked by hand)

These need a keyboard, a focus ring or a real layout, which is what the audit tests and a static DOM scan cannot see:

- **intercity.pl: the text-size switcher can't be used with the keyboard.** The "A A A" control that enlarges the text is three `<span>`s with an `aria-label`: no button, no `tabindex`. 120 Tab presses never reach it. The feature built for low-vision users is out of reach for keyboard and switch users.
- **ryanair.com: the deal tabs work only with a mouse.** "ONE MORE TRIP? / FESTIVE FARES / SKI TRIPS / CAR HIRE / HOTELS" are `<div>`s with a pointer cursor. A click opens each tab's panel, but Tab never reaches them, so a keyboard user can't open those deals.
- **ing.pl: focus goes behind the cookie dialog.** After the dialog's three buttons, Tab moves on to page links and buttons hidden under it, so a keyboard user can't see where they are (WCAG 2.4.11).
- **stripe.com: focused buttons show no focus.** The stats buttons ("135+", "US$1.9tn", "99.999%") look exactly the same with and without keyboard focus. We confirmed this with screenshots.
- **lidl.pl (likely): product hotspots are mouse-only.** The "shop the look" dots on photos (32×32 `<section>`s with a pointer cursor) can't take focus. The cookie dialog blocked our test click, so we did not see what a click opens.

axe-core agrees with us on GitHub's 6×6 px carousel dots (target size) and Intercity's unnamed controls.

## False alarms the real sites showed us, now fixed

The first run reported 336 findings on the first 9 sites. Most of them were wrong. Each cause below is now in the patch, with a case in the integration test that is red before the fix and green after:

| Cause | Where we saw it | Fix |
|---|---|---|
| Text over an `<img>` or `<video>`, or on a button painted by `::before`, measured against the white page behind | Ryanair (30), Apple (15), Booking (4) | Contrast leaves text out when a picture or a painted pseudo-element sits under it |
| Text inside a transparent parent (hidden carousel slides, sections waiting to fade in) | Stripe (24) | Effective opacity 0 means nobody can see it yet |
| Text pushed out of a clipped box, with only an icon showing | GOV.UK's search button | Text that is not on screen has no contrast |
| Loading skeletons (blank boxes that pulse or shimmer) read as endless motion | IKEA (130), Booking (21) | Motion leaves out blank boxes that only change opacity or background |
| A link in `<b>` inside a sentence read as a stand-alone target | Wikipedia (7) | The inline exception looks at the sentence, not the direct parent |
| `<abbr title>` read as a hover-only tooltip | Wikipedia (4) | A `title` tooltip is the browser's own, which 1.4.13 leaves out |
| A focus ring drawn by a parent or child read as no focus ring | Stripe, Booking | Focus-visible now compares screenshots of the control and 8 px around it, with and without focus |
| Text in a dimmed carousel slide measured as if its button were solid, and words rolled out of a clipped list | Apple (14), Stripe (6), on 23.12 while fixing contrast | A dimmed box is see-through, and text a parent clips out of view has no contrast |
| A consent dialog that holds focus read as focus hidden behind it | BBC (200 in one run) | The Tab walk starts where the page put focus, as a keyboard user's does |

After the fixes the same 9 sites gave 90 findings on 22.12. GOV.UK went from 1 to 0, Wikipedia from 11 to 1, IKEA from 160 to 30, and Ryanair from 36 to 6.

## What axe-core adds, checked by hand

Before the merge, 78 findings came from axe-core alone. We looked at each one on the live page:

- **42 were false alarms, now left out.** axe compares a control's visible text with its spoken name including punctuation, so Lidl's "Rower Sprawdź" named "Rower. Sprawdź" failed, as did BBC's podcast links (24) and IKEA's language button. Someone using voice control says the words, not the dots.
- **Real label-in-name failures (2.5.3), which we have no rule for.** Ryanair's 16 destination cards show a call to action ("Find Out More", "Plan your visit") that their spoken name drops, so saying those words to voice control may not work. ING's "Poznaj ich sposoby", Intercity's "Kup bilet okresowy" and "logowanie i rejestracja", and Stripe's "Read the story" are named something else entirely.
- **Other real ones we have no rule for:** Ryanair's cookie-policy links differ from the text around them only by colour (1.06:1, no underline), Intercity's time field is a `combobox` without `aria-expanded`, Apple's gallery lists hold children a list can't have, and Lidl's carousel scrolls but can't take focus.
- **One bug in our own contrast rule.** Intercity's "Allow all" cookie button (white on orange, 3.1:1) was skipped because a picture lay behind the dialog, although the button has a solid background. Fixed in the patch: a picture behind a solid box no longer counts.
- **Weak or not confirmed:** Apple's "Listen now" sits in a slide dimmed until its turn, GitHub's flagged dot is marked disabled, Stripe's three product cards are named by their heading and the rest of the text comes from an illustration, Apple's bag button counts a "0 +" badge, and Lidl's image without `alt` had not loaded yet.

## What it does not catch

- **Anything that needs judgement:** whether alt text is accurate, reading order, plain language, captions, and how a screen reader actually announces the page. Test with VoiceOver or NVDA before a release.
- **Shadow DOM:** our keyboard and layout rules don't look inside it; the axe-core ones do.
- **Keyboard focus inside iframes:** the other rules run there, but visible and hidden focus are only checked on the page itself. BBC's consent dialog was the only iframe in view on the 12 audited sites, and it came out clean.
- **Sites behind bot checks:** OLX, Zalando, Allegro and Revolut answered headless Chromium with HTTP 403. Until 23.12 this page listed two findings for OLX; they came from its CDN's error page, not from OLX. The audit now goes by the HTTP status, not only the wording.
- **Not yet checked by hand:** Booking's search fields reported as small targets (they sit inside larger clickable wrappers, so they may count as large enough), Wikipedia's media duration label, and BBC's cookie-bar links (195×16 px).

## Reproduce

```bash
npm install
npm run audit -- https://www.gov.uk https://www.lidl.pl     # add --benchmark for the split above, JSON=out.json to keep every finding
```
