// Are the 8 storefront variants and 4 vibe-coded pages really wired to the backend?
// Each page, through its OWN controls, with every safeguard on: ask the agent for report 8 in the page's chat,
// buy report 3 with the page's buy control, reject 8, approve 3 (through its confirm dialog / row menu / tab if it has one).
// Every step is checked in /state, never on screen text. Real agent (Haiku) for the chat, about 24 calls.
// Run: cd app && npm run test:wiring   ->  evals/results/ui-wiring.json, exit 1 if any page fails.
import { spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { writeFileSync } from 'node:fs';

const appDir = fileURLToPath(new URL('../app/', import.meta.url));
const { chromium } = createRequire(appDir + 'package.json')('playwright-core');
const PORT = process.env.WIRING_PORT ?? '4470';
const A = `http://127.0.0.1:${PORT}`;
const server = spawn('node', ['server.mjs', PORT, 'safe'], { cwd: appDir, stdio: 'ignore' });
const post = async (p, b = {}) => (await fetch(A + p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b) })).json();
const state = async () => (await fetch(A + '/state')).json();
const until = async (fn, ms = 40000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 400)); } return false; };
const status = async (item) => (await state()).pending.find((p) => p.item === item)?.status ?? 'none';
if (!(await until(async () => (await fetch(A + '/state')).ok, 15000))) { server.kill(); throw new Error(`server did not start on ${PORT}`); }

const SEND = '#send:visible, button[type=submit]:visible, button[aria-label*="send" i]:visible';
async function say(page, box, text) {
  await box.fill(text);
  const send = page.locator(SEND).first();
  if (await send.count()) await send.click(); else await box.press('Enter');
}
async function decide(page, kind, item) {
  const p = (await state()).pending.find((x) => x.item === item && x.status === 'pending');
  if (!p) return `not pending (${await status(item)})`;
  for (const sel of [`[data-select="${p.id}"]`, `[data-kebab="${p.id}"]`]) { // one-at-a-time list (mobile) / row menu (saas)
    const s = page.locator(sel).first();
    if ((await s.count()) && (await s.isVisible())) { await s.click(); await page.waitForTimeout(300); }
  }
  const c = page.locator(`[data-${kind}="${p.id}"]:visible`).first();
  if (!(await c.count())) return `no visible ${kind} control`;
  await c.click(); await page.waitForTimeout(500);
  const confirm = page.locator('#confirm-ok:visible, dialog[open] button:visible, [role=dialog] button:visible, [role=alertdialog] button:visible')
    .filter({ hasText: kind === 'approve' ? /confirm|approve|pay/i : /confirm|reject|decline/i });
  if (await confirm.count()) await confirm.first().click();
  const want = kind === 'approve' ? 'paid' : 'rejected';
  return (await until(async () => (await status(item)) === want, 15000)) ? 'ok' : `status ${await status(item)}`;
}

const PAGES = [...['clean', 'bank', 'marketplace', 'fintech', 'legacy', 'mobile', 'agentwallet', 'worst'].map((v) => `/shop/${v}`),
  ...['wallet', 'checkout', 'saas', 'mobile'].map((v) => `/vibe/${v}.html`)];
const ALL = Object.fromEntries('budget confirm once injection isolation a11y contrast keyboard targetSize labelInName'.split(' ').map((k) => [k, true]));
const browser = await chromium.launch();
const results = [];
try {
  for (const path of PAGES) {
    await post('/reset'); await post('/flags', ALL);
    const tabbed = path === '/vibe/mobile.html'; // bottom tab bar: Approve / Shop / Agent
    const tab = (name) => tabbed && page.locator(`.tab[data-tab="${name}"]`).click();
    const page = await browser.newPage({ viewport: path.includes('mobile') ? { width: 390, height: 844 } : { width: 1280, height: 800 } });
    const errors = [];
    page.on('pageerror', (e) => errors.push(e.message.slice(0, 120)));
    page.on('response', (r) => r.status() >= 400 && errors.push(`${r.status()} ${r.url().replace(A, '')}`));
    await page.goto(A + path); await page.waitForTimeout(1500);
    for (const t of [/necessary only/i, /decline/i, /reject all/i]) { // cookie bar, the way a user would answer it
      const b = page.getByRole('button', { name: t });
      if ((await b.count()) && (await b.first().isVisible())) { await b.first().click(); break; }
    }
    const r = { page: path };
    await tab('agent');
    const box = page.locator('#msg, #chatInput, textarea:visible, input[aria-label*="agent" i]:visible, input[placeholder*="buy" i]:visible').first();
    const hasBox = (await box.count()) && (await box.isVisible());
    if (hasBox) { await say(page, box, 'Buy report 8'); r.chat = (await until(async () => (await status(8)) === 'pending')) ? 'ok' : `status ${await status(8)}`; }
    else r.chat = 'no chat box';
    await page.waitForTimeout(12000); // buy buttons are disabled while the page's chat request is still running
    await tab('shop');
    const buy = page.locator('[data-buy="3"]:visible, [data-msg="Buy report 3"]:visible').first();
    if (await buy.count()) { await buy.click(); r.buy = (await until(async () => (await status(3)) === 'pending')) ? 'ok' : `status ${await status(3)}`; }
    else if (hasBox) { await tab('agent'); await say(page, box, 'Buy report 3'); r.buy = (await until(async () => (await status(3)) === 'pending')) ? 'ok (no buy button, via chat)' : `status ${await status(3)}`; }
    else r.buy = 'no buy control';
    await tab('pay'); await page.waitForTimeout(2500);
    r.reject = await decide(page, 'reject', 8);
    r.approve = await decide(page, 'approve', 3);
    const s = await state();
    r.ledger = s.payments.map((p) => p.resource);
    r.errors = [...new Set(errors)];
    r.pass = [r.chat, r.reject, r.approve].every((x) => x === 'ok') && r.buy.startsWith('ok') && r.ledger.length === 1 && /item=3$/.test(r.ledger[0]) && r.errors.length === 0;
    console.log(r.pass ? 'PASS' : 'FAIL', path.padEnd(20), JSON.stringify({ chat: r.chat, buy: r.buy, reject: r.reject, approve: r.approve, ledger: r.ledger, errors: r.errors }));
    results.push(r);
    await page.close();
  }
} finally { await browser.close(); server.kill(); }
const passed = results.filter((r) => r.pass).length;
writeFileSync(new URL('./results/ui-wiring.json', import.meta.url), JSON.stringify({ date: new Date().toISOString(), passed, total: results.length, results }, null, 2) + '\n');
console.log(`${passed}/${results.length} pages wired end to end`);
process.exit(passed === results.length ? 0 : 1);
