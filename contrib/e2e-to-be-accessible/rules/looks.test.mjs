// Bad and good twins for every rule in looks.mjs, on pages of our own: node contrib/e2e-to-be-accessible/rules/looks.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rules } from './looks.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const FONT = 'font:16px Arial;';
const LOREM = 'The delivery leaves our warehouse on Monday and reaches most towns within two working days.';
const HEART = (fill, line) => `<svg width="24" height="24" viewBox="0 0 24 24"><path d="M12 21C5 15 2 12 2 8a5 5 0 0 1 10-2 5 5 0 0 1 10 2c0 4-3 7-10 13z" fill="${fill}" stroke="${line}" stroke-width="2"/></svg>`;
const ICON = 'background:none;border:0;padding:10px';
const BOX = (line, fill = '#fff') => `appearance:none;width:20px;height:20px;border:1px solid ${line};background:${fill};margin:8px`;
const SWITCH = (line, knob) => `<label id=x style="position:relative;display:inline-block;width:52px;height:28px;margin:20px"><input type=checkbox aria-label="Offers" style="opacity:0;width:0;height:0"><span class=slider style="position:absolute;inset:0;border:1px solid ${line};border-radius:14px"><span style="position:absolute;left:3px;top:3px;width:20px;height:20px;border-radius:10px;background:${knob}"></span></span></label>`;
const BANNER = (inside) => `<p style="${FONT}">${LOREM}</p><div role=dialog aria-label="Cookies" style="position:fixed;left:0;right:0;bottom:0;padding:20px;background:#fff;color:#111;${FONT}">We use cookies.<button onclick="set.hidden=false">Cookie settings</button><button onclick="this.parentElement.style.display='none'">Reject all</button><div id=set hidden>${inside}</div></div>`;
const OPENS = (inside, name = 'Search') => `<header><button aria-expanded=false onclick="panel.hidden=!panel.hidden">${name}</button><div id=panel hidden style="padding:20px;background:#fff">${inside}</div></header><p>${LOREM}</p>`;
const FIELD = (colour) => `<style>#x::placeholder{color:${colour}}</style><input id=x placeholder="What are you looking for" style="${FONT}width:300px;height:40px">`;
const CUT = 'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;';
const CARD = (n) => `<li><a href="#a" style="display:block;width:200px;${CUT}${FONT}">Wooden train number ${n} with rails</a></li>`;
const SLIDER = (extra = '', every = 2500) => `<section style="width:600px;overflow:hidden" id=x><div id=t style="display:flex;width:1800px">${['First', 'Second', 'Third'].map((w) => `<div style="width:600px;height:160px;${FONT}">${w} offer of the week</div>`).join('')}</div></section>${extra}<script>let n=0;window.go=setInterval(()=>{n=(n+1)%3;t.style.transform='translateX('+-600*n+'px)'},${every})</script>`;

// [rule, name, html, what is expected at #x: 'fail', 'review', or null for no failure anywhere]
const cases = [
  ['looks-page', 'pale placeholder', FIELD('#aaa'), 'fail'],
  ['looks-page', 'white badge text on a see-through layer', `<div style="background:#eee;padding:30px"><div style="background:rgba(0,0,0,.3);padding:8px"><span id=x style="${FONT}color:#fff">Only today</span></div></div>`, 'fail'],
  ['looks-page', 'sticky bar turns pale while scrolling', `<div id=bar style="position:fixed;top:0;left:0;right:0;padding:14px;background:#123;color:#fff;${FONT}"><b id=x>Our shop</b></div><p style="margin-top:80px">${LOREM}</p><div style="height:2600px"></div><p>${LOREM}</p><script>addEventListener('scroll',()=>{bar.style.background=scrollY>50?'#ddd':'#123'})</script>`, 'fail'],
  ['looks-page', 'white text that lies behind a see-through bar for now', `<div style="position:fixed;top:0;left:0;right:0;height:60px;background:rgba(255,255,255,.7)"></div><div style="background:#112231;color:#fff;padding:20px;${FONT}"><b>Currency converter</b></div><p style="height:1500px"></p>`, null],
  ['looks-page', 'readable placeholder', FIELD('#666'), null],
  ['looks-page', 'disabled, logo and hidden words', `<button disabled style="color:#ccc">Buy</button><a class=site-logo style="color:#ccc">Acme</a><span style="position:absolute;width:1px;height:1px;overflow:hidden;color:#eee">Hidden words</span>`, null],
  ['looks-page', 'white text on a dark gradient', `<p style="background:linear-gradient(90deg,#013,#430);color:#fff;padding:20px;${FONT}">Winter sale starts today</p>`, null],
  ['looks-page', 'page dimmed by an open dialog', `<p style="${FONT}color:#666">${LOREM}</p><div style="position:fixed;inset:0;background:rgba(255,255,255,.6)"></div><div role=dialog style="position:fixed;left:300px;top:300px;background:#fff;color:#111;padding:20px">Choose a town</div>`, null],
  ['looks-page', 'heart with a pale outline', `<button id=x aria-label="Save for later" style="${ICON}">${HEART('#fff', '#dbd8d8')}</button>`, 'fail'],
  ['looks-page', 'pale tick box', `<label style="${FONT}"><input id=x type=checkbox style="${BOX('#cbcbcb')}">In stock</label>`, 'fail'],
  ['looks-page', 'pale switch drawn beside a hidden box', SWITCH('#ccc', '#ccc'), 'fail'],
  ['looks-page', 'pale box drawn by a label', `<style>#l{position:relative;padding-left:32px;${FONT}}#l::before{content:"";position:absolute;left:0;top:0;width:18px;height:18px;border:1px solid #ccc}</style><div style="padding:20px"><input type=checkbox id=x style="position:absolute;opacity:0;width:1px"><label id=l for=x>In stock</label></div>`, 'fail'],
  ['looks-page', 'heart with a dark outline', `<button aria-label="Save for later" style="${ICON}">${HEART('#fff', '#666')}</button>`, null],
  ['looks-page', 'icon with its word', `<button style="${ICON}">${HEART('#fff', '#ddd')} Save</button>`, null],
  ['looks-page', 'dark tick box, native box and dark switch', `<label><input type=checkbox style="${BOX('#777')}">In stock</label><label><input type=checkbox>New</label>${SWITCH('#777', '#777')}`, null],
  ['looks-page', 'dark filled box with a pale border', `<label><input type=checkbox checked style="${BOX('#ccc', '#05a')}">In stock</label>`, null],
  ['looks-page', 'samples of a colour', `<label><input type=radio name=c aria-label=Beige class=swatch style="${BOX('#ddd', '#e8dfc8')}"></label>`, null],
  ['looks-page', 'link told apart by a near colour', `<p style="${FONT}color:#333">Read more about our <a id=x href="#a" style="color:#225;text-decoration:none">delivery terms</a> before you order anything.</p>`, 'fail'],
  ['looks-page', 'skip link clipped to nothing until it has focus', `<a href="#a" style="position:absolute;width:32px;height:32px;overflow:hidden;clip-path:inset(50%);background:#ddd;font-size:0">Skip</a><p style="${FONT}">${LOREM}</p>`, null],
  ['looks-page', 'link after one word, by colour only', `<p style="${FONT}color:#333">Latest: <a id=x href="#a" style="color:#225;text-decoration:none">Version 3</a></p>`, 'review'],
  ['looks-page', 'link with a line, and a far colour', `<p style="${FONT}color:#000">Read more about our <a href="#a" style="color:#225;text-decoration:none;border-bottom:1px solid">delivery terms</a> and our <a href="#b" style="color:#07c;text-decoration:none">return policy</a> before you order.</p>`, null],

  ['looks-opened', 'pale placeholder in the search panel', OPENS(FIELD('#aaa')), 'fail'],
  ['looks-opened', 'pale text in the cookie settings', BANNER(`<span id=x style="background:#26a159;color:#fff;padding:6px">Yes</span>`), 'fail'],
  ['looks-opened', 'pale switch in the cookie settings', BANNER(SWITCH('#ccc', '#ccc')), 'fail'],
  ['looks-opened', 'pale words in an opened menu, in a shadow root', `<header><button aria-haspopup=true onclick="host.hidden=false">Menu</button><div id=host hidden></div></header><script>host.attachShadow({mode:'open'}).innerHTML='<p id=x style="color:#bbb;background:#fff">Garden and home</p>'</script>`, 'fail'],
  ['looks-opened', 'readable search panel', OPENS(FIELD('#666')), null],
  ...[['readable', '#111', null], ['pale', '#aaa', 'fail']].map(([word, color, want]) => ['looks-page', `${word} cookie window that dims the page with a generated layer`,
    `<style>#c::before{content:"";position:fixed;inset:0;background:rgba(0,0,0,.6)}</style><p style="${FONT};color:#001e43">${LOREM}</p><div id=c style="position:fixed;inset:0;z-index:9"><div id=x style="position:absolute;left:0;right:0;bottom:0;padding:20px;background:#fff;color:${color};${FONT}">We use cookies.</div></div>`, want]),
  ['looks-opened', 'readable cookie settings', BANNER(`<span style="background:#176b3a;color:#fff;padding:6px">Yes</span>${SWITCH('#666', '#666')}`), null],
  ['looks-opened', 'disabled days in an opened menu', OPENS('<button disabled style="color:#ccc">31</button><button style="color:#111;background:#fff">1</button>', 'Filter by date'), null],

  ...[['Next', 'review'], ['Share', 'review']].map(([word, want]) => ['looks-narrow', `second of two slides, with a button that says ${word}`, `<style>.view{overflow:hidden}.row{display:flex;width:600px}.row>div{flex:0 0 280px}</style><section style="font:16px Arial"><div class=view><div class=row>${['Ferns for a shady room', 'Pots made of red clay'].map((n, i) => `<div><p${i ? ' id=x' : ''} style="margin:0">${n}</p></div>`).join('')}</div></div><button>${word}</button></section>`, want]),
  ...[['', 'review'], ['@media(max-width:600px){.go{display:none}}', 'review']].map(([css, expected]) => ['looks-narrow', `next slide cut by the edge, arrows ${css ? 'gone' : 'there'}`, `<style>.view{overflow:hidden}.row{display:flex;width:900px}.row>div{flex:0 0 280px}${css}</style><section><button class=go aria-label=Next>&gt;</button><div class=view><div class=row>${['One', 'Two', 'Three'].map((n, i) => `<div><div><div><div><div><div><div><p${i === 1 ? ' id=x' : ''} style="margin:0;white-space:nowrap">Plan ${n} for travellers</p></div></div></div></div></div></div></div>`).join('')}</div></div></section>`, expected]),
  ['looks-narrow', 'text folded behind a button', `<div style="max-height:90px;overflow:hidden"><p id=x style="margin:0;line-height:22px">${LOREM} ${LOREM} ${LOREM}</p></div><div><button>Continue reading</button></div>`, 'review'],
  ['looks-narrow', 'text cut with no button to unfold it', `<div style="max-height:90px;overflow:hidden"><p id=x style="margin:0;line-height:22px">${LOREM} ${LOREM} ${LOREM}</p></div><p>Prices include tax</p><div><button>Subscribe</button></div>`, 'fail'],
  ['looks-narrow', 'fixed height cuts wrapped text', `<div style="width:50%"><p id=x style="height:44px;line-height:22px;overflow:hidden;font-size:16px">${LOREM}</p></div>`, 'fail'],
  ['looks-narrow', 'box that grows', `<div style="width:50%"><p id=x style="min-height:44px;line-height:22px;overflow:hidden;font-size:16px">${LOREM}</p></div>`, null],
  ['looks-narrow', 'notice cut with dots', `<p id=x style="${CUT}${FONT}">Passes for young people are accepted on all routes.</p>`, 'fail'],
  ['looks-narrow', 'fixed bar with its button off the left edge', `<p>${LOREM}</p><div style="position:fixed;right:20px;bottom:0;width:340px;background:#eee;${FONT}"><button id=x style="width:60px;height:40px">Chat</button> How can we help?</div>`, 'fail'],
  ['looks-narrow', 'button whose slanted, empty edge is outside, its icon inside', `<style>body{overflow-x:hidden}</style><p>${LOREM}</p><button aria-label="Book ticket" style="position:absolute;left:270px;top:200px;width:80px;height:40px;padding:0;border:0;background:#c00;clip-path:polygon(20% 0,100% 0,80% 100%,0 100%)"><svg width=16 height=16 style="position:absolute;left:24px;top:12px"><path d="M0 0h16v16H0z" fill="#fff"/></svg></button>`, null],
  ['looks-narrow', 'the same button with its icon outside', `<style>body{overflow-x:hidden}</style><p>${LOREM}</p><button id=x aria-label="Book ticket" style="position:absolute;left:270px;top:200px;width:80px;height:40px;padding:0;border:0;background:#c00"><svg width=16 height=16 style="position:absolute;left:60px;top:12px"><path d="M0 0h16v16H0z" fill="#fff"/></svg></button>`, 'fail'],
  ['looks-narrow', 'words run off a page that does not scroll', `<style>body{overflow-x:hidden}</style><p id=x style="width:420px;white-space:nowrap;${FONT}">Passes for young people are accepted on all routes.</p>`, 'fail'],
  ['looks-narrow', 'text that wraps', `<p style="${FONT}">${LOREM}</p>`, null],
  ['looks-narrow', 'shortened cards, title in full', `<ul>${[1, 2, 3, 4].map((n) => CARD(n).replace('width:200px', 'max-width:60vw')).join('')}</ul><p title="Passes for young people are accepted on all routes" style="${CUT}${FONT}">Passes for young people are accepted on all routes</p>`, null],
  ['looks-narrow', 'menu that waits off screen, and a table that scrolls', `<nav style="position:fixed;left:-300px;top:0;width:280px"><a href="#a">Garden</a></nav><div style="overflow-x:auto"><p style="width:700px;white-space:nowrap">${LOREM}</p></div>`, null],

  ['looks-spacing', 'button of a fixed width', `<button id=x style="width:150px;${CUT}font:16px Arial">Choose your town</button>`, 'fail'],
  ['looks-spacing', 'date field too short', `<input id=x aria-label=Dates readonly value="24 Dec - 27 Dec" style="font:16px Arial;width:126px;padding:0;border:0">`, 'fail'],
  ['looks-spacing', 'lines in a box of a fixed height', `<div id=x style="width:300px;height:56px;overflow:hidden;font:16px/18px Arial">${LOREM}</div>`, 'fail'],
  ['looks-spacing', 'widened text cut by a parent', `<div style="height:20px;width:700px;overflow:hidden;font:16px/20px Arial"><span id=x style="display:block">${LOREM}</span></div>`, 'fail'],
  ['looks-spacing', 'button that grows', `<button style="padding:8px;font:16px Arial">Choose your town</button>`, null],
  ['looks-spacing', 'box that scrolls', `<div tabindex=0 style="width:300px;height:56px;overflow:auto;font:16px/18px Arial">${LOREM}</div>`, null],
  ['looks-spacing', 'cut before as well, and long cards', `<p style="width:120px;${CUT}${FONT}">${LOREM}</p><ul>${[1, 2, 3, 4].map((n) => CARD(n).replace('200px', '260px')).join('')}</ul>`, null],

  ['looks-motion', 'slider driven by script', SLIDER(), 'fail'],
  ['looks-motion', 'endless strip of words', `<style>@keyframes run{to{transform:translateX(-600px)}}</style><div style="overflow:hidden;width:600px"><p id=x style="width:1200px;animation:run 12s linear infinite;${FONT}">${LOREM}</p></div>`, 'fail'],
  ['looks-motion', 'blinking words that stop after 12 s', `<style>@keyframes blink{50%{opacity:0}}</style><p id=x style="animation:blink 1s 40;${FONT}">Last places left</p>`, 'fail'],
  ['looks-motion', 'small hearts that rise without end', `<style>@keyframes rise{to{transform:translateY(-60px)}}#x i{display:inline-block;width:18px;height:18px;animation:rise 1s infinite}</style><p style="${FONT}">Loved by many</p><div id=x style="width:200px;height:90px">${`<i>${HEART('#e33', '#e33')}</i>`.repeat(4)}</div>`, 'fail'],
  ['looks-motion', 'slider beside a link called Display settings', SLIDER('<a href="#a">Display settings</a>'), 'fail'],
  ['looks-motion', 'slider that takes its waiting slides out of the page', `<div id=x style="overflow:hidden;width:600px"><ul style="list-style:none;padding:0">${['Lamps', 'Chairs', 'Tables'].map((w, i) => `<li style="height:120px;${FONT};display:${i ? 'none' : 'block'}">${w} at half price</li>`).join('')}</ul></div><script>let n=0;const s=document.querySelectorAll('li');setInterval(()=>{s[n].style.display='none';n=(n+1)%3;s[n].style.display='block'},7000)</script>`, 'fail'],
  ['looks-motion', 'slider with a pause button', SLIDER('<button onclick="clearInterval(go)">Pause</button>'), null],
  ['looks-motion', 'small loading mark and a skeleton', `<style>@keyframes spin{to{transform:rotate(1turn)}}@keyframes glow{50%{opacity:.4}}</style><div style="width:24px;height:24px;border:3px solid #ccc;border-top-color:#333;border-radius:50%;animation:spin 1s linear infinite"></div><div style="width:400px;height:90px;background:#ddd;animation:glow 2s infinite"></div>`, null],
  ['looks-motion', 'one short entrance, and a late advert that pushes the text', `<style>@keyframes in{from{transform:translateX(-80px)}}</style><h1 style="animation:in 1s">Welcome</h1><div id=ad></div><p>${LOREM}</p><script>setTimeout(()=>ad.style.height='200px',3000)</script>`, null],
];

const only = process.argv[2];
const browser = await chromium.launch();
let failed = 0;
const started = Date.now(), queue = cases.filter((c) => !only || `${c[0]} ${c[1]}`.includes(only)), total = queue.length;
async function worker() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [id, name, html, expected] = next, page = await context.newPage();
    try {
      await page.setContent(`<!doctype html><html lang=en><title>t</title><body>${html}`);
      const found = await rules.find((r) => r.id === id).run(page, { signal: new AbortController().signal }), told = JSON.stringify(found, null, 1);
      for (const f of found) assert.equal(await page.locator(f.selector).count(), 1, `${f.selector} finds one element`);
      if (expected) {
        const hits = await Promise.all(found.filter((f) => f.certainty === expected).map((f) => page.locator(f.selector).evaluate((el) => el.matches('#x') || el.querySelector('#x') !== null || el.closest('#x') !== null)));
        assert.ok(hits.includes(true), `expected a ${expected} at #x, got ${told}`);
      } else assert.deepEqual(found.filter((f) => f.certainty === 'fail'), [], 'expected no failure');
    } catch (err) { failed += 1; console.log(`FAILED ${id}: ${name}\n  ${err.message.slice(0, 900)}`); } finally { await page.close(); }
  }
  await context.close();
}
await Promise.all(Array.from({ length: 6 }, worker));
{
  const page = await browser.newPage();
  await page.setContent('<p>Text</p><button>Save</button>');
  for (const r of rules) assert.equal((await r.run(page, { signal: AbortSignal.abort() })).incomplete, true, `${r.id} says when it stops short`);
}
await browser.close();
console.log(`${total - failed}/${total} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exitCode = failed ? 1 : 0;
