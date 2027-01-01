// Bad and good twins for strict.mjs: node contrib/e2e-to-be-accessible/rules/strict.test.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { rules } from './strict.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const BIG = 'width:120px;height:48px;margin:20px;border:1px solid #333;background:#fff';
const TEXT = 'The delivery leaves our warehouse on Monday morning and reaches most towns within two working days, unless the roads are closed by snow. '.repeat(5);
const RING = (css) => `<style>button{${BIG};outline:none}button:focus{${css}}</style><button id=x>Save</button><button>Next</button>`;
const BAR = (height, more = 'background:#fff') => `<style>button{${BIG};margin:0;display:block}</style><button id=x>Save</button><div style="position:fixed;top:0;left:0;width:100%;height:${height}px;${more}"></div>`;
const SPIN = (more) => `<style>@keyframes a{to{transform:translateX(200px)}}#x{width:200px;height:60px;background:#ccc;animation:a 3s infinite alternate}${more}</style><div id=x>Winter sale</div>`;

// [rule, name, html, rules that must report #x (none: nothing at all)]
const cases = [
  ['target-44', 'a 30 px button', '<button id=x style="width:30px;height:30px">+</button>', ['target-44']],
  ['target-44', 'a 48 px button', `<button style="${BIG}">Save</button>`, []],
  ['target-44', 'a link in a sentence', '<p>Read the <a href="#a">terms of the offer</a> before you buy.</p>', []],
  ['target-44', 'a link on its own', '<p><a id=x href="#a">Terms</a></p>', ['target-44']],
  ['target-44', 'a small link beside a large one to the same place', '<a href="#a" style="display:block;width:200px;height:100px">Lamp</a><a href="#a">More about the lamp</a>', []],
  ['target-44', 'a tick box with a large label', '<label style="display:block;width:200px;height:48px"><input type=checkbox> I agree</label>', []],
  ['easy-reading', 'lines too long', `<p id=x style="width:1100px;font:16px/1.6 Arial">${TEXT}</p>`, ['easy-reading']],
  ['easy-reading', 'lines too close', `<p id=x style="width:480px;font:16px/1.2 Arial">${TEXT}</p>`, ['easy-reading']],
  ['easy-reading', 'justified', `<p id=x style="width:480px;font:16px/1.6 Arial;text-align:justify">${TEXT}</p>`, ['easy-reading']],
  ['easy-reading', 'narrow and airy', `<p style="width:480px;font:16px/1.6 Arial">${TEXT}</p>`, []],
  ['focus-walk', 'a 3 px dark ring', RING('outline:3px solid #000'), []],
  ['focus-walk', 'a pale ring', RING('outline:3px solid #ddd'), ['focus-strong']],
  ['focus-walk', 'a thin line below', RING('box-shadow:0 2px 0 #000'), ['focus-strong']],
  ['focus-walk', "the browser's own ring", `<style>button{${BIG}}</style><button>Save</button><button>Next</button>`, []],
  ['focus-walk', 'no mark at all is left to 2.4.7', RING(''), []],
  ['focus-walk', 'half under a bar', BAR(24), ['focus-clear']],
  ['focus-walk', 'under a bar nobody sees', BAR(24, 'background:none'), []],
  ['focus-walk', 'wholly under a bar is left to 2.4.11', BAR(80), []],
  ['small-text', 'tiny running text', `<p id=x style="font-size:11px">${TEXT}</p>`, ['small-text']],
  ['small-text', 'thin running text', `<p id=x style="font-weight:300">${TEXT}</p>`, ['small-text']],
  ['small-text', 'usual running text, and a short small note', `<p>${TEXT}</p><p style="font-size:11px">Prices with VAT</p>`, []],
  ['bars-when-zoomed', 'a tall bar', `<div id=x style="position:fixed;top:0;left:0;width:100%;height:110px;background:#fff">Shop</div>${`<p>${TEXT}</p>`.repeat(5)}`, ['bars-when-zoomed']],
  ['bars-when-zoomed', 'a low bar', `<div style="position:fixed;top:0;left:0;width:100%;height:48px;background:#fff">Shop</div>${`<p>${TEXT}</p>`.repeat(5)}`, []],
  ['bars-when-zoomed', 'a tall bar that scrolls away on small windows', `<style>#b{position:fixed;top:0;width:100%;height:110px;background:#fff}@media (max-height:400px){#b{position:static}}</style><div id=b>Shop</div>${`<p>${TEXT}</p>`.repeat(5)}`, []],
  ['endless-page', 'more and more', `<div id=l style="height:2000px"></div></main><footer id=x><a href="/a">Contact</a></footer><script>onscroll=()=>{if(scrollY+innerHeight>document.documentElement.scrollHeight-300)setTimeout(()=>l.style.height=l.offsetHeight+900+'px',100)}</script><main>`, ['endless-page']],
  ['endless-page', 'loads more twice, then ends', `<div id=l style="height:2000px"></div></main><footer><a href="/a">Contact</a></footer><script>let n=0;onscroll=()=>{if(n<2&&scrollY+innerHeight>document.documentElement.scrollHeight-300){n++;setTimeout(()=>l.style.height=l.offsetHeight+900+'px',100)}}</script><main>`, []],
  ['less-motion', 'moves on', SPIN(''), ['less-motion']],
  ['less-motion', 'stops when asked', SPIN('@media (prefers-reduced-motion:reduce){#x{animation:none}}'), []],
  ['less-motion', 'only fades', SPIN('@keyframes a{to{opacity:.2}}'), []],
  ['forced-colors', 'box-shadow-only focus ring', `<style>#x{${BIG};outline:none}#x:focus{box-shadow:0 0 0 3px #005fcc}</style><button id=x>Save</button>`, ['forced-colors']],
  ['forced-colors', 'transparent outline fallback', `<style>#x{${BIG};outline:2px solid transparent}#x:focus{box-shadow:0 0 0 3px #005fcc}</style><button id=x>Save</button>`, []],
  ['forced-colors', 'svg icon matches forced canvas', `<button id=x aria-label="Search" style="${BIG}"><svg width=20 height=20><circle cx=10 cy=10 r=8 fill="#fff"/></svg></button>`, ['forced-colors']],
  ['forced-colors', 'svg icon uses currentColor', `<button id=x aria-label="Search" style="${BIG}"><svg width=20 height=20><circle cx=10 cy=10 r=8 fill="currentColor"/></svg></button>`, []],
  ['skip-link-works', 'skip link points to missing target', `<a id=x href="#missing">Skip to main content</a><button>Nav</button><p>Hello</p>`, ['skip-link-works']],
  ['skip-link-works', 'skip link prevented by js', `<a id=x href="#content" onclick="event.preventDefault()">Skip to main content</a><button>Nav</button><div id=content><a href="/a">Start</a></div>`, ['skip-link-works']],
  ['skip-link-works', 'skip link with tabindex=-1 target', `<a href="#content">Skip to main content</a><button>Nav</button><div id=content tabindex=-1><a href="/a">Start</a></div>`, []],
  ['skip-link-works', 'skip link sequential focus target', `<a href="#content">Skip to main content</a><button>Nav</button><section id=content><a href="/a">Start</a></section>`, []],
  ['root-font-size', 'running text locked in px', `<style>p{font-size:16px}</style><p>${TEXT}</p>`, ['root-font-size']],
  ['root-font-size', 'running text scales in rem', `<style>p{font-size:1rem}</style><p>${TEXT}</p>`, []],
  ['prefers-contrast', 'borderless ghost button', `<style>#x{width:120px;height:48px;border:none;background:transparent;color:#111}</style><button id=x>Filter</button>`, ['prefers-contrast']],
  ['prefers-contrast', 'ghost button adds border for high contrast', `<style>#x{width:120px;height:48px;border:none;background:transparent;color:#111}@media (prefers-contrast: more){#x{border:2px solid #000}}</style><button id=x>Filter</button>`, []],
  ['prefers-contrast', 'button with normal border', `<button id=x style="${BIG}">Save</button>`, []],
];

const server = createServer((req, res) => { res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang=en><title>Shop</title><main>${cases[Number(req.url.slice(1))]?.[2] ?? ''}</main>`); }).listen(0, '127.0.0.1');
await new Promise((done) => { server.on('listening', done); });
const browser = await chromium.launch(), queue = [...cases.entries()];
let failed = 0;
await Promise.all(Array.from({ length: 4 }, async () => {
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [i, [id, name, , expected]] = next;
    const page = await browser.newPage();
    try {
      await page.goto(`http://127.0.0.1:${server.address().port}/${i}`);
      const found = await rules.find((r) => r.id === id).run(page, { signal: new AbortController().signal });
      assert.deepEqual(found.map((f) => f.rule), expected, JSON.stringify(found, null, 1));
      for (const f of found) if (f.rule !== 'root-font-size') assert.equal(await page.locator(f.selector).getAttribute('id'), 'x', f.selector);
    } catch (err) { failed += 1; console.log(`FAILED ${id}: ${name}\n${err.message.slice(0, 700)}`); } finally { await page.close(); }
  }
}));
{ // twenty of the same small button are one finding
  const page = await browser.newPage();
  await page.setContent(`<main>${'<button class=plus style="width:30px;height:30px">+</button>'.repeat(20)}</main>`);
  const found = await rules[0].run(page);
  assert.equal(found.length, 1);
  assert.match(found[0].detail, /and 19 more like it/);
}
await browser.close();
server.close();
console.log(`${cases.length - failed}/${cases.length} pages as expected`);
process.exitCode = failed ? 1 : 0;
