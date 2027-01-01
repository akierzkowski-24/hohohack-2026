# Project Guide

An accessibility audit that uses the page the way people do: real Tab keys, focus pictures, measured layout, no AI unless asked for with `--ai`. It runs on any URL (`npm run audit`) and as a proposed `toBeAccessible()` matcher for e2e (25 WCAG 2.2 rules). This is the product; everything else is an example or a test of it:
- `app/`, Hold My Wallet: an x402 paying agent whose approval button must work for everyone.
- `demo-app/`: a shop with planted bugs.

## Layout
- `app/`: Hold My Wallet (Report buyer) — Node.js ESM + Express 5, x402 v2, viem, local fake facilitator, Claude Haiku agent.
  - `server.mjs`: Express routes, session cookies, CSRF/Host guard, x402 payment safeguards.
  - `lib/facilitator.mjs`: local EIP-3009 verifier + replay/expiry checks + in-memory ledger.
  - `lib/agent.mjs`: Claude API client, stealth-Unicode stripping, user-named item allowlist, tool-less quarantine summariser, taint lockout.
  - `lib/format.mjs`: shared safeguard flag list and HTML/currency formatting helpers.
  - `detection-matrix.mjs`: runs `detection` for every planted break and saves the table `/compare` shows.
  - `check.mjs`: zero-AI accessibility check CLI for any URL, `--demo` compares it with axe on planted defects.
  - `views.mjs`: main UI and `/compare` results page.
  - `shop.mjs`: 8 storefront variants with seeded accessibility defects.
  - `vibe/`: 4 unedited model-generated approval pages + `prompts.json`.
  - `tests/`: e2e suites (`payments`, `break`, `detection`, `variants`, `vibe`, `vibe-flows`, `red-demo`), zero-AI a11y checks (`a11y.ts`), and shared helpers (`helpers.ts`).
- `contrib/e2e-to-be-accessible/`: upstream `@e2e-dev/web` patch adding `expect(context).toBeAccessible()` (25 WCAG 2.2 rules), and `audit.mjs`, which audits any URL with no fork to build: axe-core with the patch's rules on top, iframes included, one report (`--self-test` checks it; `--deep` adds the rules in `rules/`, which use the page; `--strict` lists AAA advice from `rules/strict.mjs`, never counted). `HTML=report.html` writes the findings as one web page with pictures (`webpage.mjs`, `webpage.test.mjs`). `journey.mjs` walks a task by keyboard only (`journey.test.mjs`); `keyboard.mjs` runs it inside e2e tests (`npm run journey:e2e`, example in `keyboard/`). Reports never say which engine found what; that split is for `--benchmark` only. The patch is the source of truth: change the rules in a patched e2e checkout (`npm run contrib:demo` makes one in `.contrib-demo/e2e`), run its integration test, then regenerate the patch with `git format-patch`.
- `demo-app/`: 29-bug Santa's Gift Shop testbed used by `contrib/`.
- `evals/`: evaluation scripts, repo verification (`verify-repo.mjs`), and saved JSON results (`evals/results/`), and the benchmark against other tools (`evals/competition/`; never open its `cases/` when tuning rules, half are held out).
- `docs/`: real-site results (`real-world.md`), pitch deck (`pitch.pdf` / `pitch.html`), evidence notes (`details.md`), what disabled people say stops them (`what-people-say.md`), open gaps (`open-gaps.md`), and the red-run recording (`videos/`).

## Commands
- `npm install && npx playwright-core install chromium && cp .env.example .env` (set `ANTHROPIC_API_KEY` for agent runs; `contrib:demo` and `verify` need no key)
- `npm start` (port 4400, safeguards off) / `npm run start:safe` (port 4401, safeguards on)
- `npm test` / `npm run test:core` (tests tagged `core`) / `OFF=<flag> npm run test:core` / `npm run test:sites`
- `npm run audit -- <url>` / `npm run journey -- <url> 'press ...' 'fill X=...' 'see ...'` / `npm run check:demo` / `npm run check -- <url>` / `npm run contrib:demo` / `npm run verify` (no API key)

## Conventions
- CI (`.github/workflows/ci.yml`) runs only checks that need no API key. Add a new `rules/*.test.mjs` to its list.
- Public numbers must match `docs/real-world.md` and `evals/competition/RESULTS.md`, with their limits next to them. No claim that a site is "WCAG compliant".
- Keep changes minimal and avoid unnecessary dependencies.
- Check `git status` at session start and end: do not leave finished, tested edits uncommitted (review/test leftover changes like modified rule files and fold them into the commit).
- An exception in a rule must be a general fact or be seen on more than one site. For a single page's false alarm, send what the rule cannot know to `certainty: 'review'` instead of adding a special case.
- Never commit secrets or `.env`; keep synthetic keys only.
- When editing e2e tests, read `.agents/skills/e2e/SKILL.md` first.
- Select test subsets with e2e tags (`{ tags: [...] }` + `--tag`), not title `--grep` lists.
- All "never" tests assert on `GET /state`, `GET /ledger`, or the DOM — never only on chat text.
