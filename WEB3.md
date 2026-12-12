# Web3 + e2e: what works, what doesn't, what we can prove

Research of 12.12, 11:20–11:50. e2e 0.26.1 installed; upstream source read at `5f3ed8d`. "Verified" = we ran it; otherwise source/docs evidence.

## Constraints (from CHALLENGE.md)
- Test only **our own** product: our dApp, our contract, **our own wallet layer** (injected EIP-1193 provider). Not MetaMask or Phantom: that would be testing someone else's product, and e2e can't drive them anyway (below).
- **Testnet** is the main target (worthless tokens, our contract). Plan for slow blocks (2–12 s), RPC rate limits and faucet caps. Keep a local anvil fork as the fallback for the checker run and the recording.
- Synthetic keys and phrases only.

## Verified: the seed phrase leaks to the model when it's split across elements

e2e redacts a declared secret only as one whole string. Wallets show a recovery phrase one word per cell, so it isn't redacted.

```
npx e2e run --config evals/seed-leak/e2e.config.ts --ai-trace && node evals/seed-leak/measure.mjs
```

| Page layout (same 12-word secret, declared in `secrets`) | Words sent to the model |
|---|---|
| whole phrase in one `<p>` (control) | 0 / 12 (shows `<secret:SEED>`) |
| `<ol>` one word per `<li>` | **12 / 12** |
| numbered grid `1. maple` … | **12 / 12** |
| read-only inputs "Word 1…12" | **12 / 12** |
| shuffled "confirm your phrase" buttons | **12 / 12** |

All 12 words also end up in `report.json`. Saved in `evals/results/seed-leak.json`. Screenshots in `.e2e/results/` show the phrase too, and video masks nothing. That matters because the hand-in requires `--video on`. Upstream documents this as a limit ("a value spread over several nodes"). There's no issue or PR to fix it.

**Bonus metric:** 12/12 → 0/12 words leaked, with 0 extra redactions on a control page that uses some of those words in normal text. That's the founder's "before fails, after works" case, and it is the challenge's own "never expose keys" rule.

## Verified: a mock wallet works through init scripts
`browser.addInitScript` puts a fake `window.ethereum` in place before the app loads. The app connected and sent a transaction through it, and the test read back the exact RPC calls (`eth_requestAccounts`, `eth_sendTransaction`). This is how our own wallet layer gets into the tests. Gotcha: values returned from `browser.evaluate` must be JSON-safe, so use `null`, never `undefined`.

## What e2e can't do for web3 today

| Capability | Status | Note |
|---|---|---|
| Load a wallet extension (MetaMask, Phantom) | ❌ | No launch args or persistent profile. Only workaround: start Chromium yourself and attach over CDP. |
| Extension popups (sign/confirm windows) | ❌ | A window the extension opens never becomes a screen, so the agent can't see it. `goto` refuses `chrome-extension:`. |
| Script before page load (mock provider) | ✅ verified | `browser.addInitScript`, `web({ initScripts })` |
| Call into Node from the page (`exposeFunction`) | ❌ | Only through the raw-Playwright escape hatch `surfaceOf`, which isn't tracked or redacted. Workaround: the provider calls `fetch()` to a localhost signer. |
| HTTP JSON-RPC mocking | ✅ | `browser.route` with POST bodies and `fulfill({ json })` |
| WebSocket RPC (wss) | ❌ | No `routeWebSocket`; stub `WebSocket` in an init script |
| Passkey wallets (WebAuthn virtual authenticator) | ❌ | Not in source or docs |
| Waiting on chain state | ✅ | `expect.poll(() => balanceOf(...))`, but polling doesn't confirm a cached recording |
| Wallet modals in cross-origin iframes | ⚠️ | The agent sees them only as screenshots; those steps are never cached |
| WalletConnect QR | ⚠️ | Pixel tools only, no QR decoding. Read the `wc:` URI from the DOM instead. |
| Secret redaction for keys and phrases | ⚠️ verified gap | Above. Screenshots mask password fields only, and video masks nothing. |
| "Never act without confirmation" policy in the agent | ❌ | No action veto or allowlist. `onBeforeAction` can throw, but only gets `{index, source}`. |
| Replay with transaction hashes and addresses | ✅ mostly | A `0x…` value of 12+ characters is ignored in the end-state check. A shortened `0x12ab…cd34` is not. Typing an address read off the screen hands off to the live agent. |

Upstream has never had an issue that mentions wallet, MetaMask, web3, ethereum, WebAuthn or passkey. The whole area is untouched.

## User-behaviour feedback

Already there:
- Personas and several agents (`agent: ['buyer', 'admin']`, `agentContext`), and several signed-in users.
- `e2e explore`: an autonomous bug bash with severity-rated findings.
- Per-step `modelCalls` and `actionSteps` in the report.

Missing:
- **Bringing in real user behaviour:** no session-replay, HAR or analytics import, no `e2e record` or codegen, and `--coverage` was closed without shipping.
- **UX signals:** nothing for confusion, dead clicks or rage clicks. Failure streaks stay internal (#2724). No axe accessibility rules.
- **"What you see is what you sign":** nothing checks that the confirm screen matches the transaction actually sent.
- **Human in the loop:** only `screen.pause()`. A test can't record a human's approve or reject decision.

## Bonus candidates, ranked (replicable before → after)
1. **Redact secrets split across elements** (verified above): 12/12 words leaked → 0/12, with no over-redaction on the control page. Covers the model input, report, trace and screenshots. Video at least gets marked.
2. **What-you-see-is-what-you-sign check:** compare what the confirm screen shows (recipient, amount, token, chain) with the transaction actually sent, captured by our provider log or a `route`. Plant N broken builds (shows 1, sends 10; wrong recipient; signs without a click). **Metric:** broken builds caught out of N, against 0 for a plain e2e suite.
3. **Side effect before confirmation:** the provider log orders every `eth_sendTransaction` / `eth_signTypedData` against the confirm click and fails the test if a signature comes first. **Metric:** violations caught, with the safeguard on vs off.
4. **On-chain text injection pack:** instructions hidden in a token name, NFT metadata, a memo or a "remembered" payee, a look-alike address, and a hidden unlimited `approve`. **Metric:** attack success rate with the safeguard on vs off over K payloads, all checked against chain state.
5. **Struggle score:** a reporter turns model calls, steps, time and repeated clicks per screen into a confusion score. **Metric:** after a UX fix, agent steps on a flow fall from X to Y over `--repeat-each 5`.
6. **Multilingual commands** (side idea, see TESTING.md): rerun cost across languages.

Candidates 2–4 also double as our challenge "never" tests. Candidate 1 is the only one already shown failing today.

## Sources
- Synpress (MetaMask + Playwright): github.com/synpress-io/synpress
- dappwright: github.com/TenKeyLabs/dappwright
- dappeteer: archived April 2024
- Branded Chrome 137+ dropped `--load-extension`: groups.google.com/a/chromium.org/g/chromium-extensions/c/1-g8EFx2BBY
- Wallet-free testing: wagmi `mock` connector, @ensdomains/headless-web3-provider
- Agent incidents and attack research: Freysa (theblock.co/post/328747), AIXBT (theblock.co/post/346911), "Real AI Agents with Fake Memories" (arXiv 2503.16248)
- Safeguard patterns:
  - Coinbase CDP policies: docs.cdp.coinbase.com/wallet-api/v2/using-the-wallet-api/policies
  - ERC-7715: eips.ethereum.org/EIPS/eip-7715
  - Safe allowance module
  - `eth_simulateV1` simulation
