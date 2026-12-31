// Bad and good twins for every rule in visual.mjs, on pages of our own: node contrib/e2e-to-be-accessible/rules/visual.test.mjs
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rules } from './visual.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const PHOTO = (from, to) => `url("data:image/svg+xml,${encodeURIComponent(`<svg xmlns="http://www.w3.org/2000/svg" width="600" height="200"><defs><linearGradient id="g"><stop stop-color="${from}"/><stop offset="1" stop-color="${to}"/></linearGradient></defs><rect width="600" height="200" fill="url(#g)"/></svg>`)}")`;
const HERO = `width:600px;height:120px;padding:20px;font:16px Arial;color:#fff`;
const LOREM = 'The delivery leaves our warehouse on Monday and reaches most towns within two working days.';
const FIELD = 'width:240px;height:36px;background:#fff;padding:0 8px;font:16px Arial;border:1px solid'; // a colour follows
const ICON = (colour) => `<svg width="20" height="20" viewBox="0 0 20 20"><path d="M2 2h16v4H2zM2 9h16v4H2z" fill="${colour}"/></svg>`;
const CARD = 'display:block;width:300px;padding:12px;font:16px Arial';

// [rule, name, html, what is expected: 'fail' or 'review' at #x, or null for no failure at all (reviews allowed when 'quiet' is off)]
const cases = [
  ['contrast-painted', 'white text on a light photo', `<div style='${HERO};background:${PHOTO('#ddd', '#bbb')}'><p id=x>Winter sale starts today</p></div>`, 'fail'],
  ['contrast-painted', 'one end of the line on a light part', `<div style='${HERO};background:${PHOTO('#111', '#eee')}'><p id=x style="white-space:nowrap">Winter sale starts today with many offers for every home and garden in town</p></div>`, 'fail'],
  ['contrast-painted', 'dark photo', `<div style='${HERO};background:${PHOTO('#111', '#444')}'><p id=x>Winter sale starts today</p></div>`, null],
  ['contrast-painted', 'scrim over a light photo', `<div style='${HERO};background:linear-gradient(#000b,#000b),${PHOTO('#ddd', '#bbb')}'><p id=x>Winter sale starts today</p></div>`, null],
  ['contrast-painted', 'text shadow over a light photo', `<div style='${HERO};background:${PHOTO('#ddd', '#bbb')};text-shadow:0 0 3px #000,0 0 3px #000,0 0 4px #000,0 0 4px #000'><p id=x>Winter sale starts today</p></div>`, null],
  ['contrast-painted', 'blend mode paints a pale colour dark', `<div style="background:#fff;padding:20px;font:16px Arial"><p id=x style="color:#fff;mix-blend-mode:difference">Payments for every company</p></div>`, null],
  ['contrast-painted', 'overlay fades the text', `<div style="position:relative;font:16px Arial;width:400px;padding:20px"><p id=x style="color:#444">Terms of the offer apply</p><div style="position:absolute;inset:0;background:#fffc;pointer-events:none"></div></div>`, 'fail'],
  ['contrast-painted', 'text passing under a see-through sticky bar', `<div style="position:sticky;top:0;height:70px;background:linear-gradient(#fffd,#fff8)"></div><p id=x style="margin:-60px 0 1200px;font:16px Arial;color:#444">Terms of the offer apply</p>`, null],
  ['contrast-painted', 'pale text on a see-through sticky bar', `<div style="position:sticky;top:0;height:70px;background:linear-gradient(#fffd,#fff8)"><p id=x style="margin:0;font:16px Arial;color:#bbb">Terms of the offer apply</p></div><div style="height:1200px"></div>`, 'fail'],
  ['contrast-painted', 'pale gradient text', `<h2 id=x style="font:700 40px Arial;background:linear-gradient(90deg,#fde,#def);background-clip:text;-webkit-text-fill-color:transparent">Plans for teams</h2>`, 'fail'],
  ['contrast-painted', 'dark gradient text', `<h2 id=x style="font:700 40px Arial;background:linear-gradient(90deg,#904,#049);background-clip:text;-webkit-text-fill-color:transparent">Plans for teams</h2>`, null],
  ['contrast-painted', 'parent opacity', `<div style="opacity:.45;font:16px Arial;color:#333"><p id=x>Free returns within 30 days</p></div>`, 'fail'],
  ['contrast-painted', 'pale placeholder', `<input id=x placeholder="Search products" style="${FIELD} #333"><style>::placeholder{color:#bbb}</style>`, 'fail'],
  ['contrast-painted', 'readable placeholder', `<input id=x placeholder="Search products" style="${FIELD} #333"><style>::placeholder{color:#666}</style>`, null],
  ['contrast-painted', 'logo and disabled are exempt', `<div style='${HERO};background:${PHOTO('#ddd', '#bbb')}'><a class=site-logo>Acme</a><button disabled style="background:none;color:#fff;border:0">Buy now</button><span style="position:absolute;width:1px;height:1px;overflow:hidden">Hidden words</span></div>`, null],
  ['contrast-painted', 'word half under an open window', `<div style="position:relative;padding:20px;font:16px Arial;background:linear-gradient(#fff,#fefefe)"><p id=x style="margin:0;color:#333">Weather</p><div style="position:absolute;left:0;top:0;width:300px;height:70px;background:#fff;font:17px/62px Arial;color:#ccc;text-indent:16px" aria-hidden=true>Weather today</div></div>`, null],
  ['contrast-painted', 'pale slide blurred until its turn', `<div style="opacity:.4;filter:blur(2px);font:700 20px Arial;color:#333"><p id=x>Surf class</p></div>`, 'review'],
  ['contrast-painted', 'pale slide that is not blurred', `<div style="opacity:.4;font:700 20px Arial;color:#333"><p id=x>Surf class</p></div>`, 'fail'],
  ['contrast-painted', 'word under a window that is all but clear', `<div style="position:relative;padding:20px;font:16px Arial;background:linear-gradient(#fff,#fefefe)"><p id=x style="margin:0;color:#999">Weather</p><div style="position:absolute;left:0;top:0;width:300px;height:70px;opacity:.1"><div style="height:70px;background:#246"></div></div></div>`, 'fail'],
  ['contrast-painted', 'text at the soft lower edge of a list that scrolls', `<div style="position:relative;width:300px;font:16px/24px Arial"><div style="height:120px;overflow:auto">${'<p style="margin:0;color:#333">Dry food</p>'.repeat(4)}<p id=x style="margin:0;color:#333">Tinned food</p>${'<p style="margin:0;color:#333">Treats</p>'.repeat(6)}</div><div style="position:absolute;left:0;bottom:0;width:280px;height:48px;background:linear-gradient(#fff0,#fff 80%);pointer-events:none"></div></div>`, null],
  ['contrast-painted', 'long text folded under a soft edge', `<div style="position:relative;width:300px;font:16px/24px Arial"><div style="height:120px;overflow:hidden"><p id=x style="margin:0;color:#333">${LOREM} ${LOREM} ${LOREM}</p></div><div style="position:absolute;left:0;bottom:0;width:300px;height:48px;background:linear-gradient(#fff0,#fff 80%);pointer-events:none"></div></div>`, null],
  ...[['<div><button>Continue reading</button></div>', 'review'], ['<p>Prices include tax</p>', 'fail']].map(([after, expected]) => ['contrast-painted', `faint text cut at the bottom, then ${after.replace(/<[^>]+>/g, '')}`, `<div style="height:66px;overflow:hidden;width:400px;font:16px/22px Arial"><p id=x style="margin:0;background:linear-gradient(#333,#ccc 60px);background-clip:text;color:transparent">${LOREM} ${LOREM} ${LOREM}</p></div>${after}`, expected]),
  ['contrast-painted', 'the same soft edge over text that cannot be scrolled out of it', `<div style="position:relative;width:300px;height:120px;overflow:hidden;font:16px/24px Arial">${'<p style="margin:0;color:#333">Dry food</p>'.repeat(4)}<p id=x style="margin:0;color:#333">Tinned food</p><div style="position:absolute;left:0;bottom:0;width:300px;height:48px;background:linear-gradient(#fff0,#fff 80%);pointer-events:none"></div></div>`, 'fail'],
  // The next card of a carousel that a script moves: faint at the edge until its turn. The same card in full view is faint for good.
  ...[[150, 'review'], [0, 'fail']].map(([at, expected]) => ['contrast-painted', `card under the soft edge of a carousel, ${at ? 'running past it' : 'in full view'}`, `<div style="position:relative;width:300px;height:120px;overflow:clip;font:16px/24px Arial;background:#fff"><div style="display:flex;width:900px;transform:translateX(${at}px)"><p id=x style="flex:0 0 200px;margin:0;color:#333">Swiss votes and what you need to know about all of them</p></div><div style="position:absolute;inset:0 0 0 ${at}px;background:${at ? 'linear-gradient(90deg,#fff0 30px,#fff 130px)' : '#fffc'};pointer-events:none"></div></div>`, expected]),
  ['contrast-painted', 'section that fades in once it is scrolled to', `<style>@keyframes in{from{opacity:0}to{opacity:1}}.in{animation:in 1.5s both}</style><div style="height:900px"></div><h3 id=x style="opacity:0;font:16px Arial;color:#222">Sort your savings</h3><div style="height:900px"></div><script>new IntersectionObserver(([e])=>{if(e.isIntersecting)setTimeout(()=>x.classList.add('in'),130)}).observe(x)</script>`, null],
  ['contrast-painted', 'section that fades in only half way', `<style>@keyframes in{from{opacity:0}to{opacity:.4}}.in{animation:in 1.5s both}</style><div style="height:900px"></div><h3 id=x style="opacity:0;font:16px Arial;color:#222">Sort your savings</h3><div style="height:900px"></div><script>new IntersectionObserver(([e])=>{if(e.isIntersecting)setTimeout(()=>x.classList.add('in'),130)}).observe(x)</script>`, 'fail'],
  ['contrast-painted', 'field dimmed by the sheet of an open dialog', `<style>::placeholder{color:#757575}</style><input id=x placeholder="Search products" style="${FIELD} #333"><div style="position:fixed;inset:0"><div style="position:absolute;inset:0;background:#000;opacity:.4"></div><div role=dialog aria-label=Cookies style="position:absolute;left:400px;top:300px;background:#fff;padding:40px;font:16px Arial">Cookies on this site <button>Accept</button></div></div>`, null],
  ['focus-contrast', 'control under the sheet of an open dialog', `<style>#x:focus{outline:2px solid #8a8a8a}</style><br><button id=x style="border:1px solid #333;background:#fff;padding:10px">Sort</button><div style="position:fixed;inset:0"><div style="position:absolute;inset:0;background:#000;opacity:.4"></div></div>`, null],
  ['focus-contrast', 'ring of two colours', `<style>body{background:#5c7}#x:focus{outline:2px solid #26d;box-shadow:0 0 0 2px #fff,0 0 0 6px #fff}</style><br><br><a id=x href=#a style="display:inline-block;padding:10px;color:#fff;font:16px Arial;outline-offset:2px">Coaches</a>`, null],
  ['focus-contrast', 'the same ring with the pale colour left out', `<style>body{background:#5c7}#x:focus{outline:2px solid #26d}</style><br><br><a id=x href=#a style="display:inline-block;padding:10px;color:#fff;font:16px Arial;outline-offset:2px">Coaches</a>`, 'fail'],
  ['focus-contrast', 'pale ring round a dialog that took focus', `<style>#x:focus{outline:2px solid #ddd}</style><br><dialog open aria-label=Cookies><div id=x tabindex=0 style="padding:20px;width:300px">May we use cookies? <button>Yes</button></div></dialog>`, null],
  ['focus-contrast', 'pale ring round a box that is a button', `<style>#x:focus{outline:2px solid #ddd}</style><br><div id=x tabindex=0 onclick="0" style="padding:20px;width:300px">Save the list</div>`, 'fail'],
  ['non-text-contrast', 'pale search field with words and an icon in it', `<div style="display:flex;gap:16px;width:420px;padding:16px">${ICON('#333')}<input id=x aria-label=Search placeholder="Search products" style="${FIELD} #ddd"><select aria-label=In><option>All</select></div>`, 'review'],
  ['non-text-contrast', 'pale field with only a word in it', `<input id=x aria-label=From placeholder=from style="${FIELD} #ddd">`, 'fail'],
  ['reflow-loss', 'only an empty margin past the edge', `<div style="margin:0 -20px;padding:0 24px"><p>${LOREM}</p></div>`, null],
  ['reflow-loss', 'only an empty margin past the edge, below a fixed window', `<aside style="position:fixed;bottom:0;left:0;width:570px;background:#fff"><p>Your input matters! Help us improve our services so they work better for you.</p></aside><div style="margin:0 -20px;padding:0 24px"><p>${LOREM}</p></div>`, null],
  ['reflow-loss', 'too wide, below a fixed window that is not to blame', `<aside style="position:fixed;bottom:0;left:0;width:570px;background:#fff"><p>Your input matters! Help us improve our services so they work better for you.</p></aside><div id=x style="width:900px"><p>${LOREM}</p></div>`, 'fail', '#x'],
  ['reflow-loss', 'as wide, with text past the edge', `<div id=x style="margin:0 -20px;padding:0 0 0 24px"><p style="width:350px">${LOREM}</p></div>`, 'fail', '#x, #x p'],
  ['reflow-loss', 'small link gone, the heading leads there too', `<style>@media(max-width:600px){#x{display:none}}</style><h2><a href="/columns">Columns</a></h2><p>${LOREM}</p><a id=x href="/columns">More on this</a>`, null],
  ['reflow-loss', 'small link gone, the heading leads elsewhere', `<style>@media(max-width:600px){#x{display:none}}</style><h2><a href="/columns">Columns</a></h2><p>${LOREM}</p><a id=x href="/archive">More on this</a>`, 'fail'],
  ['reflow-loss', 'a shorter wording takes its place', `<style>#s{display:none}@media(max-width:600px){#x{display:none}#s{display:block}}</style><div><p id=x>Up to 45% off. More choice. More gifts for you.</p><p id=s>45% off. More choice.</p></div><p>${LOREM}</p>`, null],
  ['reflow-loss', 'something else takes its place', `<style>#s{display:none}@media(max-width:600px){#x{display:none}#s{display:block}}</style><div><p id=x>Up to 45% off. More choice. More gifts for you.</p><p id=s>Get our app</p></div><p>${LOREM}</p>`, 'fail'],
  ...[['', null], [' inert', 'fail'], ['', 'review', 'hidden']].map(([inert, expected, overflow = 'auto']) => ['reflow-loss', `arrow gone from a row that slides${inert && ', whose later items are inert'}${overflow === 'hidden' ? ' when dragged' : ''}`, `<style>@media(max-width:600px){#x{display:none}}</style><section><ul style="display:flex;overflow-x:${overflow};padding:0;list-style:none">${[1, 2, 3, 4, 5].map((n) => `<li style="flex:0 0 260px"${n > 1 ? inert : ''}><a href="/v${n}">Film ${n}</a></li>`).join('')}</ul><button id=x aria-label=Next>&gt;</button></section><p>${LOREM}</p>`, expected]),
  ...[['Next', null], ['Share', 'fail']].map(([word, expected]) => ['reflow-loss', `second of two slides, with a button that says ${word}`, `<style>.view{overflow:hidden}.row{display:flex;width:600px}.row>div{flex:0 0 280px}</style><section style="font:16px Arial"><div class=view><div class=row>${['Ferns for a shady room', 'Pots made of red clay'].map((n, i) => `<div><p${i ? ' id=x' : ''} style="margin:0">${n}</p></div>`).join('')}</div></div><button>${word}</button></section>`, expected]),
  ...[['', null], ['@media(max-width:600px){.go{display:none}}', 'fail']].map(([css, expected]) => ['reflow-loss', `next slide cut by the edge, arrows ${css ? 'gone' : 'there'}`, `<style>.view{overflow:hidden}.row{display:flex;width:900px}.row>div{flex:0 0 280px}${css}</style><section><button class=go aria-label=Next>&gt;</button><div class=view><div class=row>${['One', 'Two', 'Three'].map((n, i) => `<div><div><div><div><div><div><div><p${i === 1 ? ' id=x' : ''} style="margin:0;white-space:nowrap">Plan ${n} for travellers</p></div></div></div></div></div></div></div>`).join('')}</div></div></section>`, expected]),
  ['reflow-loss', 'text folded behind a button', `<div style="max-height:90px;overflow:hidden"><p id=x style="margin:0;line-height:22px">${LOREM} ${LOREM} ${LOREM}</p></div><div><button>Continue reading</button></div>`, 'review'],
  ['reflow-loss', 'text cut with no button to unfold it', `<div style="max-height:90px;overflow:hidden"><p id=x style="margin:0;line-height:22px">${LOREM} ${LOREM} ${LOREM}</p></div><p>Prices include tax</p><div><button>Subscribe</button></div>`, 'fail'],
  ['contrast-states', 'hover turns the button pale', `<style>#x{color:#fff;background:#05c;border:0;padding:12px;font:16px Arial}#x:hover{background:#9cf}</style><button id=x>Add to basket</button>`, 'fail'],
  ['contrast-states', 'hover turns the button darker', `<style>#x{color:#fff;background:#05c;border:0;padding:12px;font:16px Arial}#x:hover{background:#037}</style><button id=x>Add to basket</button>`, null],
  ['contrast-dark', 'dark theme forgets a colour', `<style>body{font:16px Arial}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}}#x{color:#444}</style><p>${LOREM}</p><p id=x>Prices include tax</p>`, 'fail'],
  ['contrast-dark', 'complete dark theme', `<style>body{font:16px Arial}#x{color:#444}@media(prefers-color-scheme:dark){body{background:#111;color:#eee}#x{color:#bbb}}</style><p>${LOREM}</p><p id=x>Prices include tax</p>`, null],
  ['non-text-contrast', 'pale field border', `<label>Email<br><input id=x style="${FIELD} #ddd"></label>`, 'fail'],
  ['non-text-contrast', 'dark field border', `<label>Email<br><input id=x style="${FIELD} #777"></label>`, null],
  ['non-text-contrast', 'box-shadow border', `<label>Email<br><input id=x style="${FIELD} transparent;box-shadow:0 0 0 1px #555"></label>`, null],
  ['non-text-contrast', 'underline only', `<label>Email<br><input id=x style="${FIELD} transparent;border-bottom-color:#555"></label>`, null],
  ['non-text-contrast', 'border on the wrapper', `<label>Email<br><span style="display:inline-block;border:1px solid #666;padding:2px"><input id=x style="${FIELD} transparent"></span></label>`, null],
  ['non-text-contrast', 'filled field', `<div style="background:#234;padding:20px"><input id=x style="${FIELD} transparent" aria-label=Email></div>`, null],
  ['non-text-contrast', 'pale tick box', `<label><input id=x type=checkbox style="appearance:none;width:20px;height:20px;border:1px solid #ddd"> I agree</label>`, 'fail'],
  ['non-text-contrast', 'browser tick box and disabled field', `<label><input type=checkbox> I agree</label><input disabled style="${FIELD} #eee">`, null],
  ['non-text-contrast', 'pale icon button', `<button id=x aria-label=Menu style="border:0;background:#fff;padding:10px">${ICON('#ccc')}</button>`, 'fail'],
  ['non-text-contrast', 'dark icon button', `<button id=x aria-label=Menu style="border:0;background:#fff;padding:10px">${ICON('#444')}</button>`, null],
  ['non-text-contrast', 'pale icon beside words', `<button id=x style="border:0;background:#fff;padding:10px">${ICON('#ccc')} Menu</button>`, null],
  ['focus-contrast', 'pale focus ring', `<style>#x:focus{outline:2px solid #ddd}</style><br><button id=x style="border:1px solid #333;background:#fff;padding:10px">Save</button>`, 'fail'],
  ...[['#e5007d', 'review'], ['#3f3f60', 'fail']].map(([ring, expected]) => ['focus-contrast', `ring in ${ring} round a white button on a dark bar`, `<style>#x:focus{outline:6px solid ${ring}}</style><div style="background:#313147;padding:40px"><button id=x style="border:0;background:#fff;padding:10px">Decline cookies</button></div>`, expected]),
  ['focus-contrast', 'pale ring right against a dark button', `<style>#x:focus{outline:4px solid #ddd}</style><br><button id=x style="border:0;background:#123;color:#fff;padding:10px">Save</button>`, 'fail'],
  ['focus-contrast', 'dark focus ring', `<style>#x:focus{outline:2px solid #05c}</style><br><button id=x style="border:1px solid #333;background:#fff;padding:10px">Save</button>`, null],
  ['focus-contrast', 'cards over see-through radios, no mark on focus', '<style>.pick{position:relative;display:inline-block;width:200px;padding:20px;border:1px solid #555;font:16px Arial}.pick input{position:absolute;opacity:0;left:0;top:0;width:100%;height:100%}.pick input:checked~b{color:#060}</style><fieldset><div class=pick><input type=radio name=p id=x aria-label=Clay><b>Clay</b></div><div class=pick><input type=radio name=p aria-label=Tin><b>Tin</b></div></fieldset>', 'fail'],
  ['focus-contrast', 'cards over see-through radios, the card is marked', '<style>.pick{position:relative;display:inline-block;width:200px;padding:20px;border:1px solid #555;font:16px Arial}.pick input{position:absolute;opacity:0;left:0;top:0;width:100%;height:100%}.pick input:checked~b{color:#060}.pick:focus-within{outline:3px solid #05c}</style><fieldset><div class=pick><input type=radio name=p id=x aria-label=Clay><b>Clay</b></div></fieldset>', null],
  ['focus-contrast', 'clipped file field, plain label', '<style>#x{position:absolute;width:1px;height:1px;overflow:hidden;clip:rect(0 0 0 0)}label{display:inline-block;padding:12px;background:#05c;color:#fff}</style><input type=file id=x><label for=x>Choose a photo</label>', 'fail'],
  ['focus-contrast', 'clipped switch, marked far away by :has and by a script', '<style>input{position:absolute;width:1px;height:1px;clip-path:inset(50%)}label{display:inline-block;padding:12px}main:has(#x:focus-visible) h2{text-decoration:underline}</style><main><h2>Alerts</h2><input type=checkbox id=x><label for=x>Email</label><input type=checkbox id=y onfocus="z.hidden=false" onblur="z.hidden=true"><label for=y class=b>Text</label><i id=z hidden>You are here</i></main>', null],
  ['focus-contrast', 'the ring of the browser', `<br><button id=x>Save</button>`, null],
  ['resize-text', 'font sized by the window', `<p id=x style="font-size:1.4vw">${LOREM}</p><p>${LOREM}</p>`, 'fail'],
  ['resize-text', 'fluid font with a rem part', `<h1 id=x style="font-size:clamp(1.5rem,1rem + 2vw,3rem)">Winter sale</h1><p>${LOREM}</p>`, null],
  ['resize-text', 'fixed height cuts wrapped text', `<div style="width:50%"><p id=x style="height:44px;line-height:22px;overflow:hidden;font-size:16px">${LOREM}</p></div>`, 'fail'],
  ['resize-text', 'box that grows', `<div style="width:50%"><p id=x style="min-height:44px;line-height:22px;overflow:hidden;font-size:16px">${LOREM}</p></div>`, null],
  ['reflow-loss', 'fixed width', `<div id=x style="width:900px"><p>${LOREM}</p></div>`, 'fail'],
  ['reflow-loss', 'price hidden on small screens', `<style>@media(max-width:600px){#x{display:none}}</style><h1>Desk lamp</h1><p>${LOREM}</p><button id=x>Check delivery date</button>`, 'fail'],
  ...[['<a href="/fern">Six months of ferns</a>', 'review'], ['Six months of ferns', 'fail']].map(([title, expected]) => ['reflow-loss', `first lines of an article gone, ${expected === 'fail' ? 'with no link to the rest' : 'its title leads to them'}`, `<style>@media(max-width:600px){#x{display:none}}</style><p>${LOREM}</p><article><h2>${title}</h2><div id=x>It has been half a year since the first fern came to our shop.</div></article>`, expected]),
  ['reflow-loss', 'text runs off a page that hides it', `<style>body{overflow-x:hidden}</style><p id=x style="white-space:nowrap">${LOREM}</p>`, 'fail'],
  ['reflow-loss', 'wide table in its own scroller, menu behind a button', `<style>#m{display:none}@media(max-width:600px){nav{display:none}#m{display:block}}</style><nav><a href=#a>Prices</a></nav><button id=m aria-expanded=false>Menu</button><div style="overflow-x:auto"><table style="width:900px"><tr><td>${LOREM}</td></tr></table></div><p>${LOREM}</p>`, null],
  ['visual-order', 'steps drawn in reverse', `<ol style="display:flex;flex-direction:column-reverse;list-style:none"><li>3 Pay</li><li>2 Address</li><li>1 Basket</li></ol>`, 'fail', 'ol'],
  ['visual-order', 'text read out before its heading', `<div style="display:flex;flex-direction:column"><p id=x style="order:2">${LOREM}</p><h2 style="order:1">Delivery</h2></div>`, 'fail'],
  ['visual-order', 'small line above the heading', `<div style="display:flex;flex-direction:column"><h2 style="order:2">Delivery</h2><p style="order:1">New</p><p style="order:3">${LOREM}</p></div>`, null],
  ['visual-order', 'fields in columns', `<form style="columns:2;width:600px"><p><input aria-label=a><p><input aria-label=b><p><input aria-label=c><p><input aria-label=d></form>`, null],
  ['visual-order', 'field shown above the one before it', `<form style="display:grid"><input aria-label=City style="order:2"><input id=x aria-label=Street style="order:1"></form>`, 'fail'],
  ['colour-alone', 'link told by colour', `<p style="color:#333">Read <a id=x href=#a style="color:#246;text-decoration:none">the returns policy</a> before you send anything back to us.</p>`, 'fail'],
  ['colour-alone', 'underlined, bold, and brighter links', `<p style="color:#333">Read <a href=#a style="color:#246">the policy</a> or <a href=#b style="color:#246;text-decoration:none;font-weight:700">the terms</a> before you send anything back to us.</p><p style="color:#000">Or call <a href=#c style="color:#08f;text-decoration:none">our help desk</a> about your order today.</p>`, null],
  ['colour-alone', 'state shown by a dot', `<table><tr><th>Server<th>State<tr><td>A<td><span id=x style="display:block;width:12px;height:12px;border-radius:6px;background:#0a0"></span><tr><td>B<td><span style="display:block;width:12px;height:12px;border-radius:6px;background:#d00"></span></table>`, 'fail'],
  ['colour-alone', 'dot with a word', `<table><tr><th>Server<th>State<tr><td>A<td><span style="display:inline-block;width:12px;height:12px;background:#0a0"></span> Up<tr><td>B<td><span style="display:inline-block;width:12px;height:12px;background:#d00"></span> Down</table>`, null],
  ['colour-alone', 'required fields in red', `<form><p id=x>Fields in red are required.</p><label style="color:#c00">Name <input></label><label>Phone <input></label></form>`, 'fail'],
  ['colour-alone', 'entries in green, explained in words only', `<style>li{color:#222}li.a{color:#070}</style><p>Beds listed in green are free.</p><ul><li>Bed 4, window</li><li id=x class=a>Bed 7, door</li><li>Bed 9, window</li><li>Bed 12, door</li><li>Bed 15, window</li></ul>`, 'fail'],
  ['colour-alone', 'entries in green, and each says so', `<style>li{color:#222}li.a{color:#070}</style><p>Beds listed in green are free.</p><ul><li>Bed 4, window</li><li class=a>Bed 7, door, free</li><li>Bed 9, window</li><li>Bed 12, door</li><li>Bed 15, window</li></ul>`, 'none'],
  ['colour-alone', 'red rows with nothing to explain them', `<table><tr><th>Room<th>Floor${[['Oak', 2, 1], ['Elm', 1], ['Ash', 2], ['Fir', 1, 1], ['Yew', 3], ['Bay', 2], ['Box', 1]].map(([a, b, red], i) => `<tr${red ? ' style="color:#a00"' : ''}${i ? '' : ' id=x'}><td>${a}<td>${b}`).join('')}</table>`, 'fail'],
  ['colour-alone', 'one red cell, one shaded row', `<table><tr><td>Oak<td>12<tr><td>Elm<td style="color:#b00" id=y>19<tr><td>Ash<td>14<tr><td>Fir<td>30<tr><td>Yew<td>11</table><table><tr><td>Oak<tr style="background:#eef"><td>Elm<tr><td>Ash<tr><td>Fir<tr><td>Yew</table>`, null],
  ['colour-alone', 'red rows with a sign, bold, a status word, a line through, or stripes', `${[['<td>-4', '<td>9'], ['<td><b>4</b>', '<td>9'], ['<td>Closed', '<td>Fine'], ['<td><s>4</s>', '<td>9']].map(([red, plain]) => `<table>${[1, 0, 0, 1, 0, 0, 0].map((r, i) => `<tr${r ? ' style="color:#b00"' : ''}><td>Room ${i}${r ? red : plain}`).join('')}</table>`).join('')}<table>${[0, 1, 0, 1, 0].map((r, i) => `<tr style="${r ? 'background:#fdd' : ''}"><td>Room<td>${i}`).join('')}</table>`, 'none'],
  ['colour-alone', 'menu with one red command, legend of its own colours', `<ul><li><a href=#a>Rename</a></li><li><a href=#b>Move</a></li><li><a href=#c>Copy</a></li><li><a href=#d style="color:#b00">Erase</a></li><li><a href=#e>Print</a></li></ul><ul><li style="color:#b00">North<li style="color:#070">South<li style="color:#00b">East<li style="color:#707">West</ul>`, null],
  ['colour-alone', 'calendar with days in orange, explained by a swatch', `<p><span style="display:inline-block;width:12px;height:12px;background:#f90"></span> Market</p><table>${[0, 1, 2, 3].map((w) => `<tr>${[1, 2, 3, 4, 5, 6, 7].map((d) => { const n = w * 7 + d; return `<td${n === 3 ? ' id=x' : ''}${[3, 11, 20].includes(n) ? ' style="background:#f90"' : ''}>${n}`; }).join('')}`).join('')}</table>`, 'fail'],
  ['flashing', 'fast flash', `<style>@keyframes f{0%,49%{background:#000}50%,100%{background:#fff}}#x{width:700px;height:400px;animation:f .2s infinite}</style><div id=x></div>`, 'fail'],
  ['flashing', 'slow pulse and a small blink', `<style>@keyframes f{0%,49%{background:#000}50%,100%{background:#fff}}#x{width:700px;height:400px;animation:f 1s infinite}#s{width:30px;height:30px;animation:f .2s infinite}</style><div id=x></div><div id=s></div>`, null],
  ['text-overlap', 'widened text cut by a parent', `<div style="height:20px;width:700px;overflow:hidden;font:16px/20px Arial"><span id=x style="display:block">${LOREM}</span></div>`, 'fail'],
  ['text-overlap', 'widened text runs into the next', `<div style="position:relative;font:16px Arial"><span id=x style="position:absolute;left:0;white-space:nowrap">Delivery in two days</span><span id=y style="position:absolute;left:160px;white-space:nowrap">Free returns</span></div>`, 'fail', '#x, #y'],
  ['text-overlap', 'printed over each other', `<div style="position:relative;font:16px Arial"><p id=x style="margin:0">Delivery in two days</p><p id=y style="margin:0;position:absolute;top:3px;left:0">Order before noon</p></div>`, 'review', '#x, #y'],
  ['text-overlap', 'card over a letter used as decoration, menu over text', `<div style="position:relative;font:16px Arial"><p style="margin:0">${LOREM}</p><div style="position:absolute;top:0;left:0;background:#fff;padding:9px">Menu item</div></div>`, null],
];

const only = process.argv[2];
const browser = await chromium.launch();
let failed = 0;
const started = Date.now();
const queue = cases.filter((c) => !only || `${c[0]} ${c[1]}`.includes(only));
const total = queue.length;
async function worker() {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 }, colorScheme: 'light' });
  for (let next = queue.shift(); next; next = queue.shift()) {
    const [id, name, html, expected, at = '#x'] = next;
    const page = await context.newPage();
    try {
      await page.setContent(`<!doctype html><html lang=en><title>t</title><body>${html}`);
      const rule = rules.find((r) => r.id === id) ?? rules.find((r) => r.id === 'other-screens');
      const before = rule.mutates ? '' : await page.content();
      const found = await rule.run(page, { signal: new AbortController().signal });
      const told = JSON.stringify(found, null, 1);
      for (const f of found) assert.equal(await page.locator(f.selector).count(), 1, `${f.selector} finds one element`);
      if (expected === 'none') assert.deepEqual(found, [], 'expected nothing at all');
      else if (expected) {
        const hits = await Promise.all(found.filter((f) => f.certainty === expected).map((f) => page.locator(f.selector).evaluate((el, sel) => el.matches(sel), at)));
        assert.ok(hits.includes(true), `expected a ${expected} at ${at}, got ${told}`);
        if (expected === 'review') assert.deepEqual(found.filter((f) => f.certainty === 'fail'), [], 'expected no failure beside it');
      } else assert.deepEqual(found.filter((f) => f.certainty === 'fail'), [], 'expected no failure');
      if (!rule.mutates) assert.equal((await page.content()).replace(' class="in"', ''), before, 'the page is left as it was');
    } catch (err) {
      failed += 1;
      console.log(`FAILED ${id}: ${name}\n  ${err.message.slice(0, 900)}`);
    } finally { await page.close(); }
  }
  await context.close();
}
await Promise.all(Array.from({ length: 4 }, worker));
{
  const page = await browser.newPage();
  await page.setContent('<p>Text</p><button>Save</button>');
  for (const id of ['contrast-painted', 'other-screens']) for (const [signal, told] of [[AbortSignal.abort(), true], [undefined, undefined]]) assert.equal((await rules.find((r) => r.id === id).run(page, { signal })).incomplete, told, `${id} says when it stops short`);
}
await browser.close();
console.log(`${total - failed}/${total} passed in ${((Date.now() - started) / 1000).toFixed(1)} s`);
process.exitCode = failed ? 1 : 0;
