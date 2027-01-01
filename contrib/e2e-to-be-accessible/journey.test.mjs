// Good and bad twins for journey.mjs, on pages of our own: node contrib/e2e-to-be-accessible/journey.test.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { journey, journeyHtml, parseStep, report } from './journey.mjs';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))('playwright-core');
const DONE = `document.querySelector('#out').textContent = 'Thank you'`;
const OUT = '<p id=out></p>';
const TRAP = `<div id=box><button>One</button><button>Two</button></div><button onclick="${DONE}">Pay now</button>${OUT}<script>box.addEventListener('keydown', (e) => { if (e.key === 'Tab') { e.preventDefault(); const b = [...box.children]; b[(b.indexOf(document.activeElement) + 1) % 2].focus(); } })</script>`;
const COVER = (more) => `<style>button{margin:40px}</style><button onclick="${DONE}">Pay now</button>${OUT}<div style="position:fixed;inset:0 0 auto 0;height:200px;background:#fff;${more}">We use cookies</div>`;

// [name, html, steps, state of the journey, criteria noted on the way]
const cases = [
  ['a real button', `<button onclick="${DONE}">Pay now</button>${OUT}`, ['press Pay now', 'see Thank you'], 'ok', []],
  ['a clickable div', `<button>Other</button><div onclick="${DONE}" style="cursor:pointer">Pay now</div>${OUT}`, ['press Pay now', 'see Thank you'], 'stuck', ['2.1.1']],
  ['a div that takes focus but no keys', `<div role=button tabindex=0 onclick="${DONE}">Pay now</div>${OUT}`, ['press Pay now', 'see Thank you'], 'stuck', ['2.1.1']],
  ['a div that takes both', `<div role=button tabindex=0 onclick="${DONE}" onkeydown="if (event.key === 'Enter') this.click()">Pay now</div>${OUT}`, ['press Pay now', 'see Thank you'], 'ok', []],
  ['a pressed look is no answer', `<div role=button tabindex=0 onclick="${DONE}" onkeydown="this.classList.add('on')">Pay now</div>${OUT}`, ['press Pay now', 'see Thank you'], 'stuck', ['2.1.1']],
  ['a focusable box around everything', `<div tabindex=0><p>Basket</p><button>Other</button><span onclick="${DONE}">Pay now</span></div>${OUT}`, ['press Pay now', 'see Thank you'], 'stuck', ['2.1.1']],
  ['a slide that takes focus is not the first button in it', `<div tabindex=0><div><button>Favourites</button></div><button onclick="${DONE}">Pay now</button></div>${OUT}`, ['press Pay now', 'see Thank you'], 'ok', []],
  ['a keyboard trap', TRAP, ['press Pay now', 'see Thank you'], 'stuck', ['2.1.2']],
  ['no focus ring', `<style>:focus{outline:none}</style><button>Other</button><button onclick="${DONE}">Pay now</button>${OUT}`, ['press Pay now', 'see Thank you'], 'ok', ['2.4.7']],
  ['focus under a banner', COVER(''), ['press Pay now', 'see Thank you'], 'ok', ['2.4.11']],
  ['a banner somewhere else on the page', COVER('top:auto;bottom:0'), ['press Pay now', 'see Thank you'], 'ok', []],
  ['another name than the words shown', `<button aria-label="Submit order" onclick="${DONE}">Pay now</button>${OUT}`, ['press Pay now', 'see Thank you'], 'ok', ['2.5.3']],
  ['radio buttons go by arrow keys', `<label><input type=radio name=d checked>Courier</label><label><input type=radio name=d onchange="${DONE}">Parcel locker</label>${OUT}`, ['press Parcel locker', 'see Thank you'], 'ok', []],
  ['a tick box', `<label><input type=checkbox onchange="${DONE}">I agree</label>${OUT}`, ['press I agree', 'see Thank you'], 'ok', []],
  ['fields and a list', `<form onsubmit="event.preventDefault(); if (this.mail.value === 'a@b.pl' && this.land.value === 'Germany') ${DONE}"><label>Email <input name=mail value=old></label><label>Country <select name=land><option>Poland<option>Germany</select></label><button>Send</button></form>${OUT}`, ['fill Email=a@b.pl', 'fill Country=Germany', 'press Send', 'see Thank you'], 'ok', []],
  ['a field with its words beside it only', `<div>Email</div><input oninput="if (this.value === 'a@b.pl') ${DONE}">${OUT}`, ['fill Email=a@b.pl', 'see Thank you'], 'ok', ['4.1.2']],
  ['a field that eats what is typed', `<label>Code <input onkeydown="if (event.key.length === 1) event.preventDefault()"></label>`, ['fill Code=123'], 'stuck', ['2.1.1']],
  ['inside an iframe and a shadow root', `<iframe srcdoc="<label>Card <input></label>"></iframe><x-pay><template shadowrootmode=open><button onclick="document.querySelector('#out').textContent = 'Thank you'">Pay now</button></template></x-pay>${OUT}`, ['fill Card=4242', 'press Pay now', 'see Thank you'], 'ok', []],
  ['the next page', '<a href="/next">Continue</a>', ['press Continue', 'press Finish', 'see Thank you'], 'stuck', ['2.1.1']],
  ['a new window', '<a href="/next" target=_blank>Continue</a>', ['press Continue', 'see Step two'], 'ok', []],
  ['"Pay" is not "PayPal"', `<button>PayPal</button><button onclick="${DONE}">Pay</button>${OUT}`, ['press Pay', 'see Thank you'], 'ok', []],
  ['key Escape closes dialog and not-see passes', `<button onclick="d.showModal()">Open modal</button><dialog id=d aria-label=Info><p>Modal text</p></dialog>`, ['press Open modal', 'see Modal text', 'key Escape', 'not-see Modal text'], 'ok', []],
  ['not-see fails when dialog ignores Escape', `<button onclick="d.showModal()">Open modal</button><dialog id=d aria-label=Info oncancel="event.preventDefault()"><p>Stubborn modal</p></dialog>`, ['press Open modal', 'see Stubborn modal', 'key Escape', 'not-see Stubborn modal'], 'failed', ['']],
  ['nothing by that name', '<button>Other</button>', ['press Pay now', 'see Thank you'], 'failed', ['']],
  ['broken for everyone', '<button>Other</button><div>Pay now</div>', ['press Pay now', 'see Thank you'], 'failed', ['2.1.1', '']],
];

const server = createServer((req, res) => {
  const i = Number(req.url.slice(1));
  const pages = {
    '/next': '<h1>Step two</h1><span onclick="' + DONE + '">Finish</span>' + OUT,
    '/audit-page1': '<main><h1>Step one</h1><a href="/audit-page2">Continue</a></main>',
    '/audit-page2': '<main><h1>Step two</h1><button></button><button onclick="' + DONE + '">Finish</button>' + OUT + '</main>',
    '/audit-modal': '<main><h1>Modal flow</h1><button onclick="d.showModal()">Open dialog</button><dialog id=d aria-label=Info><button></button><button onclick="d.close()">Close</button></dialog><button onclick="' + DONE + '">Done</button>' + OUT + '</main>',
    '/audit-clean': '<main><h1>Clean flow</h1><button onclick="' + DONE + '">Finish</button>' + OUT + '</main>',
  };
  res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang=en><title>Shop</title>${pages[req.url] ?? cases[i]?.[1] ?? ''}`);
}).listen(0, '127.0.0.1');
await new Promise((done) => { server.on('listening', done); });
const browser = await chromium.launch(), queue = [...cases.entries()];
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  const context = await browser.newContext();
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [i, [name, , steps, state, noted]] = next;
    const page = await context.newPage();
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/${i}`);
      const result = await journey(page, steps), told = report(result, steps.length);
      assert.equal(result.state, state, told);
      assert.deepEqual(result.steps.flatMap((s) => s.notes.map(([wcag]) => wcag)), noted, told);
    } catch (err) { failed += 1; console.log(`FAILED ${name}\n${err.message.slice(0, 900)}`); } finally { await page.close(); }
  }
  await context.close();
}));
assert.deepEqual(parseStep('fill Discount code = A=B').value, 'A=B');
assert.deepEqual(parseStep('key Escape'), { verb: 'key', wanted: 'Escape', value: undefined, text: 'key Escape' });
assert.deepEqual(parseStep('not-see Closed'), { verb: 'not-see', wanted: 'Closed', value: undefined, text: 'not-see Closed' });
assert.throws(() => parseStep('fill Password'), /cannot read/);
assert.throws(() => parseStep('buy it all'), /cannot read/);
const shotCtx = await browser.newContext();
const shotPage = await shotCtx.newPage();
await shotPage.goto(`http://127.0.0.1:${server.address().port}/1`);
const shotResult = await journey(shotPage, ['press Pay now', 'see Thank you'], { screenshots: true });
assert.equal(shotResult.state, 'stuck');
assert.match(shotResult.steps[0].shot ?? '', /^data:image\/jpeg;base64,/);
const htmlOut = journeyHtml({ url: 'http://shop.example/<bad>', result: shotResult, total: 2 });
assert.match(htmlOut, /STUCK/);
assert.match(htmlOut, /2\.1\.1/);
assert.match(htmlOut, /<img src="data:image\/jpeg;base64,/);
assert.doesNotMatch(htmlOut, /<bad>/);
await shotCtx.close();

// --audit mode: catches new defects across page navigation & modals without duplicating findings
const auditCtx = await browser.newContext();
const port = server.address().port;
let auditFails = 0;
try {
  const p1 = await auditCtx.newPage();
  await p1.goto(`http://127.0.0.1:${port}/audit-page1`);
  const r1 = await journey(p1, ['press Continue', 'press Finish', 'see Thank you'], { audit: true });
  assert.equal(r1.state, 'ok');
  assert.equal(r1.initialAudit.length, 0, 'page 1 is clean');
  assert.ok(r1.auditFindings.some((f) => f.wcag.includes('4.1.2')), 'page 2 unnamed button caught');
  assert.match(report(r1, 3), /audit: 4\.1\.2/);
  assert.match(journeyHtml({ url: `http://127.0.0.1:${port}/audit-page1`, result: r1, total: 3 }), /New accessibility findings after this step/);
  await p1.close();

  const p2 = await auditCtx.newPage();
  await p2.goto(`http://127.0.0.1:${port}/audit-modal`);
  const r2 = await journey(p2, ['press Open dialog', 'press Close', 'press Done', 'see Thank you'], { audit: true });
  assert.equal(r2.state, 'ok');
  const unnamed = r2.auditFindings.filter((f) => f.wcag.includes('4.1.2'));
  assert.equal(unnamed.length, 1, `unnamed modal button reported once, got ${JSON.stringify(unnamed)}`);
  await p2.close();

  const p3 = await auditCtx.newPage();
  await p3.goto(`http://127.0.0.1:${port}/audit-clean`);
  const r3 = await journey(p3, ['press Finish', 'see Thank you'], { audit: true });
  assert.equal(r3.state, 'ok');
  assert.equal(r3.auditFindings.length, 0, `clean flow has 0 findings, got ${JSON.stringify(r3.auditFindings)}`);
  await p3.close();
} catch (err) { auditFails += 1; console.log(`FAILED audit mode\n${err.message.slice(0, 900)}`); }
await auditCtx.close();

await browser.close();
server.close();
console.log(`${cases.length - failed}/${cases.length} journeys as expected (${3 - auditFails}/3 audit flows)`);
process.exitCode = (failed || auditFails) ? 1 : 0;
