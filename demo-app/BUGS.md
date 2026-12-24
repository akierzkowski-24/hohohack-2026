# Planted bugs in Santa's Gift Shop

![Shop](screenshot.png)

The shop has two kinds of planted bugs:

- **F1–F5, functional bugs.** e2e tests always catch them.
- **A11Y-1–A11Y-29, accessibility violations** (WCAG 2.1/2.2 AA, the level of EN 301 549, which the EAA and the Polish law point to). The e2e tests stay green, yet a blind, low-vision, keyboard-only or zoomed-in user cannot buy a present.

Every bug is marked in the code with a comment (`F4`, `A11Y-13` and so on) in `public/app.js`, `public/index.html` or `public/style.css`.

How to run (from `demo-app/`):

```bash
npm install
npm start          # shop at http://127.0.0.1:3000
npm test           # e2e: 14 tests (the runner starts the shop on :3100 itself)
cd .. && npm run audit -- http://127.0.0.1:3000   # the audit on the open shop; npm run contrib:demo runs every page, broken and fixed
npm run journey -- http://127.0.0.1:3000 demo-app/journey.txt   # a purchase by keyboard alone (from the repo root): stuck at "Place order"
```

## Result (12.12.2026)

| Tool | What it showed |
|---|---|
| e2e, 14 tests (Claude Haiku as the agent, `--no-cache`) | **9 green, 5 red.** The red ones are exactly F1–F5. The whole purchase (address, billing address, card) passes green. 49 s, 13 model calls. |
| axe-core alone (WCAG 2.0–2.2 A/AA) | **3 of 29** violations: contrast (19 elements), images without `alt` (8), no `lang` + zoom blocked. |
| **`toBeAccessible()`** (0 model calls) | **28 of 29**, each with its WCAG criterion and the exact element. A11Y-8, a form that clears itself after 60 s, is caught by a test with e2e's fake clock. |

What it shows: a green e2e run only means "works with a mouse, for a sighted person, on a large screen, in no hurry". The e2e agent clicks a `<div>` as if it were a button, finds fields by their placeholder and fills the form in seconds, so it never stumbles where a person does. Even axe sees only 3 of the 29 violations.

False alarms: the fixed copy of the shop ([`demo-shop-fixed.diff`](../contrib/e2e-to-be-accessible/demo-shop-fixed.diff)) passes `toBeAccessible()` 16/16 with no finding (`npm run contrib:demo`). A few checks are heuristics for common patterns (for example, 3.3.7 looks for fields whose label repeats an earlier field).

## Functional bugs: e2e catches them

| # | Bug | Test that fails |
|---|---|---|
| F1 | Free delivery "from $50" is computed as `> 50`, so an order of exactly $50 pays $5.99. | `[F1] gives free shipping on an order of exactly $50` |
| F2 | Search is case-sensitive: "snow globe" finds nothing. | `[F2] search ignores letter case` |
| F3 | Entering XMAS10 again stacks the discount (10% → 19%). | `[F3] applying the same code twice keeps a single 10% discount` |
| F4 | Unticking gift wrap does not remove the $4.00 fee. | `[F4] unticking gift wrap removes the fee` |
| F5 | The cart badge counts products, not items (2 socks + 1 reindeer = "2"). | `[F5] the cart badge counts items, not products` |

e2e catches them because they change **what is on screen** (an amount, a result list, a counter), and the test compares that with the expected value.

## Accessibility violations: e2e misses them

| # | Violation | WCAG | Who it blocks | axe? | Our audit | Why e2e passes |
|---|---|---|---|---|---|---|
| A11Y-1 | Form errors shown only by a red border, with no text and no `aria-invalid`. | 1.4.1, 3.3.1 | blind, colour-blind | no | yes | The test checks the order did not go through, not whether the user knows what to fix. |
| A11Y-2 | Categories, "Place order", closing the dialog and "Gift guide" are clickable `<div>`/`<span>`: no focus, no role. Buying with the keyboard alone is impossible. | 2.1.1, 4.1.2 | keyboard, screen reader, voice control | no | yes | The agent and `tap()` click anything with text. |
| A11Y-3 | Fields have only a placeholder, no `<label>`. | 1.3.1, 3.3.2 | screen reader, memory impairments | no | yes | The agent and `getByPlaceholder` find a field by its placeholder. axe counts a placeholder as a name. |
| A11Y-4 | Prices, descriptions, hints: grey `#b5b5b5` on white (about 2:1, 4.5:1 required). | 1.4.3 | low vision, older people | **yes** | yes (via axe) | The test reads text from the DOM; colour does not matter to it. |
| A11Y-5 | Focus invisible (`*:focus { outline: none }`). | 2.4.7 | keyboard | no | yes | The tests do not use the keyboard. |
| A11Y-6 | −, +, ✕ in the cart and ✕ in the dialog: bare symbols, 18×18 px. | 2.4.6, 4.1.2, 2.5.8 | screen reader, motor impairments | no | yes | The test uses `data-testid`. axe counts "−" as a name. |
| A11Y-7 | Cart changes, totals, discount code and "added to cart" (gone after 2 s) with no `aria-live`. | 4.1.3 | screen reader | no | yes | The test reads the DOM directly. |
| A11Y-8 | Checkout closes after 60 s without warning and the data is lost. | 2.2.1 | slower typists, screen reader, motor | no | yes (fake clock) | The agent fills the form in about 6 s. |
| A11Y-9 | `<html>` without `lang`, zoom blocked (`user-scalable=no`). | 3.1.1, 1.4.4 | screen reader (wrong pronunciation), low vision | **yes** | yes | Not about logic. |
| A11Y-10 | Product photos without `alt`. | 1.1.1 | blind | **yes** | yes | The test looks for the product heading, not the image. |
| A11Y-11 | Checkout window without `role="dialog"`/`aria-modal`; focus does not enter it and Tab escapes to the page underneath. | 2.4.3, 4.1.2 | keyboard, screen reader | no | yes | The agent sees the window in the screenshot and clicks the fields. |
| A11Y-12 | `min-width: 1100px`: at 320 px (400% zoom) the page scrolls sideways. | 1.4.10 | low vision, phone | no | yes | The tests run at 1280×720. |
| A11Y-13 | The product description has a fixed height: with wider text spacing it is cut off. | 1.4.12 | dyslexia, low vision | no | yes | Nobody changes text spacing. |
| A11Y-14 | Snow in the banner falls forever and the promo bar changes every 4 s, with no pause. | 2.2.2 | ADHD, vestibular disorders, screen reader | no | yes | The motion does not change the DOM the test checks. |
| A11Y-15 | A sticky bottom bar fully covers the focused button. | 2.4.11 (WCAG 2.2) | keyboard, magnifier | no | yes | The agent scrolls and clicks with the mouse. |
| A11Y-16 | The billing address must be typed again, with no "same as delivery". | 3.3.7 (WCAG 2.2) | motor, cognitive | no | yes | Typing does not bother the agent. |
| A11Y-17 | The delivery day is chosen only by dragging a slider: no keyboard and no buttons. | 2.5.7 (WCAG 2.2), 2.1.1 | hand tremor, keyboard, voice control | no | yes | The test leaves the default day. |
| A11Y-18 | `autocomplete="off"` on name, email, address and card. | 1.3.5 | cognitive, motor (autofill) | no | yes | The agent types the data anyway. axe reports only invalid values, and `off` is valid. |
| A11Y-19 | Section headings ("Your cart", "Shipping and payment", the banner slogan) are styled `<div>`s; no `<main>`/`<nav>`. | 1.3.1, 2.4.6 | screen reader (heading navigation) | no | yes | The test looks for text, not structure. |
| A11Y-20 | Card fields have `tabindex="1..3"`: Tab jumps to them before the rest of the form. | 2.4.3 | keyboard, screen reader | no | yes | The agent clicks the fields and never uses Tab. |
| A11Y-21 | Choosing the delivery country opens checkout at once (a change of context without confirmation). | 3.2.2 | screen reader, keyboard (arrow keys change the value), cognitive | no | yes | The test does not change the country. |
| A11Y-22 | "click here" and "More" links with no context. | 2.4.4 | screen reader (links list), cognitive | no | yes | The test does not read the footer. Changed on 23.12.2026: until then both links stood in a sentence that says where they lead ("For the terms click here"), which passes 2.4.4 (only 2.4.9, AAA, fails). They now stand outside it, so "29 of 29" rests on the changed page. |
| A11Y-23 | "Shipping & returns" expands, but `aria-expanded` stays `false`. | 4.1.2 | screen reader | no | yes | The agent sees the open panel on screen. |
| A11Y-24 | The "10% off everything / Use code XMAS10" banner is text in an image; its alt says only "Christmas offer". | 1.4.5 (and 1.1.1) | low vision (cannot zoom or recolour it), screen reader | no | yes | axe sees a non-empty alt and is satisfied. |
| A11Y-25 | The "ⓘ" shipping hint shows only on mouse hover, Esc does not close it, and it vanishes when the pointer moves onto it. | 1.4.13 | screen magnifier, hand tremor, keyboard | no | yes | The test never hovers. |
| A11Y-26 | The bare "c" key opens checkout, with no way to turn it off. | 2.1.4 | voice control (stray letters), keyboard | no | yes | The agent types only in fields, where the shortcut is off. |
| A11Y-27 | The shipping rates table has no `<th>`: bold text instead of headers. | 1.3.1 | screen reader (cells without context) | no | yes | The test does not check table structure. |
| A11Y-28 | "Member prices" sign-in: pasting the password is blocked and the CAPTCHA is image-only. | 3.3.8 (WCAG 2.2) | password managers, dyslexia, blind | no | yes | The tests never sign in. |
| A11Y-29 | On a portrait phone the shop shows "rotate your device" instead of the shop. | 1.3.4 | people with a phone mounted on a wheelchair | no | yes | The tests run in landscape, 1280×720. |

Results per page and rule: [`run-summary.txt`](../contrib/e2e-to-be-accessible/proof/run-summary.txt).

## What our audit does not check

- How it really sounds in a screen reader (VoiceOver/NVDA): the order and wording of announcements.
- 2.4.3: we check only that Tab reaches things and that focus stays in a dialog, not that the order is logical.
- Plain language, clarity of text, cognitive load.
- 1.4.1 outside forms (charts drawn in colour, say), colour-blindness simulation.
- Mobile beyond orientation (multi-finger gestures 2.5.1, device motion 2.5.4).
- 3.3.3 (error suggestion) and 3.2.6 (consistent help) are not checked yet.

## Why it costs money: the law

- **EAA:** Directive (EU) 2019/882, the European Accessibility Act. Since 28.06.2025 it covers e-commerce services among others. Conformance with EN 301 549 (which includes WCAG 2.1 AA) gives a presumption of meeting the requirements.
- **Poland:** the Act of 26.04.2024 on ensuring that certain products and services meet accessibility requirements (Dz.U. 2024 poz. 731), the Polish Accessibility Act. In force since 28.06.2025.
  - **Art. 73:** for failing to make a service accessible, the President of PFRON (or the market surveillance authority) imposes a fine of **up to 10 times the average monthly salary, but no more than 10% of turnover** from the previous year. The amount depends on how serious the breach is, how many services are inaccessible and **how many people it affects**.
  - **Art. 62:** it can also order fixes (up to 120 days) or ban the service (up to 180 days).
  - **Art. 4(1):** micro-enterprises providing services are exempt.

Sources: [text of the Act (Sejm, ELI)](https://api.sejm.gov.pl/eli/acts/DU/2024/731/text.html), [gov.pl: the Polish Accessibility Act and e-commerce](https://www.gov.pl/web/dostepnosc-cyfrowa/polski-akt-o-dostepnosci--uslugi-handlu-elektronicznego), [CCPC: the EAA and micro-enterprises](https://www.ccpc.ie/business/enforcement/accessibility/european-accessibility-act-guidelines-for-microenterprises/). This is not legal advice.
