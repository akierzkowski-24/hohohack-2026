// node contrib/e2e-to-be-accessible/webpage.test.mjs: the pictures show the right place, and the report passes the audit it comes from.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { keepPictures, moment } from './rules/moments.mjs';
import { pastBanner, rules as looks } from './rules/looks.mjs';
import { rules as opened } from './rules/opened.mjs';
import { rules as visual } from './rules/visual.mjs';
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
  // The colours of the picture, and the one in the middle of the frame.
  const seen = ({ src, mark: [x, y, w, h] }) => page.evaluate(async ([src, x, y]) => {
    const img = new Image(); img.src = src; await img.decode();
    const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d', { willReadFrequently: true });
    c.drawImage(img, 0, 0);
    const { data } = c.getImageData(0, 0, img.width, img.height), counts = {};
    for (let i = 0; i < data.length; i += 4) { const k = [data[i], data[i + 1], data[i + 2]].map((v) => Math.round(v / 255)).join(''); counts[k] = (counts[k] ?? 0) + 1; }
    return { colours: Object.keys(counts).filter((k) => counts[k] > 8_000), marked: [...c.getImageData(x, y, 1, 1).data].slice(0, 3).map((v) => Math.round(v / 255)).join('') };
  }, [src, x + w / 2, y + h / 2]);
  for (const [f, colour] of [[plain, '001'], [far, '010'], [inner, '011'], [framed, '110']]) {
    const { colours, marked } = await seen(shots.get(f));
    assert.ok(colours.includes(colour) && !colours.includes('100') && marked === colour, `${f.selector} is in its picture, marked, with nothing on top: ${colours}`);
    assert.match(shots.get(f).note, /put away/);
  }
  assert.ok((await seen(shots.get(cookies))).colours.includes('100') && !shots.get(cookies).note, 'what lies on top is shown when it is the finding');
  for (const f of [closed, gone, whole]) assert.match(shots.get(f).why, /^No picture: /, f.selector);
  const under = finding('#plain', { wcag: '2.4.11' }), covered = (await pictures(page, [under])).get(under);
  assert.deepEqual([(await seen(covered)).marked, covered.note], ['100', 'Taken with keyboard focus on it.'], 'what covers a focused control stays in its picture');
  assert.equal(await page.evaluate(() => document.documentElement.outerHTML), before, 'the page is left as it was');

  // From the moment a rule sees the fault: what opened is in the picture, and the page is closed again by the time the report is made.
  const LINKS = '<p>Ferns like shade and damp soil, and water twice a week.</p>'.repeat(4);
  const MOMENTS = [
    ['the open window', opened.filter((r) => r.id === 'opened'), 'dialog-role', '00f', `<button id=o>Delivery</button>${LINKS}<div id=m hidden style="position:fixed;inset:0;background:rgba(0,0,0,.5)"></div><div id=w hidden style="position:fixed;top:100px;left:200px;width:400px;height:300px;background:#00f;color:#fff"><h2>Delivery days</h2><button id=x>Close</button></div>
      <script>const set=(v)=>{m.hidden=w.hidden=!v;(v?x:o).focus()};o.onclick=()=>set(true);x.onclick=()=>set(false);onkeydown=(e)=>{if(e.key==='Escape')set(false)}</script>`],
    ['what a button opens, though it is shut again when that is told', opened.filter((r) => r.id === 'opened'), 'toggle-state', '0f0', `<button id=o>Sizes</button><div id=p hidden style="width:300px;height:100px;background:#0f0">Clay pots, 20 cm</div>${LINKS}<script>o.onclick=()=>{p.hidden=!p.hidden}</script>`],
    ['a menu that Escape does not close', opened.filter((r) => r.id === 'hovered'), 'hover-dismiss', 'f0f', `<style>#t{position:relative;width:120px}#p{position:absolute;width:300px;height:100px;background:#f0f}</style><div id=t><a href="/ferns">Ferns</a><div id=p hidden><a href="/tall">Tall ferns</a></div></div>${LINKS}<script>t.onmouseenter=()=>{p.hidden=false};t.onmouseleave=()=>{p.hidden=true};t.addEventListener('focusin',t.onmouseenter);t.addEventListener('focusout',t.onmouseleave)</script>`],
    ['the colour with the mouse on it', visual.filter((r) => r.id === 'contrast-states'), 'contrast-states', 'ff0', `${LINKS}<style>#b{width:300px;height:80px;border:0;font:20px sans-serif;background:#fff;color:#000}#b:hover{background:#ff0;color:#ffc}</style><button id=b>Add to the list</button>`],
    ['the page at 320 px', looks.filter((r) => r.id === 'looks-narrow'), 'looks-narrow', '0ff', `${LINKS}<style>#c{display:none}@media(max-width:400px){#c{display:block;background:#0ff;height:200px}}</style><div id=c></div><div style="overflow:hidden"><p style="width:600px;white-space:nowrap">Delivery takes three working days, or five in the week before Christmas</p></div>`],
  ];
  for (const [what, [rule], id, colour, body] of MOMENTS) for (const wanted of [true, false]) {
    const one = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    await one.setContent(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1>${body}</main>`);
    if (wanted) keepPictures(one);
    const found = await rule.run(one, {}), hit = found.find((f) => f.rule === id);
    assert.ok(hit, `${what}: ${id} among ${found.map((f) => f.rule)}`);
    assert.equal(!!hit.shot, wanted, `${what}: a picture only when it is wanted`);
    if (wanted) {
      const share = await one.evaluate(async ([src, want]) => {
        const img = new Image(); img.src = src; await img.decode();
        const c = Object.assign(document.createElement('canvas'), { width: img.width, height: img.height }).getContext('2d');
        c.drawImage(img, 0, 0);
        const { data } = c.getImageData(0, 0, img.width, img.height);
        let n = 0;
        for (let i = 0; i < data.length; i += 4) if ([0, 1, 2].every((j) => Math.abs(data[i + j] - (want[j] === 'f' ? 255 : 0)) < 40)) n += 1;
        return n;
      }, [hit.shot.src, colour]);
      assert.ok(share > 8_000, `${what} is in the picture: ${share} pixels`);
    }
    await one.close();
  }
  // On wwf.org.uk a picture with a clip told the page that the mouse had left, and its menu shut. No small page shows that, so the request itself is checked.
  const held = await browser.newPage(), asked = [], open = held.context().newCDPSession.bind(held.context());
  held.context().newCDPSession = async (on) => { const cdp = await open(on), send = cdp.send.bind(cdp); cdp.send = (name, params) => { asked.push(params); return send(name, params); }; return cdp; };
  await held.setContent('<h1>Shop</h1>');
  keepPictures(held);
  const [whole1, near1] = [await moment(held, 'h1'), await moment(held, 'h1', { near: true })];
  assert.deepEqual([asked.map((params) => 'clip' in params), whole1.height > near1.height], [[false, true], true], 'the whole window is pictured without a clip');
  // A layer over the page goes with the cookie window; a decoration behind the words stays.
  const layer = await browser.newPage();
  await layer.setContent('<div id=art style="position:absolute;inset:0;background:#eef;z-index:-1"></div><div id=sheet style="position:fixed;inset:0;background:rgba(0,0,0,.5)"></div><main><h1>Shop</h1></main>');
  await pastBanner(layer);
  assert.deepEqual(await layer.evaluate(() => [art, sheet].map((el) => getComputedStyle(el).display)), ['block', 'none']);

  const evil = finding('#x', { element: '<b> "<script>alert(1)</script>"', detail: 'breaks "out" <img src=x onerror=alert(1)>.' });
  const kindsOf = (list) => list.map((f) => [f]);
  const results = [
    { url: 'https://shop.example/?a=1&b=2', title: 'Shop </title><script>alert(1)</script>', viewport: { width: 1280, height: 800 }, unfinished: ['controls'], findings: [plain, evil], review: [closed], strict: [far], health: [{ rule: 'seo-meta', category: 'seo', severity: 'error', selector: 'meta[name="robots"]', detail: 'meta robots contains noindex' }] },
    { url: 'javascript:alert(1)', error: 'the page is a bot check' }, { url: 'https://good.example', title: 'Good', unfinished: [], findings: [] },
  ];
  const html = webpage({ results, kindsOf, criteria: { '4.1.2': 'Name, role, value' }, shots });
  assert.doesNotMatch(html, /<script>alert\(1\)|<img src=x|href="javascript/, 'words of the page stay words');
  for (const part of [/2 kinds of problem, in 2 places so far/, /ran out of time: controls/, /<strong>Not checked\.<\/strong> the page is a bot check/, /No problems found/, /Has no name\.</, /alert\(1\)&gt;\.</, /Website health/, /seo\/seo-meta/, /data-filter-wcag="1"/, /class="copy"/, /<table class="overview">/, /<caption>Pages in this report<\/caption>/]) assert.match(html, part);
  const file = join(folder, 'report.html');
  writeFileSync(file, html);
  const audit = spawnSync(process.execPath, [fileURLToPath(new URL('audit.mjs', import.meta.url)), pathToFileURL(file).href], { encoding: 'utf8', env: { ...process.env, HTML: join(folder, 'own.html') } });
  assert.equal(audit.status, 0, `the report passes the audit: ${audit.stdout}${audit.stderr}`);
  assert.match(readFileSync(join(folder, 'own.html'), 'utf8'), /<h2 id="page-1">Accessibility report/, 'the audit writes the page');
} finally { await browser.close(); rmSync(folder, { recursive: true }); }
console.log('ok: pictures and page');
