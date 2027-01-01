# Contribution to e2e: `expect(context).toBeAccessible()`

A patch to the e2e framework itself (package `@e2e-dev/web`) that audits the live page against 25 WCAG 2.2 rules with zero model calls and no new dependencies, in Chromium. It follows e2e's own AGENTS.md / CONTRIBUTING.md: a matcher next to `toHaveURL` / `toHaveTitle` / `toHaveClass`, the same `poll` / `step`, the same accessible-name reader as `getByRole`, integration tests in their style, docs (guide + reference), the `skills/e2e` skill, and a changeset. 11 files, +3708 lines.

On the Santa demo shop (`demo-app/`) it catches all 29 planted bugs, fails every page of the broken shop, and passes all 16 tests on the fixed one. Run against our own `app/` (26 pages, safe and all-off builds), it fails the pages built with defects (16 to 47 findings each) and found one real gap on `/shop/clean` and `/shop/bank`: the agent's reply was not in a live region (WCAG 4.1.3). We fixed it in the app and both pages are now green. That run also exposed three false alarms in the rules (hidden icons, event delegation, a logo read as a heading); they are fixed and covered by an integration test, and the demo-shop verdicts did not change.

Proof: [`proof/APP.md`](proof/APP.md) for `app/`, [`proof/run-summary.txt`](proof/run-summary.txt) for the demo shop, [`docs/real-world.md`](../../docs/real-world.md) for real sites (16 home pages and 51 more pages). `npm run contrib:demo` re-runs the demo shop from a clean clone.

## Try it on any site, no build

```bash
npm run audit -- https://www.gov.uk https://www.example.com   # ~10-60 s a site, no API key
```

[`audit.mjs`](audit.mjs) prints one report per site, grouped by WCAG criterion with a CSS selector for every finding, and audits the iframes people can see as well as the page. Underneath it runs axe-core with the rules straight from the patch on top, counts an element both flag once, and leaves out label-in-name findings where only punctuation or spacing differs. The report does not say which engine found what; `--benchmark` does. `--self-test` checks it on a small built-in page. axe-core is part of this script only: the matcher itself still adds no dependency.

For authenticated apps and CI, pass `--config <file>` (JSON defaults for flags, `urls`, and `headers`; CLI flags override), `--storage-state <file>` (Playwright `storageState` JSON), repeatable `--header "Name: Value"`, `--baseline <file>` (hides findings already recorded in a previous `JSON=` report for the same URL, frame, selector, and WCAG criterion), `--crawl <N>` (follows same-origin links up to `N` pages total), `--sitemap <url|file>` (loads URLs from a `sitemap.xml` URL or local file, supporting `<sitemapindex>`), `--health` (passive runtime, network, broken-image, CLS, mixed-content, security-header, SEO meta, cookie-banner parity, pre-consent tracking, and form ergonomics checks on the initial page load, kept separate from WCAG counts and exit codes), `--check-links` (opt-in broken-link check on up to 40 links per page, ignoring 401/403/429), `--check-clicks` (opt-in dead-click check on up to 15 safe buttons in an isolated context with network writes blocked), and `SARIF=out.sarif` for GitHub code scanning. Compare two `JSON=` reports with `npm run diff -- old.json new.json [--md] [--fail-on-new]`. `--ai` is decoupled from `--deep`: it sends a compact outline and small screenshots to Claude Haiku (override model with `AI_MODEL`; needs `ANTHROPIC_API_KEY`; pair with `--deep` to run both). `--ai-dir <dir>` exports the same outline, screenshots, and estimated token count with zero API call. A sample workflow is in [`examples/accessibility-ci.yml`](examples/accessibility-ci.yml).

`--deep` also uses the page (keyboard, dialogs, forms, zoom, contrast from pixels; [`rules/`](rules/)) and adds a list to check by hand; it takes one to two minutes a site. It looks inside iframes that are shown (the first three with controls are also used, the others only read) and open shadow DOM, and compares the pages of one site when you give it two or more. It reads up to three linked PDFs and reports those without tags. When a site answers 429, it waits as asked and tries again, or stops and says so. The rules press buttons and type into forms, also in iframes of other companies; everything but GET requests is held back, WebSocket messages included. A rule that runs out of time is named as not finished (while keeping partial findings returned on abort), and the exit code is then 1 even with no findings; on most heavy real pages at least one is. `PHONE=1` audits a 390×844 portrait viewport, `JSON=out.json` saves every finding, and `HTML=report.html` a web page with a picture of each kind of problem, to pass on ([`webpage.mjs`](webpage.mjs)); a rule that uses the page takes its picture the moment it sees the fault ([`rules/moments.mjs`](rules/moments.mjs)), for the rest the page is pictured at the end. A bot check, an error page or an empty page is reported as not audited, never as clean.

[`--strict`](rules/strict.mjs) adds advice beyond level AA, in a list of its own that is not counted and never fails the audit: controls under 44×44 px (2.5.5), focus that is partly covered (2.4.12) or weakly marked (2.4.13), long or tight lines (1.4.8), contrast under 7:1 (1.4.6, axe-core's rule), one link text for several places (2.4.9, axe-core's), movement tied to scrolling, movement that ignores `prefers-reduced-motion`, `forced-colors` High Contrast checks (stripped `box-shadow` focus rings and inline SVG icons matching the forced Canvas background), `skip-link-works` (2.4.1, verifies the first skip link lands focus in its target), `root-font-size` (1.4.4, verifies running text grows when `html` font-size doubles), and `prefers-contrast` (flags borderless ghost controls under `prefers-contrast: more`). A component that repeats is one finding.

[`journey.mjs`](journey.mjs) walks through a task with the keyboard only: `npm run journey -- https://shop.example 'press Add to basket' 'fill Email=me@example.com' 'see Thank you'`. It accepts `--audit` (runs passive WCAG checks on the initial page and whenever the URL, dialog count, or control count changes), `key <Key>`, `not-see <words>`, `--storage-state <file>`, repeatable `--header "Name: Value"`, `HTML=journey.html` (embedded screenshots of stuck/failed steps or the final step), and `JSON=journey.json`. It knows controls by their words, takes the first match in Tab order, and does not know what a screen reader says between the steps.

### Journeys and audits in e2e tests (zero fork)

[`keyboard.mjs`](keyboard.mjs) needs no fork: it uses `surfaceOf()`, which e2e documents for reaching the live page, and loads the 25 rules through [`patch-loader.mjs`](patch-loader.mjs). Tried with e2e 0.26.1 and `@e2e-dev/web` 0.17.2, in Chromium. Copy `keyboard.mjs`, `journey.mjs`, `patch-loader.mjs`, `webpage.mjs`, and `rules/pixels.mjs` (or run directly from this repo), then:

```ts
// e2e.config.ts
import { surfaceOf, web } from '@e2e-dev/web';
import { withKeyboard } from './keyboard.mjs';
export default { targets: [{ engine: withKeyboard(web(), surfaceOf), app: { url: 'http://localhost:3000' } }] };

// tests/checkout.e2e.ts
import { test as base } from '@e2e-dev/web';
import { keyboard } from '../keyboard.mjs';
const test = base.extend({ keyboard });

test('opens the checkout and passes WCAG checks', async ({ app, keyboard, screen }) => {
  await app.open('/');
  await keyboard.audit();
  await keyboard.journey(['press Add to cart', 'press Go to checkout']);

  await expect(screen.getByPlaceholder('Card number')).toBeVisible();
});
```

`keyboard.audit(options)` runs the 25 WCAG rules and fails on confirmed violations or an incomplete run. `keyboard.journey(steps)` fails the test when a step works only with a mouse; barriers that slow people down but do not stop them, such as a missing focus mark, are returned in `steps[].notes`. [`keyboard/`](keyboard) is a full example tested by `npm run journey:e2e`.

## Rules

| Rule | WCAG | Catches in the shop (`demo-app/BUGS.md`) |
|---|---|---|
| `document` | 3.1.1, 2.4.2, 1.4.4 | no `lang`, no title, zoom blocked (A11Y-9) |
| `landmarks` | 1.3.1, 2.4.1 | no `<main>`, no headings, divs posing as headings (A11Y-19) |
| `name` | 1.1.1, 1.3.1, 2.4.6, 3.3.2, 4.1.2 | images without alt (A11Y-10), placeholder-only fields (A11Y-3), "−" "+" "✕" buttons (A11Y-6) |
| `label-in-name` | 2.5.3 | none planted; a button that shows "Buy now" but is named "Submit order", so voice control cannot find it |
| `images-of-text` | 1.4.5 | text inside an SVG image (A11Y-24) |
| `link-purpose` | 2.4.4 | "click here", "More" (A11Y-22) |
| `structure` | 1.3.1 | table without `<th>` (A11Y-27); a list with children a list cannot have |
| `state` | 4.1.2 | `aria-expanded` disagrees with what is shown (A11Y-23); a role without the state it must have, such as a combobox with no `aria-expanded` |
| `status-messages` | 4.1.3 | cart, totals, discount code, "added to cart" without a live region (A11Y-7) |
| `contrast` | 1.4.3 | grey text at ~2:1 (A11Y-4) |
| `errors` | 1.4.1, 3.3.1 | field error shown only by a red border (A11Y-1) |
| `input-purpose` | 1.3.5 | `autocomplete="off"` on personal and card data (A11Y-18) |
| `redundant-entry` | 3.3.7 | billing address typed a second time (A11Y-16) |
| `keyboard` | 2.1.1, 1.4.13, 2.5.7 | clickable `<div>`/`<span>` (A11Y-2), hover-only tooltip (A11Y-25), drag-only slider (A11Y-17), a scroll area with nothing to focus, a keyboard trap (2.1.2), also one of several controls that Tab goes round for ever |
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

- 25 rules; integration tests 60/60; unit tests, lint and typecheck pass (31.12.2026). Chromium only: in Firefox and WebKit the matcher refuses with `UNSUPPORTED_CAPABILITY`, because it missed barriers there and, in Firefox, gave false alarms on focus rings.
- Real `e2e run`, 8 tests on 4 targets (broken/fixed, desktop/phone 390×844):
  - a plain purchase test is green on both the broken and the fixed shop (on a portrait phone the broken shop can't be clicked, because the "rotate" screen covers it);
  - `toBeAccessible` and the clock test are red on the broken shop and green 16/16 on the fixed one (0 false alarms).
- Coverage of A11Y-1..29: **all 29**. `toBeAccessible` catches 28; A11Y-8 is caught by the `context.clock` test (a timeout is invisible in the DOM until it fires). Checked bug by bug on 23.12.2026; the fixed shop had 0 findings in 7 states. A11Y-22 was changed that day so that it really fails 2.4.4 (see [`BUGS.md`](../../demo-app/BUGS.md)); on the old page the matcher rightly passes it.
- Fixed copy of the shop: [`demo-shop-fixed.diff`](demo-shop-fixed.diff). Results: [`proof/run-summary.txt`](proof/run-summary.txt).

## How it works, and its limits

- `status-messages`, `motion` (JS) and `orientation` read the page's history: a startup script (like e2e's existing reader scripts) records text changed within 3 s of a click or key press, and `setInterval` timers. So call the assertion after the test's actions.
- `on-input` and `character-keys` are probes, run once per assertion: they change each select and change it back, and press every letter and digit until one does something. In an app where a bare key deletes or sends, that key will do so; leave the two out with `rules`. If they find something, the page stays changed, but then the test is red anyway.
- Open shadow roots are read by every rule, nested roots and slots included; a finding there has a selector of the form `host >> button`. Closed roots cannot be read, and the matcher does not look inside iframes (`audit.mjs` does).
- `focus-visible` passes an editable text field whose caret shows: W3C gives the caret as an example of a visible indicator.
- `focus-obscured` counts a control as hidden only if nothing of it shows through: a see-through layer is no cover. The Tab walk starts inside a dialog that holds focus and has no limit but the time; a walk cut short never passes.
- Kept as known limits: carousel arrows for the mouse beside dots or slides that work by keyboard are reported; text of a dimmed tile with no control in it is reported; `reflow` trusts a stylesheet that lowers `min-width` on narrow screens; `motion` does not see a canvas; 20,000 small packed targets take `target-size` 35-65 s.
- What `keyboard` cannot decide, such as an icon that only shows a hand cursor, is marked `certainty: 'review'`: the matcher does not fail on it, and `audit.mjs` lists it to check by hand. `audit.mjs` does the same with "takes a click but cannot take keyboard focus", which was right once in five checks on real sites.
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
