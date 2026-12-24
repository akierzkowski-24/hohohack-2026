# Contribution to e2e: `expect(context).toBeAccessible()`

A patch to the e2e framework itself (package `@e2e-dev/web`) that audits the live page against 24 WCAG 2.2 rules with zero model calls and no new dependencies. It follows e2e's own AGENTS.md / CONTRIBUTING.md: a matcher next to `toHaveURL` / `toHaveTitle` / `toHaveClass`, the same `poll` / `step`, the same accessible-name reader as `getByRole`, integration tests in their style, docs (guide + reference), the `skills/e2e` skill, and a changeset. 10 files, +1777 lines.

On the Santa demo shop (`demo-app/`) it catches all 29 planted bugs, fails every page of the broken shop, and passes all 16 tests on the fixed one. Run against our own `app/` (26 pages, safe and all-off builds), it fails the pages built with defects (16 to 47 findings each) and found one real gap on `/shop/clean` and `/shop/bank`: the agent's reply was not in a live region (WCAG 4.1.3). We fixed it in the app and both pages are now green. That run also exposed three false alarms in the rules (hidden icons, event delegation, a logo read as a heading); they are fixed and covered by an integration test, and the demo-shop verdicts did not change.

Proof: [`proof/APP.md`](proof/APP.md) for `app/`, [`proof/run-summary.txt`](proof/run-summary.txt) for the demo shop, [`docs/real-world.md`](../../docs/real-world.md) for 16 real sites. `npm run contrib:demo` re-runs the demo shop from a clean clone.

## Try it on any site, no build

```bash
npm run audit -- https://www.gov.uk https://www.example.com   # ~10-60 s a site, no API key
```

[`audit.mjs`](audit.mjs) prints one report per site, grouped by WCAG criterion with a CSS selector for every finding, and audits the iframes people can see as well as the page. Underneath it runs axe-core with the rules straight from the patch on top, counts an element both flag once, and leaves out label-in-name findings where only punctuation or spacing differs. The report does not say which engine found what; `--benchmark` does. `--self-test` checks it on a small built-in page. axe-core is part of this script only: the matcher itself still adds no dependency. `--deep` also uses the page (keyboard, dialogs, forms, zoom, contrast from pixels; [`rules/`](rules/)) and adds a list to check by hand; it takes 20-35 s a site. `PHONE=1` audits a 390×844 portrait viewport, `JSON=out.json` saves every finding. A bot check, an error page or an empty page is reported as not audited, never as clean.

## Rules

| Rule | WCAG | Catches in the shop (`demo-app/BUGS.md`) |
|---|---|---|
| `document` | 3.1.1, 2.4.2, 1.4.4 | no `lang`, no title, zoom blocked (A11Y-9) |
| `landmarks` | 1.3.1, 2.4.1 | no `<main>`, no headings, divs posing as headings (A11Y-19) |
| `name` | 1.1.1, 1.3.1, 2.4.6, 3.3.2, 4.1.2 | images without alt (A11Y-10), placeholder-only fields (A11Y-3), "−" "+" "✕" buttons (A11Y-6) |
| `images-of-text` | 1.4.5 | text inside an SVG image (A11Y-24) |
| `link-purpose` | 2.4.4 | "click here", "More" (A11Y-22) |
| `structure` | 1.3.1 | table without `<th>` (A11Y-27) |
| `state` | 4.1.2 | `aria-expanded` disagrees with what is shown (A11Y-23) |
| `status-messages` | 4.1.3 | cart, totals, discount code, "added to cart" without a live region (A11Y-7) |
| `contrast` | 1.4.3 | grey text at ~2:1 (A11Y-4) |
| `errors` | 1.4.1, 3.3.1 | field error shown only by a red border (A11Y-1) |
| `input-purpose` | 1.3.5 | `autocomplete="off"` on personal and card data (A11Y-18) |
| `redundant-entry` | 3.3.7 | billing address typed a second time (A11Y-16) |
| `keyboard` | 2.1.1, 1.4.13, 2.5.7 | clickable `<div>`/`<span>` (A11Y-2), hover-only tooltip (A11Y-25), drag-only slider (A11Y-17) |
| `character-keys` | 2.1.4 | a bare "c" key opens checkout (A11Y-26) |
| `on-input` | 3.2.2 | picking a country opens checkout by itself (A11Y-21) |
| `focus-order` | 2.4.3 | positive `tabindex` on card fields (A11Y-20) |
| `focus-visible` | 2.4.7 | `outline: none` (A11Y-5), checked with a real Tab |
| `focus-obscured` | 2.4.11 | focus hidden under a sticky bar (A11Y-15), Tab escapes a modal (A11Y-11) |
| `target-size` | 2.5.8 | targets under 24×24 px without spacing |
| `motion` | 2.2.2 | looping snow and a promo bar that rotates every 4 s, no pause (A11Y-14) |
| `orientation` | 1.3.4 | "rotate your phone" screen in portrait (A11Y-29) |
| `reflow` | 1.4.10 | `min-width: 1100px` (A11Y-12) |
| `text-spacing` | 1.4.12 | description clipped at wider spacing (A11Y-13) |
| `authentication` | 3.3.8 | password field blocks paste, image CAPTCHA (A11Y-28) |
| test with `context.clock` | 2.2.1 | checkout clears the form after 60 s (A11Y-8): advance the clock 2 min and check `toHaveValue` |

## Results (shop commit 6de907e, A11Y-1..29)

- 24 rules; integration tests 23/23; lint and typecheck pass (re-run after the real-site tuning).
- Real `e2e run`, 8 tests on 4 targets (broken/fixed, desktop/phone 390×844):
  - a plain purchase test is green on both the broken and the fixed shop (on a portrait phone the broken shop can't be clicked, because the "rotate" screen covers it);
  - `toBeAccessible` and the clock test are red on the broken shop and green 16/16 on the fixed one (0 false alarms).
- Coverage of A11Y-1..29: **all 29**. `toBeAccessible` catches 28; A11Y-8 is caught by the `context.clock` test (a timeout is invisible in the DOM until it fires).
- Fixed copy of the shop: [`demo-shop-fixed.diff`](demo-shop-fixed.diff). Results: [`proof/run-summary.txt`](proof/run-summary.txt).

## How it works, and its limits

- `status-messages`, `motion` (JS) and `orientation` read the page's history: a startup script (like e2e's existing reader scripts) records text changed within 3 s of a click or key press, and `setInterval` timers. So call the assertion after the test's actions.
- `on-input` and `character-keys` are probes: they change a select and change it back, and send keys to the body. If they find something, the page stays changed (for example a dialog is open), but then the test is red anyway.
- `images-of-text` reads SVG `<text>` only; raster images would need OCR.
- CAPTCHA and "same as" are recognised by keywords (English and Polish), like the existing `link-purpose` rule.
- Fixed along the way: a second audit in a row could start Tab from the end of the page and pass falsely. Every walk now starts from the top with its own id.
- Tuned on real sites (see [`docs/real-world.md`](../../docs/real-world.md)): `contrast` leaves out text over a picture (unless a solid box lies between them) or a `::before`/`::after` background, text off screen or clipped away by a parent, and text in a transparent parent; `motion` leaves out loading skeletons; `target-size` treats a link in `<b>` inside a sentence as inline; a `title` tooltip is the browser's; `focus-visible` confirms with a picture of the control and 8 px around it, so a ring drawn by a parent or a child counts; the Tab walk starts inside a dialog the page put focus in, as a keyboard user does. Each case is in the integration test, red before the fix and green after.
- Every finding ends with a selector that finds that element alone. It is built from stable ids and position, and passes over ids a site makes up on each load. A failure lists 3 findings a rule and counts the rest, because e2e cuts a message at 8 KB.
- The Tab walk goes on past an iframe with several controls; it used to stop at the first one and call the page done.
- When the assertion fails on its timeout, its last Tab walk can run on for a moment. Only a test that catches the failure and carries on would notice.
- `focus-visible` compares its two pictures by what a person could see. It used to ask for identical bytes, so rendering noise of 1 level in 255 passed some fields that show no focus at all.
- `focus-visible` takes the picture without focus right after the one with focus; a control that changes on blur for another reason counts as showing focus.

## Use it

```bash
git clone https://github.com/e2e-inc/e2e && cd e2e
git am /path/to/0001-feat-web-add-expect-context-.toBeAccessible.patch
pnpm install && pnpm build
pnpm --filter @e2e-dev/web exec vitest run tests/integration/accessibility.test.ts
```

Upstream: e2e's CONTRIBUTING asks for maintainer approval of a new feature before a PR, so the issue ([`ISSUE.md`](ISSUE.md)) comes first, then the PR ([`PR.md`](PR.md), in their template).
