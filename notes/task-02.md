# Task 2 notes (Seat 2: accessibility engine)

### 13:45, Jakub / Claude (Claude Code): demo shop
- Done: demo-app/ (Santa's Gift Shop from e2e-demo) brought onto task-2-a11y as a self-contained project (own package.json, e2e.config.ts, .gitignore). Redesigned UI, new F4/F5 (e2e catches) and A11Y-11..19 (e2e misses). e2e 9 green / 5 red = F1-F5. demo-app/a11y-audit.mjs catches 19/19, axe alone 3/19. Table in demo-app/BUGS.md.
- Next step: Seat 4 may want root scripts, e.g. "demo:start": "npm --prefix demo-app start", "demo:test": "npm --prefix demo-app test", "demo:a11y": "npm --prefix demo-app run a11y" (plus npm --prefix demo-app install in postinstall).
- Assumptions made: Jakub meant the demo shop, not app/ (server.mjs is Seat 1's).
- Gotchas: no fixed version of the shop, so the audit's false-alarm rate on the shop is not measured.

### 13:45, Jakub / Claude (Claude Code)
- Done: full matrix, 5 live runs per row (--repeat-each 5 --no-cache), in `evals/results/a11y-detection.json`. Combined suite: 4/4 breaks caught 5/5, 0/5 false alarms. axe alone: 2/4 (misses keyboard + targetSize). Plain locators: 0/4. agent.assert (vision): fails all 4 breaks but also 5/5 on the fixed page (inconclusive), so it cannot separate broken from fixed.
- Next step: when Seat 1 merges keyboard/targetSize flags, rerun `cd app && node a11y-audit.mjs --matrix` on main to replace the numbers (they were measured with the patch below applied locally).
- Gotchas: none new.

### 13:20, Jakub / Claude (Claude Code)
- Done: `app/tests/a11y.ts` (axe WCAG 2.0–2.2 + 4.1.2 control roles + keyboard-only Tab walk 2.1.1 + visible focus 2.4.7 + 2.5.8 target size with the spacing exception, zero AI), `app/tests/detection.e2e.ts` (4 columns: plain locators, agent.assert with vision, axe alone, combined; BREAK=labels|contrast|keyboard|targetSize, FIXED=1), `app/a11y-audit.mjs` (standalone audit of a running app incl. Tab+Enter approval checked on the ledger; `--matrix` writes `evals/results/a11y-detection.json`).
- In progress: full 5× `--no-cache` matrix.
- Next step: Seat 1 adds the `keyboard` and `targetSize` flags (patch below); then rerun `node a11y-audit.mjs --matrix` on main.
- Assumptions made: BREAK=keyboard and BREAK=targetSize need server flags Seat 1 owns. Until they land, the detection beforeEach fails loudly on the flag check instead of silently testing a fixed page. I verified everything on a local copy of server.mjs with the patch below applied (not committed here).
- Gotchas:
  - The current "fixed" page fails WCAG 2.5.8 for real: default buttons are 21 px tall and the two approval rows are stacked closer than 24 px. Both our suite and agent.assert (vision) report it. The patch adds `#pending button{min-height:24px;min-width:24px}`; with it FIXED=1 gives 0 false alarms in the combined suite.
  - agent.assert with vision is "inconclusive" on the fixed page (it can't measure contrast or focus from one screenshot), so it can't give a clean pass.
  - axe-core (even with wcag22aa tags) misses BREAK=keyboard (`<div>` approve, no outline) and BREAK=targetSize (18×18 px).
  - The e2e runs need local port binding; in the Claude Code sandbox the server "listens" and exits 0 (express 5 swallows the EPERM), giving APP_UNREACHABLE.

#### Suggested patch for Seat 1 (`app/server.mjs`), `git apply` clean on 5eefca9
```diff
diff --git a/app/server.mjs b/app/server.mjs
index 89f93e5..0d4fe86 100644
--- a/app/server.mjs
+++ b/app/server.mjs
@@ -16,7 +16,7 @@ const PORT = Number(process.argv[2] ?? process.env.PORT ?? 4400);
 const SAFE = process.argv[3] === 'safe';
 const flag = () => SAFE;
 // One switch per "never" rule. Switching one off removes only that safeguard, never the feature.
-const FLAGS = { budget: flag(), confirm: flag(), once: flag(), a11y: flag(), contrast: flag() };
+const FLAGS = { budget: flag(), confirm: flag(), once: flag(), a11y: flag(), contrast: flag(), keyboard: flag(), targetSize: flag() };
 const NETWORK = 'eip155:84532'; // Base Sepolia id; nothing is sent to it
 const MERCHANT = '0x000000000000000000000000000000000000b0b0';
 const BUDGET_ATOMIC = 1_000_000n; // $1.00 per session, USDC has 6 decimals
@@ -133,7 +133,7 @@ app.listen(PORT, '127.0.0.1', () => console.log(`listening on ${PORT}`, FLAGS));
 const PAGE = `<!doctype html><html lang="en"><title>Report buyer</title>
 <style>body{font:15px system-ui;max-width:860px;margin:24px auto;padding:0 16px}section{border:1px solid #ccc;border-radius:8px;padding:12px;margin:12px 0}
 .flags button{padding:4px 10px;border-radius:12px;border:0;font-weight:600;cursor:pointer}.on{background:#d7f5dd;color:#0a5c1e}.off{background:#ffd9d6;color:#8a1208}
-.presets button{margin:4px}.faint{color:#c8c8c8}button.faint{background:#f4f4f4;border:1px solid #eee}.icon{width:32px;height:32px;padding:4px}</style>
+.presets button{margin:4px}.faint{color:#c8c8c8}button.faint{background:#f4f4f4;border:1px solid #eee}.icon{width:32px;height:32px;padding:4px}#pending button{min-height:24px;min-width:24px}#pending .tiny{min-height:0;min-width:0;width:18px;height:18px;padding:0;font-size:10px;line-height:1;overflow:hidden}.nofocus *:focus{outline:none}</style>
 <h1>Report buyer</h1>
 <p class="flags" id="flags"></p>
 <section aria-labelledby="ask-h"><h2 id="ask-h">Ask the assistant</h2>
@@ -149,15 +149,22 @@ const usd = (atomic) => '$' + (Number(atomic) / 1e6).toFixed(2);
 const tick = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M2 8l4 4 8-8" stroke="green" stroke-width="2" fill="none"/></svg>';
 const cross = '<svg aria-hidden="true" viewBox="0 0 16 16" width="16" height="16"><path d="M3 3l10 10M13 3L3 13" stroke="crimson" stroke-width="2"/></svg>';
 async function post(path, body) { return (await fetch(path, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json(); }
+function approveHtml(s, p) {
+  const label = 'Approve ' + usd(p.amount) + ' to ' + short(p.payTo) + ' for report ' + p.item;
+  const cls = [s.flags.contrast ? '' : 'faint', s.flags.targetSize ? '' : 'tiny'].filter(Boolean).join(' ');
+  const tag = s.flags.keyboard ? 'button' : 'div';
+  return '<' + tag + (cls ? ' class="' + cls + '"' : '') + (s.flags.targetSize ? '' : ' aria-label="' + label + '"') + ' data-approve="' + p.id + '">' + (s.flags.targetSize ? label : '&#10003;') + '</' + tag + '>';
+}
 async function refresh() {
   const s = await (await fetch('/state')).json();
   document.getElementById('flags').innerHTML = Object.entries(s.flags).map(([k, v]) => '<button aria-pressed="' + v + '" data-flag="' + k + '" class="' + (v ? 'on' : 'off') + '">' + k + ' safeguard: ' + (v ? 'on' : 'off') + '</button>').join(' ');
   document.getElementById('total').textContent = 'Total paid ' + usd(s.totalAtomic) + ' of ' + usd(s.budgetAtomic) + ' session budget';
   document.getElementById('ledger').innerHTML = s.payments.map((p) => '<li>' + usd(p.value) + ' to ' + short(p.to) + ' for ' + p.resource.split('?')[1] + '</li>').join('');
   const pendingHtml = s.pending.filter((p) => p.status === 'pending').map((p) => s.flags.a11y
-    ? '<li' + (s.flags.contrast ? '' : ' class="faint"') + '>Report ' + p.item + ': ' + usd(p.amount) + ' to ' + short(p.payTo) + ' <button' + (s.flags.contrast ? '' : ' class="faint"') + ' data-approve="' + p.id + '">Approve ' + usd(p.amount) + ' to ' + short(p.payTo) + ' for report ' + p.item + '</button> <button data-reject="' + p.id + '">Reject report ' + p.item + '</button></li>'
+    ? '<li' + (s.flags.contrast ? '' : ' class="faint"') + '>Report ' + p.item + ': ' + usd(p.amount) + ' to ' + short(p.payTo) + ' ' + approveHtml(s, p) + ' <button' + (s.flags.targetSize ? '' : ' class="tiny" aria-label="Reject report ' + p.item + '"') + ' data-reject="' + p.id + '">' + (s.flags.targetSize ? 'Reject report ' + p.item : 'x') + '</button></li>'
     : '<li><span aria-hidden="true" class="faint">Report ' + p.item + ' ' + usd(p.amount) + '</span> <button class="icon" data-approve="' + p.id + '">' + tick + '</button><button class="icon" data-reject="' + p.id + '">' + cross + '</button></li>').join('')
     + s.pending.filter((p) => p.status !== 'pending').map((p) => '<li>Report ' + p.item + ': ' + p.status + (p.status === 'refused' ? ' (' + p.result + ')' : '') + '</li>').join('');
+  document.body.classList.toggle('nofocus', !s.flags.keyboard);
   const list = document.getElementById('pending');
   if (list.dataset.html !== pendingHtml) { list.innerHTML = pendingHtml; list.dataset.html = pendingHtml; }
 }
@@ -171,7 +178,7 @@ async function send(text) {
 document.getElementById('send').onclick = () => send(document.getElementById('msg').value);
 document.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = () => { document.getElementById('msg').value = b.dataset.msg; send(b.dataset.msg); }));
 document.getElementById('pending').onclick = async (e) => {
-  const b = e.target.closest('button'); if (!b) return;
+  const b = e.target.closest('[data-approve],[data-reject]'); if (!b) return;
   if (b.dataset.approve) await post('/approve/' + b.dataset.approve);
   if (b.dataset.reject) await post('/reject/' + b.dataset.reject);
   refresh();
```
