// node contrib/e2e-to-be-accessible/rules/walk.test.mjs [part of a test name]
// Each kind of barrier made in different ways, and innocent designs that look like it. A good page must get no `fail` from any rule.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rules } from './walk.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const CSS = '<style>body{font:16px sans-serif;margin:20px}a,button{padding:6px}.bar{position:fixed;left:0;right:0;top:0;height:90px;background:#235;color:#fff;z-index:9}.tall p{margin:0;height:44px}[hidden]{display:none!important}</style>';
const wrap = (body) => `<!doctype html><html lang=en><title>Test</title>${CSS}<h1>Garden shop</h1>${body}</html>`;
const LONG = `<main class=tall style="padding-top:90px">${Array.from({ length: 40 }, (_, n) => `<p><a href="#p${n}">Plant ${n}</a></p>`).join('')}</main>`;
const box = (css) => `<style>${css}</style><a href="#a">Before</a><label><input type=checkbox><i></i> Gift wrap</label><a href="#b">After</a>`;
const TICK = 'input{position:absolute;opacity:0;width:20px;height:20px}i{display:inline-block;width:20px;height:20px;border:1px solid #333}';
const card = (a) => `<a href="#x">Before</a><div style="width:200px;height:120px">${a}</div><a href="#y">After</a>`;
const picture = '<span style="position:absolute;width:200px;height:120px;background:#6a8">Fern</span>';
const faq = (css) => `<a href="#a">Home</a><button id=b aria-expanded=false>Opening hours</button><div id=p tabindex=0 hidden style="${css}">Nine to five</div><button>Next</button><script>b.onclick=()=>{p.hidden=!p.hidden;b.setAttribute('aria-expanded',!p.hidden)}</script>`;
const panel = (escape, see = '#fff') => `<button id=b aria-expanded=false>Search</button><div id=p hidden style="position:fixed;inset:0;top:70px;background:${see}"><input aria-label=Find><button>Go</button></div><p><a href="#1">One</a> <a href="#2">Two</a> <a href="#3">Three</a></p><script>b.onclick=()=>p.hidden=false;${escape ? "onkeydown=e=>{if(e.key==='Escape')p.hidden=true}" : ''}</script>`;
const picker = (to, when) => `<button id=b aria-haspopup=dialog>Passengers</button><input id=h readonly tabindex=-1 aria-hidden=true value="1 adult"><div id=d role=dialog aria-label=Passengers hidden><button id=m>More</button></div><a href="#a">After</a><script>b.onclick=()=>{d.hidden=false;${when === 'open' ? to : 'm'}.focus()};onkeydown=e=>{if(e.key==='Escape'&&!d.hidden){d.hidden=true;${to}.focus()}}</script>`;
const banner = (attr) => `<div ${attr}><a href="#1">One</a> <a href="#2">Two</a> <a href="#3">Three</a> <a href="#4">Four</a> <a href="#5">Five</a> <a href="#6">Six</a></div><div role=dialog aria-label=Cookies style="position:fixed;bottom:0;left:0;right:0;background:#eee"><p>We use cookies</p><button onclick="this.parentNode.remove();document.querySelector('[data-x]')?.removeAttribute('aria-hidden')">Reject all</button></div>`;

// [name, finding that must fail, page]
const bad = [
  ['outline taken away', 'focus-unmarked', '<style>button:focus{outline:none}</style><a href="#a">Before</a><button>Send word</button><a href="#b">After</a>'],
  ['transparent tick box, its picture unchanged', 'focus-unmarked', box(TICK)],
  ['link with an empty box', 'focus-unmarked', card(`<a href="#f" style="display:block;height:0;padding:0;position:relative;outline:0">${picture}</a>`)],
  ['ring cut off by a carousel', 'focus-unmarked', card('<div style="overflow:hidden;width:200px;height:120px"><a href="#f" style="display:block;box-sizing:border-box;width:200px;height:120px;background:#6a8;outline-offset:2px">Fern</a></div>')],
  ['selected tab only', 'focus-unmarked', '<style>[role=tab]{outline:none}[role=tab][aria-selected=false]:focus{text-decoration:underline}</style><div role=tablist><button role=tab aria-selected=true>Size</button><button role=tab aria-selected=false>Care</button></div>'],
  ['stop off the screen', 'focus-unmarked', '<a href="#a">Before</a><a href="#b" style="position:absolute;left:-999px">Old menu</a><a href="#c">After</a>'],
  ['opened answer', 'focus-unmarked', faq('outline:none')],
  ['fixed header, going back', 'focus-under-layer', `<div class=bar>Shop</div>${LONG}`],
  ['sticky bar, going back', 'focus-under-layer', LONG.replace('<p>', '<div style="position:sticky;top:0;height:80px;margin:0 -20px;background:#fff">Menu</div><p>')],
  ['bar that comes on scroll', 'focus-under-layer', `<div class=bar id=n hidden>Shop</div>${LONG}<script>onscroll=()=>n.hidden=scrollY<50</script>`],
  ['bar at the bottom, going on', 'focus-under-layer', `${LONG}<div class=bar style="top:auto;bottom:0">Offers</div>`],
  ['open panel that Escape leaves open', 'focus-under-layer', panel(false)],
  ['page hidden behind a cookie window', 'focus-aria-hidden', banner('data-x aria-hidden=true')],
  ['hidden link in a card', 'focus-aria-hidden', '<a href="#a">Before</a><div aria-hidden=true><a href="#f">Fern</a></div>'],
  ['focus sent to a hidden field on opening', 'focus-aria-hidden', picker('h', 'open')],
  ['focus sent to a hidden field on closing', 'focus-aria-hidden', picker('h', 'close')],
];
const good = [
  ['ring of the browser', `<button>One</button><a href="#b">Two</a><select aria-label=Size><option>S</select><input aria-label=Name style="outline:none">`],
  ['link in the corner that drops its ring under the mouse', '<style>.c{position:fixed;left:0;top:0}.c:hover{outline:0}</style><a class=c href="#c">Members</a><button>One</button>'],
  ['tick box whose picture changes', box(`${TICK}input:focus-visible + i{outline:3px solid #06c}`)],
  ['tick box marked on its row', box(`${TICK}label:focus-within{background:#fd6}`)],
  ['mark that fades in', '<style>button{outline:none;transition:background .4s .1s}button:focus{background:#fc0}</style><button>Send word</button>'],
  ['mark set by a script, late', '<style>button{outline:none}.on{background:#fc0}</style><button onfocus="setTimeout(()=>this.classList.add(\'on\'),200)" onblur="this.classList.remove(\'on\')">Send word</button>'],
  ['mark that pulses', '<style>@keyframes p{50%{box-shadow:0 0 0 6px #06c}}button{outline:none}button:focus{box-shadow:0 0 0 3px #06c;animation:p 1s infinite}</style><button>Send word</button>'],
  ['ring drawn inside a carousel', card('<div style="overflow:hidden;width:200px;height:120px"><a href="#f" style="display:block;box-sizing:border-box;width:200px;height:120px;outline-offset:-4px">Fern</a></div>')],
  ['skip link shown on focus', '<style>.s{position:absolute;left:-999px}.s:focus{left:0}</style><a class=s href="#c">Skip</a><p id=c>Text</p><button>One</button>'],
  ['picture turning by itself', '<div id=s style="width:200px;height:60px"></div><button>One</button><a href="#a">Two</a><script>let n=0;setInterval(()=>s.style.background=(n+=1)%2?"#c00":"#0c0",90)</script>'],
  ['header with scroll padding', `<style>html{scroll-padding-top:120px}</style><div class=bar>Shop</div>${LONG}`],
  ['see-through layer over the page', `<div style="position:fixed;inset:0;z-index:9;background:rgba(0,0,0,.2)"></div>${LONG}`],
  ['header that leaves room', `<div class=bar style="height:12px">Shop</div>${LONG}`],
  ['links inside a fixed bar', '<div class=bar><a href="#a" style="color:#fff">Home</a><button>Menu</button></div><p style="margin-top:120px"><a href="#b">One</a></p>'],
  ['link stretched over a card', card('<div style="position:relative;height:120px;border:1px solid"><button style="margin:50px">Save</button><a href="#f" style="position:absolute;inset:0">Fern</a></div>')],
  ['panel that Escape closes', panel(true)],
  ['answer with a mark', faq('')],
  ['window over an inert page', banner('inert')],
  ['window beside a page that can be read', banner('')],
  ['focus guard that passes focus on', '<div aria-hidden=true tabindex=0 onfocus="b.focus()"></div><button id=b>One</button><button>Two</button>'],
  ['hidden icon in a button', '<button><span aria-hidden=true>+</span> Add a pot</button>'],
  ['focus kept on what people see', picker('b', 'close')],
];

const only = process.argv[2], started = Date.now(), problems = [], times = {};
const browser = await chromium.launch();
const run = async (html, ms = 28_000) => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  await context.route('http://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: wrap(html) }));
  const found = [];
  try {
    for (const rule of rules) {
      const page = await context.newPage();
      await page.goto('http://shop.test/');
      const t0 = Date.now(), list = await rule.run(page, { signal: AbortSignal.timeout(ms) });
      times[rule.id] = Math.max(times[rule.id] ?? 0, Date.now() - t0);
      for (const f of list) if (await page.locator(f.selector).count() !== 1 && !/aria-hidden|unmarked/.test(f.rule)) problems.push(`${f.rule}: ${f.selector} does not find one element`);
      found.push(...list);
      await page.close();
    }
  } finally { await context.close(); }
  return found;
};
const show = (found) => found.map((f) => `${f.certainty} ${f.rule} ${f.element}: ${f.detail}`).join('\n      ') || 'nothing';
const jobs = [
  ...bad.map(([name, id, html]) => [`${name}, bad`, async () => { const found = await run(html); if (!found.some((f) => f.rule === id && f.certainty === 'fail')) problems.push(`${name}: ${id} missed. Found:\n      ${show(found)}`); }]),
  ...good.map(([name, html]) => [`${name}, good`, async () => { const found = (await run(html)).filter((f) => f.certainty === 'fail'); if (found.length) problems.push(`${name}: a good page got\n      ${show(found)}`); }]),
  ['same kind reported once', async () => { const found = (await run(`<style>a{outline:none}</style>${'<a class=t href="#a">Pot</a> '.repeat(30)}`)).filter((f) => f.rule === 'focus-unmarked'); assert.equal(found.length, 1, show(found)); assert.match(found[0].detail, /29 more/); }],
  ['nothing is sent and nobody leaves', async () => {
    const context = await browser.newContext(), asked = [];
    await context.route('http://shop.test/**', (route) => { asked.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`); return route.fulfill({ contentType: 'text/html', body: wrap('<button onclick="fetch(\'/api\',{method:\'POST\',body:1})">Menu</button><button onclick="location.href=\'/away\'">Go</button><form method=post action="/form"><input name=a aria-label=A><button type=button onclick="this.form.submit()">More</button></form>') }); });
    for (const rule of rules) { const page = await context.newPage(); await page.goto('http://shop.test/'); await rule.run(page, {}); assert.equal(page.url(), 'http://shop.test/'); await page.close(); }
    assert.deepEqual([...new Set(asked)].filter((a) => a !== 'GET /favicon.ico'), ['GET /']);
    await context.close();
  }],
  ['a window nothing here may close is not a clean page', async () => {
    for (const [box, said] of [['<div role=dialog aria-label=Cookies style="position:fixed;inset:0;background:#fff"><button>Accept all</button></div>', true], ['', undefined]]) {
      const page = await browser.newPage(); await page.setContent(wrap(`${box}<button>One</button>`));
      for (const rule of rules) assert.equal((await rule.run(page, {})).incomplete, said, `${rule.id} ${said ? 'with' : 'without'} the window`);
      await page.close();
    }
  }],
  ['a rule out of time says so', async () => { const page = await browser.newPage(); await page.setContent(wrap('<button>One</button>')); assert.equal((await rules[0].run(page, { signal: AbortSignal.abort() })).incomplete, true); await page.close(); }],
].filter(([name]) => !only || name.includes(only));
const count = jobs.length;
await Promise.all(Array.from({ length: 6 }, async () => { for (let job; (job = jobs.shift());) await job[1]().catch((err) => problems.push(`${job[0]}: ${err.message}`)); }));
await browser.close();
console.log(`${count} pages, ${problems.length} problems, ${((Date.now() - started) / 1000).toFixed(1)} s; slowest per rule: ${Object.entries(times).map(([id, ms]) => `${id} ${(ms / 1000).toFixed(1)} s`).join(', ')}`);
assert.equal(problems.length, 0, `\n  ${problems.join('\n  ')}`);
