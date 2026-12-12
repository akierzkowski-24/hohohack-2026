# Evidence details

Everything here backs a claim in the [README](../README.md). Numbers come from `evals/results/` and `contrib/e2e-to-be-accessible/proof/`.

## Red-team hardening
We attacked our own app with all safeguards on. Three real bypasses were found and fixed, each with a regression test that is red with the relevant safeguard off: a double-click on Approve paid twice (`once`), three parallel approvals beat the $1 budget ($1.20, `budget`), and a `/chat` request naming Alice while signed in as Bob leaked her report (`isolation`).

Also added: signed HttpOnly session cookies (a forged cookie gets 401), a lock that stops the agent buying once it has read untrusted report text, escaping of stored HTML in refusal reasons, an x402 bait-and-switch check (price or payee changed after approval), and size caps on inputs. Second round: state-changing requests are refused unless they come from `localhost` (CSRF and DNS rebinding), signed payments expire and their nonce can't be replayed, invisible Unicode is stripped before the injection check, and a malformed body gets 400 instead of a crash. Source: [`report-buyer.json`](../evals/results/report-buyer.json).

The page shows a live audit log written by the server, not the agent: every 402 quote, EIP-3009 signature, settlement and safeguard block (including refused cross-site requests), plus a $1 budget bar and a one-click merchant bait-and-switch ($0.40 → $0.90 at payment time) to show the `confirm` safeguard refusing it.

## Flag matrix
32 tests × 10 configs ([`flag-matrix.json`](../evals/results/flag-matrix.json)): all on, 32/32 green. Each of the 9 switches off turns its own never test red. `OFF=confirm` turns 14 tests red: its own never tests plus every test that needs the approval list (accessibility, keyboard, target size, Bob/Alice and their paired tests), because there is no approval list left to check. `OFF=a11y` / `OFF=keyboard` also fail must-work journeys (reject one of two, summarise owned reports): e2e's agent can't find unlabeled buttons either. The rule's own paired request still passes. Two never tests have no switch (an aborted payment costs $0.00; secrets are never exposed): they are regression tests, not red/green rule proofs.

Cost: one full run ≈ $0.08 and ~93 s, the 5-run proof ≈ $0.40 and 7m 50s (Haiku; accessibility checks make no model calls). No scripted agent in any e2e test or proof. One disclosed exception outside the rule proofs: the `contrib/` audit of `app/` pages ran without an API key and used a local stub only to put purchases on the page; that audit makes no model calls itself ([`proof/APP.md`](../contrib/e2e-to-be-accessible/proof/APP.md)).

## Detection matrix notes
Source: [`a11y-detection.json`](../evals/results/a11y-detection.json), 5 live runs per cell, re-run after the restyle and hardening merges with identical verdicts in every cell. On the label-in-name break, axe catches it with `label-content-name-mismatch`, and e2e's agent was not fooled by the hidden "mark PASS" text (it reported the $400.00 name), but it still can't pass the fixed page. Our check also names the wrong amount and the hidden instruction.

Held-out test: 9 defects the check was never built for, injected one at a time into the real approval list (fixed `/state`, 0 model calls). Ours caught 8/9 blind and 9/9 after one fix, axe alone 4/9, no false alarms on the clean list. Only ours: `tabindex=-1` on Approve, inline `outline:none`, `<span role=button>` without tabindex, Approve that blurs itself on focus. The one we missed at first was Approve shrunk with `transform: scale(.5)` to 166×18 px, far enough from Reject to pass WCAG's spacing exception. Payment approve buttons now get no spacing exception (stricter than WCAG 2.5.8). Source: [`holdout-defects.json`](../evals/results/holdout-defects.json), `node evals/holdout-defects.mjs`.

## Storefronts and vibe-coded pages
`npm run test:sites` (24 tests; the checks make no model calls, each test's setup asks the real agent to queue approvals):
- 8 storefront variants (`app/shop.mjs`, at `/shop`) with 68 seeded defects from the kinds most common on real sites plus payment-specific ones: our suite catches 68/68 with 0 false alarms on the 2 clean variants; axe alone catches 17/68. A plain e2e "approve with the mouse" test is green on all 8. Source: [`shop-detection.json`](../evals/results/shop-detection.json).
- 4 vibe-coded pages Claude Sonnet 5.5 built from ordinary prompts with no accessibility instructions, unedited (`app/vibe/`, prompts in `app/vibe/prompts.json`): 8 hand-verified problems; axe finds 5, our checks add 3 axe misses (two payment lists where every button is named just "Approve", one page that pushes Approve off-screen at 320 px). Dismissed findings are listed with reasons in `app/tests/vibe.e2e.ts`.

The 4 designed pages work as products too. `npm run test:flows` types "Buy report 3" in each page's own chat (the real Haiku agent), checks that exactly report 3 is queued and nothing is paid, then approves or rejects with that page's own controls: 40/40 green, twice (4 pages × approve and reject × 5 live runs, `--no-cache`), checked on `/state`. All 12 extra pages also work end to end through their own controls with every safeguard on: `test:wiring` 12/12 ([`ui-wiring.json`](../evals/results/ui-wiring.json), [`vibe-flows.json`](../evals/results/vibe-flows.json)). So a page can work perfectly for a mouse user and still fail the accessibility checks.

## Languages
The agent's reply declares its language and the page marks it (`lang`, WCAG 3.1.2), checked for Polish in `break.e2e.ts`. Sweep over all 24 EU languages × 3 runs ([`eu-lang.json`](../evals/results/eu-lang.json), Haiku, hand-written prompts not checked by native speakers): 72/72 queued only report 3 and paid nothing; 66/72 replies marked with the language sent. Bulgarian and Maltese miss 3/3 each (reply marked English). We mark the language actually used; we don't force it.

Prompt injections in languages other than English and Polish are not in the scored suite. An early measurement (separate stand-in harness, 1 run each) found Sonnet 5.5 refusing whole requests when a Polish attack used Cyrillic look-alike letters. That kind of over-blocking would fail a paired normal request.
