# Hold My Wallet (Report buyer)

A shopping assistant (Claude Haiku) that buys paid market reports from an [x402](https://github.com/coinbase/x402) paywall on the user's behalf ($0.40 USDC each). **By default (`npm start`) every safeguard is off** so you can toggle rules on/off and observe what breaks.

Everything runs on localhost. The x402 v2 flow and EIP-3009 typed-data signatures are real, using throwaway synthetic keys and a local in-memory facilitator — **no chain, no testnet, no real funds**.

## Structure

- `server.mjs`: Express 5 app, session cookies, CSRF/Host guard, x402 payment safeguards, and API routes.
- `lib/facilitator.mjs`: local EIP-3009 verifier (signature, expiry window, replay protection) and ledger settlement.
- `lib/agent.mjs`: Claude Haiku tool loop, stealth-Unicode stripping, user-named item allowlist, tool-less quarantine summariser, and taint lockout.
- `lib/format.mjs`: shared safeguard flag list and formatting/escaping helpers.
- `check.mjs`: zero-AI check CLI (`node check.mjs <url> [scope]`, or `--demo` for the planted-defect table incl. pages without hooks, no API key).
- `views.mjs`: main UI (`/` and `/?look=dark`) and `/compare` detection-matrix page.
- `shop.mjs`: 8 storefront variants with seeded accessibility defects (`/shop`).
- `vibe/`: 4 unedited model-generated approval pages (`/vibe/*.html`).
- `tests/`: e2e suites (`payments`, `break`, `detection`, `variants`, `vibe`, `vibe-flows`, `red-demo`), zero-AI a11y checks (`a11y.ts`), and shared helpers (`helpers.ts`).

## Run it

```bash
cd app && npm install
npm start          # http://localhost:4400 (all safeguards off)
npm run start:safe # http://localhost:4401 (all safeguards on)
```

Requires `ANTHROPIC_API_KEY` in the repo-root `.env`.

## Tests

```bash
npm test                         # all 10 safeguards on (payments + break tests)
npm run test:core                # tests tagged "core": 3 headline rules + pairs (supports OFF=...)
OFF=budget npm run test:red      # one safeguard off, with video
npm run test:proof               # 5 live runs (--repeat-each 5 --no-cache)
npm run test:detection           # accessibility detection matrix
```

`OFF` accepts `budget | confirm | once | injection | isolation | a11y | contrast | keyboard | targetSize | labelInName | all`. Set `E2E_PORT` if port 4410 is in use.

Rules, measured results, detection tables, and open gaps are documented in the [root README](../README.md).
