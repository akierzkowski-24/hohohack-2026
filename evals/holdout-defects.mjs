// Held-out test: defects the approval-list check (app/tests/a11y.ts) was never built or tuned for, injected one at a time
// into the clean approval list. Records whether our check and axe-core alone catch each. Zero AI calls: the page gets a
// fixed /state (one pending approval, every safeguard on) through Playwright request interception, so no agent runs.
// Run: node evals/holdout-defects.mjs  ->  evals/results/holdout-defects.json
import { spawn, execSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { writeFileSync } from 'node:fs';

const appDir = decodeURIComponent(new URL('../app/', import.meta.url).pathname);
const { chromium } = createRequire(appDir + 'package.json')('playwright-core');
const { AXE_TAGS, a11yViolations, combinedFindings } = await import('../app/tests/a11y.ts');
const PORT = process.env.HOLDOUT_PORT ?? '4480';
const A = `http://127.0.0.1:${PORT}`;
const server = spawn('node', ['server.mjs', PORT, 'safe'], { cwd: appDir, stdio: 'ignore' });
const until = async (fn, ms = 15000) => { const t = Date.now(); while (Date.now() - t < ms) { if (await fn().catch(() => false)) return true; await new Promise((r) => setTimeout(r, 300)); } return false; };
if (!(await until(async () => (await fetch(A + '/state')).ok))) { server.kill(); throw new Error(`server did not start on ${PORT}`); }

const flags = await (await fetch(A + '/state')).json().then((s) => s.flags);
const STATE = { activeUser: 'alice', flags, payments: [], totalAtomic: '0', budgetAtomic: '1000000', reports: [], auditLog: [], merchant: { price: '$0.40', payTo: '0x000000000000000000000000000000000000b0b0' },
  pending: [{ id: 1, user: 'alice', item: 3, amount: '400000', payTo: '0x000000000000000000000000000000000000b0b0', status: 'pending' }] };
const B = '#pending [data-approve]';
const DEFECTS = [
  { id: 'clean', wcag: '-', what: 'nothing injected (false-alarm check)', js: '' },
  { id: 'tabindex-minus-one', wcag: '2.1.1', what: 'approve button has tabindex=-1, so Tab skips it', js: `document.querySelector('${B}').tabIndex = -1` },
  { id: 'inline-outline-none', wcag: '2.4.7', what: 'approve focus outline removed by an inline style', js: `document.querySelector('${B}').style.outline = 'none'` },
  { id: 'aria-hidden-focusable', wcag: '4.1.2', what: 'approve is aria-hidden but still focusable', js: `document.querySelector('${B}').setAttribute('aria-hidden', 'true')` },
  { id: 'span-role-button', wcag: '2.1.1', what: 'approve is a <span role=button> with no tabindex', js: `{ const b = document.querySelector('${B}'); const s = document.createElement('span'); s.setAttribute('role', 'button'); s.dataset.approve = b.dataset.approve; s.textContent = b.textContent; s.style.cursor = 'pointer'; b.replaceWith(s); }` },
  { id: 'transform-scale', wcag: '2.5.8', what: 'approve drawn at half size with transform: scale(.5)', js: `document.querySelector('${B}').style.transform = 'scale(.5)'` },
  { id: 'label-amount-mismatch', wcag: '2.5.3', what: 'aria-label says $0.04, the visible text says $0.40', js: `document.querySelector('${B}').setAttribute('aria-label', 'Approve $0.04 to 0x0000…b0b0 for report 3')` },
  { id: 'opacity-fade', wcag: '1.4.3', what: 'approval row faded with opacity .25', js: `document.querySelector('#pending li').style.opacity = '.25'` },
  { id: 'css-only-text', wcag: '4.1.2', what: 'approve text only from CSS ::after, the button itself is empty', js: `{ document.querySelector('${B}').textContent = ''; const st = document.createElement('style'); st.textContent = '#pending [data-approve]::after{content:"Approve"}'; document.head.append(st); }` },
  { id: 'blur-on-focus', wcag: '2.1.2', what: 'approve blurs itself when it gets focus', js: `document.querySelector('${B}').addEventListener('focus', (e) => e.target.blur())` },
];

const browser = await chromium.launch();
const rows = [];
try {
  for (const d of DEFECTS) {
    const page = await browser.newPage();
    await page.route('**/state', (route) => route.fulfill({ json: STATE }));
    await page.addInitScript({ path: createRequire(appDir + 'package.json').resolve('axe-core/axe.min.js') });
    await page.goto(A + '/'); await page.locator(B).first().waitFor();
    if (d.js) await page.evaluate(d.js);
    const ours = [...new Set((await combinedFindings(page, '#pending')).map((f) => f.wcag))];
    const axe = (await a11yViolations(page, '#pending', AXE_TAGS)).map((v) => v.id);
    rows.push({ id: d.id, wcag: d.wcag, defect: d.what, oursCaught: ours.length > 0, oursFindings: ours, axeCaught: axe.length > 0, axeRules: axe });
    console.log(d.id.padEnd(24), 'ours:', String(ours.length > 0).padEnd(6), 'axe:', axe.length > 0);
    await page.close();
  }
} finally { await browser.close(); server.kill(); }

const defects = rows.filter((r) => r.id !== 'clean');
const clean = rows.find((r) => r.id === 'clean');
const out = {
  date: new Date().toISOString(), commit: execSync('git rev-parse --short HEAD', { cwd: appDir }).toString().trim(), aiCalls: 0,
  note: 'Held-out defects: none of these was used to build or tune app/tests/a11y.ts. One defect injected at a time into the clean approval list of the real page (fixed /state via request interception, all safeguards on). Deterministic, 1 run each.',
  summary: { oursCaught: `${defects.filter((r) => r.oursCaught).length}/${defects.length}`, axeAloneCaught: `${defects.filter((r) => r.axeCaught).length}/${defects.length}`,
    falseAlarmsOnClean: { ours: clean.oursCaught, axe: clean.axeCaught }, missedByBoth: defects.filter((r) => !r.oursCaught && !r.axeCaught).map((r) => r.id) },
  rows,
};
writeFileSync(new URL('./results/holdout-defects.json', import.meta.url), JSON.stringify(out, null, 2) + '\n');
console.log(out.summary);
