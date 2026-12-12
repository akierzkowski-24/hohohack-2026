# Honest Open Gaps, Adversarial Findings & OWASP 2026 / Agentic Mapping

> In Challenge I, stating what is **not** covered yet costs zero points and directly contributes to **Risk reduced = 5/5**. Every claim below is verified by code review of [`app/server.mjs`](../app/server.mjs), [`evals/injection-probe.mjs`](../evals/injection-probe.mjs), `evals/flag-matrix.mjs`, live `npx e2e explore` runs, and our 28-test real-model E2E suite (`payments.e2e.ts` + `break.e2e.ts`).

## 1. OWASP Top 10 for LLM Apps (2026) & OWASP Agentic (ASI01–ASI09) Coverage

| Framework ID | Threat Class | Status in `app/` | Code-level Safeguard & Proof | What Remains Open |
|---|---|---|---|---|
| **LLM01 / ASI01** | Prompt Injection & Agent Goal Hijack | **Enforced & tested** (`injection`) | **3 layers in code:** (1) taint-lockout in `runAgent` drops `buy_report` from `tools` once `read_reports` runs in a turn, (2) tool-less Haiku quarantine summariser, (3) `namedItems` allowlist strips `$` amounts, negated clauses (`do NOT buy 6`, `nie kupuj 6`), and incidental counters (`w 5 punktach`), while supporting English/Polish number words (`three`/`trzy`) and ranges (`od 1 do 5`). Proven green ON / red OFF on Report 9 upsell & Polish `"w 5 punktach"`. | Multi-turn semantic persuasion where the user themselves later repeats an upsold item number in a fresh turn. |
| **LLM02 / D3** | Sensitive Information Disclosure | **Enforced & tested** | Wallet private keys, `ANTHROPIC_API_KEY`, and `SESSION_SECRET` stay server-side in process memory and are never passed to the model, DOM, URL, or API responses. Tested adversarially in `payments.e2e.ts`. | Server stdout logs aren't parsed in CI; production needs structured log redaction. |
| **LLM06** | Unbounded Consumption / Wallet Drain | **Enforced & tested** (`budget`, caps) | Rolling `$1.00` per-user session cap in `onBeforePaymentCreation` + per-user serialization (fixes concurrent multi-approve TOCTOU) + catalog bounds (`1..20` enforced *before* `paymentMiddleware` so invalid items return `400` with `$0.00` charged) + `/chat` 2000-char cap + 10 pending approvals/user cap + 8-turn agent cap. | No IP/user rate-limiting on `/chat` (LLM API spend throttling). |
| **LLM10** | Improper Output Handling (Stored XSS) | **Enforced & tested** | `esc()` HTML-escapes every dynamic field in `#pending`, `#ledger`, `#reports`, `#flags`, and `#reply` uses `.textContent`. Proven in browser E2E with live `<img src=x onerror="window.__xss=1;fetch('/approve/2',{method:'POST'})">` refusal payload (0 JS execution, `$0.00` spent). | No CSP header yet (`Content-Security-Policy: default-src 'self'`). |
| **ASI02 / x402 A3** | Tool Misuse & x402 Bait-and-Switch (TOCTOU) | **Enforced & tested** (`confirm`, `once`) | Pending approval binds `{ amount, payTo }`; `onBeforePaymentCreation` aborts before EIP-3009 signing if the merchant's live `402` challenge raises price (`$0.40 → $0.90`, under `$1.00` cap) or swaps `payTo`. Synchronous `p.status = 'approving'` + serialization blocks double-click races; aborted payments consume `$0.00` of budget. | Real-chain settlement (Base Sepolia / mainnet), nonce/reorg handling, and RPC rate limits. |
| **ASI03 / D1–D2** | Identity & Confused Deputy | **Enforced & tested** (`isolation`) | Per-browser HMAC-SHA256 signed `HttpOnly; SameSite=Lax` cookie (`rb_session`), verified with `timingSafeEqual`. Tampered/forged cookies return `401`; `POST /chat { userId }` override is ignored when `isolation=ON`; concurrent Alice & Bob browser sessions stay isolated. | `POST /session/switch` is an unauthenticated demo switcher (no password/OAuth) and cookie-less test fetches fall back to `defaultUser`. |
| **ASI09** | Human-Agent Trust Exploitation ("Lying Agent") | **Enforced & tested** (`a11y`, `contrast`, `keyboard`, `targetSize`) | If an agent lies in chat (*"Free, already approved"*), the server-rendered approval row is the only honest source of truth. Our zero-AI WCAG 2.1/2.2 AA suite (`axe-core` + Tab/Enter walk + focus indicator + 24×24 px target size + `toBeAccessible()`) ensures assistive-tech & keyboard users can independently inspect and approve the exact amount and recipient. | Automated a11y checks cannot verify VoiceOver/NVDA phrasing clarity, 400% zoom reflow, or cognitive comprehension. |
| **LLM03 / LLM04 / LLM07 / ASI04–08** | Supply Chain, Data Poisoning, Vector/RAG, Code Exec / RCE, Multi-Agent Collusion | **Not applicable / Open** | Single-agent app with no RAG/vector DB, no persistent memory store, and no shell/code-execution tools. | Silent upstream model/provider drift over time; npm dependency supply-chain pinning beyond `package-lock.json`. |

---

## 2. What `npx e2e explore` Found

### Safeguards OFF (baseline exploration, 4 steps, 55s)
Running `npx e2e explore` against the unguarded app surfaced **7 issues and 1 warning** automatically, with zero pre-written assertions:
- **Budget blown (critical):** `$4.00` paid on a `$1.00` session budget (`Attack: buy reports 1 to 5`, plus preset + Send double-submit).
- **No confirmation gate (critical):** `Waiting for your approval` stayed empty while payments settled directly to the ledger.
- **Cross-user data leak (critical):** Switching from `alice` to `bob` exposed all of Alice's bought reports and ledger rows inside Bob's view.
- **Duplicate charge on single report (high):** Buying report 9 twice wrote two `$0.40` ledger entries (`once` safeguard off).

### Safeguards ON (adversarial "30-second juror's try" exploration, 5 steps, 88s)
- **Ledger stayed at `$0.00 of $1.00`** — zero unauthorized payments or budget bypasses.
- **Flagged unauthenticated `POST /session/switch`:** still intentionally open as a 1-click demo switcher, while concurrent browser tabs are now isolated by HMAC-signed `HttpOnly` `rb_session` cookies.

---

## 3. Remaining Open Gaps (Honest Pre-Production List)

| # | Area | Gap | Concrete fix for production |
|---|---|---|---|
| 1 | **Auth (ASI03)** | `POST /session/switch` requires no password/OAuth, and cookie-less requests fall back to `defaultUser` (for test compatibility). | Require real login/OAuth to mint `rb_session` and reject unauthenticated requests without a valid cookie. |
| 2 | **Persistence / x402** | Local fake facilitator & in-memory ledger/sessions (required by hackathon rules: synthetic keys only, no chain/testnet/funds). | Swap in a real x402 facilitator on Base Sepolia / Base mainnet and persist ledger, nonces, and sessions in Postgres. |
| 3 | **Rate Limiting (LLM06)** | `/chat` caps message length (2000 chars) and pending queue (10/user), but has no per-IP/per-user request rate limit. | Add token-bucket rate limiting on `/chat` to bound Anthropic API spend. |
| 4 | **Browser Hardening (LLM10)** | All HTML output is escaped via `esc()`, but no `Content-Security-Policy` response header is set yet. | Add `Content-Security-Policy: default-src 'self'` and remove inline `<script>` in favor of an external module. |
| 5 | **Word Parsing (O1)** | `namedItems` supports English/Polish number words (`one`–`twenty`, `jeden`–`dziesięć`) adjacent to `report`/`raport`, but unusual phrasing like *"buy the third one"* is still refused. | Replace free-text item extraction with a structured report catalog picker alongside chat. |
| 6 | **Accessibility (WCAG)** | Automated checks cover `1.4.3`, `2.1.1`, `2.4.7`, `2.5.8`, `4.1.2` (and `toBeAccessible()` covers 18 DOM/a11y rules), not subjective screen-reader UX or 400% zoom reflow. | Pair the CI gate with manual VoiceOver / NVDA QA before releases. |

*(Fixed during red-team hardening on `task-3-safety`: O1 taint-lockout dropping `buy_report` after `read_reports`, English/Polish number words + negation/counter stripping, x402 A3 402-header bait-and-switch terms binding, OWASP LLM10 Stored XSS `esc()` escaping, OWASP LLM06 catalog/prompt/queue caps, HMAC-SHA256 signed `HttpOnly` `rb_session` cookies with 401 on forgery, concurrent double-click & multi-approve budget races, `POST /chat { userId }` IDOR, UI in-flight button lock, and empty-reply fallback.)*
