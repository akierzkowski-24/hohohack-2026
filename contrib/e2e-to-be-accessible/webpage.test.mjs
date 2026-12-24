// node contrib/e2e-to-be-accessible/webpage.test.mjs: the pictures show the right place, and the report passes the audit it comes from.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { pictures, webpage } from './webpage.mjs';

const { chromium } = createRequire(new URL('../../package.json', import.meta.url))('playwright-core');
const box = (id, colour) => `<button id=${id} style="display:block;width:200px;height:60px;border:0;background:${colour}"></button>`;
const PAGE = `<!doctype html><html lang=en><title>Shop</title><body style="margin:0;background:#fff"><h1>Shop</h1>
${box('plain', '#00f')}<div style="height:2000px"></div>${box('far', '#0f0')}<button id=closed hidden>Menu</button>
<x-cart><template shadowrootmode=open>${box('inner', '#0ff')}</template></x-cart><iframe id=frame width=400 height=200 srcdoc='${box('framed', '#ff0')}'></iframe>
<div id=cookies style="position:fixed;inset:0;background:#f00"><b style="visibility:visible">Cookies</b></div>`;
const finding = (selector, more) => ({ rule: 'name', wcag: '4.1.2', element: `<button> "${selector}"`, detail: 'has no name', selector, ...more });

const folder = mkdtempSync(join(tmpdir(), 'webpage-')), browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
  await page.setContent(PAGE);
  const before = await page.evaluate(() => document.documentElement.outerHTML);
  const [plain, far, inner, framed, closed, gone, whole, cookies] = [finding('#plain'), finding('#far'), finding('x-cart >> #inner'), finding('#framed', { frame: '#frame', frameUrl: 'about:srcdoc' }), finding('#closed'), finding('#gone'), finding('html'), finding('#cookies')];
  const shots = await pictures(page, [plain, far, inner, framed, closed, gone, whole, cookies]);
  // The colour in the middle of the frame, and that the frame is there.
  const seen = (src) => page.evaluate(async (src) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const { data } = c.getImageData(0, 0, img.width, img.height), counts = {};
    for (let i = 0; i < data.length; i += 4) { const k = [data[i], data[i + 1], data[i + 2]].map((v) => Math.round(v / 255)).join(''); counts[k] = (counts[k] ?? 0) + 1; }
    return { colours: Object.keys(counts).filter((k) => counts[k] > 8_000), marked: (counts['100'] ?? 0) > 500 };
  }, src);
  for (const [f, colour] of [[plain, '001'], [far, '010'], [inner, '011'], [framed, '110']]) {
    const { colours, marked } = await seen(shots.get(f).src);
    assert.ok(colours.includes(colour) && !colours.includes('100') && marked, `${f.selector} is in its picture, marked, with nothing on top: ${colours}`);
    assert.match(shots.get(f).note, /put away/);
  }
  assert.ok((await seen(shots.get(cookies).src)).colours.includes('100') && !shots.get(cookies).note, 'what lies on top is shown when it is the finding');
  for (const f of [closed, gone, whole]) assert.match(shots.get(f).why, /^No picture: /, f.selector);
  assert.equal(await page.evaluate(() => document.documentElement.outerHTML), before, 'the page is left as it was');

  const evil = finding('#x', { element: '<b> "<script>alert(1)</script>"', detail: 'breaks "out" <img src=x onerror=alert(1)>.' });
  const kindsOf = (list) => list.map((f) => [f]);
  const results = [
    { url: 'https://shop.example/?a=1&b=2', title: 'Shop </title><script>alert(1)</script>', viewport: { width: 1280, height: 800 }, unfinished: ['controls'], findings: [plain, evil], review: [closed], strict: [far] },
    { url: 'javascript:alert(1)', error: 'the page is a bot check' }, { url: 'https://good.example', title: 'Good', unfinished: [], findings: [] },
  ];
  const html = webpage({ results, kindsOf, criteria: { '4.1.2': 'Name, role, value' }, shots });
  assert.doesNotMatch(html, /<script|<img src=x|href="javascript/, 'words of the page stay words');
  for (const part of [/2 kinds of problem, in 2 places so far/, /ran out of time: controls/, /<strong>Not checked\.<\/strong> the page is a bot check/, /No problems found/, /Has no name\.</, /alert\(1\)&gt;\.</]) assert.match(html, part);
  const file = join(folder, 'report.html');
  writeFileSync(file, html);
  const audit = spawnSync(process.execPath, [fileURLToPath(new URL('audit.mjs', import.meta.url)), pathToFileURL(file).href], { encoding: 'utf8', env: { ...process.env, HTML: join(folder, 'own.html') } });
  assert.equal(audit.status, 0, `the report passes the audit: ${audit.stdout}${audit.stderr}`);
  assert.match(readFileSync(join(folder, 'own.html'), 'utf8'), /<h2 id="page-1">Accessibility report/, 'the audit writes the page');
} finally { await browser.close(); rmSync(folder, { recursive: true }); }
console.log('ok: pictures and page');
