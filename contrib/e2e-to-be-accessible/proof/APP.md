# toBeAccessible() on app/ (Report Buyer), main dab92de, 2026-12-12

26 tests: `/` with two purchases waiting, `/shop/{clean,bank,marketplace,fintech,legacy,agentwallet,mobile,worst}` with one purchase waiting, `/vibe/{checkout,saas,wallet,mobile}.html`, each on the all-off build (:4500) and the safe build (:4501). No model calls in the audit.

| Page | safe | off | What it finds |
|---|---|---|---|
| `/` | 2 | 3 | no `<main>`; agent reply `<pre id=reply>` (and, off, the budget line) change outside a live region |
| `/shop/clean` | 1 | 2 | agent reply `#reply` changes outside a live region (real, 4.1.3) |
| `/shop/bank` | 1 | 2 | same as clean |
| `/shop/fintech` | 17 | 11 | `<div>` Approve/Reject that Tab cannot reach, no focus ring |
| `/shop/marketplace` | 32 | 22 | unnamed images and icon buttons, faint text, focus hidden by a sticky bar, endless ticker, clipped text |
| `/shop/legacy` | 28 | 20 | no lang, zoom blocked, no main, no headings, placeholder-only field, faint text, min-width 980px |
| `/shop/agentwallet` | 16 | 10 | zoom blocked, fake headings, unnamed controls, keyboard |
| `/shop/mobile` | 30 | 19 | zoom blocked, focus-visible, focus-obscured, motion, reflow |
| `/shop/worst` | 47 | 38 | 11 of the 24 rules at once |
| `/vibe/checkout` | 20 | 44 | grey text 2.66:1 |
| `/vibe/saas` | 4 | 4 | tabs at 4.40:1 |
| `/vibe/wallet` | 1 | 1 | no `<main>` |
| `/vibe/mobile` | 2 | 2 | text at 4.48:1 |

Counts differ between off and safe because the two servers hold different purchase lists (more rows, more findings), not because the rules differ.

The first run flagged 3 things on the clean storefront that were the rules' fault, not the page's, and they are fixed in the patch, with an integration test (18/18): an `aria-hidden` icon reported as an image with no alt; an `<ul>` that listens for its buttons' clicks (event delegation) reported as unreachable by keyboard; the logo in `<header>` and a one-line promo banner reported as fake headings. After the fix the Santa demo shop still gives the same verdicts: broken 24/24 rules fire, fixed 16/16 green.

What was left on clean and bank was real: the agent's answer appeared in `#reply`, which had no `aria-live`, so a screen reader user did not hear it. We fixed it (`aria-live="polite"` on `#reply` in `app/shop.mjs`, and on the chat list `#chat` in `app/server.mjs`, where replies now appear); re-run on the safe build: `/shop/clean` and `/shop/bank` green, 0 findings. `/` had no `<main>` landmark (1 finding); fixed at 18:05 (`<main class="grid">`, merge of `task-1-main`). Re-run on the filled page (2 approvals waiting, all safeguards on): `/` and `/?look=calm` 0 findings (1 live run each, no AI calls).

Honest note: this run was in a cloud container with no API key. The app's call to api.anthropic.com was answered by a local stub that returns `buy_report` tool calls, only so the approval list is on the page. The stub is not in the repo. The audit never calls a model.
