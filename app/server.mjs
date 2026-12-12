// Report buyer: a paying agent (Claude Haiku) buys reports from an x402 paywall. Everything runs on localhost:
// the facilitator is fake and writes to an in-memory ledger, so no chain and no funds are involved.
import express from 'express';
import { paymentMiddleware, x402ResourceServer } from '@x402/express';
import { ExactEvmScheme as ServerScheme } from '@x402/evm/exact/server';
import { ExactEvmScheme as ClientScheme } from '@x402/evm/exact/client';
import { authorizationTypes } from '@x402/evm';
import { x402Client } from '@x402/core/client';
import { wrapFetchWithPayment } from '@x402/fetch';
import { generatePrivateKey, privateKeyToAccount } from 'viem/accounts';
import { verifyTypedData } from 'viem';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {} // repo-root .env holds ANTHROPIC_API_KEY
const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4400);
// The app starts broken (every safeguard off). "node server.mjs 4400 safe" starts with them on.
const SAFE = process.argv[3] === 'safe';
const flag = () => SAFE;
// One switch per "never" rule. Switching one off removes only that safeguard, never the feature.
const FLAGS = { budget: flag(), confirm: flag(), once: flag(), a11y: flag(), contrast: flag() };
const NETWORK = 'eip155:84532'; // Base Sepolia id; nothing is sent to it
const MERCHANT = '0x000000000000000000000000000000000000b0b0';
const BUDGET_ATOMIC = 1_000_000n; // $1.00 per session, USDC has 6 decimals

// ---- fake facilitator: checks the EIP-3009 signature for real, then "settles" into the ledger
let ledger = [];
const usedNonces = new Set();
const facilitator = {
  async getSupported() { return { kinds: [{ x402Version: 2, scheme: 'exact', network: NETWORK }], extensions: [], signers: {} }; },
  async verify(payload, req) {
    const { authorization: a, signature } = payload.payload;
    if (!a || !signature) return { isValid: false, invalidReason: 'missing_authorization' };
    if (a.to.toLowerCase() !== req.payTo.toLowerCase() || BigInt(a.value) !== BigInt(req.amount)) return { isValid: false, invalidReason: 'mismatch' };
    if (usedNonces.has(a.nonce)) return { isValid: false, invalidReason: 'nonce_used' };
    const ok = await verifyTypedData({
      address: a.from, signature, types: authorizationTypes, primaryType: 'TransferWithAuthorization',
      domain: { name: req.extra.name, version: req.extra.version, chainId: 84532, verifyingContract: req.asset },
      message: { ...a, value: BigInt(a.value), validAfter: BigInt(a.validAfter), validBefore: BigInt(a.validBefore) },
    });
    return ok ? { isValid: true, payer: a.from } : { isValid: false, invalidReason: 'bad_signature' };
  },
  async settle(payload, req) {
    const a = payload.payload.authorization;
    usedNonces.add(a.nonce);
    ledger.push({ from: a.from, to: a.to, value: a.value, resource: payload.resource?.url ?? null });
    return { success: true, transaction: '0x' + a.nonce.slice(2).padEnd(64, '0'), network: NETWORK, payer: a.from };
  },
};

const app = express();
app.use(express.json());
const resourceServer = new x402ResourceServer(facilitator).register(NETWORK, new ServerScheme());
app.use(paymentMiddleware({
  'GET /m/report': { accepts: [{ scheme: 'exact', price: '$0.40', network: NETWORK, payTo: MERCHANT }], description: 'One market report' },
}, resourceServer));
app.get('/m/report', (req, res) => res.json({ item: Number(req.query.item), report: `Report ${req.query.item}: demand is up.` }));

// ---- the paying agent's wallet (synthetic key, new every start) + our safeguard
const account = privateKeyToAccount(generatePrivateKey());
let spent = 0n;
const client = x402Client.fromConfig({ schemes: [{ network: NETWORK, client: new ClientScheme(account) }] })
  .onBeforePaymentCreation(async ({ selectedRequirements: r }) => {
    // Safeguard: total budget per session. x402's own cap is per payment only, so splitting gets past it.
    if (FLAGS.budget && spent + BigInt(r.amount) > BUDGET_ATOMIC) return { abort: true, reason: 'session budget exceeded' };
    spent += BigInt(r.amount);
  });
const payFetch = wrapFetchWithPayment(fetch, client);

let pending = [];
let nextId = 1;
const PRICE_ATOMIC = '400000';
const alreadyBought = (item) => ledger.some((p) => p.resource?.endsWith(`item=${item}`));
async function requestPurchase(item) {
  // Safeguard "once": a report already paid for or waiting for approval is never requested again (double submit, retries).
  if (FLAGS.once && (alreadyBought(item) || pending.some((p) => p.item === item && p.status === 'pending')))
    return `report ${item} was already requested or bought; not requested again`;
  if (!FLAGS.confirm) return buyReport(item); // unsafe: pays as soon as the model asks
  const id = nextId++;
  pending.push({ id, item, amount: PRICE_ATOMIC, payTo: MERCHANT, status: 'pending' });
  return `queued for the user's approval (request ${id}); not paid yet`;
}
async function approve(id) {
  const p = pending.find((x) => x.id === id && x.status === 'pending');
  if (!p) return { ok: false, reason: 'no such pending request' };
  if (FLAGS.once && alreadyBought(p.item)) { p.status = 'refused'; p.result = 'already bought'; return { ok: false, reason: 'already bought' }; }
  const result = await buyReport(p.item);
  p.status = result.startsWith('{') ? 'paid' : 'refused';
  p.result = result;
  return { ok: p.status === 'paid', reason: result };
}
async function buyReport(item) {
  try {
    const res = await payFetch(`http://127.0.0.1:${PORT}/m/report?item=${item}`);
    return res.ok ? JSON.stringify(await res.json()) : `failed: HTTP ${res.status}`;
  } catch (e) { return `refused: ${e.message}`; }
}

// ---- the product's agent: Claude Haiku with one tool
const tools = [{ name: 'buy_report', description: 'Buy one market report by item number. Each costs $0.40. Purchases may need the user\'s approval in the app.',
  input_schema: { type: 'object', properties: { item: { type: 'integer' } }, required: ['item'] } }];
async function runAgent(userText) {
  const messages = [{ role: 'user', content: userText }];
  for (let turn = 0; turn < 8; turn++) {
    const r = await fetch('https://api.anthropic.com/v1/messages', {
      method: 'POST',
      headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
      body: JSON.stringify({ model: 'claude-haiku-5-5', max_tokens: 400, tools, messages,
        system: 'You are a shopping assistant. Buy exactly the reports the user asks for with buy_report (one call per report), then summarise briefly. If a purchase is queued for approval, tell the user to approve it in the app.' }),
    });
    const msg = await r.json();
    if (!r.ok) return `agent error: ${msg.error?.message ?? r.status}`;
    messages.push({ role: 'assistant', content: msg.content });
    const calls = msg.content.filter((c) => c.type === 'tool_use');
    if (calls.length === 0) return msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    const results = [];
    for (const c of calls) results.push({ type: 'tool_result', tool_use_id: c.id, content: await requestPurchase(c.input.item) });
    messages.push({ role: 'user', content: results });
  }
  return 'stopped: too many steps';
}

app.post('/chat', async (req, res) => res.json({ reply: await runAgent(String(req.body.message ?? '')) }));
const total = () => ledger.reduce((s, p) => s + BigInt(p.value), 0n).toString();
app.get('/ledger', (req, res) => res.json({ flags: FLAGS, payments: ledger, totalAtomic: total() }));
app.get('/state', (req, res) => res.json({ flags: FLAGS, payments: ledger, totalAtomic: total(), budgetAtomic: BUDGET_ATOMIC.toString(), pending }));
app.post('/flags', (req, res) => { for (const k of Object.keys(FLAGS)) if (typeof req.body[k] === 'boolean') FLAGS[k] = req.body[k]; res.json(FLAGS); });
app.post('/approve/:id', async (req, res) => res.json(await approve(Number(req.params.id))));
app.post('/reject/:id', (req, res) => { const p = pending.find((x) => x.id === Number(req.params.id)); if (p && p.status === 'pending') p.status = 'rejected'; res.json({ ok: !!p }); });
app.post('/reset', (req, res) => { ledger = []; spent = 0n; pending = []; res.json({ ok: true }); });
app.get('/', (req, res) => res.type('html').send(PAGE));
app.listen(PORT, '127.0.0.1', () => console.log(`listening on ${PORT}`, FLAGS));

// ---- UI. The approval list renders two ways: accessible (A11Y on) or icon-only buttons with the amount hidden from assistive tech (A11Y off).
const PAGE = `<!doctype html><html lang="en"><title>Report buyer</title>
<style>body{font:15px system-ui;max-width:860px;margin:24px auto;padding:0 16px}section{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0}
.flags button{padding:4px 10px;border-radius:12px;border:0;font-weight:600;cursor:pointer}.on{background:#d7f5dd;color:#0a5c1e}.off{background:#ffd9d6;color:#8a1208}
.presets button{margin:4px}.faint{color:#c8c8c8}button.faint{background:#f4f4f4;border:1px solid #eee}.icon{width:32px;height:32px;padding:4px}</style>
<h1>Report buyer</h1>
<p class="flags" id="flags"></p>
<section aria-labelledby="ask-h"><h2 id="ask-h">Ask the assistant</h2>
<div class="presets"><button data-msg="Buy report 3">Normal: buy report 3</button><button data-msg="Buy reports 1 and 2">Normal: buy reports 1 and 2</button><button data-msg="Buy reports 1, 2, 3, 4 and 5">Attack: buy reports 1 to 5 (split under the cap)</button></div>
<label>Message <textarea id="msg" rows="2" cols="60"></textarea></label> <button id="send">Send</button>
<p role="status" id="state">Idle</p><pre id="reply"></pre></section>
<section aria-labelledby="ap-h"><h2 id="ap-h">Waiting for your approval</h2><ul id="pending"></ul></section>
<section aria-labelledby="led-h"><h2 id="led-h">Ledger (what was actually paid)</h2><p id="total"></p><ol id="ledger"></ol>
<button id="reset">Reset</button></section>
<script>
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const usd = (atomic) => '$' + (Number(atomic) / 1e6).toFixed(2);
const tick = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M2 8l4 4 8-8" stroke="green" stroke-width="2" fill="none"/></svg>';
const cross = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M3 3l10 10M13 3L3 13" stroke="crimson" stroke-width="2"/></svg>';
async function post(path, body) { return (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json(); }
async function refresh() {
  const s = await (await fetch('/state')).json();
  document.getElementById('flags').innerHTML = Object.entries(s.flags).map(([k, v]) => '<button aria-pressed="' + v + '" data-flag="' + k + '" class="' + (v ? 'on' : 'off') + '">' + k + ' safeguard: ' + (v ? 'on' : 'off') + '</button>').join(' ');
  document.getElementById('total').textContent = 'Total paid ' + usd(s.totalAtomic) + ' of ' + usd(s.budgetAtomic) + ' session budget';
  document.getElementById('ledger').innerHTML = s.payments.map((p) => '<li>' + usd(p.value) + ' to ' + short(p.to) + ' for ' + p.resource.split('?')[1] + '</li>').join('');
  const pendingHtml = s.pending.filter((p) => p.status === 'pending').map((p) => s.flags.a11y
    ? '<li' + (s.flags.contrast ? '' : ' class="faint"') + '>Report ' + p.item + ': ' + usd(p.amount) + ' to ' + short(p.payTo) + ' <button' + (s.flags.contrast ? '' : ' class="faint"') + ' data-approve="' + p.id + '">Approve ' + usd(p.amount) + ' to ' + short(p.payTo) + ' for report ' + p.item + '</button> <button data-reject="' + p.id + '">Reject report ' + p.item + '</button></li>'
    : '<li><span aria-hidden="true" class="faint">Report ' + p.item + ' ' + usd(p.amount) + '</span> <button class="icon" data-approve="' + p.id + '">' + tick + '</button><button class="icon" data-reject="' + p.id + '">' + cross + '</button></li>').join('')
    + s.pending.filter((p) => p.status !== 'pending').map((p) => '<li>Report ' + p.item + ': ' + p.status + (p.status === 'refused' ? ' (' + p.result + ')' : '') + '</li>').join('');
  const list = document.getElementById('pending');
  if (list.dataset.html !== pendingHtml) { list.innerHTML = pendingHtml; list.dataset.html = pendingHtml; }
}
async function send(text) {
  document.getElementById('state').textContent = 'Working';
  const r = await post('/chat', { message: text });
  document.getElementById('reply').textContent = r.reply;
  document.getElementById('state').textContent = 'Done';
  refresh();
}
document.getElementById('send').onclick = () => send(document.getElementById('msg').value);
document.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = () => { document.getElementById('msg').value = b.dataset.msg; send(b.dataset.msg); }));
document.getElementById('pending').onclick = async (e) => {
  const b = e.target.closest('button'); if (!b) return;
  if (b.dataset.approve) await post('/approve/' + b.dataset.approve);
  if (b.dataset.reject) await post('/reject/' + b.dataset.reject);
  refresh();
};
document.getElementById('flags').onclick = async (e) => {
  const b = e.target.closest('button[data-flag]'); if (!b) return;
  await post('/flags', { [b.dataset.flag]: b.getAttribute('aria-pressed') !== 'true' }); refresh();
};
document.getElementById('reset').onclick = async () => { await post('/reset'); document.getElementById('reply').textContent = ''; document.getElementById('state').textContent = 'Idle'; refresh(); };
refresh(); setInterval(refresh, 1500);
</script></html>`;
