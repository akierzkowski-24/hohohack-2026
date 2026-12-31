// node contrib/e2e-to-be-accessible/rules/texts.test.mjs   Every rule on bad pages and on good pages that look the same.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { rules } from './texts.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const TEXT = 'We bring your ferns to your door in two days and take them back when they do not suit you.';
const page = (body, { lang = 'en', style = '' } = {}) => `<!doctype html><html lang="${lang}"><head><meta charset=utf-8><title>Fern Shop</title><style>body{font:16px sans-serif}h2,.big{font-size:28px;font-weight:700}.b{font-weight:700}.sr{position:absolute;width:1px;height:1px;overflow:hidden}.f::before{content:"\\e859"}${style}</style></head><body><main><h1>Fern Shop</h1><p>${TEXT}</p>${body}</main></body></html>`;
const icon = (d = 'M2 8l4 4 8-8', more = '') => `<svg aria-hidden=true width=16 height=16 viewBox="0 0 16 16" ${more}><path d="${d}" stroke=green fill=none /></svg>`;
const pic = (name, more = 'alt=""', w = 60, h = 30) => `<img src="/${name}.svg" width=${w} height=${h} ${more}>`;
const table = (yes, no, head = '<th>Plan A') => `<table><tr><th>Feature${head}</tr><tr><td>Backups<td>${yes}</tr><tr><td>Support<td>${no}</tr><tr><td>Storage<td>5 GB</tr></table>`;
const h2 = `<h2>Delivery</h2><p>${TEXT}</p>`;
const links = (t) => `<ul><li><a href=/${t}1>Ferns ${t}</a><li><a href=/${t}2>Pots ${t}</a></ul>`;
const block = 'style="display:block;padding:9px"';
const words = 'data:image/svg+xml,' + encodeURIComponent('<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#fff"/><g font-family="sans-serif" font-size="34"><text x="20" y="60">Thirty percent off all ferns</text><text x="20" y="110">until the end of September</text><text x="20" y="160">with the code GREEN</text></g></svg>');
const wordless = (inner) => 'data:image/svg+xml,' + encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><rect width="600" height="200" fill="#cde"/>${inner}</svg>`);
// A photo of food: sharp edges everywhere, more in some rows, and nowhere the calm that lies between lines of letters.
const noodles = wordless(Array.from({ length: 50 }, (_, y) => Array.from({ length: y % 6 < 3 ? 60 : 22 }, (_, x) => `<path d="M${x * (y % 6 < 3 ? 10 : 27) + (y * 7) % 9} ${y * 4}h4v4h-4z" fill="#311"/>`).join('')).join(''));
const banner = (src, alt = '') => `<a href=/x><img src="${src}" alt="${alt}" width=600 height=200></a>`;
const press = (on, name = '') => `<button aria-label="Show more" onclick="this.textContent=this.textContent=='Show more'?'${on}':'Show more';${name}">Show more</button>`;

// rule: { bad: [[page, certainty]], good: [page] }
const wall = (img, name) => page(`<div id=c role=dialog aria-label=Cookies style="position:fixed;inset:0;background:#fff"><p>We use cookies</p><button onclick="c.remove();m.removeAttribute('aria-hidden')">${name}</button></div><div id=m aria-hidden=true><table><tr><th>Delivery</th></tr></table>${'<a href="/a">Fern care for every season</a> '.repeat(6)}<img src="/hero.png" width=300 height=200 alt="${img}"></div>`);
const CASES = {
  'looks-like-heading': {
    bad: [[page(`${h2}<div class=big>Returns</div><p>${TEXT}</p>`), 'fail'], [page(`${h2}<p style="font-size:34px;font-weight:700">Trusted by 500 gardeners.</p><p>${TEXT}</p>`), 'fail'],
      [page(`<div class=b>Shopping</div>${links('a')}<div class=b>Help</div>${links('b')}`), 'fail'], [page(`<div><strong>Free returns</strong><p>${TEXT}</p></div><div><strong>Fast parcels</strong><p>${TEXT}</p></div>`), 'fail'],
      [page(`<div style="display:flex">${['Free returns', 'Fast parcels', 'Fair prices'].map((t) => `<div style="width:220px;margin:10px"><strong>${t}</strong><p>${TEXT}</p></div>`).join('')}</div>`), 'review']],
    good: [page(`${h2}<div><span class=big style="cursor:pointer">Categories</span></div>${links('a')}`), page(`${h2}<h3>Returns</h3><p>${TEXT}</p><p><b>Note:</b> ${TEXT}</p>`), page(`${h2}<a class=big href=/x>Winter fern</a><p>${TEXT}</p><p class=big style="font-weight:400">${TEXT} ${TEXT}</p>`),
      page(`<h2>Delivery</h2><div class=big>All over Europe</div><p>${TEXT}</p>`), page(`<div class=review><div class=b>Anna Kowal</div><p>${TEXT}</p></div><div class=review><div class=b>Jan Nowak</div><p>${TEXT}</p></div>`),
      page(`<nav aria-labelledby=t><div class=b id=t>Shopping</div>${links('a')}</nav><nav aria-label=Help><div class=b>Help</div>${links('b')}</nav>`)],
  },
  'silent-picture': {
    bad: [[page(`<p>Fern House <span arialabel="Free WiFi">${icon()}</span></p>`), 'fail'], [page(table(icon(), icon('M2 2l12 12M14 2L2 14'))), 'fail'], [page(table(`<i class="f icon-check" aria-hidden=true style="display:inline-block"></i>`, '')), 'fail'],
      [page(`<a href=/plus>Go to ${pic('fern-plus')}</a>`), 'fail'], [page(`<a href=/plus title="Fern Plus">Go to ${pic('fern-plus')}</a>`), 'fail'], [page(`<section><p>Trusted by gardeners in Poland.</p><div class=logos>${['oak', 'elm', 'ash'].map((n) => pic(`logo-${n}`)).join('')}</div></section>`), 'fail'],
      [page(`<ul><li>${icon('M1 1', 'class=icon-check')} Backups<li>${icon('M2 2', 'class=icon-cross')} Support</ul>`), 'fail'], [page(`<div><svg width=130 height=32><path d="M0 0h130v32H0z"/></svg><span>®</span></div>`), 'fail']],
    good: [page(table(`${icon()}<span class=sr>Included</span>`, '<svg role=img aria-label="Not included" width=16 height=16><path d="M2 2l12 12"/></svg>')), page(`<table><tr><th>Product<th></tr><tr><td>Fern<td>${icon('M1 8h9')}</tr><tr><td>Moss<td>${icon('M1 8h9')}</tr></table>`),
      page(`<table><tr><th>Photo<th>Product</tr><tr><td>${pic('a')}<td>Fern</tr><tr><td>${pic('b')}<td>Moss</tr></table>`), page(`<p>Fern House <span arialabel="Free WiFi">${icon()}</span> Free WiFi</p><a href=/x>Go to ${icon()}</a><a href=/plus>Go to ${pic('p', 'alt="Fern Plus"')}</a>`),
      page(`<div>Powered by <a href=/plus title="Fern Plus"><svg width=80 height=20 role=image><path d="M0 0h80v20H0z"/></svg></a></div>`),
      page(`<p>Trusted by Oakland, Elmwood and Ashford.</p><div class=logos>${['oakland', 'elmwood', 'ashford'].map((n) => pic(n)).join('')}</div>`), page(`<ul><li>${icon('M1 1', 'class=icon-car')} Parking<li>${icon('M2 2', 'class=icon-wifi')} WiFi</ul>`)],
  },
  'picture-twins': {
    bad: [[page(`<ul><li><a href=/de>${pic('de')} Deutsch</a><li><a href=/at>${pic('at')} Deutsch</a></ul>`), 'fail'], [page(`<div role=dialog style="display:none"><a href=/uk>${pic('uk')} English</a><a href=/us>${pic('us')} English</a></div>`), 'fail'],
      [page(`<a href=/a>${icon('M1 1h9')} Ticket</a><a href=/b>${icon('M3 3v9')} Ticket</a>`), 'fail']],
    good: [page(`<ul><li><a href=/de>${pic('de', 'alt=Germany')} Deutsch</a><li><a href=/at>${pic('at', 'alt=Austria')} Deutsch</a></ul>`), page(`<div><b>Fern</b> <a href=/a>${pic('a')} Details</a></div><div><b>Moss</b> <a href=/b>${pic('b')} Details</a></div>`),
      page(`<h2>Europe</h2><a href=/uk>${pic('uk')} English</a><h2>America</h2><a href=/us>${pic('us')} English</a>`),
      page(`<nav>${['Women', 'Men'].map((t) => `<button aria-expanded=false>${t}</button><div style="display:none"><a href="/${t}">${pic(t)} Just arrived</a><a href="/${t}/sale">Sale ${t}</a></div>`).join('')}</nav>`)],
  },
  'code-name': {
    bad: [[page(`${pic('hw-full', 'alt=hw-full')}`), 'fail'], [page(`${pic('trip', 'alt=Umbrella.Web.Cache.XmlProperty')}`), 'fail'], [page('<button aria-label=search_label_time>x</button>'), 'fail'], [page(`<button aria-label="Select Pill">${icon()}</button><button aria-label="Select Pill">${icon('M1 1h9')}</button>`), 'fail'],
      [page('<a href=/f title=Facebook><i class=f></i></a>'), 'fail'], [page('<label><input type=checkbox name=name><span role=checkbox aria-label=name aria-checked=false>&nbsp;</span>On sale</label>'), 'fail'], [page(`<a href=/x><div role=button aria-label=Fern>${pic('a')}</div>Fern</a>`), 'fail']],
    good: [page(`${pic('hotel', 'alt="St. Moritz. Dorf"')}${pic('film', 'alt=S.H.I.E.L.D.')}`), page(`${pic('coca-cola', 'alt="Coca-Cola"').replace('coca-cola.svg', 'x.svg')}${pic('b', 'alt="A fern"')}<button aria-label="Select date">${icon()}</button>`), page('<a href=/f aria-label=Facebook><i class=f></i></a><a href=/g><i class=f></i> Gallery</a>'),
      page('<label><input type=checkbox name=name> On sale</label><label>Name <input name=name></label><a href=/r>report_2024_final</a>'), page(`<div role=button tabindex=0>Open</div><a href=/x>${pic('a')} Fern</a><button disabled>Label</button>`)],
  },
  'other-language': {
    bad: [[page('<a lang=en href=/en>Inglés</a><a lang=ca href=/ca>Catalán</a>', { lang: 'es' }), 'fail'], [page('<a lang=en href=/de>Deutsch</a>'), 'fail'], [page('<button aria-label="Next slide">›</button>', { lang: 'pl' }), 'fail'],
      [page('<button aria-label=Zamknij>x</button><button aria-label=Szukaj>o</button>'), 'fail'], [page('<button aria-label=Close>x</button>', { lang: 'de' }), 'review']],
    good: [page(`<span lang='"en"'>Cartoon Competition</span>`), page('<a lang=en href=/en>English</a><a lang=ca href=/ca>Català</a><a hreflang=en href=/x>Inglés</a>', { lang: 'es' }), page('<button aria-label="Next slide">›</button><button aria-label=Close>x</button>'),
      page('<button aria-label="Menu">=</button><button aria-label="Newsletter">n</button><a href=/x aria-label="Star Wars">s</a><button aria-label="Close" lang=en>x</button>', { lang: 'pl' })],
  },
  'own-data': {
    bad: [[page('<label for=n>Wpisz adres email</label><input id=n name=newsletter-input>', { lang: 'pl' }), 'fail'], [page('<label>Phone number <input autocomplete=off></label>'), 'fail'], [page('<label>First name <input></label>'), 'fail'], [page('<label>Email or username <input></label>'), 'review']],
    good: [page('<label>Email <input type=email autocomplete=email></label><label>Phone <input autocomplete="section-a tel"></label>'), page('<label>Email of a friend <input></label><label>Company phone <input></label>'), page('<form role=search><label>Search by postcode <input></label></form><label>Name of the fern <input></label>')],
  },
  'shown-name': {
    bad: [[page(`<div><span>Marketing cookies</span><div role=switch tabindex=0 aria-checked=false aria-label=Toggle ${block}></div></div>`), 'fail'], [page('<div><p>Newsletter</p><input type=checkbox aria-label="Option one"></div>'), 'fail'], [page(`<a href=/x aria-label="Special offer">${pic('w', 'alt="Winter sale"')}</a>`), 'review']],
    good: [page(`<div><span id=m>Marketing cookies</span><div role=switch tabindex=0 aria-checked=false aria-labelledby=m ${block}></div></div>`), page('<label>Newsletter <input type=checkbox></label>'), page(`<a href="/" aria-label=Home>${pic('w', 'alt="Fern Shop"')}</a><a href=/x aria-label="Winter sale, ferns">${pic('w', 'alt="Winter sale"')}</a>`)],
  },
  'vague-link': {
    bad: [[page('<div><a href=/quality/service-charters>Home</a></div>'), 'review'], [page('<div><a href=/jobs/general-staff>Infórmate</a></div>', { lang: 'es' }), 'review'], [page('<div><a href=/club>Learn more</a></div>'), 'review']],
    good: [page('<a href="/">Home</a><a href=/en/home>Home</a>'), page('<p>Our club gives you free parcels: <a href=/club>learn more</a></p>'), page('<a href=/club>Learn more about the club</a><nav><a href=/club>More</a></nav>')],
  },
  'picture-text': {
    bad: [[page(banner(words)), 'review'], [page(`<img src="${words}" alt="" width=600 height=200>`), 'review'], [page(`<div style="height:2000px"></div>${banner(words)}`), 'review']],
    good: [page(banner(words, 'Thirty percent off all ferns until the end of September with the code GREEN')), page(banner(wordless('<circle cx="300" cy="100" r="80" fill="#264"/>'))), page(banner(wordless('<path d="M0 150L200 40L400 160L600 60V200H0z" fill="#486"/>'))),
      page(banner(noodles))],
  },
  'behind-banner': {
    bad: [[wall('IMG_2041.jpg', 'Reject all'), 'fail']],
    good: [wall('A fern on a shelf', 'Reject all'), page('<p>No window here</p>')],
  },
  'pressed-names': {
    bad: [[page(press('Show less')), 'fail'], [page(`<button class=language onclick="this.insertAdjacentHTML('afterend','<div><a lang=en href=/de>Deutsch</a></div>');this.onclick=null">EN</button>`), 'fail'],
      [page(`<button onclick="this.nextElementSibling.innerHTML='<a href=/uk><img src=/uk.svg width=20 height=20 alt=&quot;&quot;> English</a><a href=/us><img src=/us.svg width=20 height=20 alt=&quot;&quot;> English</a>'">Choose your country</button><div></div>`), 'fail']],
    good: [page('<button aria-label="Fern care" onclick="this.lastChild.hidden=!this.lastChild.hidden">Fern care<p hidden>Water it once a week</p></button>'), page(press('Show less', "this.setAttribute('aria-label',this.textContent)")), page('<button aria-label="Save fern" onclick="this.textContent=\'Saved\'">Save</button>'), page('<button class=language onclick="location=\'/gone\'">EN</button><form method=post action=/send><button aria-label="Show more">Show more</button></form>')],
  },
};

let sent = 0;
const served = new Map();
const server = createServer((req, res) => {
  if (req.method !== 'GET') sent += 1;
  if (req.url.endsWith('.svg')) return res.writeHead(200, { 'content-type': 'image/svg+xml' }).end('<svg xmlns="http://www.w3.org/2000/svg" width="60" height="30"><rect width="60" height="30" fill="teal"/></svg>');
  res.writeHead(served.has(req.url) ? 200 : 404, { 'content-type': 'text/html' }).end(served.get(req.url) ?? '');
});
await new Promise((done) => { server.listen(0, '127.0.0.1', done); });
const browser = await chromium.launch();
const problems = [];
let checked = 0;
try {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: 'en-GB', bypassCSP: true });
  const only = process.argv[2];
  const jobs = Object.entries(CASES).filter(([id]) => !only || id === only).flatMap(([id, { bad, good }]) => [...bad, ...good.map((html) => [html, ''])].map(([html, certainty], i) => async () => {
    const path = `/${id}/${i}`, rule = rules.find((r) => r.id === id), tab = await context.newPage();
    served.set(path, html);
    await tab.goto(`http://127.0.0.1:${server.address().port}${path}`);
    const found = await rule.run(tab, { signal: new AbortController().signal });
    checked += 1;
    const list = found.map((f) => `\n      ${f.certainty} ${f.wcag} ${f.element}: ${f.detail}`).join('') || ' nothing';
    if (certainty ? !found.some((f) => f.certainty === certainty) : found.length) problems.push(`${id}, ${certainty ? `bad page ${i + 1}: expected ${certainty}, got` : `good page ${i + 1 - bad.length}: false alarm`}${list}`);
    if (!tab.url().endsWith(path)) problems.push(`${id} ${i}: left the page`);
    for (const f of found) assert.equal(await tab.locator(f.selector).count(), 1, `${id}: ${f.selector} finds one element`);
    await tab.close();
  }));
  const next = jobs.values();
  await Promise.all(Array.from({ length: 6 }, async () => { for (const job of next) await job(); }));
  assert.equal(sent, 0, 'no rule sent anything');
} finally { await browser.close(); server.close(); }
console.log(problems.join('\n') || `ok: ${checked} pages`);
process.exitCode = problems.length ? 1 : 0;
