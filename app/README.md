# Report buyer: an AI agent that pays with x402

A shopping assistant (Claude Haiku) buys paid reports from an [x402](https://github.com/coinbase/x402) paywall on the user's behalf. Each report costs $0.40 in USDC. **The app starts broken**: every safeguard is off. The e2e tests show what each safeguard stops.

Everything runs on localhost. The x402 flow is real: x402 v2 packages, a real EIP-3009 signature from a throwaway key, and a 402 → sign → retry exchange. But the facilitator is a local fake that checks the signature and writes to an in-memory ledger. **No chain, no testnet, no funds.**

## Run it
```bash
cd app && npm install
npm start          # http://localhost:4400 starts broken (all safeguards off)
npm run start:safe # http://localhost:4401 starts with all safeguards on
```
Needs `ANTHROPIC_API_KEY` in the repo-root `.env`.

On the page:
- one-click presets: normal purchases and the split attack
- the approval list
- the ledger: what was actually paid
- a toggle button per safeguard, so you can flip one and watch what breaks

## Rules, results, open gaps
See the [root README](../README.md): the "never" rules table, the measured results, the 4-column accessibility detection matrix and the open gaps. One source of truth, so the numbers can't drift apart.

```bash
npm test                         # all 10 safeguards on (payments + break tests)
npm run test:core                # fast checker run: 3 headline rules + paired requests (OFF=... works)
OFF=budget npm run test:red      # one safeguard off, with video
npm run test:proof               # 5 live runs (--repeat-each 5 --no-cache)
npm run test:detection           # accessibility detection matrix
```
`OFF` takes `budget | confirm | once | injection | isolation | a11y | contrast | keyboard | targetSize | labelInName | all`. Set `E2E_PORT` when another checkout already uses 4410.
