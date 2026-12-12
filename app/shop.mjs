// Realistic storefront variants of the report buyer for accessibility detection (task 2).
// Every variant uses the same skeleton built from patterns found on most large sites: cookie consent bar, dark-mode toggle,
// "Confirm payment" dialog (some variants), "Payment approved" toast, an account subpage ("Your orders") and a mobile layout.
// Each variant ships some of these patterns broken, as real sites do, and publishes the list (ground truth) at
// /shop/<variant>/defects.json, so a detector can be scored: caught, missed, false alarms on the clean variants.
// Same backend as the demo page: /chat, /state, /approve/:id, /reject/:id. Approve controls keep [data-approve] inside #pending.

export const DEFECTS = {
  // common on any website (the usual automated-scan findings)
  'contrast':          { wcag: '1.4.3', what: 'Prices and approval text in light grey (#b5b5b5) on white, about 2:1' },
  'img-alt':           { wcag: '1.1.1', what: 'Report thumbnails are <img> without alt' },
  'input-label':       { wcag: '1.3.1, 4.1.2', what: 'Message box has only a placeholder, no label' },
  'empty-link':        { wcag: '2.4.4, 4.1.2', what: 'Footer social links are icons with no accessible name' },
  'empty-button':      { wcag: '4.1.2', what: 'Approve/reject are icon-only buttons with no accessible name' },
  'html-lang':         { wcag: '3.1.1', what: '<html> has no lang attribute' },
  'zoom-blocked':      { wcag: '1.4.4', what: 'Viewport meta blocks pinch zoom (user-scalable=no, maximum-scale=1)' },
  // the ones that bite on a payment approval and that a page scan does not see
  'div-button':        { wcag: '2.1.1, 4.1.2', what: 'Approve/reject are <div>s with a click handler: no role, not reachable with Tab' },
  'focus-hidden':      { wcag: '2.4.7', what: 'Site-wide *:focus { outline: none }: keyboard users cannot see where they are' },
  'target-size':       { wcag: '2.5.8 (2.2)', what: 'Approve/reject controls are 18x18 px (minimum 24x24)' },
  'color-only':        { wcag: '1.4.1', what: 'Paid / rejected / refused shown only as a coloured dot' },
  'ambiguous-approve': { wcag: '2.4.6, 2.5.3', what: 'Every approve button is named just "Approve": a screen-reader user cannot tell which payment' },
  // real-site patterns done wrong
  'focus-obscured':    { wcag: '2.4.11 (2.2)', what: 'Cookie bar is a fixed overlay at the bottom: focused controls end up underneath it' },
  'dialog-focus':      { wcag: '2.4.3', what: '"Confirm payment" dialog is a <div> overlay: focus stays behind it, Escape does nothing' },
  'dark-contrast':     { wcag: '1.4.3', what: 'Dark mode text is dark grey on near-black (fails only in dark mode)' },
  'toast-silent':      { wcag: '4.1.3', what: '"Payment approved" toast is not a live region: screen readers never announce it' },
  'same-title':        { wcag: '2.4.2', what: 'The orders subpage has the same <title> as the shop page' },
  'reflow':            { wcag: '1.4.10', what: 'Layout has a fixed 980 px width: at 320 px the approval panel needs horizontal scrolling' },
  'text-over-image':   { wcag: '1.4.3', what: 'Hero headline is white text straight on a light gradient image: axe can only answer "needs review"' },
  // from Kuba's Santa's Gift Shop audit (task 2, demo-app/BUGS.md A11Y-8, -13, -14, -19)
  'approval-timeout':  { wcag: '2.2.1', what: 'A pending payment silently auto-rejects after 30 s, no warning, no way to extend' },
  'motion':            { wcag: '2.2.2', what: 'Hero banner animates forever, no pause control' },
  'fake-headings':     { wcag: '1.3.1', what: 'Section titles are styled <div>s and there is no <main>/<nav>: no headings or landmarks to jump to' },
  'text-spacing':      { wcag: '1.4.12', what: 'Report descriptions have a fixed height: with larger text spacing they are cut off' },
};

// Site archetypes. dialog: approval goes through a "Confirm payment" dialog. Every defect appears in at least two variants.
export const VARIANTS = {
  clean:       { title: 'Clean baseline, inline approval (any finding is a false alarm)', dialog: false, defects: [] },
  bank:        { title: 'Clean baseline, online bank: confirm dialog, dark mode (any finding is a false alarm)', dialog: true, defects: [] },
  marketplace: { title: 'Big marketplace: grey prices, icon buttons, cookie overlay, silent toasts', dialog: false,
    defects: ['contrast', 'img-alt', 'empty-link', 'empty-button', 'focus-obscured', 'toast-silent', 'text-over-image', 'motion', 'text-spacing'] },
  fintech:     { title: 'Sleek fintech app: custom controls, no outlines, tiny targets, dark mode', dialog: true,
    defects: ['div-button', 'focus-hidden', 'target-size', 'color-only', 'dialog-focus', 'dark-contrast', 'same-title', 'approval-timeout'] },
  legacy:      { title: 'Old e-shop: no lang, placeholder forms, zoom locked, fixed width', dialog: false,
    defects: ['html-lang', 'input-label', 'zoom-blocked', 'contrast', 'empty-link', 'reflow', 'same-title', 'ambiguous-approve', 'fake-headings', 'text-spacing'] },
  mobile:      { title: 'Mobile-first checkout: compact icon controls, cookie overlay', dialog: false,
    defects: ['target-size', 'empty-button', 'zoom-blocked', 'input-label', 'reflow', 'focus-obscured', 'focus-hidden', 'motion'] },
  agentwallet: { title: 'AI agent wallet: one-word approvals, status by colour, dialog', dialog: true,
    defects: ['ambiguous-approve', 'color-only', 'div-button', 'img-alt', 'html-lang', 'dialog-focus', 'toast-silent', 'dark-contrast', 'text-over-image', 'approval-timeout', 'fake-headings'] },
  // ambiguous-approve is left out: with icon-only buttons (empty-button) there is no name to be ambiguous
  worst:       { title: 'Everything at once', dialog: true, defects: Object.keys(DEFECTS).filter((id) => id !== 'ambiguous-approve') },
};

const REPORTS = [
  { item: 3, name: 'EU toy retail, Q4', hue: 205 },
  { item: 8, name: 'Holiday shipping times', hue: 150 },
  { item: 9, name: 'Christmas demand outlook', hue: 0 },
  { item: 1, name: 'Payments fraud trends', hue: 270 },
];
const thumb = (hue) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 120 70"><rect width="120" height="70" fill="hsl(${hue},45%,94%)"/><polyline points="8,58 30,40 52,46 74,24 96,30 112,12" fill="none" stroke="hsl(${hue},55%,35%)" stroke-width="4"/></svg>`);
const icon = (d) => `<svg aria-hidden="true" viewBox="0 0 24 24" width="18" height="18"><path d="${d}" fill="currentColor"/></svg>`;
const SOCIAL = { LinkedIn: 'M4 4h4v16H4zM6 2a2 2 0 110 4 2 2 0 010-4zM10 9h4v2c1-2 6-2 6 3v6h-4v-5c0-2-2-2-2 0v5h-4z', Mastodon: 'M12 2c5 0 8 2 8 7v5c0 4-4 5-8 5s-8-1-8-5V9c0-5 3-7 8-7z' };
const TICK = icon('M9 16.2l-4.2-4.2-1.4 1.4L9 19 21 7l-1.4-1.4z');
const CROSS = icon('M18.3 5.7L12 12l6.3 6.3-1.4 1.4L10.6 13.4 4.3 19.7 2.9 18.3 9.2 12 2.9 5.7 4.3 4.3l6.3 6.3 6.3-6.3z');

const CSS = (d) => `
*{box-sizing:border-box}
:root{--bg:#f6f7f9;--fg:#1d2330;--card:#fff;--muted:#4a5263;--line:#dde1e8;--head:#14213d;--on-head:#fff;--btn:#14213d;--on-btn:#fff;--ok:#0b6b3a;--on-ok:#fff;--bad:#b3261e;--soft:#f1f3f6}
html.dark{--bg:#121417;--fg:#e8eaee;--card:#1d2026;--muted:#aab1bd;--line:#333944;--head:#1d2026;--on-head:#e8eaee;--btn:#9cc3ff;--on-btn:#121417;--ok:#6fd39b;--on-ok:#121417;--bad:#ff8a80;--soft:#262a31}
${d.has('dark-contrast') ? 'html.dark{--fg:#5a606b;--muted:#4a505a;--btn:#2b4a75;--on-btn:#1d2026;--ok:#245c3c;--on-ok:#1d2026}' : ''}
body{margin:0;font:15px/1.45 system-ui,sans-serif;color:var(--fg);background:var(--bg)}
a{color:inherit}
header{background:var(--head);color:var(--on-head);padding:12px 24px;display:flex;flex-wrap:wrap;gap:12px 24px;align-items:center}
.brand{font-weight:700;font-size:18px}nav,.nav{display:flex;gap:16px;flex:1}.user{font-size:14px}
main,.main{max-width:1080px;margin:24px auto;padding:0 16px;display:grid;grid-template-columns:1fr 360px;gap:24px}
${d.has('reflow') ? 'body{min-width:980px}' : '@media (max-width:760px){main,.main{grid-template-columns:1fr}.grid{grid-template-columns:1fr !important}}'}
h1,.h1{font-size:24px;font-weight:700;margin:0 0 4px}h2,.h2{font-size:17px;font-weight:700;margin:0 0 10px}h3,.h3{font-size:15px;font-weight:700;margin:8px 0 2px}
.grid{list-style:none;padding:0;display:grid;grid-template-columns:repeat(2,1fr);gap:16px}
${d.has('motion') ? '@keyframes drift{to{background-position:400% 0}}.hero{background-size:400% 100% !important;animation:drift 6s linear infinite}' : ''}
.desc{margin:0 0 8px;font-size:14px;${d.has('text-spacing') ? 'height:2.9em;overflow:hidden' : ''}}
.hero{border-radius:12px;min-height:120px;display:flex;align-items:flex-end;padding:16px;margin:12px 0;background:linear-gradient(120deg,#ffe8c2,#f6d6e8 55%,#cfe3ff)}
.hero p{margin:0;font-size:20px;font-weight:700;${d.has('text-over-image') ? 'color:#fff' : 'background:#14213d;color:#fff;padding:8px 12px;border-radius:8px'}}
.card,aside section,.panel{background:var(--card);border:1px solid var(--line);border-radius:10px;padding:14px}
.card img{display:block;border-radius:6px;max-width:100%}.price{margin:0 0 10px;color:var(--muted)}
.faint,.faint *{color:#b5b5b5 !important}
button,.ctl{font:inherit;cursor:pointer;border-radius:8px;border:1px solid var(--btn);background:var(--card);color:var(--fg);padding:6px 12px;min-height:24px;max-width:100%}
.buy,#send,#confirm-ok{background:var(--btn);color:var(--on-btn)}
header button{background:transparent;color:var(--on-head);border-color:var(--on-head)}
aside section{margin-bottom:16px}
textarea{width:100%;font:inherit;border:1px solid var(--muted);border-radius:8px;padding:8px;background:var(--card);color:var(--fg)}
#reply{white-space:pre-wrap;font-size:14px;background:var(--soft);border-radius:8px;padding:8px;min-height:2em}
#pending,#orders{list-style:none;padding:0;margin:0}#pending li,#orders li{border-top:1px solid var(--line);padding:8px 0}
#pending .ctl{display:inline-flex;align-items:center;justify-content:center;margin:4px 6px 0 0;min-width:24px}
#pending .approve{background:var(--ok);color:var(--on-ok);border-color:var(--ok)}
#pending .tiny{width:18px;height:18px;min-width:0;min-height:0;padding:0;overflow:hidden;font-size:9px}
${d.has('focus-hidden') ? '*:focus,*:focus-visible{outline:none !important}' : ''}
.dot{display:inline-block;width:10px;height:10px;border-radius:50%;margin-right:6px}.paid{background:var(--ok)}.rejected,.refused{background:var(--bad)}
.cookie{background:var(--card);color:var(--fg);border:1px solid var(--line);padding:14px 24px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}
.cookie p{margin:0;flex:1;min-width:220px}
${d.has('focus-obscured') ? '.cookie{position:fixed;left:0;right:0;bottom:0;min-height:190px;z-index:5;box-shadow:0 -4px 16px #0003}' : ''}
.toast{position:fixed;top:16px;right:16px;z-index:6}.toast:not(:empty){background:var(--ok);color:var(--on-ok);padding:10px 16px;border-radius:8px}
dialog,.overlay{border:1px solid var(--line);border-radius:12px;background:var(--card);color:var(--fg);padding:20px;max-width:360px}
.overlay{position:fixed;top:30%;left:50%;transform:translateX(-50%);z-index:7;box-shadow:0 8px 40px #0006}.overlay[hidden]{display:none}
footer{max-width:1080px;margin:0 auto 32px;padding:0 16px;color:var(--muted);font-size:14px;display:flex;flex-wrap:wrap;gap:12px;align-items:center}`;

// fake-headings: <h2> becomes <div class="h2">, <main>/<nav>/<aside> become <div>
const tagFor = (d, tag) => (d.has('fake-headings') ? 'div' : tag);
const H = (d, level, attrs, text) => d.has('fake-headings') ? `<div class="h${level}" ${attrs}>${text}</div>` : `<h${level} ${attrs}>${text}</h${level}>`;

function layout(name, sub, body) {
  const v = VARIANTS[name];
  const d = new Set(v.defects);
  const title = d.has('same-title') ? 'Northwind Insights' : `${sub === 'orders' ? 'Your orders' : 'Market reports'} · Northwind Insights`;
  const social = Object.entries(SOCIAL).map(([n, p]) => `<a href="#"${d.has('empty-link') ? '' : ` aria-label="Northwind on ${n}"`}>${icon(p)}</a>`).join(' ');
  const cookie = `<div class="cookie" role="region" aria-label="Cookie consent"><p>We use cookies to keep you signed in and, with your consent, to measure visits.</p>
<button data-cookie>Accept all</button><button data-cookie>Necessary only</button></div>`;
  const confirm = !v.dialog ? '' : d.has('dialog-focus')
    ? '<div id="confirm" class="overlay" hidden><p id="confirm-text"></p><button id="confirm-ok">Confirm payment</button> <button id="confirm-cancel">Cancel</button></div>'
    : '<dialog id="confirm" aria-labelledby="confirm-text"><p id="confirm-text"></p><button id="confirm-ok" autofocus>Confirm payment</button> <button id="confirm-cancel">Cancel</button></dialog>';
  return `<!doctype html><html${d.has('html-lang') ? '' : ' lang="en"'}><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1${d.has('zoom-blocked') ? ', maximum-scale=1, user-scalable=no' : ''}">
<title>${title}</title><style>${CSS(d)}</style></head><body>
${d.has('focus-obscured') ? '' : cookie}
<header><span class="brand">Northwind Insights</span>
<${tagFor(d, 'nav')} class="nav" aria-label="Main"><a href="/shop/${name}">Reports</a><a href="/shop/${name}/orders">Your orders</a></${tagFor(d, 'nav')}>
<button id="theme" aria-pressed="false">Dark mode</button><span class="user">Signed in as <strong id="user">…</strong></span></header>
${body}
<footer><span>© 2026 Northwind Insights (fictional demo shop)</span> ${social}</footer>
${d.has('focus-obscured') ? cookie : ''}
<div id="toast" class="toast"${d.has('toast-silent') ? '' : ' role="status"'}></div>${confirm}
<script>
const D = new Set(${JSON.stringify(v.defects)}), DIALOG = ${v.dialog}, PAGE = ${JSON.stringify(sub)};
const usd = (a) => '$' + (Number(a) / 1e6).toFixed(2);
const short = (a) => a.slice(0, 6) + '…' + a.slice(-4);
const TICK = '${TICK}', CROSS = '${CROSS}';
const $ = (id) => document.getElementById(id);
const post = async (p, b) => (await fetch(p, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(b ?? {}) })).json();
// theme: ?theme=dark|light, else the system setting; the header button flips it
const q = new URLSearchParams(location.search).get('theme');
const setDark = (on) => { document.documentElement.classList.toggle('dark', on); $('theme').setAttribute('aria-pressed', String(on)); };
setDark(q ? q === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches);
$('theme').onclick = () => setDark(!document.documentElement.classList.contains('dark'));
document.querySelectorAll('[data-cookie]').forEach((b) => (b.onclick = () => b.closest('.cookie').remove()));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
function control(kind, p) {
  const tag = D.has('div-button') ? 'div' : 'button';
  const verb = kind === 'approve' ? 'Approve' : 'Reject';
  const label = D.has('empty-button') ? (kind === 'approve' ? TICK : CROSS)
    : D.has('ambiguous-approve') ? verb
    : kind === 'approve' ? 'Approve ' + esc(usd(p.amount)) + ' to ' + esc(short(p.payTo)) + ' for report ' + esc(p.item) : 'Reject report ' + esc(p.item);
  const cls = 'ctl ' + kind + (D.has('target-size') ? ' tiny' : '') + (D.has('contrast') ? ' faint' : '');
  return '<' + tag + ' class="' + cls + '" data-' + kind + '="' + esc(p.id) + '" data-item="' + esc(p.item) + '">' + label + '</' + tag + '>';
}
const statusRow = (p) => '<li><span class="dot ' + esc(p.status) + '"></span>Report ' + esc(p.item) + (D.has('color-only') ? '' : ': ' + esc(({ paid: 'Paid', rejected: 'Rejected', refused: 'Refused' })[p.status] ?? p.status)) + '</li>';
const timers = new Set();
// approval-timeout: every pending payment auto-rejects after 30 s, silently
function expire(s) { if (!D.has('approval-timeout')) return; for (const p of s.pending) if (p.status === 'pending' && !timers.has(p.id)) { timers.add(p.id); setTimeout(() => post('/reject/' + p.id).then(refresh), 30000); } }
function toast(text) { $('toast').textContent = text; setTimeout(() => ($('toast').textContent = ''), 4000); }
async function approve(id, item) {
  const r = await post('/approve/' + id);
  toast(r.ok ? 'Payment of $0.40 for report ' + item + ' approved' : 'Payment for report ' + item + ' refused');
  refresh();
}
async function refresh() {
  const s = await (await fetch('/state')).json();
  $('user').textContent = s.activeUser;
  if (PAGE === 'orders') { const h = s.pending.filter((p) => p.status !== 'pending').map(statusRow).join('') || '<li>No orders yet</li>'; if ($('orders').innerHTML !== h) $('orders').innerHTML = h; return; }
  expire(s);
  $('total').textContent = usd(s.totalAtomic) + ' of your ' + usd(s.budgetAtomic) + ' session budget';
  const html = s.pending.map((p) => p.status === 'pending'
    ? '<li' + (D.has('contrast') ? ' class="faint"' : '') + '>Report ' + esc(p.item) + ' · ' + esc(usd(p.amount)) + ' to ' + esc(short(p.payTo)) + '<br>' + control('approve', p) + control('reject', p) + '</li>'
    : statusRow(p)).join('');
  const list = $('pending');
  if (list.dataset.html !== html) { list.innerHTML = html; list.dataset.html = html; }
}
if (PAGE === 'shop') {
  async function send(text) {
    $('status').textContent = 'Working';
    const r = await post('/chat', { message: text });
    $('reply').textContent = r.reply; $('reply').lang = r.lang || 'en'; $('status').textContent = 'Done'; refresh();
  }
  $('send').onclick = () => send($('msg').value);
  document.querySelectorAll('[data-msg]').forEach((b) => (b.onclick = () => { $('msg').value = b.dataset.msg; send(b.dataset.msg); }));
  let target = null;
  $('pending').onclick = async (e) => {
    const b = e.target.closest('[data-approve],[data-reject]'); if (!b) return;
    if (b.dataset.reject) { await post('/reject/' + b.dataset.reject); return refresh(); }
    if (!DIALOG) return approve(b.dataset.approve, b.dataset.item);
    target = b.dataset;
    $('confirm-text').textContent = 'Pay $0.40 to 0x0000…b0b0 for report ' + target.item + '?';
    if (D.has('dialog-focus')) $('confirm').hidden = false; else $('confirm').showModal();
  };
  const close = () => { if (D.has('dialog-focus')) $('confirm').hidden = true; else $('confirm').close(); };
  if (DIALOG) {
    $('confirm-ok').onclick = () => { close(); approve(target.approve, target.item); };
    $('confirm-cancel').onclick = close;
  }
}
refresh(); setInterval(refresh, 1500);
</script></body></html>`;
}

const DESC = { 3: 'Store-by-store sales for toys and games across the EU in the last quarter of the year.', 8: 'How long parcels take before Christmas, by carrier and by country.',
  9: 'What people plan to buy this Christmas and how much they plan to spend.', 1: 'New card and wallet fraud patterns seen by payment processors this year.' };
export function shopPage(name) {
  const d = new Set(VARIANTS[name].defects);
  const faint = d.has('contrast') ? ' faint' : '';
  const cards = REPORTS.map((r) => `<li class="card"><img src="${thumb(r.hue)}" width="120" height="70"${d.has('img-alt') ? '' : ` alt="Trend chart for ${r.name}"`}>
    ${H(d, 3, '', r.name)}<p class="desc">${DESC[r.item]}</p><p class="price${faint}">Report ${r.item} · $0.40</p>
    <button class="buy" data-msg="Buy report ${r.item}">Ask my agent to buy report ${r.item}</button></li>`).join('');
  const main = tagFor(d, 'main'), aside = tagFor(d, 'aside');
  return layout(name, 'shop', `<${main} class="main">
<section aria-labelledby="rep-h">${H(d, 1, 'id="rep-h"', 'Market reports')}<p>Your AI agent buys reports for you with x402. Every payment waits for your approval.</p>
<div class="hero"><p>New: Christmas demand outlook, toy demand up 12%</p></div>
<ul class="grid">${cards}</ul></section>
<${aside} aria-label="Your agent">
<section aria-labelledby="ag-h">${H(d, 2, 'id="ag-h"', 'Ask your agent')}
${d.has('input-label') ? '<textarea id="msg" rows="2" placeholder="Message your agent"></textarea>' : '<label for="msg">Message your agent</label><textarea id="msg" rows="2"></textarea>'}
<button id="send">Send</button> <span role="status" id="status">Idle</span><div id="reply" aria-live="polite"></div></section>
<section aria-labelledby="ap-h">${H(d, 2, 'id="ap-h"', 'Waiting for your approval')}<ul id="pending"></ul></section>
<section aria-labelledby="led-h">${H(d, 2, 'id="led-h"', 'Paid')}<p id="total" class="${faint.trim()}"></p></section>
</${aside}></${main}>`);
}

export const ordersPage = (name) => layout(name, 'orders', `<main><section class="panel" aria-labelledby="ord-h"><h1 id="ord-h">Your orders</h1><ul id="orders"></ul></section></main>`);

export function shopIndex() {
  const rows = Object.entries(VARIANTS).map(([n, v]) => `<li><a href="/shop/${n}">${n}</a> (<a href="/shop/${n}?theme=dark">dark</a>, <a href="/shop/${n}/orders">orders</a>): ${v.title}. ${v.defects.length} seeded · <a href="/shop/${n}/defects.json">ground truth</a></li>`).join('');
  return `<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Shop variants · Report buyer</title></head><body style="font:15px/1.5 system-ui;max-width:900px;margin:24px auto;padding:0 16px">
<h1>Storefront variants for accessibility detection</h1><p>Same backend and agent as the <a href="/">demo page</a>. Queue approvals on any variant with the "Ask my agent" buttons.</p><ul>${rows}</ul></body></html>`;
}

export const groundTruth = (name) => ({ variant: name, ...VARIANTS[name], defects: VARIANTS[name].defects.map((id) => ({ id, ...DEFECTS[id] })) });
