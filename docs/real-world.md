# Real sites: what the check finds, and what it misses

Our demo shop and payment app were built with planted bugs, so a check that catches them proves little on its own. Here we ran the same audit on 16 public home pages and checked the findings by hand.

**Method.** `npm run audit -- <urls>` ([`audit.mjs`](../contrib/e2e-to-be-accessible/audit.mjs)) runs the 24 `toBeAccessible()` rules straight from the patch, then axe-core (WCAG 2.0–2.2 A/AA) on the same page. We ran it on 22.12.2026: one load per home page, 1280×800, `en-GB`, as a first-time visitor (cookie banners left open, no sign-in). Home pages change between loads (A/B tests, carousels, consent variants), so the counts move a little from run to run. Every finding is in [`evals/results/real-world.json`](../evals/results/real-world.json).

## Results

| Site | Ours | axe-core | Found only by us (no matching axe rule) |
|---|--:|--:|---|
| gov.uk | 0 | 0 | |
| en.wikipedia.org | 1 | 0 | keyboard |
| bbc.co.uk | 2 | 24 | target-size |
| github.com | 7 | 5 | link-purpose |
| stripe.com | 16 | 6 | link-purpose, keyboard, focus-visible, focus-obscured |
| apple.com | 11 | 15 | |
| booking.com | 17 | 0 | keyboard, target-size, text-spacing |
| ikea.com | 30 | 2 | landmarks, link-purpose, keyboard, focus-visible |
| ryanair.com | 6 | 18 | input-purpose, keyboard |
| olx.pl | 2 | 1 | landmarks |
| lidl.pl | 47 | 19 | link-purpose, keyboard, target-size, text-spacing |
| intercity.pl | 21 | 13 | keyboard, target-size |
| ing.pl | 30 | 1 | focus-visible, focus-obscured |
| zalando.co.uk, allegro.pl, revolut.com | not audited | | The headless browser got a bot check or an empty shell. The audit says so instead of reporting a clean page, and we did not try to get round it. |

Counts are elements, so one pattern repeated across a page counts once per element. GOV.UK, known for its accessibility work, comes out clean in both tools, which is the check we wanted: no false alarm on a site that does it right.

## Real barriers axe-core reports nothing for (checked by hand)

These need a keyboard, a focus ring or a real layout, which is what the audit tests and a static DOM scan cannot see:

- **intercity.pl: the text-size switcher can't be used with the keyboard.** The "A A A" control that enlarges the text is three `<span>`s with an `aria-label`: no button, no `tabindex`. 120 Tab presses never reach it. The feature built for low-vision users is out of reach for keyboard and switch users.
- **ryanair.com: the deal tabs work only with a mouse.** "ONE MORE TRIP? / FESTIVE FARES / SKI TRIPS / CAR HIRE / HOTELS" are `<div>`s with a pointer cursor. A click opens each tab's panel, but Tab never reaches them, so a keyboard user can't open those deals.
- **ing.pl: focus goes behind the cookie dialog.** After the dialog's three buttons, Tab moves on to page links and buttons hidden under it, so a keyboard user can't see where they are (WCAG 2.4.11).
- **stripe.com: focused buttons show no focus.** The stats buttons ("135+", "US$1.9tn", "99.999%") look exactly the same with and without keyboard focus. We confirmed this with screenshots.
- **lidl.pl (likely): product hotspots are mouse-only.** The "shop the look" dots on photos (32×32 `<section>`s with a pointer cursor) can't take focus. The cookie dialog blocked our test click, so we did not see what a click opens.

axe-core agrees with us on GitHub's 6×6 px carousel dots (target size), OLX's missing `lang`, and Intercity's unnamed controls.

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
| A consent dialog that holds focus read as focus hidden behind it | BBC (200 in one run) | The Tab walk starts where the page put focus, as a keyboard user's does |

After the fixes the same 9 sites give 90 findings. GOV.UK went from 1 to 0, Wikipedia from 11 to 1, IKEA from 160 to 30, and Ryanair from 36 to 6.

## What it does not catch

- **What axe-core checks and we don't:** label-in-name mismatches (2.5.3; axe flagged them on 8 of the 13 sites), ARIA attribute validity (`aria-allowed-attr`, `aria-required-*`), links told apart only by colour, and scroll regions you can't reach by keyboard. The two tools complement each other, so `audit.mjs` runs both.
- **Anything that needs judgement:** whether alt text is accurate, reading order, plain language, captions, and how a screen reader actually announces the page. Test with VoiceOver or NVDA before a release.
- **Iframes and shadow DOM:** BBC's consent dialog is an iframe, so the audit can't look inside it.
- **Sites behind bot checks:** Zalando, Allegro and Revolut served a challenge or an empty page to headless Chromium.
- **Not yet checked by hand:** Booking's search fields reported as small targets (they sit inside larger clickable wrappers, so they may count as large enough), Wikipedia's media duration label, and BBC's cookie-bar links (195×16 px).

## Reproduce

```bash
npm install
npm run audit -- https://www.gov.uk https://www.lidl.pl     # add JSON=out.json to keep every finding
```
