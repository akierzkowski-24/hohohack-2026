// Tests what `audit.mjs --ai` asks the model and how it reads the answer. Calls no model.   node meaning.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { inPage } from './content.mjs';
import { collect, judge, verdicts } from './meaning.mjs';
import { outline, readPage, verdicts as whole } from './outline.mjs';
import { decodePng } from './pixels.mjs';

const { chromium } = createRequire(import.meta.url)('playwright-core');
const items = [{ kind: 'vague', label: 'Home', selector: '#a' }, { kind: 'text', label: 'Keyboard', selector: '#b' }];
const got = verdicts('1 choosing seats | WRONG: another page\n**2** red headphones | ok\n9 nothing | WRONG: no such number\nchatter', items);
assert.deepEqual([got.length, got[0].selector, got.answered], [1, '#a', 2]);
assert.equal(verdicts('1 seats | ok\n2 headphones | WRONG', items).length, 1, 'an ok does not swallow the next line');

const browser = await chromium.launch(), page = await browser.newPage();
await page.setContent(`<title>Shop</title><body><style>b{color:red}</style><div><div><h1><p>Lamps</p></h1><div role=dialog aria-labelledby=n><b id=n>Cookies</b></div></div></div><img src="x"><div style="cursor:pointer">Open</div><button></button>
  <x-y></x-y><script>document.querySelector('x-y').attachShadow({mode:'open'}).innerHTML='<p>In shadow</p>'</script><ul>${'<li><a href="/a?b=1"><img alt="Lamp">Lamp</a></li>'.repeat(6)}</ul><p hidden>secret</p><div style="visibility:hidden"><a href=/m>secret menu</a><b style="visibility:visible">Shown again</b></div>`);
const seen = await inPage(page, outline, { max: 100 }), text = seen.lines.join('\n');
assert.match(text, /^e1 h1 "Lamps"$/m);
assert.match(text, /img no alt/);
assert.match(text, /div \[mouse pointer cursor, itself no keyboard focus\] "Open"/);
assert.match(text, /button \[.*NO name\]/);
assert.match(text, /… 3 more built the same way/);
assert.match(text, /In shadow/);
assert.match(text, /Shown again/);
assert.match(text, /role="dialog" \[name "Cookies"\]/);
assert.doesNotMatch(text, /secret|color:red|b=1/);
assert.equal(await page.locator(seen.refs[0].selector).textContent(), 'Lamps');
assert.equal(whole('e1 | 1.1.1 | fail | no name\n99 | 1.1.1 | fail | x\nnone', seen.refs).length, 1);
// What opens, and what a frame holds; nothing risky is pressed.
await page.setContent(`<title>Shop</title><h1>Lamps</h1><button onclick="m.hidden=!m.hidden">Filters</button><div id=m hidden><p>Colour</p><span style="cursor:pointer">Red</span><img src="x" width=20 height=20></div>
  <button onclick="document.body.append('Bought')">Buy now</button><iframe title="Offer" width=300 height=90 srcdoc="<a href=/x><img src=x width=40 height=40></a>"></iframe>`);
const used = await readPage(page, await browser.newPage());
assert.match(used.text, /WHEN PRESSED .*Filters.* \(states told before: none; after: none\):\ne\d+ p "Colour"/);
assert.match(used.text, /IN FRAME .* title="Offer":\ne\d+ a href=\/x \[.*NO name\]/);
assert.doesNotMatch(used.text, /WHEN PRESSED .*Buy|Bought/);
assert.equal(used.sheets.length, 2);
const at = (re) => used.refs[re.exec(used.text)[1] - 1];
assert.match(at(/^ *e(\d+) span .*"Red"/m).selector, /span/);
assert.match(at(/^ *e(\d+) a href=\/x/m).frame, /iframe/);

// What a rule only suspects goes to the model, and its answer comes back at the same element.
await page.setContent(`<title>Lamps</title><h1>Lamps</h1><p>Buy <img id=offer alt="" width=300 height=100 src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><text y='40'>30 off today</text></svg>"></p><p><a id=go href="https://x.example/complaints">Home</a> for all.</p>`);
let asked = '';
const suspected = [{ rule: 'picture-text', wcag: '1.1.1', selector: '#offer' }, { rule: 'vague-link', wcag: '2.4.4', selector: '#go' }, { rule: 'other', wcag: '1.3.1', selector: 'h1' }];
const judged = await judge(page, await browser.newPage(), suspected, async (text, sheets) => { if (/outline/.test(text)) return { answer: `${/^\s*e(\d+) p "Buy"/m.exec(text)[1]} | 1.3.1 | fail | a price is missing\n1 | 2.4.6 | review | not sure` }; asked = text; assert.equal(sheets.length, 1); return { answer: '1 offer | WRONG: "30 off today" is only in the picture\n2 complaints | ok', tokens: { in: 1, out: 1 } }; });
assert.match(asked, /\n1 text "".*\n2 vague "Home" - goes to x\.example\/complaints/);
assert.deepEqual(judged.findings.map((f) => f.rule), ['meaning', 'whole-page'], 'what it is not sure of is left out');
assert.equal(judged.findings[0].selector, '#offer');
assert.deepEqual(judged.left.map((f) => f.rule), ['other'], 'a suspicion the model answered is settled');
const silent = await judge(page, await browser.newPage(), suspected, async () => ({ answer: '' }));
assert.deepEqual([silent.left.length, silent.skipped], [3, 2], 'what it did not answer stays, and is counted');
assert.deepEqual((await judge(page, await browser.newPage(), suspected, async (text) => ({ answer: /outline/.test(text) ? '' : '1 a lamp | unsure\n2 complaints | ok' }))).left.map((f) => f.rule), ['picture-text', 'other'], 'so does one it is unsure of');
const shared = [{ rule: 'picture-text', wcag: '1.1.1', selector: '#offer' }, { rule: 'alt-quality', wcag: '1.1.1', selector: '#offer' }];
assert.deepEqual((await judge(page, await browser.newPage(), shared, async (text) => ({ answer: /outline/.test(text) ? '' : '1 offer | ok\n2 offer | unsure' }))).left.map((f) => f.rule), ['alt-quality'], 'a settled rule on the same selector does not drop an unsure one');
assert.equal((await judge(page, await browser.newPage(), [], async (text) => { assert.match(text, /outline/); return { answer: 'none' }; })).findings.length, 0, 'without a doubt there is one request');
// A cookie window in a shadow root must not be photographed instead of the picture under it.
await page.setContent(`<h1>Lamps</h1><img id=lamp alt="A red lamp" width=100 height=100 src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='red'/></svg>"><div id=consent></div>`);
await page.evaluate(() => { document.getElementById('consent').attachShadow({ mode: 'open' }).innerHTML = '<div style="position:fixed;inset:0;background:#000;color:#fff">Cookies?</div>'; });
const [lamp] = (await collect(page, [{ rule: 'alt-quality', wcag: '1.1.1', selector: '#lamp' }])).items, photo = decodePng(Buffer.from(lamp.png, 'base64')), middle = (50 * photo.width + 50) * photo.size;
assert.deepEqual([...photo.data.slice(middle, middle + 3)], [255, 0, 0], 'the picture, not what lies over it');
await assert.rejects(judge(page, page, suspected, async () => { throw new Error('no answer'); }), /no answer/);
await browser.close();
console.log('ok');
