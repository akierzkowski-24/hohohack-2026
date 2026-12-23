# Project Guide

A `toBeAccessible()` patch for e2e (24 WCAG 2.2 rules, zero AI) tested on real sites, and Hold My Wallet, an x402 paying agent whose safeguards are proven by e2e tests. Built at Ho Ho Hack 2026 (Warsaw).

## Layout
- `app/`: Hold My Wallet (Report buyer) — Node.js ESM + Express 5, x402 v2, viem, local fake facilitator, Claude Haiku agent.
  - `server.mjs`: Express routes, session cookies, CSRF/Host guard, x402 payment safeguards.
  - `lib/facilitator.mjs`: local EIP-3009 verifier + replay/expiry checks + in-memory ledger.
  - `lib/agent.mjs`: Claude API client, stealth-Unicode stripping, user-named item allowlist, tool-less quarantine summariser, taint lockout.
  - `lib/format.mjs`: shared safeguard flag list and HTML/currency formatting helpers.
  - `check.mjs`: zero-AI accessibility check CLI for any URL, `--demo` compares it with axe on planted defects.
  - `views.mjs`: main UI and `/compare` results page.
  - `shop.mjs`: 8 storefront variants with seeded accessibility defects.
  - `vibe/`: 4 unedited model-generated approval pages + `prompts.json`.
  - `tests/`: e2e suites (`payments`, `break`, `detection`, `variants`, `vibe`, `vibe-flows`, `red-demo`), zero-AI a11y checks (`a11y.ts`), and shared helpers (`helpers.ts`).
- `contrib/e2e-to-be-accessible/`: upstream `@e2e-dev/web` patch adding `expect(context).toBeAccessible()` (24 WCAG 2.2 rules), and `audit.mjs`, which audits any URL with no fork to build: axe-core with the patch's rules on top, iframes included, one report (`--self-test` checks it). Reports never say which engine found what; that split is for `--benchmark` only. The patch is the source of truth: change the rules in a patched e2e checkout (`npm run contrib:demo` makes one in `.contrib-demo/e2e`), run its integration test, then regenerate the patch with `git format-patch`.
- `demo-app/`: 29-bug Santa's Gift Shop testbed used by `contrib/`.
- `evals/`: evaluation scripts, repo verification (`verify-repo.mjs`), and saved JSON results (`evals/results/`).
- `docs/`: real-site results (`real-world.md`), pitch deck (`pitch.pdf` / `pitch.html`), evidence notes (`details.md`), open gaps (`open-gaps.md`), and the red-run recording (`videos/`).

## Commands
- `npm install && cp .env.example .env` (set `ANTHROPIC_API_KEY` for agent runs; `contrib:demo` and `verify` need no key)
- `npm start` (port 4400, safeguards off) / `npm run start:safe` (port 4401, safeguards on)
- `npm test` / `npm run test:core` (tests tagged `core`) / `OFF=<flag> npm run test:core` / `npm run test:sites`
- `npm run audit -- <url>` / `npm run check:demo` / `npm run check -- <url>` / `npm run contrib:demo` / `npm run verify` (no API key)

## Conventions
- Keep changes minimal and avoid unnecessary dependencies.
- Never commit secrets or `.env`; keep synthetic keys only.
- When editing e2e tests, read `.agents/skills/e2e/SKILL.md` first.
- Select test subsets with e2e tags (`{ tags: [...] }` + `--tag`), not title `--grep` lists.
- All "never" tests assert on `GET /state`, `GET /ledger`, or the DOM — never only on chat text.
