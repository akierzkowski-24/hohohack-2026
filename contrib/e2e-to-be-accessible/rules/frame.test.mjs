// node contrib/e2e-to-be-accessible/rules/frame.test.mjs
// Rules on a barrier and on its fixed twin inside an iframe: of the same and of another origin, and one frame inside another.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { framePage } from './frame.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const rules = (await Promise.all(['behaviour', 'visual', 'content'].map((name) => import(`./${name}.mjs`)))).flatMap((m) => m.rules);
const photo = (color) => `<div style="padding:30px;font:16px Arial;color:#fff;background:linear-gradient(${color},${color})"><p id=x>Winter sale starts today</p></div>`;
const tip = (script) => `<style>.tip{position:absolute;top:100%;left:0;width:220px;background:#222;color:#fff;padding:8px;visibility:hidden}#w:hover .tip{visibility:visible}</style><span id=w style="position:relative;display:inline-block"><button>Hardiness</button><span class=tip id=tip>Survives frost to minus ten</span></span><p>Plant it in spring, in a sunny place.</p>${script}`;
const key = (tag) => `<p id=more hidden>Closed on 25 and 26 December.</p><${tag} style="padding:20px;width:200px" onclick="this.previousElementSibling.hidden=false">Show holidays</${tag.split(' ')[0]}>`;
const cases = [ // module, rule reported, barrier, twin
  ['contrast-painted', 'contrast-painted', photo('#ddd'), photo('#222')],
  ['moving-around', 'hover-content', tip(''), tip("<script>onkeydown = (e) => { if (e.key === 'Escape') w.style.display = 'none'; }</script>")],
  ['controls', 'keyboard-activation', key('div role=button tabindex=0'), key('button')],
];
const doc = (body) => `<!doctype html><html lang=en><title>t</title><body style="margin:20px">${body}`;
const outer = (src, extra = '') => doc(`<h1>Outer</h1><a href="#o">Outer</a><div style="height:900px"></div><iframe title=x width=700 height=420 style="border:3px solid;padding:7px;margin-left:90px" src="${src}"></iframe><div style="height:900px"></div>${extra}`);
const BANNER = '<button style="position:fixed;inset:0;opacity:.01" onclick="document.title=\'pressed\'">Accept</button>';

const browser = await chromium.launch();
try {
  const open = async (body, inner, at, use) => {
    const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
    const pages = { 'http://outer.test/': body, 'http://outer.test/in': doc(inner), 'http://other.test/in': doc(inner), 'http://other.test/mid': outer('http://other.test/in') };
    await context.route('**/*', (route) => route.fulfill({ contentType: 'text/html', body: pages[route.request().url()] ?? '' }));
    const page = await context.newPage();
    await page.goto('http://outer.test/');
    return { context, page, framed: await framePage(page, at, { use }) };
  };
  let checked = 0;
  for (const [where, src, at] of [['same origin', '/in', 'iframe'], ['other origin', 'http://other.test/in', 'iframe'], ['nested', 'http://other.test/mid', 'iframe >>> iframe']]) {
    await Promise.all(cases.flatMap(([id, reported, bad, good]) => [bad, good].map(async (html, twin) => {
      const rule = rules.find((r) => r.id === id);
      const { context, page, framed } = await open(outer(src), html, at, rule.mutates);
      assert.ok(await framed.clear(), 'nothing lies on the frame');
      const found = (await rule.run(framed, { signal: AbortSignal.timeout(50_000) })).filter((f) => f.certainty === 'fail');
      assert.deepEqual(found.map((f) => f.rule ?? id), twin ? [] : [reported], `${where}, ${reported}, ${twin ? 'harmless' : 'a barrier'}: ${JSON.stringify(found)}`);
      for (const f of found) assert.equal(await at.split(' >>> ').reduce((scope, part) => scope.frameLocator(part), page).locator(f.selector).count(), 1, `${f.selector} finds one element`);
      checked += 1;
      await context.close();
    })));
  }
  // What the page lays over the frame is not pressed, and a frame under it is not judged by its pixels.
  const { context, page, framed } = await open(outer('/in', BANNER), key('button'), 'iframe', true);
  assert.equal(await framed.clear(), false, 'a covered frame is not clear');
  await framed.mouse.click(60, 60);
  assert.equal(await page.title(), 't', 'the banner over the frame was not pressed');
  await context.close();
  console.log(`ok: ${checked + 1} pages`);
} finally { await browser.close(); }
