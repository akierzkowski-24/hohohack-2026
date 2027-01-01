// node contrib/e2e-to-be-accessible/rules/opened.test.mjs [part of a test name]
// Every rule on pages with one barrier each and on innocent pages that look the same. A good page must get no `fail` from any rule.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rules } from './opened.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const CSS = '<style>body{font:16px sans-serif;margin:20px}button,a{padding:8px;margin:6px}[hidden]{display:none!important}.dim{position:fixed;inset:0;background:rgba(0,0,0,.5)}.win{position:fixed;top:150px;left:300px;width:360px;background:#fff;padding:20px}.pop{position:absolute;background:#fff;border:1px solid #888;padding:10px;width:260px}.card{position:relative;width:220px;padding:12px;border:1px solid #ccc}</style>';
const wrap = (body) => `<!doctype html><html lang=en><title>Test</title>${CSS}<h1>Garden shop</h1><main>${body}</main></html>`;
const LINKS = '<p>' + ['One', 'Two', 'Three', 'Four', 'Five', 'Six'].map((n) => `<a href="/${n}">${n}</a>`).join('') + '</p>';
const TEXT = '<p>Ferns like shade and damp soil. Water them twice a week and keep them out of the sun.</p>'.repeat(4);

const win = (attrs, inner = '<h2 id=wt>Delivery</h2><button id=day>Monday</button><button id=x>Close</button>') => `<div class=dim id=m hidden></div><div class=win id=w ${attrs} hidden>${inner}</div>`;
const winJs = (focus) => `<script>const set=v=>{m.hidden=w.hidden=!v;if(v){${focus ? 'day.focus()' : ''}}else o.focus()};o.onclick=()=>set(true);x.onclick=()=>set(false);onkeydown=e=>{if(e.key==='Escape')set(false)}</script>`;
const byButton = (attrs, focus, inner) => `<button id=o>Delivery options</button>${LINKS}${win(attrs, inner)}${winJs(focus)}`;
const toggle = (button, js, panel = '<div id=p hidden>Clay pots, 20 cm</div>') => `${button}${panel}<script>b.onclick=()=>{p.hidden=!p.hidden;${js}}</script>`;
const hoverBox = (extra, js = '') => `<style>#t .pop{display:none}#t:hover .pop${extra}{display:block}</style><div id=t style="position:relative;width:120px"><a href="/ferns">Ferns</a><div class=pop id=p><a href="/tall">Tall ferns</a><a href="/low">Low ferns</a></div></div>${TEXT}${js}`;
const jsHover = (esc) => `<div id=t style="position:relative;width:120px"><button id=b>Hardiness</button><div class=pop id=p hidden>Down to minus ten degrees</div></div>${TEXT}<script>const s=v=>()=>{p.hidden=!v};t.onmouseenter=t.onfocusin=s(1);t.addEventListener('focusin',s(1));t.addEventListener('focusout',s(0));t.onmouseleave=s(0);${esc ? "onkeydown=e=>{if(e.key==='Escape')p.hidden=true}" : ''}</script>`;
const card = (css) => `<style>.card button{visibility:hidden}.card:hover button{visibility:visible}${css}</style><div class=card><a href="/fern">Fern</a><button type=button>Quick view</button></div>`;
const photos = (next) => `<div class=card><div id=s style="height:80px;background:#cfc">Photo 1</div>${next}</div><script>let n=1;const go=()=>{s.textContent='Photo '+(n+=1);s.className='p'+n};for(const e of document.querySelectorAll('.go'))e.onclick=ev=>{ev.preventDefault();ev.stopPropagation();go()}</script>`;
const set = (names, state, extra = '') => `<div id=g>${names.map((n, i) => `<button type=button ${state && !i ? `${state}=true` : ''} style="background:${i ? '#fff' : '#cfc'}">${n}</button>`).join('')}</div>${extra}<script>{const B=[...g.children];B.forEach(b=>b.onclick=()=>B.forEach(o=>{o.style.background=o===b?'#cfc':'#fff';${state ? `o.setAttribute('${state}',o===b)` : ''}}))}</script>`;
const search = (field, list, keys, tag = 'div') => `<label for=q>Search plants</label><input id=q type=search autocomplete=off ${field}><br><div id=l class=pop ${list} hidden><${tag} class=i style="cursor:pointer">Parsley</${tag}><${tag} class=i style="cursor:pointer">Parsnip</${tag}></div>${LINKS}<div id=say role=status></div>
<script>const I=[...document.querySelectorAll('.i')];let at=-1;q.oninput=()=>{l.hidden=!q.value;${keys === 'status' ? "say.textContent='2 suggestions'" : ''}};I.forEach(i=>i.onclick=()=>{q.value=i.textContent;l.hidden=true});${keys ? "q.onkeydown=e=>{if(e.key==='ArrowDown'){at=(at+1)%2;I.forEach((i,n)=>i.style.background=n===at?'#cfc':'')}if(e.key==='Enter'&&at>=0)I[at].click()}" : ''}</script>`;
const filter = (count, js = '') => `<label><input type=checkbox id=f> Shade</label><label><input type=checkbox> Sun</label>${count}<script>f.onchange=()=>setTimeout(()=>{c.textContent=f.checked?'12 plants found':'48 plants found';${js}},80)</script>`;
const pager = (tag, now, extra = '') => `<div class=pagination>${[1, 2, 3, 4].map((n) => `<${tag} ${tag === 'a' ? `href="/list?page=${n}"` : 'type=button'} style="font-weight:${n === 1 ? 700 : 400}" ${n === 1 ? now : ''}>${n}${n === 1 ? extra : ''}</${tag}>`).join('')}</div>`;

// React keeps an element's handlers in a property of it and listens at the root of the page.
const react = (id, props, types) => `<script>${id}.__reactProps$x={${props}};for(const t of ${JSON.stringify(types)})document.addEventListener(t,e=>{for(let n=e.target;n;n=n.parentElement){const h=n.__reactProps$x?.['on'+t];if(h)h(e)}},true)</script>`;
const arrow = (extra) => `<style>.go{visibility:hidden}.card:hover .go{visibility:visible}</style>${photos('<a href="/hostel">Garden hostel <span class=go style="cursor:pointer;display:inline-block;width:30px;height:30px">›</span></a>')}${extra}`;
const flyout = (js) => `<style>.pop{display:none}#t:hover>.pop,li:hover>.pop,li.on>.pop{display:block}li{width:120px;position:relative}li .pop{left:120px;top:0}</style><nav><div id=t style="width:120px"><button id=b aria-expanded=false>Shop</button><ul class=pop id=p style="margin:0;padding:0;list-style:none"><li id=i><a href="/pots" id=a>Pots</a><div class=pop id=sub><a href="/clay">Clay</a><a href="/stone">Stone</a><a href="/zinc">Zinc</a></div></li><li><a href="/soil">Soil</a></li><li><a href="/seeds">Seeds</a></li><li><a href="/tools">Tools</a></li></ul></div></nav><script>b.onclick=()=>{const v=p.style.display!=='block';p.style.display=v?'block':'';b.setAttribute('aria-expanded',v)};${js}</script>`;
const tip = (js) => `<button id=b>Drainage</button><div class=pop id=p hidden>How fast water runs off</div>${TEXT}<script>const s=v=>()=>{p.hidden=!v};b.onmouseenter=s(1);b.onmouseleave=s(0);b.onkeydown=e=>{if(e.key==='Enter'){p.hidden=!p.hidden;e.preventDefault()}};onkeydown=e=>{if(e.key==='Escape')p.hidden=true};${js}</script>`;

const bubble = (css, extra = '') => `<style>.t{position:relative;display:inline-block}.tip{position:absolute;top:100%;left:0;width:220px;background:#222;color:#fff;padding:8px;visibility:hidden}${css}</style><span class=t id=w><button id=b aria-describedby=tip>Hardiness</button><span class=tip id=tip role=tooltip>Survives frost to minus ten</span></span><p>Plant it in spring, in a sunny place.</p>${extra}`;
const BY_HAND = "<script>for(const t of ['mouseenter','focusin'])w.addEventListener(t,()=>w.classList.add('on'));for(const t of ['mouseleave','focusout'])w.addEventListener(t,()=>w.classList.remove('on'));document.addEventListener('keydown',e=>{if(e.key==='Escape')w.classList.remove('on')})</script>";
const tile = (css) => `<style>.t{position:relative;width:300px;height:300px;background:#eee}#b{position:absolute;left:0;bottom:0;visibility:hidden;margin:0}${css}</style><div class=t onmouseenter="0"><p>Fern</p><button id=b>Water it</button></div>`;

const bad = [
  ['tooltip that runs away', 'hover-content', bubble('.tip{top:calc(100% + 30px)}.t.on .tip{visibility:visible;pointer-events:none}', BY_HAND)],
  ['tooltip for the mouse only', 'hover-only', bubble('.t:hover .tip{visibility:visible}')],
  ['button on a tile that flees the pointer', 'hover-content', tile('.t:hover:not(:has(#b:hover)) #b,#b:focus{visibility:visible}')],
  ['menu on a link, for the mouse only', 'hover-only', '<style>#m{display:none;position:absolute;background:#fff}#l:hover #m{display:block}</style><ul><li id=l><a href="/about">About</a><div id=m><a href="/pots">Pots</a><a href="/seeds">Seeds</a></div></li></ul>', 'review'],
  ['window with no role, on a black cover', 'dialog-role', `${LINKS}<div class=dim style="background:rgb(0,0,0);opacity:.4"></div><div class=win tabindex=-1 id=w><p>Join our club</p><button>Tell me more</button></div><script>w.focus()</script>`],
  ['menu on a div, hover, React', 'hover-only', `<div id=t style="cursor:pointer;width:150px">Categories</div><div class=pop id=p hidden><a href="/pots">Pots</a><a href="/soil">Soil</a></div>${TEXT}${react('t', 'onMouseEnter(){p.hidden=false},onmouseover(){p.hidden=false}', ['mouseover'])}<script>document.addEventListener('mouseover',e=>{if(e.target!==t&&!p.contains(e.target))p.hidden=true})</script>`],
  ['arrow in a card that waits for the mouse', 'mouse-only', arrow('')],
  ['field that opens a window', 'opened-name', byButton('role=dialog aria-modal=true aria-labelledby=wt', true, '<h2 id=wt>Guests</h2><button id=day aria-label=""><svg width=16 height=16 aria-hidden=true></svg></button><button id=x>Close</button>').replace('<button id=o>Delivery options</button>', '<input id=o readonly aria-label=Guests value="2 guests">')],
  ['suggestions in a field that is filled in', 'suggestions-silent', search('value=London', '', 'arrows').replace('l.hidden=!q.value', "l.hidden=!q.value.startsWith('p')")],
  ['count beside a slider that speaks', 'count-silent', filter('<p id=c>48 plants found</p><div class=carousel aria-live=polite id=s>Slide 1</div>', "s.textContent='Slide 2'")],
  ['menu in a menu, for the mouse only', 'hover-only', flyout(''), 'review'],
  ['tooltip inside its button', 'toggle-state', '<button id=b aria-label=Drainage>Drainage<span id=p class=pop hidden>How fast the water runs off</span></button><script>b.onclick=()=>{p.hidden=!p.hidden}</script>'],
  ['field that opens a calendar on focus', 'opened-name', '<input id=o readonly aria-label=Dates value="24 to 27"><div id=p hidden>December <button type=button><svg width=16 height=16 aria-hidden=true></svg></button></div><script>o.onfocus=()=>{p.hidden=false};onkeydown=e=>{if(e.key==="Escape")p.hidden=true}</script>'],
  ['menu under a cookie window that comes late', 'hover-dismiss', `${jsHover(false)}<div id=m class=dim hidden style="z-index:8"></div><div id=w class=win role=dialog aria-label=Privacy hidden style="z-index:9"><h2>We use cookies</h2><button id=no>Reject all</button></div><script>t.addEventListener('mouseenter',()=>{setTimeout(()=>{m.hidden=w.hidden=false;no.focus()},120)},{once:true});no.onclick=()=>{m.hidden=w.hidden=true}</script>`],
  ['menu beside one whose layer fades slowly', 'hover-only', `<nav><button id=b>Club</button><div class=pop id=c hidden>Join the garden club</div><div id=t style="cursor:pointer;width:150px">Categories</div><div class=pop id=p hidden style="top:200px"><a href="/pots">Pots</a><a href="/soil">Soil</a></div></nav><div id=m hidden style="position:fixed;inset:0;z-index:9"></div>${TEXT}<script>b.onmouseenter=()=>{c.hidden=false};b.onmouseleave=()=>{c.hidden=true;m.hidden=false;setTimeout(()=>{m.hidden=true},600)};t.onmouseenter=()=>{p.hidden=false};t.onmouseleave=()=>{p.hidden=true}</script>`],
  ['tooltip that waits for Enter', 'toggle-state', tip(''), 'review'],
  ['slide numbers that are links without an address', 'mouse-only', photos('<a class=go style="cursor:pointer;padding:6px">2</a>')],
  ['window with no role, by itself', 'dialog-role', `${LINKS}<div class=dim></div><div class=win tabindex=-1 id=w><p>Join our club</p><button>Tell me more</button></div><script>w.focus()</script>`],
  ['window with no role, by a button', 'dialog-role', byButton('', true)],
  ['window with no role, inside its cover', 'dialog-role', `<button id=o>Sizes</button><div class=dim id=m hidden><div style="background:#fff;margin:80px auto;width:300px"><p>Size guide</p><button id=x>Close</button></div></div><script>o.onclick=()=>{m.hidden=false;x.focus()};x.onclick=()=>{m.hidden=true;o.focus()}</script>`],
  ['dialog with no name, by itself', 'dialog-name', '<section class=win role=dialog tabindex=0><div>Cookie policy</div><button>Settings</button></section>'],
  ['dialog with no name, native', 'dialog-name', '<button id=o>Sizes</button><dialog id=d><p>Size guide</p><button id=x>Close</button></dialog><script>o.onclick=()=>d.showModal();x.onclick=()=>d.close()</script>'],
  ['dialog with a broken name', 'dialog-name', byButton('role=dialog aria-modal=true aria-labelledby=nowhere', true)],
  ['focus stays behind, by a button', 'dialog-focus', byButton('role=dialog aria-modal=true aria-labelledby=wt', false)],
  ['focus stays behind, by itself', 'dialog-focus', `${LINKS}<div class=dim></div><div class=win role=dialog aria-label=Privacy><p>We care</p><button>Tell me more</button></div>`],
  ['focus stays behind two windows', 'dialog-focus', `${LINKS}<div class=dim></div><div role=dialog aria-label=Cookies style="position:fixed;left:0;right:0;bottom:0;background:#fff"><p>We use cookies</p><button>Tell me more</button></div><div class=win role=dialog aria-label=News inert><label>Email <input id=e></label><button>Join our club</button><button>Terms</button></div>`],
  ['focus stays behind, window before it', 'dialog-focus', `${win('role=dialog aria-modal=true aria-label=Delivery')}<button id=o>Delivery options</button>${LINKS}${winJs(false)}`],
  ['close button with no name', 'opened-name', toggle('<button id=b aria-expanded=false>Menu</button>', "b.setAttribute('aria-expanded',!p.hidden)", '<div id=p hidden>Pots <button><svg width=16 height=16 aria-hidden=true><path d="M0 0L16 16"/></svg></button></div>')],
  ['empty label in a window', 'opened-name', byButton('role=dialog aria-modal=true aria-labelledby=wt', true, '<h2 id=wt>Guests</h2><button id=day aria-label="">+</button><button id=x>Close</button>').replace('>+<', '><span aria-hidden=true>+</span><')],
  ['icon link with no name', 'opened-name', toggle('<button id=b aria-expanded=false>Note</button>', "b.setAttribute('aria-expanded',!p.hidden)", '<div id=p hidden>Legal note <a href="#"><i aria-hidden=true>x</i></a></div>')],
  ['toggle with no state', 'toggle-state', toggle('<button id=b>Sizes</button>', '')],
  ['toggle that is a link', 'toggle-state', toggle('<a href="#" id=b>Price lists</a>', 'return false')],
  ['toggle that stays collapsed', 'toggle-state', toggle('<button id=b aria-expanded=false>Sizes</button>', '')],
  ['collapsed, but in full view', 'toggle-state', '<button id=b aria-expanded=false>Coach</button><ul><li>London to Paris</li><li>London to Rome</li></ul><script>b.onclick=()=>b.setAttribute("aria-expanded",b.getAttribute("aria-expanded")!=="true")</script>'],
  ['hover panel in CSS', 'hover-dismiss', hoverBox('')],
  ['hover panel in script', 'hover-dismiss', jsHover(false)],
  ['hover tooltip on a word', 'hover-dismiss', `<style>.tooltip .pop{visibility:hidden}.tooltip:hover .pop{visibility:visible}</style><span class=tooltip style="position:relative" tabindex=0 role=button>pH<span class=pop>How sour the soil is</span></span>${TEXT}`],
  ['button only on hover', 'hover-only', card('')],
  ['menu on a div, hover', 'hover-only', `<div id=t style="cursor:pointer;width:150px">Categories<div class=pop id=p hidden><a href="/pots">Pots</a><a href="/soil">Soil</a></div></div>${TEXT}<script>t.onmouseenter=()=>{p.hidden=false};t.onmouseleave=()=>{p.hidden=true}</script>`],
  ['button only on hover, display', 'hover-only', '<style>.card button{display:none}.card:hover button{display:inline}</style><div class=card><a href="/fern">Fern</a><button type=button>Compare</button></div>'],
  ['div that opens something', 'mouse-only', '<div id=d style="cursor:pointer;width:100px">Care tips</div><p id=p hidden>Water it</p><script>d.onclick=()=>{p.hidden=!p.hidden}</script>'],
  ['arrow in a card link', 'mouse-only', photos('<a href="/hostel">Garden hostel <span class=go style="cursor:pointer;display:inline-block;width:30px;height:30px">›</span></a>')],
  ['switch over a hidden checkbox', 'mouse-only', '<style>#c{display:none}label span{display:inline-block;width:40px;height:20px;background:#ccc}#c:checked+span{background:#060}</style><label><input type=checkbox id=c><span></span> Analytics</label>'],
  ['suggestions for the mouse only', 'mouse-only', search('role=combobox aria-expanded=true aria-controls=l', '', '')],
  ['span that takes focus', 'role-missing', '<span tabindex=0 style="cursor:pointer" onclick="p.hidden=!p.hidden" onkeydown="if(event.key===\'Enter\')this.click()">Weather</span><p id=p hidden>Rain</p>'],
  ['bold word that takes focus', 'role-missing', '<b tabindex=0 style="cursor:pointer" onclick="p.hidden=false">Weather</b><p id=p hidden>Rain</p>'],
  ['div that takes focus', 'role-missing', '<div tabindex=0 style="cursor:pointer;width:90px">More</div>'],
  ['tabs by colour', 'chosen-by-looks', set(['Size', 'Care', 'Delivery'], '')],
  ['two buttons by colour', 'chosen-by-looks', set(['Bank', 'App'], '')],
  ['page number by weight', 'chosen-by-looks', pager('button', '')],
  ['page link by weight', 'chosen-by-looks', pager('a', '')],
  ['suggestions nobody hears', 'suggestions-silent', search('', '', 'arrows')],
  ['suggestions as options', 'suggestions-silent', search('', '', 'arrows', 'li')],
  ['suggestions as links', 'suggestions-silent', search('', '', '', 'a href="/x"').replace(/<\/a href="\/x">/g, '</a>')],
  ['count nobody hears', 'count-silent', filter('<p id=c>48 plants found</p>')],
  ['count in a heading', 'count-silent', filter('<h2 id=c>48 plants found</h2>')],
  ['count drawn anew', 'count-silent', '<label><input type=checkbox id=f> Shade</label><div id=r><p>Found: <b>48</b> plants</p></div><script>f.onchange=()=>setTimeout(()=>{r.innerHTML="<p>Found: <b>12</b> plants</p>"},80)</script>'],
];
// [page, rule]: good for that rule only, as these tooltips go away under the pointer.
const good = {
  'tooltip for mouse and keyboard': bubble('.t.on .tip{visibility:visible}', BY_HAND),
  'button on a tile, reached with the pointer': tile('.t:hover #b,#b:focus{visibility:visible}'),
  'arrow in a card with a button that does the same': arrow('').replace('</div><script>', '<button class=go style="visibility:visible">Next photo</button></div><script>'),
  'menu in a menu that opens on focus': flyout("a.onfocus=()=>i.classList.add('on')"),
  'slow menu beside another control': `<nav><div id=t style="width:150px">Categories</div><button id=b data-tooltip=1>Help</button><div class=pop id=p hidden style="top:260px;left:20px;position:absolute;background:#fff"><a href="/pots">Pots</a><a href="/soil">Soil</a></div></nav>${TEXT}<script>let c;t.onmouseenter=()=>{setTimeout(()=>{p.hidden=false;setTimeout(()=>{p.hidden=true},900)},750)};onkeydown=e=>{if(e.key==='Escape')p.hidden=true}</script>`,
  'native dialog in a web component': `<button id=o>Travel options</button><x-win id=h></x-win><script>const r=h.attachShadow({mode:'open'});r.innerHTML='<dialog aria-label=Options><div style="background:#fff"><button>More</button><button id=x>Close</button></div></dialog>';const d=r.querySelector('dialog');o.onclick=()=>d.showModal();r.querySelector('#x').onclick=()=>d.close()</script>`,
  'header that comes back beside what opens': `<div id=p style="position:fixed;top:0;left:0;width:900px;height:200px;background:#fff" hidden><a href="/a">Rooms</a><a href="/b">Offers</a><a href="/c">Services</a></div>${LINKS}<div style="height:250px"></div><button id=b aria-expanded=false aria-controls=q>Seats</button><div id=q hidden><label><input type=checkbox> One</label></div>${LINKS}<script>b.onclick=()=>{q.hidden=!q.hidden;p.hidden=q.hidden;b.setAttribute('aria-expanded',!q.hidden)}</script>`,
  // An arrow no list of words knows, and only two slides: a second press brings back the first one, as closing would.
  'two slides and an arrow': [`<div><div class=s id=p>Ferns for the shade</div><div class=s id=r hidden>Moss for the roof</div></div><button id=b aria-label="Següent promo">›</button><script>b.onclick=()=>{p.hidden=!p.hidden;r.hidden=!p.hidden}</script>`, 'toggle-state'],
  'card whose link stands in a shadow root': [`<div id=d style="cursor:pointer;width:200px;padding:20px">Classes<x-link><template shadowrootmode=open><a href="https://shop.test/classes">See the classes</a></template></x-link></div><script>d.onclick=(e)=>{if(e.target===d)window.open('https://shop.test/classes')}</script>`, 'mouse-only'],
  'tooltip that comes with focus': [tip('b.onfocus=s(1);b.onblur=s(0)'), 'toggle-state'],
  'window with a role, by itself': `${LINKS}<div class=dim></div><div class=win role=dialog aria-label=Privacy tabindex=-1 id=w><p>We care</p><button>Tell me more</button></div><script>w.focus()</script>`,
  'window with a role, by a button': byButton('role=dialog aria-modal=true aria-labelledby=wt', true),
  'native modal': '<button id=o>Sizes</button><dialog id=d aria-label="Size guide"><p>Size guide</p><button id=x>Close</button></dialog><script>o.onclick=()=>d.showModal();x.onclick=()=>d.close()</script>',
  'bar that leaves the page usable': `${LINKS}<div class=win style="top:auto;bottom:0;left:0;right:0;width:auto"><p>We use cookies</p><button>Settings</button></div>`,
  'dimmed page behind a menu': `<nav><button id=o aria-expanded=false>Menu</button><div class=dim id=m hidden></div><div class=win id=w style="left:0;top:80px" hidden><a href="/a">Pots</a><a href="/b">Soil</a><a href="/c">Seeds</a></div></nav><script>o.onclick=()=>{m.hidden=w.hidden=!w.hidden;o.setAttribute('aria-expanded',!w.hidden)}</script>`,
  'loading cover with no controls': `${LINKS}<div class=dim id=m>Loading</div><script>setTimeout(()=>{m.hidden=true},500)</script>`,
  'focus comes late': byButton('role=dialog aria-modal=true aria-labelledby=wt', false).replace("o.onclick=()=>set(true)", 'o.onclick=()=>{set(true);setTimeout(()=>day.focus(),300)}'),
  'toggle with a state': toggle('<button id=b aria-expanded=false>Sizes</button>', "b.setAttribute('aria-expanded',!p.hidden)"),
  'toggle that changes its name': toggle('<button id=b>Show sizes</button>', "b.textContent=p.hidden?'Show sizes':'Hide sizes'"),
  'details': '<details><summary>Sizes</summary>Clay pots, 20 cm</details>',
  'load more': '<ul id=u><li>Fern</li></ul><button id=b>More plants</button><script>b.onclick=()=>u.insertAdjacentHTML("beforeend","<li>Moss</li>")</script>',
  'message that is spoken': '<button id=b>Copy link</button><p id=s role=status></p><script>b.onclick=()=>{s.textContent="Copied";setTimeout(()=>{s.textContent=""},400)}</script>',
  'icon button with a label': toggle('<button id=b aria-expanded=false>Menu</button>', "b.setAttribute('aria-expanded',!p.hidden)", '<div id=p hidden>Pots <button aria-label=Close><svg width=16 height=16 aria-hidden=true><path d="M0 0L16 16"/></svg></button><button><img alt=Help src="data:," width=16 height=16></button><button title=Print><i></i></button></div>'),
  'hover panel that Escape closes': jsHover(true),
  'hover panel that covers nothing': `<div style="height:140px"><style>#t .pop{display:none}#t:hover .pop,#t:focus-within .pop{display:block}</style><div id=t style="position:relative;width:120px"><button>Ferns</button><div class=pop style="width:100px">Shade</div></div></div>${TEXT}`,
  'hover that only colours': `<style>a:hover{color:red;transform:scale(1.1)}</style>${LINKS}`,
  'button on hover and on focus': card('.card:focus-within button{visibility:visible}'),
  'button only see-through': '<style>.card button{opacity:0}.card:hover button,.card button:focus{opacity:1}</style><div class=card><a href="/fern">Fern</a><button type=button>Quick view</button></div>',
  'hover menu with a button beside it': `<ul style="list-style:none"><li id=t style="position:relative;width:200px"><a href="/ferns">Ferns</a><button id=b aria-expanded=false aria-label="Ferns menu">v</button><div class=pop id=p hidden><a href="/tall">Tall</a><a href="/low">Low</a></div></li></ul>${TEXT}<script>const s=v=>{p.hidden=!v;b.setAttribute('aria-expanded',!!v)};t.onmouseenter=()=>s(1);t.onmouseleave=()=>s(0);b.onclick=()=>s(p.hidden);onkeydown=e=>{if(e.key==='Escape')s(0)}</script>`,
  'card that repeats its link': '<div class=card id=d style="cursor:pointer"><a href="/fern">Fern</a><p>Likes shade</p></div><script>d.onclick=()=>{location.href="/fern"}</script>',
  'arrow with a button that does the same': photos('<span class=go style="cursor:pointer;display:inline-block;width:30px;height:30px">›</span><button class=go>Next photo</button>'),
  'picture that goes where a link goes': '<img id=d alt=Fern src="data:," width=60 height=60 style="cursor:pointer"><a href="/fern">Fern</a><script>d.onclick=()=>{location.href="/fern"}</script>',
  'switch over a clipped checkbox': '<style>#c{position:absolute;opacity:0}label span{display:inline-block;width:40px;height:20px;background:#ccc}</style><label><input type=checkbox id=c><span></span> Analytics</label>',
  'drawn list over a real one': '<div style="position:relative;width:200px"><select id=r aria-label=Category style="position:absolute;opacity:0"><option>All</option><option>Pots</option></select><div id=d style="cursor:pointer;margin-left:120px">All</div></div><ul id=p hidden><li>Pots</li></ul><script>d.onclick=()=>{p.hidden=!p.hidden}</script>',
  'focus on a scrolling box': `<div tabindex=0 style="height:60px;overflow:auto;cursor:pointer">${TEXT}</div>`,
  'custom button': '<div role=button tabindex=0 style="cursor:pointer;width:90px">More</div>',
  'label of a field': '<label style="cursor:pointer"><input type=checkbox> Gift wrap</label>',
  'tabs with a state': set(['Size', 'Care', 'Delivery'], 'aria-pressed'),
  'words handed to a button in a component': `<div>${LINKS}<x-b><span slot=t style="cursor:pointer">Care tips</span></x-b></div><p id=p hidden>Water it</p><script>document.querySelector('x-b').attachShadow({mode:'open'}).innerHTML='<button aria-expanded=false aria-label="Open the care tips"><slot name=t></slot></button>';document.querySelector('x-b').onclick=e=>{p.hidden=!p.hidden;e.currentTarget.shadowRoot.querySelector('button').setAttribute('aria-expanded',!p.hidden)}</script>`,
  'two buttons, one of which puts both away': `<div id=w><button type=button id=x style="background:#fff">Small</button><button type=button style="background:#cfc">Large</button></div><script>x.onclick=()=>{x.style.background='#cfc';w.style.opacity=0}</script>`,
  'main button and others': '<div><button type=button style="background:#cfc">Compare</button><button type=button>Zoom</button><button type=button>Rotate</button></div>',
  'red sale in a menu': '<nav><a href="/sale" style="color:red">Sale</a><a href="/pots">Pots</a><a href="/soil">Soil</a></nav>',
  'page number with a state': pager('a', 'aria-current=page'),
  'page number said in words': pager('a', '', '<span style="position:absolute;clip-path:inset(50%)"> current page</span>'),
  'sizes, one of them out of stock': `<div>${[36, 37, 38].map((n) => `<button type=button style="color:${n === 37 ? '#999' : '#000'}">${n}</button>`).join('')}</div>`,
  'combobox': search('role=combobox aria-expanded=true aria-controls=l aria-autocomplete=list', 'role=listbox aria-label=Plants', 'arrows', 'div role=option').replace(/<\/div role=option>/g, '</div>'),
  'suggestions that are counted aloud': search('', '', 'status'),
  'field with no suggestions': '<label for=q>Search plants</label><input id=q type=search>',
  'count that is spoken': filter('<p id=c role=status>48 plants found</p>'),
  'count spoken elsewhere': filter('<p id=c>48 plants found</p><p id=s aria-live=polite></p>', "s.textContent=c.textContent"),
  'newsletter window that opens by the clock while the mouse is on a button': '<div class=card><button type=button aria-haspopup=true>Filter</button></div><div id=w role=dialog aria-modal=true aria-label=News hidden style="position:fixed;top:300px;left:300px;width:400px;height:200px;background:#fff"><button>Close dialog</button></div><script>document.querySelector("button").onmouseenter=()=>setTimeout(()=>{w.hidden=false;w.querySelector("button").focus()},120)</script>',
  'newsletter window with the focus, over a cookie window': `${LINKS}<div class=dim></div><div role=dialog aria-label=Cookies style="position:fixed;left:0;right:0;bottom:0;background:#fff"><p>We use cookies</p><button>Tell me more</button></div><div class=win role=dialog aria-label=News><label>Email <input id=e></label><button>Join our club</button><button>Terms</button></div><script>e.focus()</script>`,
  'button that opens a survey, which takes the focus once it has come in': `<button id=b>Feedback</button><div id=p role=dialog aria-label="Your opinion" class=win hidden><label>Say it <input id=e></label></div>${LINKS}<script>b.onclick=()=>{p.hidden=!p.hidden;if(!p.hidden)setTimeout(()=>e.focus(),400)};onkeydown=v=>{if(v.key==='Escape'){p.hidden=true;b.focus()}}</script>`,
  'hover menu over a picture that only decorates': `<style>#t .pop{display:none}#t:hover .pop{display:block}</style><div id=t style="position:relative;width:120px"><a href="/ferns">Ferns</a><div class=pop><a href="/tall">Tall ferns</a><a href="/low">Low ferns</a></div></div><img alt="" width=900 height=400 style="display:block" src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>">`,
  'button with a tooltip for the mouse that changes the colours': ['<a id=t tabindex=0 role=button>Contrast</a><script>let p;t.onclick=()=>document.body.classList.toggle(1);t.onmouseenter=()=>{p=document.createElement("div");p.className="pop";p.textContent="Other colours";document.body.append(p)};t.onmouseleave=()=>p.remove();onkeydown=e=>{if(e.key==="Enter")t.click();if(e.key==="Escape")p?.remove()}</script>', 'toggle-state'],
  'button with a tooltip that changes the colours': ['<button id=t type=button onclick="document.body.classList.toggle(1)" onmouseenter="p.hidden=false" onfocus="p.hidden=false" onmouseleave="p.hidden=true" onblur="p.hidden=true" onkeydown="if(event.key===`Escape`||event.key===`Enter`)p.hidden=!p.hidden">Contrast</button><div id=p role=tooltip hidden>Other colours for the page</div>', 'toggle-state'],
  'menu that opens on focus and says so': `<style>#u{visibility:hidden;background:#fff}li:focus-within #u,li:hover #u{visibility:visible}</style><ul><li id=l><a href="javascript:void(0)" id=b aria-expanded=false aria-controls=u>Prizes</a><ul id=u><li><a href="/1">All prizes in physics</a></li><li><a href="/2">All prizes in peace</a></li></ul></li></ul><script>l.addEventListener('focusin',()=>b.setAttribute('aria-expanded',true));l.addEventListener('focusout',e=>{if(!l.contains(e.relatedTarget))b.setAttribute('aria-expanded',false)})</script>`,
  'slider arrow': '<button type=button aria-label="Next slide" onclick="const a=document.querySelectorAll(\'.s\');const i=[...a].findIndex(x=>!x.hidden);a[i].hidden=true;a[(i+1)%2].hidden=false">›</button><div class=s style="height:200px"><h2>Pots</h2><p>Clay pots for ferns</p></div><div class=s hidden style="height:200px"><h2>Soil</h2><p>Light soil for ferns</p></div>',
  'clock beside a filter': '<label><input type=checkbox> Shade</label><p id=c>0 people are looking</p><script>let n=0;setInterval(()=>{c.textContent=(n+=1)+" people are looking"},40)</script>',
};

const only = process.argv[2], started = Date.now(), problems = [], times = {};
const browser = await chromium.launch();
const visit = async (html, which, address = 'http://shop.test/', slower = 1) => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  const asked = [], found = [];
  await context.route('http://shop.*/**', (route) => { asked.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`); return route.fulfill({ contentType: 'text/html', body: wrap(html) }); });
  try {
    for (const rule of which) {
      const page = await context.newPage();
      await page.goto(address);
      if (slower > 1) await (await context.newCDPSession(page)).send('Emulation.setCPUThrottlingRate', { rate: slower });
      const t0 = Date.now();
      const list = await rule.run(page, { signal: AbortSignal.timeout(25_000) });
      times[rule.id] = Math.max(times[rule.id] ?? 0, Date.now() - t0);
      assert.equal(page.url().split('#')[0], address, 'left the page');
      for (const f of list) assert.ok(f.rule && f.wcag && f.selector && f.element && f.detail && /^(fail|review)$/.test(f.certainty), JSON.stringify(f));
      found.push(...list);
      await page.close();
    }
  } finally { await context.close(); }
  return { found, asked };
};
const show = (found) => found.map((f) => `${f.certainty} ${f.rule} ${f.element}: ${f.detail}`).join('\n      ') || 'nothing';
const jobs = [
  ...bad.map(([name, id, html, sure = 'fail']) => [`bad: ${name}`, async () => { const { found } = await visit(html, rules); if (!found.some((f) => f.rule === id && f.certainty === sure)) problems.push(`bad: ${name}, ${id} missed. Found:\n      ${show(found)}`); }]),
  ...Object.entries(good).map(([name, page]) => [`good: ${name}`, async () => { const [html, only] = [page].flat(); const found = (await visit(html, rules)).found.filter((f) => f.certainty === 'fail' && (!only || f.rule === only)); if (found.length) problems.push(`good: ${name} got\n      ${show(found)}`); }]),
  ['safe: nothing is bought, sent or agreed to', async () => {
    const press = ['Buy now', 'Add to basket', 'Log in', 'Accept all', 'Delete', 'Book', 'Send'].map((n) => `<button type=button onclick="fetch('/did/${n.replace(/ /g, '-')}')">${n}</button>`).join('');
    const { asked } = await visit(`${press}<button type=button onclick="fetch('/post',{method:'POST',body:1})">Sizes</button><form action="/sent"><input name=q type=search aria-label=Search><button>Go</button></form>`, rules, 'http://shop.example/');
    assert.deepEqual([...new Set(asked)].filter((a) => !/favicon/.test(a)), ['GET /']);
  }],
  // On a slow machine the mouse brushes the first menu on its way to the second, and the layer of the first covers it for a while.
  ['slow: menu beside one whose layer fades slowly', async () => {
    const html = bad.find(([name]) => name === 'menu beside one whose layer fades slowly')[2], which = rules.filter(({ id }) => id === 'hovered');
    const runs = await Promise.all([3.5, 4, 4, 4.5].map((slower) => visit(html, which, undefined, slower)));
    assert.deepEqual(runs.map(({ found }) => found.some((f) => f.rule === 'hover-only')), [true, true, true, true]);
  }],
  ['safe: a rule that is stopped says so', async () => {
    const page = await browser.newPage();
    await page.setContent(wrap('<button>One</button>'));
    assert.equal((await rules[0].run(page, { signal: AbortSignal.abort() })).incomplete, true);
    await page.close();
  }],
];
const queue = jobs.filter(([name]) => !only || name.includes(only)), count = queue.length;
await Promise.all(Array.from({ length: 10 }, async () => { for (let job; (job = queue.shift());) await job[1]().catch((err) => problems.push(`${job[0]}: ${err.message}`)); }));
await browser.close();
console.log(`${count - problems.length}/${count} pages as expected in ${((Date.now() - started) / 1000).toFixed(1)} s; slowest per rule: ${Object.entries(times).map(([id, ms]) => `${id} ${(ms / 1000).toFixed(1)} s`).join(', ')}`);
assert.equal(problems.length, 0, `\n  ${problems.join('\n  ')}`);
