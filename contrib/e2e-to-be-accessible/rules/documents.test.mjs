// node contrib/e2e-to-be-accessible/rules/documents.test.mjs   Both rules on bad pages and on good pages that look the same.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { deflateSync } from 'node:zlib';
import { rules, strictRules, inspect } from './documents.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');

// ---------------------------------------------------------------- PDFs made here

const stream = (dict, data, flate = true) => { const body = flate ? deflateSync(Buffer.from(data, 'latin1')).toString('latin1') : data; return `<<${dict}${flate ? '/Filter/FlateDecode' : ''}/Length ${body.length}>>stream\n${body}\nendstream`; };
const file = (text) => Buffer.from(text, 'latin1');
const START = '%PDF-1.7\n';

/** `objects`: { number: body }. A classic table; `after` appends an incremental update with its own. */
function table(objects, trailer = '/Root 1 0 R', before = START, extra = '') {
  let out = before;
  const at = {};
  for (const [n, body] of Object.entries(objects)) { at[n] = out.length; out += `${n} 0 obj\n${body}\nendobj\n`; }
  const xref = out.length;
  out += 'xref\n' + (before === START ? '0 1\n0000000000 65535 f \n' : '') + Object.keys(objects).map((n) => `${n} 1\n${String(at[n]).padStart(10, '0')} 00000 n \n`).join('');
  return `${out}trailer\n<<${trailer}${extra}>>\nstartxref\n${xref}\n%%EOF\n`;
}
const update = (old, objects, trailer = '/Root 1 0 R') => table(objects, trailer, old, `/Prev ${/startxref\s+(\d+)\s+%%EOF\s*$/.exec(old)[1]}`);

/** The catalog and the rest of `packed` inside an object stream, indexed by a compressed cross-reference stream with a predictor. */
function compact(packed, loose) {
  let head = '', bodies = '';
  for (const [n, body] of Object.entries(packed)) { head += `${n} ${bodies.length} `; bodies += `${body}\n`; }
  const objects = { ...loose, 20: stream(`/Type/ObjStm/N ${Object.keys(packed).length}/First ${head.length}`, head + bodies) };
  let out = START;
  const at = {};
  for (const [n, body] of Object.entries(objects)) { at[n] = out.length; out += `${n} 0 obj\n${body}\nendobj\n`; }
  const rows = [];
  for (let n = 0; n <= 21; n++) {
    const index = Object.keys(packed).indexOf(String(n));
    const [type, two, three] = n === 21 ? [1, out.length, 0] : at[n] ? [1, at[n], 0] : index >= 0 ? [2, 20, index] : [0, 0, 0];
    rows.push([type, two >>> 24, (two >>> 16) & 255, (two >>> 8) & 255, two & 255, three]);
  }
  const predicted = rows.flatMap((row, i) => [2, ...row.map((v, j) => (v - (rows[i - 1]?.[j] ?? 0)) & 255)]);
  const xref = out.length;
  out += `21 0 obj\n${stream('/Type/XRef/Size 22/Root 1 0 R/W[1 4 1]/DecodeParms<</Predictor 12/Columns 6>>', Buffer.from(predicted).toString('latin1'))}\nendobj\n`;
  return `${out}startxref\n${xref}\n%%EOF\n`;
}

const TREE = '<</Type/StructTreeRoot/K[]>>';
const catalog = (more = '') => `<</Type/Catalog/Pages 2 0 R${more}>>`;
const NAMED = '/StructTreeRoot 6 0 R/MarkInfo<</Marked true>>/Lang(en-GB)';
const pages = (content, resources = '/Font<</F1 5 0 R>>') => ({ 2: '<</Type/Pages/Kids[3 0 R]/Count 1>>', 3: `<</Type/Page/Parent 2 0 R/Resources<<${resources}>>/Contents 4 0 R>>`, 4: stream('', content), 5: '<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>' });
const WORDS = 'BT /F1 12 Tf 72 720 Td (Opening hours \\(winter\\) of the fern house) Tj ET';
const IMAGE = stream('/Type/XObject/Subtype/Image/Width 1/Height 1/ColorSpace/DeviceGray/BitsPerComponent 8', '\x80');
const scan = (content = 'q 612 0 0 792 0 0 cm /Im0 Do Q', resources = '/XObject<</Im0 7 0 R>>') => ({ ...pages(content, resources), 7: IMAGE });
const info = '/Root 1 0 R/Info 9 0 R';
const TITLE = { 9: '<</Title(Winter hours)>>' };

export const PDFS = {
  // untagged
  plain: [table({ 1: catalog(), ...pages(WORDS) }), 'untagged'],
  packed: [compact({ 1: catalog('/Lang(en)'), 2: pages(WORDS)[2], 3: pages(WORDS)[3], 5: pages(WORDS)[5] }, { 4: pages(WORDS)[4] }), 'untagged'],
  dropped: [update(table({ 1: catalog(NAMED), 6: TREE, ...pages(WORDS) }), { 1: catalog() }), 'untagged'],
  outlines: [table({ 1: catalog(), ...pages('1 1 m 2 2 l f '.repeat(80), '') }), 'untagged'],
  // scans
  scan: [table({ 1: catalog(), ...scan() }), 'scan'],
  wrapped: [table({ 1: catalog(), ...scan('/Fm Do', '/XObject<</Fm 8 0 R>>'), 8: stream('/Type/XObject/Subtype/Form/BBox[0 0 612 792]/Resources<</XObject<</Im0 7 0 R>>>>', '/Im0 Do') }), 'scan'],
  inline: [table({ 1: catalog(), ...pages('q 612 0 0 792 0 0 cm BI /W 2 /H 2 /CS /G /BPC 8 ID \x10\x20EI\x30 EI Q', '') }), 'scan'],
  // good, or not proven
  tagged: [table({ 1: catalog(NAMED), 6: TREE, ...pages(WORDS), ...TITLE }, info), undefined],
  taggedPacked: [compact({ 1: catalog(NAMED), 6: TREE, 9: '<</Title(Winter hours)>>', 2: pages(WORDS)[2], 3: pages(WORDS)[3], 5: pages(WORDS)[5] }, { 4: pages(WORDS)[4] }), 'unnamed'], // no /Info in its trailer
  added: [update(table({ 1: catalog(), ...pages(WORDS), ...TITLE }, info), { 1: catalog(NAMED), 6: TREE }, info), undefined],
  ocr: [table({ 1: catalog(NAMED), 6: TREE, ...TITLE, ...scan('q 612 0 0 792 0 0 cm /Im0 Do Q BT 3 Tr /F1 9 Tf (hidden words) Tj ET', '/Font<</F1 5 0 R>>/XObject<</Im0 7 0 R>>') }, info), undefined],
  encrypted: [table({ 1: catalog(), ...pages(WORDS) }, '/Root 1 0 R/Encrypt<</Filter/Standard/V 1>>'), undefined],
  cut: [table({ 1: catalog(), ...pages(WORDS) }).slice(0, 200), undefined],
  cutUpdate: [`${table({ 1: catalog(), ...pages(WORDS) })}1 0 obj\n${catalog(NAMED)}\nendobj\n`, undefined],
  shifted: [table({ 1: catalog(), ...pages(WORDS) }).replace('%PDF-1.7\n', '%PDF-1.7\n%extra\n'), undefined],
  // review
  unnamed: [table({ 1: catalog('/StructTreeRoot 6 0 R'), 6: TREE, ...pages(WORDS) }), 'unnamed'],
  described: [table({ 1: catalog(NAMED), 6: '<</Type/StructTreeRoot/K 8 0 R>>', 8: '<</Type/StructElem/S/Figure/Alt(Poster: ferns half price until May)>>', ...TITLE, ...scan() }, info), 'scan?'],
};

for (const [name, [pdf, fault]] of Object.entries(PDFS)) assert.equal(inspect(file(pdf))?.fault, fault, `PDF ${name}`);
if (process.argv[2] === 'parse') { console.log('ok: parsing'); process.exit(); }

// ---------------------------------------------------------------- pages

const FILL = 'We bring your ferns to your door in two days and take them back when they do not suit you. ';
const html = (body, style = '') => `<!doctype html><html lang=en><head><meta charset=utf-8><title>Fern Shop</title><style>body{font:16px sans-serif;margin:0}main{padding:20px}.card{width:600px;height:300px;margin:40px;background:#cde}.tall{height:700px}${style}</style></head><body><main><h1>Fern Shop</h1>${body}</main></body></html>`;
const filler = `<p class=tall>${FILL}</p>`;
const long = (middle) => `${filler}${middle}${filler}${filler}${filler}`;
const card = (more = '', text = 'Ferns') => `<div class="card ${more}">${text}</div>`;
const onScroll = (js) => `<script>addEventListener('scroll',()=>{${js}},{passive:true})</script>`;
const observe = (js) => `<script>new IntersectionObserver((all,o)=>all.forEach(e=>{if(e.isIntersecting){${js};o.unobserve(e.target)}}),{threshold:0.2}).observe(document.querySelector('.in'))</script>`;
const link = (href, text = 'Opening hours (PDF)', more = '') => `<p><a href="${href}" ${more}>${text}</a></p>`;

const CASES = {
  'pdf-tags': {
    bad: [
      [html(link('/plain.pdf')), 'fail'],
      [html(`<nav>${link('/tagged.pdf')}</nav>${link('/packed.pdf')}`), 'fail'],
      [html(link('/download?f=dropped', 'Price list, PDF, 1 MB')), 'fail'],
      [html(link('/scan.pdf') + link('/wrapped.pdf') + link('/inline.pdf')), 'fail', /and 2 more of the 3/],
      [html(link('/unnamed.pdf')), 'review'],
      [html(link('/described.pdf')), 'review'],
      [html(`<details><summary>Forms</summary>${link('/plain.pdf')}</details>`), 'fail'],
    ],
    good: [
      html(link('/tagged.pdf') + link('/added.pdf') + link('/ocr.pdf')),
      html(link('/encrypted.pdf') + link('/cut.pdf') + link('/cutUpdate.pdf')),
      html(link('/shifted.pdf') + link('/missing.pdf') + link('/page.pdf')),
      html(link('https://elsewhere.example/plain.pdf') + link('/huge.pdf') + link('/away.pdf') ),
    ],
  },
  'scroll-motion': {
    bad: [
      [html(long(card('p')) + onScroll("document.querySelector('.p').style.transform=`translateY(${scrollY*0.3}px)`")), 'review', /different speed/],
      [html(long(card('p')) + onScroll("document.querySelector('.p').style.top=`${-scrollY*0.25}px`"), '.p{position:relative}'), 'review', /different speed/],
      [html(long(card('z')) + onScroll("document.querySelector('.z').style.transform=`scale(${1+scrollY/3000})`")), 'review', /different speed/],
      [html(long(card('s')), '@keyframes turn{to{rotate:180deg}}.s{width:300px;animation:turn linear;animation-timeline:scroll()}'), 'review', /different speed/],
      [html(long(card('w')), '.w{background:url(data:image/gif;base64,R0lGODlhAQABAIAAAP///wAAACwAAAAAAQABAAACAkQBADs=) fixed}'), 'review', /stays still/],
      [html(long(card()) + `<div class="layer card" style="position:fixed;top:400px;left:600px;z-index:-1">Hills</div>` + onScroll("document.querySelector('.layer').style.transform=`translateY(${-scrollY*0.4}px)`")), 'review', /different speed/],
      [html(long(card('in')) + observe("e.target.style.transform='none'"), '.in{transform:translateX(-400px);transition:transform .4s}'), 'review', /into view/],
      [html(long(card('in')) + observe("e.target.animate([{scale:0.5},{scale:1}],{duration:300,fill:'forwards'})"), '.in{scale:0.5}'), 'review', /into view/],
    ],
    good: [
      html(`<header style="position:sticky;top:0;background:#fff;height:90px">${FILL}</header><div style="display:flex"><aside class=card style="position:sticky;top:100px;height:300px">Menu</aside><div>${filler.repeat(4)}</div></div>`),
      html(long(`<div class=late></div>${card()}${card()}`) + `<script>addEventListener('scroll',()=>{setTimeout(()=>{document.querySelector('.late').innerHTML='<img width=600 height=400 alt="">'},100)},{once:true})</script>`),
      html(long(`<div style="width:600px;overflow:hidden"><div class=track style="display:flex;width:1800px;transition:transform .3s">${card()}${card()}${card()}</div></div>`) + "<script>let i=0;setInterval(()=>{document.querySelector('.track').style.transform=`translateX(${-640*(++i%3)}px)`},900)</script>"),
      html(long(card('spin')), '@keyframes turn{to{rotate:360deg}}.spin{width:300px;animation:turn 7s linear infinite}'),
      html(long(card('in')) + observe("e.target.style.opacity=1"), '.in{opacity:0;transition:opacity .4s}'),
      html(long(card('in')) + observe("e.target.style.transform='none'"), '@media (prefers-reduced-motion:no-preference){.in{transform:translateX(-400px);transition:transform .4s}}'),
      html(`<div style="height:4000px"></div><div class=wrap style="position:fixed;top:0;left:0">${card()}${card()}</div>` + onScroll("document.querySelector('.wrap').style.transform=`translateY(${-scrollY}px)`")),
      html(long(card()) + `<div class="bar card" style="position:fixed;bottom:0;transform:translateY(400px)">Join us</div>` + onScroll("document.querySelector('.bar').style.transform=scrollY>500?'none':'translateY(400px)'")),
      html(long(card('in')) + observe("setTimeout(()=>e.target.style.transform='none',80)"), '.in{transform:translateY(120px);transition:transform .00001s}'),
      html(long(card('j')) + onScroll("const c=document.querySelector('.j');const on=scrollY>760;c.style.position=on?'fixed':'';c.style.top=on?'0':''")),
      html(`<header style="position:fixed;top:0;height:120px">Fern</header>${long(card())}` + onScroll("document.querySelector('header').style.height=scrollY>50?'60px':'120px';document.querySelector('main').style.paddingTop=scrollY>50?'60px':'120px'")),
    ],
  },
};

const served = new Map();
let sent = 0;
const server = createServer((req, res) => {
  if (req.method !== 'GET') sent++;
  const path = req.url.split('?')[0], name = /^\/(\w+)\.pdf$/.exec(path)?.[1] ?? /f=(\w+)/.exec(req.url)?.[1];
  if (name === 'away') return res.writeHead(302, { location: `http://localhost:${server.address().port}/plain.pdf` }).end();
  if (name === 'huge') return res.end(Buffer.concat([file(PDFS.plain[0]), Buffer.alloc(11e6)]));
  if (PDFS[name]) return res.writeHead(200, { 'content-type': 'application/pdf' }).end(file(PDFS[name][0]));
  if (served.has(path)) return res.writeHead(200, { 'content-type': 'text/html' }).end(served.get(path));
  res.writeHead(name === 'page' ? 200 : 404, { 'content-type': 'text/html' }).end('<p>Please sign in');
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const browser = await chromium.launch();
const problems = [];
let checked = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  const jobs = Object.entries(CASES).filter(([id]) => !process.argv[2] || id === process.argv[2]).flatMap(([id, { bad, good }]) => [...bad, ...good.map((h) => [h, ''])].map(([body, certainty, detail], i) => async () => {
    const path = `/${id}/${i}`, rule = [...rules, ...strictRules].find((r) => r.id === id), tab = await context.newPage();
    served.set(path, body);
    await tab.goto(`http://127.0.0.1:${server.address().port}${path}`);
    const found = await rule.run(tab, { signal: new AbortController().signal });
    checked += 1;
    const label = `${id}, ${certainty ? `bad page ${i + 1}` : `good page ${i + 1 - bad.length}`}`;
    const right = certainty ? found.length === 1 && found[0].certainty === certainty && (!detail || detail.test(found[0].detail)) : found.length === 0;
    if (!right || found.incomplete) problems.push(`${label}: ${found.incomplete ? 'incomplete ' : ''}${found.map((f) => `\n      ${f.certainty} ${f.element}: ${f.detail}`).join('') || 'nothing'}`);
    for (const f of found) assert.equal(await tab.locator(f.selector).count(), 1, `${label}: ${f.selector} finds one element`);
    await tab.close();
  }));
  const next = jobs.values();
  await Promise.all(Array.from({ length: 4 }, async () => { for (const job of next) await job(); }));
  assert.equal(sent, 0, 'no rule sent anything');
} finally { await browser.close(); server.close(); }
console.log(problems.join('\n') || `ok: ${Object.keys(PDFS).length} PDFs, ${checked} pages`);
process.exitCode = problems.length ? 1 : 0;
