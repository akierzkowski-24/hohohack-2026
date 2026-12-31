// node contrib/e2e-to-be-accessible/rules/behaviour.test.mjs [part of a test name]
// Every rule on a page with one barrier and on its fixed twin. A good page must get no `fail` from any rule.
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { rules, states } from './behaviour.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const CSS = '<style>body{font:16px sans-serif;margin:20px}button,[role=button],input,a{padding:8px;margin:6px}.box{width:300px;padding:20px;border:1px solid #888}.modal{position:fixed;inset:0;background:rgba(0,0,0,.5)}.modal>div{background:#fff;margin:80px auto;width:300px;padding:20px}[hidden]{display:none!important}</style>';
const wrap = (body) => `<!doctype html><html lang=en><title>Test</title>${CSS}<h1>Garden shop</h1><main>${body}</main></html>`;
const KEYS = "onkeydown=\"if(event.key==='Enter'||event.key===' '){event.preventDefault();this.click()}\"";
const LINKS = '<a href="#a">One</a><a href="#b">Two</a><a href="#c">Three</a><a href="#d">Four</a><a href="#e">Five</a><a href="#f">Six</a>';

const tabs = (keys, select) => `<div role=tablist id=tl><button role=tab id=t1 aria-selected=true aria-controls=p1>Size</button><button role=tab id=t2 aria-selected=false tabindex=-1 aria-controls=p2>Care</button></div><div role=tabpanel id=p1>Fits a large pot</div><div role=tabpanel id=p2 hidden>Water it weekly</div>
<script>const T=[t1,t2],P=[p1,p2];function pick(i,f){T.forEach((t,j)=>{${select ? "t.setAttribute('aria-selected',j===i);" : "t.style.fontWeight=j===i?'700':'400';"}t.tabIndex=j===i?0:-1;P[j].hidden=j!==i});if(f)T[i].focus()}
T.forEach((t,i)=>t.onclick=()=>pick(i));${keys ? "tl.onkeydown=e=>{const i=T.indexOf(document.activeElement);if(e.key==='ArrowRight')pick((i+1)%2,1);if(e.key==='ArrowLeft')pick((i+1)%2,1)}" : ''}</script>`;
const dialog = ({ focus = true, trap = true, back = true } = {}) => `<button id=open>Delivery options</button><p>${LINKS}</p><div class=modal id=m hidden><div role=dialog aria-modal=true aria-label=Delivery id=d tabindex=-1><p>Pick a day</p><button id=day>Monday</button><button id=x>Close</button></div></div>
<script>const shut=()=>{m.hidden=true;${back ? 'open_.focus()' : ''}};const open_=document.getElementById('open');open_.onclick=()=>{m.hidden=false;${focus ? 'day.focus()' : ''}};x.onclick=shut;
m.onkeydown=e=>{if(e.key==='Escape')shut();${trap ? "if(e.key==='Tab'){e.preventDefault();(document.activeElement===day?x:day).focus()}" : ''}}</script>`;
const listbox = (keys) => `<button id=b aria-haspopup=listbox aria-expanded=false>Colour: red</button><div id=l role=listbox aria-label=Colour hidden ${keys ? 'tabindex=-1' : ''}><div role=option id=o1 aria-selected=true>Red pot</div><div role=option id=o2 aria-selected=false>Blue pot</div></div><p>${LINKS}</p>
<script>let i=0;const O=[o1,o2];const set=v=>{l.hidden=!v;b.setAttribute('aria-expanded',v);${keys ? "if(v){l.focus();l.setAttribute('aria-activedescendant',O[i].id)}else b.focus()" : ''}};b.onclick=()=>set(l.hidden);
const pick=n=>{O.forEach((o,j)=>o.setAttribute('aria-selected',j===n));b.textContent='Colour: '+O[n].textContent;set(false)};O.forEach((o,n)=>o.onclick=()=>pick(n));
${keys ? "l.onkeydown=e=>{if(e.key==='ArrowDown'){i=1}if(e.key==='ArrowUp'){i=0}l.setAttribute('aria-activedescendant',O[i].id);if(e.key==='Enter')pick(i);if(e.key==='Escape')set(false)}" : ''}</script>`;
const tip = (css, extra = '') => `<style>.t{position:relative;display:inline-block}.tip{position:absolute;top:100%;left:0;width:220px;background:#222;color:#fff;padding:8px;visibility:hidden}${css}</style><span class=t id=w><button id=b aria-describedby=tip>Hardiness</button><span class=tip id=tip role=tooltip>Survives frost to minus ten</span></span><p>Plant it in spring, in a sunny place.</p>${extra}`;
const DISMISS = "<script>for(const t of ['mouseenter','focusin'])w.addEventListener(t,()=>w.classList.add('on'));for(const t of ['mouseleave','focusout'])w.addEventListener(t,()=>w.classList.remove('on'));document.addEventListener('keydown',e=>{if(e.key==='Escape')w.classList.remove('on')})</script>";

// One of a set is chosen: roles, whether the state follows (or the old one is left on), and whether arrows work.
const choice = (group, item, attr, mode, tag = 'span') => `<div role=${group} aria-label=Pot id=g>${['Clay', 'Tin', 'Oak'].map((n, i) => `<${tag} role=${item} ${attr}=${i === 0} tabindex=${i ? -1 : 0} style="padding:8px;border-bottom:3px solid ${i ? '#fff' : '#060'}">${n}</${tag}>`).join(' ')}</div><p id=said>Clay pots breathe</p>
<script>{const R=[...g.children];const set=i=>{R.forEach((r,j)=>{${mode === 'follows' ? `r.setAttribute('${attr}',j===i);` : mode === 'both' ? `if(j===i)r.setAttribute('${attr}',true);` : ''}r.tabIndex=j===i?0:-1;r.style.borderBottomColor=j===i?'#060':'#fff'});said.textContent=R[i].textContent+' pots'};R.forEach((r,i)=>{r.onclick=()=>set(i);r.onkeydown=e=>{const s={ArrowRight:1,ArrowLeft:-1,ArrowDown:1,ArrowUp:-1}[e.key];if(!s)return;e.preventDefault();const n=(i+s+3)%3;set(n);R[n].focus()}})}</script>`;
const steps = (told) => `<ol id=s>${['Size', 'Soil', 'Plant'].map((n, i) => `<li><button ${i ? '' : 'aria-current=step'} style="background:${i ? '#fff' : '#cfc'}">${n}</button></li>`).join('')}</ol><script>{const B=[...s.querySelectorAll('button')];B.forEach(b=>b.onclick=()=>B.forEach(o=>{o.style.background=o===b?'#cfc':'#fff';${told ? "if(o===b)o.setAttribute('aria-current','step');else o.removeAttribute('aria-current')" : ''}}))}</script>`;
const basket = (id, label, live, tag = '') => `<button type=button id=${id}>${label}</button><div id=said ${live} style="min-height:20px"></div><script>{let n=0;document.getElementById('${id}').onclick=()=>{said.textContent='${tag}'+(n+=1)}}</script>`;

// [name, rule that must fail on the bad page, bad, good, address when it is not the local one]
const LIVE = 'http://shop.example/';
const twins = [
  ['tabs reached by arrows, state left behind', 'state-not-exposed', choice('tablist', 'tab', 'aria-selected', 'stays'), choice('tablist', 'tab', 'aria-selected', 'follows')],
  ['radios reached by arrows, state left behind', 'state-not-exposed', choice('radiogroup', 'radio', 'aria-checked', 'stays', 'div'), choice('radiogroup', 'radio', 'aria-checked', 'follows', 'div')],
  ['options, state left behind', 'state-not-exposed', choice('listbox', 'option', 'aria-selected', 'stays', 'div'), choice('listbox', 'option', 'aria-selected', 'follows', 'div')],
  ['two tabs say they are chosen', 'state-not-exposed', choice('tablist', 'tab', 'aria-selected', 'both'), choice('tablist', 'tab', 'aria-selected', 'follows')],
  ['current step stays on the first', 'state-not-exposed', steps(false), steps(true)],
  ['basket on a live site', 'silent-message', basket('buy-7', 'Add 2 to your basket', '', 'Added, pots in your basket: '), basket('buy-7', 'Add 2 to your basket', 'aria-live=polite', 'Added, pots in your basket: '), LIVE],
  ['basket on a live site, in Polish', 'silent-message', basket('zamow', 'Dodaj do koszyka', '', 'Dodano, w koszyku: '), basket('zamow', 'Dodaj do koszyka', 'role=status', 'Dodano, w koszyku: '), LIVE],
  ['button without keys', 'keyboard-activation', '<div role=button tabindex=0 id=b onclick="p.hidden=!p.hidden;this.setAttribute(\'aria-expanded\',!p.hidden)">Details</div><p id=p hidden>Clay, 20 cm</p>',
    `<div role=button tabindex=0 id=b aria-expanded=false ${KEYS} onclick="p.hidden=!p.hidden;this.setAttribute('aria-expanded',!p.hidden)">Details</div><p id=p hidden>Clay, 20 cm</p>`],
  ['delegated handler', 'keyboard-activation', '<ul id=u><li tabindex=0>Fern</li><li tabindex=0>Moss</li></ul><p id=o role=status></p><script>document.addEventListener("click",e=>{const l=e.target.closest("li");if(l)o.textContent="Chosen "+l.textContent})</script>',
    '<ul id=u><li tabindex=0 role=button>Fern</li><li tabindex=0 role=button>Moss</li></ul><p id=o role=status></p><script>for(const t of ["click","keydown"])document.addEventListener(t,e=>{const l=e.target.closest("li");if(l&&(t==="click"||e.key==="Enter"||e.key===" "))o.textContent="Chosen "+l.textContent})</script>'],
  ['slider without arrows', 'keyboard-activation', ...[false, true].map((k) => `<div style="width:300px;height:10px;background:#ccc;margin:30px;position:relative" id=r><div role=slider tabindex=0 aria-label=Price aria-valuemin=0 aria-valuemax=300 aria-valuenow=100 id=s style="position:absolute;left:100px;top:-8px;width:26px;height:26px;background:#060"></div></div>
<script>const set=v=>{v=Math.max(0,Math.min(300,v));s.style.left=v+'px';s.setAttribute('aria-valuenow',Math.round(v))};let on=false;s.onpointerdown=()=>on=true;onpointermove=e=>on&&set(e.clientX-r.getBoundingClientRect().left-13);onpointerup=()=>on=false;r.onclick=e=>set(e.clientX-r.getBoundingClientRect().left-13);${k ? "s.onkeydown=e=>{const v=+s.getAttribute('aria-valuenow');if(e.key==='ArrowRight')set(v+10);if(e.key==='ArrowLeft')set(v-10)}" : ''}</script>`)],
  ['tabs without arrows', 'keyboard-activation', tabs(false, true), tabs(true, true)],
  ['tabs that do not say which', 'state-not-exposed', tabs(true, false).replace('aria-selected=true', 'aria-selected=true').replace(/tabindex=-1/, ''), tabs(true, true)],
  ['switch that stays off', 'state-not-exposed', ...[false, true].map((k) => `<style>#s::before{content:"";display:inline-block;width:14px;height:14px;background:#888}#s.on::before{background:#080}</style><div role=switch id=s tabindex=0 aria-checked=false ${KEYS} onclick="this.classList.toggle('on')${k ? ";this.setAttribute('aria-checked',this.classList.contains('on'))" : ''}">Gift wrap</div>`)],
  ['disclosure without state', 'state-not-exposed', '<button id=b>Returns</button><div id=p hidden>Thirty days, free of charge</div><script>b.onclick=()=>p.hidden=!p.hidden</script>',
    '<button id=b aria-expanded=false>Returns</button><div id=p hidden>Thirty days, free of charge</div><script>b.onclick=()=>{p.hidden=!p.hidden;b.setAttribute("aria-expanded",!p.hidden)}</script>'],
  ['toggle by colour', 'state-not-exposed', '<button id=b onclick="this.style.background=this.style.background?\'\':\'gold\'">Favourite</button>', '<button id=b aria-pressed=false onclick="const v=this.getAttribute(\'aria-pressed\')===\'false\';this.setAttribute(\'aria-pressed\',v);this.style.background=v?\'gold\':\'\'">Favourite</button>'],
  ['chosen size by look', 'state-not-exposed', ...[false, true].map((k) => `<style>.c{background:#000;color:#fff}</style><div id=g><button class=c ${k ? 'aria-pressed=true' : ''}>S</button><button ${k ? 'aria-pressed=false' : ''}>M</button><button ${k ? 'aria-pressed=false' : ''}>L</button></div><script>g.onclick=e=>{const b=e.target.closest('button');if(b)for(const x of g.children){x.className=x===b?'c':'';${k ? "x.setAttribute('aria-pressed',x===b)" : ''}}}</script>`)],
  ['dialog without focus', 'dialog-focus', dialog({ focus: false, trap: false }), dialog()],
  ['dialog that lets focus out', 'dialog-background', dialog({ trap: false }), '<button id=b>Delivery options</button><p><a href="#a">One</a></p><dialog id=d aria-label=Delivery><p>Pick a day</p><button>Monday</button><form method=dialog><button>Close</button></form></dialog><script>b.onclick=()=>d.showModal()</script>'],
  ['dialog that lets focus out to what it covers', 'dialog-background', dialog({ trap: false }), `<div style="position:fixed;inset:0;z-index:9;background:rgba(0,0,0,.4)" id=cookies><p>We use cookies</p></div><button id=b aria-expanded=false>Main menu</button><div id=d hidden style="position:fixed;inset:60px 0 0;background:#fff;height:95vh"><a href="#a">Visit</a><a href="#c">Animals</a></div><script>b.onclick=()=>{d.hidden=!d.hidden;b.setAttribute('aria-expanded',!d.hidden);if(!d.hidden)d.querySelector('a').focus()}</script>`],
  ['dialog that drops focus', 'dialog-return', dialog({ back: false }), dialog()],
  ['options only a mouse gets', 'popup-keyboard', listbox(false), listbox(true)],
  ['menu at the end of the page', 'popup-order', ...[true, false].map((far) => { const menu = '<div id=m hidden><a href="#x">Pots</a><a href="#y">Seeds</a></div>'; return `<button id=b aria-expanded=false>Shop</button>${far ? '' : menu}<p>${LINKS}</p>${far ? menu : ''}<script>b.onclick=()=>{m.hidden=!m.hidden;b.setAttribute('aria-expanded',!m.hidden)}</script>`; })],
  ['editor that eats Tab', 'keyboard-trap', '<a href="#a">Before</a><textarea id=e aria-label=Note></textarea><a href="#b">After</a><script>e.onkeydown=v=>{if(v.key==="Tab"){v.preventDefault();e.value+="  "}}</script>',
    '<a href="#a">Before</a><textarea id=e aria-label=Note></textarea><a href="#b">After</a><script>let free=false;e.onkeydown=v=>{if(v.key==="Escape")free=true;else if(v.key==="Tab"&&!free){v.preventDefault();e.value+="  "}}</script>'],
  ['widget that keeps focus', 'keyboard-trap', ...[true, false].map((k) => `<a href="#a">Before</a><div class=box id=w><button id=i>Earlier</button><button id=j>Later</button></div><a href="#b">After</a><a href="#c">Last</a>${k ? "<script>w.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();(document.activeElement===i?j:i).focus()}}</script>" : ''}`)],
  ['field that opens a window on focus', 'focus-moves', '<a href="#a">Before</a><input aria-label=Date onfocus="window.open(\'/calendar\')"><a href="#b">After</a>', '<a href="#a">Before</a><input aria-label=Date><button onclick="window.open(\'/calendar\')">Calendar</button><a href="#b">After</a>'],
  ['field that opens a dialog on focus', 'focus-moves', '<a href="#a">Before</a><input aria-label=Date onfocus="w.hidden=false"><a href="#b">After</a><div id=w role=dialog aria-modal=true aria-label=Calendar hidden style="position:fixed;inset:200px;background:#fff"><button onclick="w.hidden=true">Close</button></div>', '<a href="#a">Before</a><input aria-label=Date onfocus="if(!sessionStorage.x){sessionStorage.x=1;w.hidden=false}"><a href="#b">After</a><div id=w role=dialog aria-modal=true aria-label=News hidden style="position:fixed;inset:200px;background:#fff"><button onclick="w.hidden=true">Close</button></div>'],
  ['field that passes focus on', 'focus-moves', '<input aria-label=Name onfocus="n.focus()"><input aria-label=Email><input aria-label=Phone id=n>', '<input aria-label=Name><input aria-label=Email><input aria-label=Phone id=n>'],
  // An open cookie dialog keeps the focus: behind it nothing can be judged, and holding focus is right. Without the sheet or the button it is a trap.
  ['cookie box that keeps focus over a covered page', 'keyboard-trap', ...[false, true].map((sheet) => `<a href="#a">Before</a>${sheet ? '<div style="position:fixed;inset:0;background:rgba(0,0,0,.5)"></div>' : ''}<div id=w class=box style="position:fixed;left:200px;top:200px;background:#fff"><a href="#p" id=i>Privacy policy</a><button id=j type=button>Settings</button></div><a href="#b">After</a><a href="#c">Last</a><script>w.onkeydown=e=>{if(e.key==='Tab'){e.preventDefault();(document.activeElement===i?j:i).focus()}}${sheet ? ';i.focus()' : ''}</script>`)],
  ['link whose focus goes elsewhere', 'focus-moves', ...[false, true].map((modal) => `<a href="#a" id=s>Skip to the plants</a><a href="#b">Pots</a><div class=box ${modal ? 'role=dialog aria-modal=true aria-label=Cookies' : ''}><button id=j type=button>Settings</button></div><script>${modal ? "document.addEventListener('focusin',e=>{if(!e.target.closest('[role=dialog]'))j.focus()})" : 's.onfocus=()=>j.focus()'}</script>`)],
  ['tab that Tab does not reach at once', 'focus-moves', ...[false, true].map((once) => `<a href="#a" id=s>Before</a><button id=t>Balcony</button><a href="#p" id=p>Read on</a><script>let sent=0;t.onfocus=()=>{if(${once ? '!sent++' : 'true'})p.focus()}</script>`)],
  ['field that opens a layer on focus', 'focus-moves', ...[false, true].map((under) => `<style>#q{position:relative;z-index:${under ? 3 : 0}}</style><a href="#a">Before</a><input id=q aria-label=Search><div id=m hidden><div style="position:fixed;inset:0;z-index:1;background:rgba(0,0,0,.4)"></div><div style="position:absolute;z-index:3;background:#fff"><a href="#d">Deals of the day</a></div></div><a href="#b">After</a><script>q.onfocus=()=>{m.hidden=false}</script>`)],
  ['menu behind a cookie box that takes every Tab', 'popup-keyboard', ...[false, true].map((cookies) => `<button id=b aria-expanded=false>Country</button><div id=m hidden><a href="/at">Austria</a><a href="/be">Belgium</a></div><p>${LINKS}</p>${cookies ? '<div role=dialog aria-modal=true aria-label=Cookies class=box><button type=button id=j>Settings</button><button type=button id=k>More</button></div>' : ''}<script>const set=v=>{m.hidden=!v;b.setAttribute('aria-expanded',v)};b.onclick=()=>set(m.hidden);document.addEventListener('keydown',e=>{if(e.key!=='Tab')return;set(false);${cookies ? "if(!document.activeElement.closest('[role=dialog]')){e.preventDefault();j.focus()}" : ''}})</script>`)],
  ['cards that a button brings into view', 'popup-keyboard', ...[false, true].map((row) => `<button id=b>Next card</button><div style="overflow:hidden;width:320px;height:80px"><div id=m style="display:flex;width:960px">${['One', 'Two', 'Three'].map((n, i) => `<div style="flex:0 0 300px" ${!row && i ? 'hidden' : ''}><a href="/${n}">Card ${n}</a></div>`).join('')}</div></div><p>${LINKS}</p><script>let on=0;const go=v=>{on=v;${row ? "m.style.transform=v?'translateX(-300px)':''" : 'm.children[1].hidden=!v'}};b.onclick=()=>go(!on);document.addEventListener('keydown',e=>{if(e.key==='Tab')go(0)})</script>`)],
  ['link with nothing painted in it', 'focus-unseen', ...['<span></span>', '<span style="position:absolute;padding:10px">Our plants</span>'].map((inner) => `<a href="#x" aria-label="Our plants" style="padding:0;margin:0">${inner}</a><a href="#a">Home</a>`)],
  // The same page under a window that covers it, which is answered first, and under a small one.
  ['link below a page that cannot scroll', 'focus-unseen', ...['width:300px;height:100px', 'inset:0'].map((size) => `<style>body{position:fixed;overflow:hidden;height:600px;width:900px}</style><div role=dialog aria-label=Cookies style="position:fixed;${size};background:#fffc"><p>May we use cookies?</p></div><a href="#a">Home</a><div style="height:900px"></div><a href="#b">Our plants</a>`)],
  // A header that slides away on the way down still takes focus there; one that stays does not.
  ['header gone further down the page', 'focus-unseen', ...[true, false].map((hides) => `<header id=h style="position:fixed;left:0;right:0;top:0;height:50px;background:#eee"><a href="#x">Pots</a></header><div style="height:3000px;padding-top:60px"><a href="#a">Home</a></div><a href="#b">Last</a><script>addEventListener('scroll',()=>{h.style.transform=${hides} && scrollY>300?'translateY(-100%)':''})</script>`)],
  // Focus on the first menu leaves its mark, so the page is loaded again: the others must still be the ones that were found before.
  ['menu that opens on hover only, after one that has the page loaded again', 'hover-only', ...[false, true].map((focus) => `<style>.nav{display:flex;list-style:none}.nav>li{position:relative;width:110px;padding:8px 0}.nav ul{display:none;position:absolute;top:100%;margin:0;background:#fff}${[0, 2, 3, 1].map((n) => `#n${n}:hover>ul${n === 1 && !focus ? '' : `,#n${n}:focus-within>ul`}{display:block}`).join('')}</style><ul class=nav>${['Ferns', 'Pots', 'Soil', 'Tools'].map((word, n) => `<li id=n${n}><a href="/${n}">${word}</a><ul><li><a href="/${n}/a">${word} by post</a></li><li><a href="/${n}/b">${word} in the shop</a></li></ul></li>`).join('')}</ul><p id=c>Seen 0 times</p><script>let n=0;n0.addEventListener('focusin',()=>{c.textContent='Seen '+(n+=1)+' times'})</script>`)],
  ['menu that opens on hover only', 'hover-only', ...['', '<footer><a href="/pots">Pots</a> <a href="/seeds">Seeds</a></footer>'].map((footer) => `<style>#m{display:none;position:absolute;background:#fff}#l:hover #m{display:block}</style><ul><li id=l><a href="/about">About</a><div id=m><a href="/pots">Pots</a><a href="/seeds">Seeds</a></div></li></ul>${footer}`), undefined, 'hover-content'],
  ['menu that opens on hover only, with most of it elsewhere', 'hover-only', ...['#', '/about'].map((to) => `<style>#m{display:none;position:absolute;background:#fff}#l:hover #m{display:block}</style><ul><li id=l><a href="${to}">About</a><div id=m><a href="/pots">Pots</a><a href="/seeds">Seeds</a><a href="/tools">Tools</a></div></li></ul><footer><a href="/pots/">Pots</a> ${to === '#' ? '' : '<a href="/seeds">Seeds</a>'}</footer>`), undefined, 'hover-content'],
  ['button on a tile, reached with the pointer', 'hover-content', ...['.t:hover:not(:has(#b:hover)) #b,#b:focus{visibility:visible}', '.t:hover #b,#b:focus{visibility:visible}'].map((css, i) => `<style>.t{position:relative;width:300px;height:300px;background:#eee}#b{position:absolute;left:0;bottom:0;visibility:hidden;margin:0}${css}</style><div class=t onmouseenter="0"><p>Fern</p><button id=b>Water it</button></div>${i ? '<div style="position:fixed;left:0;top:360px;width:900px;height:300px;background:#fff">We use cookies</div>' : ''}`)],
  ['bar over the page', 'hover-content', ...["document.querySelector('#c').addEventListener('mouseenter',()=>{k.hidden=false});document.querySelector('#c').addEventListener('mouseleave',()=>{setTimeout(()=>{if(!k.matches(':hover'))k.hidden=true},50)});k.onmouseleave=()=>{k.hidden=true}", "addEventListener('scroll',()=>setTimeout(()=>{k.hidden=scrollY<200},450))"].map((when) => `<div id=k hidden style="position:fixed;top:0;left:0;right:0;height:300px;background:#fff">Where do you want to go?</div><div style="height:1500px"></div><p>Rooms by the river, in the old town, and near the station<br>Breakfast until ten, bicycles and towels to borrow<br>Quiet after eleven</p><br><br><a id=c href="/room" onmouseenter="0">City hostel</a><div style="height:1500px"></div><script>${when}</script>`)],
  ['closed drawer in the tab order', 'focus-unseen', ...[false, true].map((k) => `<nav id=n aria-label=Side style="position:fixed;left:0;top:0;width:200px;transform:translateX(-100%);${k ? 'visibility:hidden' : ''}"><a href="#x">Pots</a><a href="#y">Seeds</a></nav><a href="#a">Home</a>`)],
  ['fields drawn in another order', 'focus-order-visual', ...['column-reverse', 'column'].map((d) => `<div style="display:flex;flex-direction:${d}"><input aria-label=Street><input aria-label=Town><input aria-label=Postcode></div>`)],
  ['acts on mouse down', 'pointer-cancel', '<button id=b>Remove fern</button><ul id=l><li>Fern</li><li>Moss</li></ul><script>b.onmousedown=()=>l.firstElementChild?.remove();b.onkeydown=e=>{if(e.key==="Enter")l.firstElementChild?.remove()}</script>',
    '<button id=b>Remove fern</button><ul id=l><li>Fern</li><li>Moss</li></ul><script>b.onclick=()=>l.firstElementChild?.remove()</script>'],
  ['tooltip that runs away', 'hover-content', tip('.tip{top:calc(100% + 30px)}.t.on .tip{visibility:visible;pointer-events:none}', DISMISS), tip('.t.on .tip{visibility:visible}', DISMISS)],
  ['tooltip Escape cannot close', 'hover-content', tip('.t:hover .tip,.t:focus-within .tip{visibility:visible}'), tip('.t.on .tip{visibility:visible}', DISMISS)],
  ['tooltip for the mouse only', 'hover-only', tip('.t:hover .tip{visibility:visible}'), tip('.t.on .tip{visibility:visible}', DISMISS)],
  ['list sorted by dragging only', 'drag-only', ...[false, true].map((k) => `<ul id=l style="width:200px">${['Fern', 'Moss', 'Ivy'].map((n) => `<li draggable=true style="padding:12px;border:1px solid">${n}${k ? `<button aria-label="Move ${n} up" onclick="const i=this.parentNode;i.previousElementSibling?.before(i);this.focus()">↑</button>` : ''}</li>`).join('')}</ul><script>let d;l.ondragstart=e=>d=e.target;l.ondragover=e=>e.preventDefault();l.ondrop=e=>{e.preventDefault();e.target.closest('li').after(d)}</script>`)],
  ['message nobody hears', 'silent-message', '<button id=b>Wrap it</button><p id=o></p><script>b.onclick=()=>o.textContent="Added to your basket"</script>', '<button id=b>Wrap it</button><p id=o role=status></p><script>b.onclick=()=>o.textContent="Added to your basket"</script>'],
  ['silent form error', 'silent-message', ...[false, true].map((k) => `<form id=f novalidate><label for=e>Email</label><input id=e type=email><p id=o ${k ? 'role=alert' : ''}></p><button>Join</button></form><script>f.onsubmit=v=>{v.preventDefault();o.textContent=e.value?'':'Please enter your email'}</script>`)],
];

// Unusual but valid: no rule may fail any of these.
const valid = {
  'card drawn in once the pointer is there': '<button id=b>Fern stew</button><div id=k style="height:40px"></div><script>b.addEventListener("mousemove",()=>{for(let i=1;i<20;i+=1)setTimeout(()=>{k.textContent="Ready in "+i+" minutes"},i*30)},{once:true})</script>',
  'list that closes once chosen from': '<div id=l role=listbox aria-label=Pot><div role=option aria-selected=false tabindex=0>Clay</div><div role=option aria-selected=false tabindex=-1>Tin</div></div><button id=c>Pot: none</button><script>const O=[...l.children];O.forEach((o,i)=>{o.onclick=()=>{c.textContent="Pot: "+o.textContent;l.hidden=true;c.focus()};o.onkeydown=e=>{if(e.key==="Enter"||e.key===" "){e.preventDefault();o.click()}if(e.key.startsWith("Arrow"))O[1-i].focus()}})</script>',
  'menu over a sheet that is its close button': `<button id=b aria-expanded=false aria-controls=m>This is Garden City</button><div id=m hidden style="position:fixed;top:120px;left:20px;z-index:5;background:#fff"><a href="#x">History of it</a><a href="#y">Reasons to go</a></div><button id=s hidden aria-label=Close style="position:fixed;inset:0;z-index:4;margin:0;border:0;background:rgba(0,0,0,.8)"></button>
<script>const set=v=>{m.hidden=s.hidden=!v;b.setAttribute('aria-expanded',v)};b.onclick=()=>set(m.hidden);s.onclick=()=>{set(false);b.focus()};onkeydown=e=>{if(e.key==='Escape'&&!m.hidden){set(false);b.focus()}};m.addEventListener('focusout',e=>{if(e.relatedTarget&&!m.contains(e.relatedTarget))set(false)})</script>`,
  'link in a drawing': '<svg width=70 height=70 viewBox="0 0 70 70"><a href="/film" aria-label="Play the film"><path d="M5 5h60v60H5z" fill="#c00"/></a></svg><a href="#a">Home</a>',
  'native controls': `<details><summary>Care</summary><p>Water it</p></details><label><input type=checkbox> Gift</label><label><input type=radio name=r checked> A</label><label><input type=radio name=r> B</label><input type=range aria-label=Price><select aria-label=Size><option>S<option>M</select><button popovertarget=pop>Info</button><div popover id=pop>Open till six</div>${LINKS}`,
  'skip link shown on focus': '<a href="#c" style="position:absolute;left:-999px" onfocus="this.style.left=0" onblur="this.style.left=\'-999px\'">Skip</a><div id=c tabindex=-1>Content</div><button>Nothing yet</button>',
  'drawn again on every click': '<div id=app></div><script>let n=0,on=false;const draw=()=>{const id=document.activeElement?.id;app.innerHTML=`<button id=plus>More</button><output>${n} pots</output><button id=t aria-pressed="${on}" style="background:${on?"gold":"white"}">Gift</button>`;plus.onclick=()=>{n++;draw()};t.onclick=()=>{on=!on;draw()};if(id)document.getElementById(id)?.focus()};draw()</script>',
  'combobox with a pointed option': `<label for=c>Plant</label><input id=c role=combobox aria-expanded=false aria-controls=l autocomplete=off><ul id=l role=listbox aria-label=Plants hidden><li role=option id=o1>Fern</li><li role=option id=o2>Moss</li></ul><script>let i=-1;const O=[o1,o2];c.onfocus=()=>{l.hidden=false;c.setAttribute('aria-expanded',true)};c.onblur=()=>{setTimeout(()=>{l.hidden=true;c.setAttribute('aria-expanded',false)},50)};c.onkeydown=e=>{if(e.key==='ArrowDown'){i=(i+1)%2;c.setAttribute('aria-activedescendant',O[i].id)}if(e.key==='Enter'&&i>=0)c.value=O[i].textContent};O.forEach(o=>o.onmousedown=()=>c.value=o.textContent)</script><button>Next</button>`,
  'radio group with a moving stop': `<div role=radiogroup aria-label=Pot id=g><span role=radio tabindex=0 aria-checked=true>Clay</span> <span role=radio tabindex=-1 aria-checked=false>Tin</span></div><script>const R=[...g.children];const set=i=>R.forEach((r,j)=>{r.setAttribute('aria-checked',j===i);r.tabIndex=j===i?0:-1;r.style.fontWeight=j===i?700:400;if(j===i)r.focus()});R.forEach((r,i)=>r.onclick=()=>set(i));g.onkeydown=e=>{if(/^Arrow/.test(e.key)){e.preventDefault();set(1-R.indexOf(document.activeElement))}}</script>`,
  'carousel, load more, copy': `<div id=s>Slide 1</div><button id=n>Next slide</button><ul id=u><li>Fern</li></ul><button id=m>Load more</button><button id=k><span aria-hidden=true id=ic>□</span><span id=kt>Copy code</span></button><div id=live role=status></div><script>let i=1;n.onclick=()=>s.textContent='Slide '+(i=i%3+1);m.onclick=()=>u.insertAdjacentHTML('beforeend','<li>Moss</li>');k.onclick=()=>{ic.textContent='✓';live.textContent='Copied';setTimeout(()=>{ic.textContent='□';live.textContent=''},700)}</script>`,
  'page that moves by itself': '<p id=c>0</p><div id=s>Slide 0</div><div tabindex=0 role=region aria-label=Log style="height:60px;overflow:auto"><p>a<p>b<p>c<p>d</div><script>let n=0;setInterval(()=>{n++;c.textContent=n;s.textContent="Slide "+n},60)</script><button>Idle</button>',
  'cards with a link inside': '<div tabindex=0 class=box onclick="location.hash=\'fern\'"><h2>Fern</h2><a href="#fern">See the fern</a></div>',
  'menu opened by press, with roving items': `<button id=b aria-haspopup=menu aria-expanded=false>Sort</button><div id=m role=menu hidden><div role=menuitem tabindex=-1>Price</div><div role=menuitem tabindex=-1>Name</div></div><p id=o role=status></p><script>const I=[...m.children];const set=v=>{m.hidden=!v;b.setAttribute('aria-expanded',v);v?I[0].focus():b.focus()};b.onpointerdown=e=>{e.preventDefault();set(m.hidden)};b.onkeydown=e=>{if(e.key==='Enter'||e.key===' '){e.preventDefault();set(true)}};m.onkeydown=e=>{const i=I.indexOf(document.activeElement);if(e.key==='ArrowDown')I[(i+1)%2].focus();if(e.key==='Escape')set(false);if(e.key==='Enter')I[i].click()};I.forEach(x=>x.onclick=()=>{o.textContent='Sorted by '+x.textContent;set(false)})</script>`,
  'fields in two columns': '<div style="display:grid;grid-auto-flow:column;grid-template-rows:auto auto auto;width:500px"><input aria-label=A><input aria-label=B><input aria-label=C><input aria-label=D><input aria-label=E><input aria-label=F></div>',
};

const only = process.argv[2];
const started = Date.now();
const browser = await chromium.launch();
const problems = [];
const times = {};
const run = async (html, which, address = 'http://shop.test/') => {
  const context = await browser.newContext({ viewport: { width: 1000, height: 700 } });
  await context.route(`${address}**`, (route) => route.fulfill({ contentType: 'text/html', body: wrap(html) }));
  const found = [];
  try {
    for (const rule of which) {
      const page = await context.newPage();
      await page.goto(address);
      const t0 = Date.now();
      found.push(...await rule.run(page, { signal: AbortSignal.timeout(28_000) }));
      times[rule.id] = Math.max(times[rule.id] ?? 0, Date.now() - t0);
      for (const f of found) if (!await page.locator(f.selector).count()) problems.push(`${f.rule}: ${f.selector} finds nothing`);
      await page.close();
    }
  } finally { await context.close(); }
  return found;
};
const show = (found) => found.map((f) => `${f.certainty} ${f.rule} ${f.element}: ${f.detail}`).join('\n      ') || 'nothing';
const jobs = [];
for (const [name, id, bad, good, address, beside] of twins) { // `beside`: another barrier the good page has all the same
  jobs.push([`${name}, bad`, async () => { const found = await run(bad, rules, address); if (!found.some((f) => f.rule === id && f.certainty === 'fail')) problems.push(`${name}: ${id} missed the bad page. Found:\n      ${show(found)}`); }]);
  jobs.push([`${name}, good`, async () => { const found = (await run(good, rules, address)).filter((f) => f.certainty === 'fail' && f.rule !== beside); if (found.length) problems.push(`${name}: the good page got\n      ${show(found)}`); }]);
}
for (const [name, html] of Object.entries(valid)) jobs.push([name, async () => { const found = (await run(html, rules)).filter((f) => f.certainty === 'fail'); if (found.length) problems.push(`${name}: a valid page got\n      ${show(found)}`); }]);
jobs.push(['states', async () => {
  const context = await browser.newContext();
  await context.route('http://shop.test/**', (route) => route.fulfill({ contentType: 'text/html', body: wrap(`${tabs(true, true)}<details><summary>Care</summary><p id=care>Water it</p></details>${dialog()}<a href="/away">Away</a>`) }));
  const page = await context.newPage();
  await page.goto('http://shop.test/');
  const got = [];
  for await (const label of states(page)) got.push([label, await page.locator('#p2').isVisible(), await page.locator('#care').isVisible(), await page.locator('#d').isVisible()].join());
  assert.deepEqual(got.sort(), ['after button "Care",false,true,false', 'after button "Delivery options",false,false,true', 'after tab "Care",true,false,false']);
  assert.equal(page.url(), 'http://shop.test/');
  await context.close();
}]);
// The scroll that Space starts may come late on a busy machine, and move the control away between the aim and the press.
const LATE = "<div style='height:2000px'></div><script>{let due=false;addEventListener('keydown',e=>{if(e.key===' '){e.preventDefault();due=true}});addEventListener('mousemove',()=>{if(due){due=false;scrollBy({top:300,behavior:'instant'})}})}</script>";
const deaf = (js) => `<p id=more hidden>Closed on 25 and 26 December.</p><div role=button tabindex=0 style="width:200px" onclick="${js}">Show holidays</div>${LATE}`;
jobs.push(['a late scroll does not hide a control for the mouse only', async () => {
  const found = await run(deaf('more.hidden=false'), [rules.find((r) => r.id === 'controls')]);
  assert.ok(found.some((f) => f.rule === 'keyboard-activation'), show(found));
}]);
jobs.push(['a page that stops the press before anyone hears it', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  await page.setContent(wrap(deaf('more.hidden=false')).replace('<title>', "<script>for(const t of ['pointerdown','mousedown'])addEventListener(t,e=>e.stopImmediatePropagation(),true)</script><title>"));
  const found = await rules.find((r) => r.id === 'controls').run(page, { signal: AbortSignal.timeout(28_000) });
  assert.ok(found.some((f) => f.rule === 'keyboard-activation') && !found.incomplete, show(found));
  await context.close();
}]);
jobs.push(['a control that does nothing leaves the rule finished', async () => {
  const context = await browser.newContext(), page = await context.newPage();
  await page.setContent(wrap(`<iframe title=Shop width=400 height=200 srcdoc="<button>Pay</button>"></iframe>${deaf('')}`));
  const found = await rules.find((r) => r.id === 'controls').run(page, { signal: AbortSignal.timeout(28_000) });
  assert.equal(found.incomplete, undefined); assert.ok(!found.some((f) => f.rule === 'keyboard-activation'), show(found));
  await context.close();
}]);
jobs.push(['nothing is sent and nobody leaves', async () => {
  const context = await browser.newContext();
  const asked = [];
  await context.route('http://shop.test/**', (route) => { asked.push(`${route.request().method()} ${new URL(route.request().url()).pathname}`); return route.fulfill({ contentType: 'text/html', body: wrap('<button onclick="fetch(\'/api\',{method:\'POST\',body:1})">Order</button><button onclick="location.href=\'/away\'">Go</button><form method=post action="/form"><input name=a aria-label=A><button>Send</button></form><a href="/link">Link</a>') }); });
  for (const rule of rules) { const page = await context.newPage(); await page.goto('http://shop.test/'); await rule.run(page, { signal: AbortSignal.timeout(15_000) }); assert.equal(page.url(), 'http://shop.test/'); await page.close(); }
  assert.deepEqual([...new Set(asked)].filter((a) => a !== 'GET /favicon.ico'), ['GET /']);
  await context.close();
}]);
jobs.push(['on a live site nothing is bought, paid or removed', async () => {
  const context = await browser.newContext();
  const asked = [];
  await context.route(`${LIVE}**`, (route) => { asked.push(new URL(route.request().url()).pathname); return route.fulfill({ contentType: 'text/html', body: wrap(['Pay now', 'Order and add to basket', 'Remove from basket', 'Go to checkout', 'Delete', 'Sign out', 'Add to basket'].map((n) => `<button onclick="fetch('/did/${n.replaceAll(' ', '-')}')">${n}</button>`).join('')) }); });
  for (const rule of rules) { const page = await context.newPage(); await page.goto(LIVE); await rule.run(page, { signal: AbortSignal.timeout(28_000) }); await page.close(); }
  assert.deepEqual([...new Set(asked)].filter((a) => a.startsWith('/did')), ['/did/Add-to-basket']);
  await context.close();
}]);
jobs.push(['a rule that runs out of time says so', async () => {
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.setContent(wrap('<button>One</button><button>Two</button>'));
  assert.equal((await rules[0].run(page, { signal: AbortSignal.abort() })).incomplete, true);
  assert.equal((await rules[0].run(page, {})).incomplete, undefined);
  await context.close();
}]);
const queue = jobs.filter(([name]) => !only || name.includes(only));
const count = queue.length;
await Promise.all(Array.from({ length: 12 }, async () => { for (let job; (job = queue.shift());) await job[1]().catch((err) => problems.push(`${job[0]}: ${err.message}`)); }));
await browser.close();
console.log(`${count - new Set(problems.map((p) => p.split(':')[0])).size}/${count} pages as expected in ${((Date.now() - started) / 1000).toFixed(1)} s; slowest per rule: ${Object.entries(times).map(([id, ms]) => `${id} ${(ms / 1000).toFixed(1)} s`).join(', ')}`);
assert.equal(problems.length, 0, `\n  ${problems.join('\n  ')}`);
