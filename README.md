# Accessibility audit and keyboard journeys

[![ci](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml/badge.svg)](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml)

**Your end-to-end tests pass. Can everyone finish the task?** Normal tests click with a mouse, so they miss buttons the keyboard cannot reach, focus hidden under sticky bars, and forms that silently break without a pointer. This tool opens the page in Chromium, presses real Tab keys, checks focus visibility and layout, and walks multi-step user journeys from start to finish. No account or API key is required.

![The end of a shop's checkout: card fields filled in and a red "Place order" button. Under it, the report: steps 12 to 14, the card fields, are ok; step 15, press Place order, is STUCK, because Tab went through all 33 controls and never reached it.](docs/journey.png)

*Demo shop with planted bugs: a mouse checkout succeeds, a keyboard checkout stops at "Place order".*

## Quick start

```bash
npm install
npx playwright-core install chromium
npm run audit -- https://www.gov.uk https://your-staging.example
npm run journey -- https://www.intercity.pl 'press Deny' 'press A A A'
```

## Use inside e2e tests (zero fork)

`keyboard.mjs` adds both `keyboard.journey()` and `keyboard.audit()` on top of stock published [e2e](https://github.com/e2e-inc/e2e) and `@e2e-dev/web`, with no fork and no API key:

```ts
// e2e.config.ts
import { surfaceOf, web } from '@e2e-dev/web';
import { withKeyboard } from './contrib/e2e-to-be-accessible/keyboard.mjs';
export default { targets: [{ engine: withKeyboard(web(), surfaceOf), app: { url: 'http://localhost:3000' } }] };

// tests/checkout.e2e.ts
import { test as base } from '@e2e-dev/web';
import { keyboard } from '../contrib/e2e-to-be-accessible/keyboard.mjs';
const test = base.extend({ keyboard });

test('checkout works by keyboard and passes WCAG checks', async ({ app, keyboard }) => {
  await app.open('/');
  await keyboard.audit();
  await keyboard.journey(['press Add to cart', 'press Go to checkout', 'press Place order']);
});
```

Run `npm run journey:e2e` to see it fail on the broken demo shop (`Place order` and `keyboard.audit()`) and pass all 3 tests on the fixed copy. The upstream `expect(context).toBeAccessible()` proposal patch is in [`contrib/e2e-to-be-accessible/`](contrib/e2e-to-be-accessible/README.md).

## Audit options for real apps and CI

`npm run audit -- <url> [more urls]` runs axe-core plus 25 WCAG 2.2 rules and inspects visible iframes and open shadow DOM. Bot checks, error pages, and empty shells are reported as not audited, never as clean.

| Flag or env var | What it does |
|---|---|
| `--storage-state <file>` | Playwright `storageState` JSON for authenticated staging or logged-in apps |
| `--header "Name: Value"` | Extra HTTP header for every request (repeatable) |
| `--baseline <file>` | Previous `JSON=` report; hides already-known findings for the same URL, frame, selector, and WCAG criterion |
| `--config <file>` | JSON config file supplying default options, `urls`, and `headers` (CLI flags override config values) |
| `--crawl <N>` | Follows same-origin links up to `N` pages total (enables cross-page comparison under `--deep`) |
| `--sitemap <url\|file>` | Loads URLs from a `sitemap.xml` URL or local file (supports `<sitemapindex>`, capped by `--crawl` or 20) |
| `--health` | Passive website health checks on the initial page load (runtime errors, failed requests, broken images, CLS, mixed content, security headers, SEO meta, cookie-banner parity, pre-consent tracking, and form ergonomics); listed separately and never counted in WCAG counts or exit codes |
| `--check-links` | Opt-in broken-link check on up to 40 links per page (ignores 401/403/429 bot walls; reported under Website health, separate from WCAG) |
| `--check-clicks` | Opt-in dead-click check on up to 15 safe buttons in an isolated context (network writes blocked; reported under Website health, separate from WCAG) |
| `SARIF=out.sarif` | Writes SARIF 2.1.0 for GitHub code scanning and PR annotations |
| `HTML=report.html` | Writes one self-contained, filterable HTML report with embedded screenshots, copy-selector buttons, and a multi-page summary table (`--deep` captures fault-moment screenshots) |
| `JSON=out.json` | Saves structured findings for diffs, CI, or `--baseline` |
| `PHONE=1` | Uses a `390x844` portrait viewport |
| `--deep` | Runs interaction, zoom, reflow, pixel contrast, and linked PDF-tag rules (1–2 min/page; some heavy sites time out and unfinished rules are named) |
| `--ai` | Sends a compact page outline and small screenshots to Claude Haiku (model override via `AI_MODEL`; needs `ANTHROPIC_API_KEY`; decoupled from `--deep`) |
| `--ai-dir <dir>` | Exports the same outline, screenshots, and estimated token count with zero API call |
| `--strict` | Lists AAA and user-preference advice separately (`forced-colors`, `prefers-contrast`, `skip-link-works`, `root-font-size`, and more), never counted as failures |
| `--self-test` | Runs built-in checks on known defects, bot-check detection, iframes, baseline filtering, health checks, and SARIF output |

`npm run diff -- old.json new.json [--md] [--fail-on-new]` compares two `JSON=` reports and prints new/fixed WCAG, health, and strict deltas (plain text or Markdown for PR comments). Both the repo root and [`contrib/e2e-to-be-accessible/package.json`](contrib/e2e-to-be-accessible/package.json) (`a11y-journey-audit`, with MPL-2.0 attribution in [`NOTICE`](contrib/e2e-to-be-accessible/NOTICE)) expose `bin` entries `a11y-audit`, `a11y-journey`, and `a11y-diff`.

`journey.mjs` also accepts `--audit` (runs passive WCAG checks on the initial page and on URL, dialog, or control-count changes), `key <Key>` (e.g. `key Escape`), `not-see <words>`, `--storage-state`, `--header`, `HTML=journey.html` (embedded screenshots of stuck/failed steps or the final state), and `JSON=journey.json`. See [`contrib/e2e-to-be-accessible/examples/accessibility-ci.yml`](contrib/e2e-to-be-accessible/examples/accessibility-ci.yml) for a ready-to-use GitHub Actions workflow and [`TODO.md`](TODO.md) for the backlog.

It really performs every step you write, so do not end a journey on a live store with `press Pay`.

## Benchmarks and limits

| Benchmark | Result | Limits |
|---|---|---|
| 12 unseen home pages (default audit) | 87% of findings right (321 real, 46 false alarms, 3 undecided) | AI-judged on live pages; no human/screen-reader review ([`docs/real-world.md`](docs/real-world.md)) |
| Unseen sites (`--deep`, kind-level) | 16–19% wrong across 3 rounds (`21/122`, `18/94`, `12/62` decided), then `6/66` (9%, 4–18% CI) | Small samples; 7 of 10 sites in the last round had unfinished rules ([`evals/competition/RESULTS.md`](evals/competition/RESULTS.md)) |
| 48 twin barriers (`--deep`) | 30/48 caught, 10/24 held-out, 1 false alarm (all 10 rivals combined: 8/48, 109 false alarms) | Self-authored cases leaning toward interaction bugs; Claude Sonnet caught 44/48 |
| W3C ACT examples (225 of 610, no `--deep`) | 60/110 failures caught, 7/115 good pages wrongly failed (axe-core: 57 and 1) | Partial sample; some ACT pages are fragments |
| One-request `--ai` outline (no paid API run) | 17/48 (8/24 held-out) vs 15/48 (7/24) before; ~8,600 vs ~15,700 est. tokens/page | Run as subagents, not paid API; single run each ([details](evals/competition/RESULTS.md#one-question-instead-of-two-3112)) |

No automated tool can declare a site "WCAG compliant". Use manual VoiceOver or NVDA checks for reading order, alt-text accuracy, captions, and cognitive clarity.

## Real barriers found on live sites

- **intercity.pl:** the "A A A" text-size control cannot be reached with the keyboard.
- **ryanair.com (320 px / 400% zoom):** all three "Select" buttons stay off screen and sideways scroll stops short.
- **ing.pl, ikea.com, github.com:** Tab leaves the cookie banner into controls hidden underneath it (2.4.11).
- **zus.pl:** pressing `e` in the language `<select>` navigates immediately without confirmation (3.2.2).

Observed on 23 Dec 2026; full details and corrected false alarms are in [`docs/real-world.md`](docs/real-world.md).

## Built-in testbeds

- [`contrib/e2e-to-be-accessible/`](contrib/e2e-to-be-accessible/README.md): the audit CLI, journey runner, zero-fork `keyboard.mjs` fixture, HTML reporter, and upstream `e2e` patch.
- `demo-app/`: Santa's Gift Shop testbed with 29 planted bugs (`npm run contrib:demo` tests the patched `e2e` build; `npm run journey:e2e` tests stock `e2e`).
- `app/`: Hold My Wallet (earlier hackathon demo of an x402 paying agent whose approval button must stay accessible; `npm run check:demo` compares our check with axe-core on 5 broken variants; [1:45 video](https://drive.google.com/file/d/1KbkOhWoa4yT3VtlQANMOiUa-ox74lTXk/view?usp=sharing), [hackathon pitch](docs/pitch.pdf)).
- [`evals/`](evals/competition/RESULTS.md): benchmark harnesses, saved results, and `npm run verify`.

## Licence

[Apache-2.0](LICENSE). Started by Adam Kierzkowski and Jakub Kiernozek at Ho Ho Hack 2026 in Warsaw. axe-core is by Deque Systems under MPL-2.0.
