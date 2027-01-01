// What appears or changes when a person uses the page: menus, dialogs, tooltips, toggles, suggestion lists, result counts. Zero AI.
//
//   import { rules } from './opened.mjs';
//   for (const rule of rules) findings.push(...await rule.run(freshPage, { signal }));
//
// While a rule runs, every non-GET request is dropped and the page cannot navigate away. Nothing is pressed that could buy, send,
// delete, book, sign in or give consent; a cookie banner is refused or closed, and put aside when it offers neither.
import { inPage } from './content.mjs';
import { moment } from './moments.mjs';

const KEY = 'a11y.opened';
const LOCAL = /^(file|data|about|blob):|^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:]*\.(localhost|test))([:/]|$)/;
const BUDGET = 40_000; // ms of work per rule; the caller stops a rule at 60 s
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Runs in the page once: which elements a person can see, what is new since the last look, and what covers what.
function tools() {
  const DANGER = /\b(buy|order|pay|check ?out|purchase|donate|(un)?subscribe|delete|remove|erase|clear|reset|sign ?(out|in|up)|log ?(out|in)|register|create account|send|submit|publish|post|share|confirm|accept|agree|allow|consent|book|reserve|call|chat|install|download|print|upload|save|follow|like|vote|report|block|add to)\b|kup(uj|ić)?\b|zapłać|zamów|usuń|wylogu|zalogu|zarejestruj|wyślij|akceptuj|zgadzam|zapisz|pobierz|dodaj do|rezerw|czat|kaufen|bestellen|löschen|abmelden|anmelden|senden|akzeptier|zustimm|buchen|acheter|supprimer|envoyer|accepter|connexion|réserver|comprar|eliminar|enviar|aceptar|iniciar sesión|reservar|acquista|accetta|invia|accedi|prenota/i;
  const LIVE = '[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log], output';
  const STATES = ['aria-expanded', 'aria-pressed', 'aria-selected', 'aria-current', 'aria-checked'];
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const kids = (el) => (el.shadowRoot ? [...el.shadowRoot.children, ...el.children] : el.children);
  const up = (el) => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const inside = (outer, el) => { for (let n = el; n; n = up(n)) if (n === outer) return true; return false; };
  const near = (el, css) => { for (let n = el; n; n = up(n)) if (n.matches(css)) return n; return null; };
  const active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el ?? document.body; };
  const hitAt = (x, y) => { let el = document.elementFromPoint(x, y); while (el?.shadowRoot) { const d = el.shadowRoot.elementFromPoint(x, y); if (!d || d === el) break; el = d; } return el; };
  const list = [], ids = new WeakMap(), paths = [];
  const find = (path) => { let root = document, el = null; for (const part of path.split(' >> ')) { el = root?.querySelector(part) ?? null; root = el?.shadowRoot; } return el; };
  const ref = (el) => { if (!ids.has(el)) { ids.set(el, list.length); list.push(el); } return ids.get(el); };

  // Every element that shows: not clipped away, see-through or moved off the side.
  const seen = () => {
    for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { /* cannot be finished */ }
    const out = new Set(), doc = document.documentElement;
    const page = { l: 0, t: -scrollY, r: innerWidth, b: Infinity }, view = { l: 0, t: 0, r: innerWidth, b: innerHeight };
    const cut = (a, r) => ({ l: Math.max(a.l, r.left), t: Math.max(a.t, r.top), r: Math.min(a.r, r.right), b: Math.min(a.b, r.bottom) });
    const visit = (el, clip, absClip, alpha) => {
      if (out.size > 12_000) return; // shortcut: the first 12,000 elements that show, raise it for longer pages
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return;
      const r = el.getBoundingClientRect(), opacity = alpha * cs.opacity;
      const own = cs.position === 'fixed' ? view : cs.position === 'absolute' ? absClip : clip;
      const s = cut(own, r);
      if (opacity > .05 && cs.visibility === 'visible' && s.r - s.l > 1 && s.b - s.t > 1 && !/inset\((50|100)%/.test(cs.clipPath)) out.add(el);
      if (el.localName === 'svg' || opacity <= .05 || cs.contentVisibility === 'hidden') return;
      const top = el === doc || el === document.body;
      const inner = !top && !/^(contents|inline)$/.test(cs.display) && /hidden|clip|auto|scroll/.test(cs.overflowX + cs.overflowY) ? cut(own, r) : own;
      const abs = cs.position !== 'static' || cs.transform !== 'none' ? inner : absClip;
      for (const c of kids(el)) if (!(el.localName === 'details' && !el.open && c.localName !== 'summary')) visit(c, inner, abs, opacity);
    };
    visit(doc, page, page, 1);
    return out;
  };
  const tops = (els) => { const set = new Set(els); return els.filter((el) => { for (let n = up(el); n; n = up(n)) if (set.has(n)) return false; return true; }); };
  const alike = (el) => `${el.localName}|${clean(el.textContent).slice(0, 80)}|${el.childElementCount}`;
  const usable = (el) => !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !near(el, '[inert]');
  // A link without an address says tabIndex 0, but Tab passes it by.
  const tabbable = (el) => el.tabIndex >= 0 && !el.matches('a:not([href], [tabindex], [contenteditable])') && usable(el) && el !== document.body && el !== document.documentElement;
  const control = (el) => tabbable(el) || (usable(el) && el.matches('button, [role=button], [role=link], [role=option], [role^=menuitem], [role=tab], [role=switch], [role=checkbox]'));
  const leaves = (el) => { const a = near(el, 'a[href], area[href]'), href = a?.getAttribute('href').trim() ?? ''; return !!a && href !== '' && !/^(#|javascript:)/i.test(href) && a.href.split('#')[0] !== location.href.split('#')[0]; };

  const W = {
    list, paths, ref, clean, up, inside, near, active, hitAt, seen, tops, tabbable, control, leaves, usable, LIVE, STATES, DANGER, spoke: [], left: '', touched: new Set(), noise: new Set(),
    /** An element by its number. One that was kept is found again after a reload or when a framework drew it anew. */
    el: (i) => { if (!list[i]?.isConnected && paths[i]) { const el = find(paths[i]); if (el) { list[i] = el; ids.set(el, i); } } return list[i] ?? document.createElement('i'); },
    keep: (k, el) => { const info = W.info(k, el); paths[info.i] = info.selector; return info; },
    snap: () => { W.base = seen(); W.spoke = []; W.left = ''; W.touched = new Set(); W.url = location.href; return W.base; },
    /** What shows now and did not at snap(). Something drawn again just as it was is not new. */
    fresh: (own) => {
      W.now = seen();
      const gone = new Set([...W.base].filter((el) => !el.isConnected).map(alike));
      const floats = (el) => { for (let n = el; n && n !== own; n = up(n)) if (/absolute|fixed/.test(getComputedStyle(n).position)) return clean(n.textContent).length > 10; return false; };
      return [...W.now].filter((el) => !W.base.has(el) && !(own && inside(own, el) && !floats(el)) && !(gone.size && gone.has(alike(el))) && ![...W.noise].some((n) => inside(n, el)));
    },
    danger: (k, el) => DANGER.test(`${k.name(el)} ${el.getAttribute('title') ?? ''} ${/^[a-z]+([-_][a-z]+)*$/i.test(el.id) ? el.id.replace(/[-_]/g, ' ') : ''}`) || /log-?in|sign-?(in|up|out)|log-?out|check-?out|purchase|delete/i.test([...el.attributes].map((a) => a.value).join(' ')) || /^(tel|mailto|sms|whatsapp):/i.test(el.getAttribute('href') ?? ''),
    info: (k, el) => ({ i: ref(el), selector: k.locate(el), element: k.describe(el), name: k.name(el), tag: el.localName, leaves: leaves(el), tab: tabbable(el) }),
    group: (el) => `${el.localName}.${el.getAttribute('class') ?? ''}.${el.getAttribute('role') ?? ''}.${up(el)?.getAttribute('class') ?? ''}`,
    /** States a screen reader is told, on the element, just around it and in it, with its name. */
    told: (k, el) => [k.name(el), ...[el, up(el), ...[...el.querySelectorAll('*')].slice(0, 10)].filter(Boolean).flatMap((n) => [...STATES.map((s) => n.getAttribute(s) && `${s}=${n.getAttribute(s)}`), n.disabled && 'disabled', n.checked && 'checked', n.localName === 'details' && n.open && 'open']).filter(Boolean)].join('|'),
    /** The layer that covers the page and the box in it, if the page behind cannot be clicked. `fresh` limits it to what just opened. */
    front: (fresh) => {
      const now = W.now ?? seen(), set = fresh && new Set(fresh), w = innerWidth, h = innerHeight;
      const points = [[.02, .03], [.5, .03], [.98, .03], [.02, .5], [.98, .5], [.02, .97], [.5, .97], [.98, .97], [.25, .25], [.75, .25], [.25, .75], [.75, .75], [.5, .5]].map(([x, y]) => hitAt(x * w, y * h)).filter(Boolean);
      const count = new Map();
      for (const hit of points) for (let n = hit; n && n !== document.body && n !== document.documentElement; n = up(n)) {
        const cs = getComputedStyle(n), r = n.getBoundingClientRect();
        const modal = n.matches(':modal'), whole = /fixed|absolute/.test(cs.position) && r.width >= w * .95 && r.height >= h * .9;
        if (modal || whole) { count.set(n, (count.get(n) ?? 0) + 1); break; }
      }
      let [cover, hits] = [...count].sort((a, b) => b[1] - a[1])[0] ?? [];
      if (!cover) return null;
      const stops = (el) => [...now].filter((n) => n !== el && inside(el, n) && (tabbable(n) || n.localName === 'iframe'));
      const paint = (el) => { const cs = getComputedStyle(el); return el.matches(':modal') || cs.backdropFilter !== 'none' && !!cs.backdropFilter || cs.backgroundImage !== 'none' || !/^rgba\(.*, 0\)$|transparent/.test(cs.backgroundColor); };
      let box = null;
      const own = stops(cover);
      if (own.length) { box = cover; for (let next = box; next;) { box = next; next = [...kids(box)].find((c) => own.every((s) => inside(c, s) && c !== s)); if (box !== cover && getComputedStyle(box).backgroundColor !== 'rgba(0, 0, 0, 0)') break; } }
      else if (clean(cover.innerText).length < 20) { // else it is a window of its own whose controls are still fading in
        const layers = [...now].filter((n) => n !== cover && !inside(cover, n) && /fixed|absolute/.test(getComputedStyle(n).position) && n.getBoundingClientRect().width > w * .15 && n.getBoundingClientRect().height > 60 && (!set || set.has(n)) && !near(n, 'header, nav'));
        box = tops(layers).filter((n) => { const r = n.getBoundingClientRect(); const hit = hitAt(Math.min(w - 2, Math.max(1, r.left + r.width / 2)), Math.min(h - 2, Math.max(1, r.top + Math.min(r.height / 2, 30)))); return hit && inside(n, hit) && stops(n).length; }).sort((a, b) => b.textContent.length - a.textContent.length)[0] ?? null;
      }
      if (!box || (set && !set.has(box) && !set.has(cover))) return null;
      const free = points.filter((p) => !inside(cover, p) && !inside(box, p) && !near(p, 'header')).length;
      const dims = paint(cover) || [...kids(cover)].some((c) => now.has(c) && !inside(c, box) && c.getBoundingClientRect().width >= w * .95 && c.getBoundingClientRect().height >= h * .9 && paint(c));
      const inBox = stops(box), r = box.getBoundingClientRect();
      return { cover, box, stops: inBox, blocks: hits >= 6 && free <= 1 && dims, frame: inBox.some((n) => n.localName === 'iframe'),
        // Mostly links, and at the edge of the screen: a drawer or a menu. A window in the middle is a dialog whatever it holds.
        menu: !!near(box, 'header, nav, [role=navigation], [role=menu], [role=listbox]') || (r.left < 5 || r.right > w - 5) && inBox.filter((n) => leaves(n) || n.matches('[role^=menuitem], [role=option]')).length > inBox.length * .7 };
    },
    /** The element with a dialog role that is this box: around it, or in it with most of its controls. */
    dialogOf: (k, box, stops) => [...document.querySelectorAll('dialog, [role=dialog], [role=alertdialog]')].concat([...W.now].filter((n) => n.matches('dialog, [role=dialog], [role=alertdialog]'))).find((n) => /dialog$/.test(k.role(n) ?? '') && (inside(n, box) || (inside(box, n) && stops.filter((s) => inside(n, s) || s === n).length >= stops.length / 2))),
    /** How an element looks: its own colours and lines, those of its wrapper and of what is in it. */
    look: (el, wrapper = el) => [...new Set([wrapper, el, ...[...el.querySelectorAll('*')].slice(0, 4)])].flatMap((n) => [null, '::before', '::after'].map((p) => {
      const cs = getComputedStyle(n, p);
      if (p && cs.content === 'none') return '';
      return [cs.color, cs.backgroundColor, cs.backgroundImage.slice(0, 80), cs.borderTopColor, cs.borderBottomColor, cs.borderBottomWidth, cs.boxShadow, cs.fontWeight, cs.textDecorationLine, cs.opacity, p ? cs.width : '', n.localName === 'path' ? cs.fill : ''].join();
    })).join('|'),
    /** A point where the mouse meets it. For a click it must not be on another control; for hovering any part of it will do. */
    aim: (el, hovering) => {
      if (!el?.isConnected) return null;
      let r = el.getBoundingClientRect();
      if (r.top < 60 || r.bottom > innerHeight - 20 || r.left < 0 || r.right > innerWidth) { el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' }); r = el.getBoundingClientRect(); }
      for (const [fx, fy] of [[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8], [.05, .5], [.95, .5]]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy, hit = hitAt(x, y);
        if (hit && inside(el, hit) && (hovering || hit === el || !near(hit, 'a, button, input, select') || inside(near(hit, 'a, button, input, select'), el))) return { x, y };
      }
      return null;
    },
  };
  // A link or form that would leave is noted, not followed.
  addEventListener('click', (e) => {
    const a = e.composedPath().find((n) => n instanceof Element && n.matches('a[href], area[href]'));
    if (e.defaultPrevented || !a || a.href.startsWith('javascript:') || (a.href.split('#')[0] === location.href.split('#')[0] && a.target !== '_blank')) return;
    W.left = a.href; e.preventDefault();
  });
  addEventListener('submit', (e) => { if (!e.defaultPrevented) { W.left = 'submit'; e.preventDefault(); } });
  window.open = (url) => { W.left = String(url ?? 'window'); return null; };
  new MutationObserver((records) => {
    for (const m of records) {
      const el = m.target.nodeType === 1 ? m.target : m.target.parentElement;
      if (!el) continue;
      W.touched.add(el);
      for (const live of [near(el, LIVE), ...[...m.addedNodes].filter((n) => n.nodeType === 1).map((n) => (n.matches('[role=alert], [role=status]') ? n : n.querySelector('[role=alert], [role=status]')))]) if (live && m.type !== 'attributes' && clean(live.textContent) && !W.noise.has(live)) W.spoke.push(live);
    }
  }).observe(document, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'src', 'hidden', 'open', ...STATES] });
  return W;
}

/** One page being used: the guard, the clock and the hands. */
export class Visit {
  constructor(page, signal) {
    Object.assign(this, { page, signal, end: Date.now() + BUDGET, findings: [], silent: new Set(), left: '', local: LOCAL.test(page.url()) });
    this.onDialog = (d) => { d.dismiss().catch(() => {}); };
    this.onPopup = (p) => { p.close().catch(() => {}); };
    this.onRoute = (route) => {
      const request = route.request();
      if (request.method() !== 'GET') return route.abort().catch(() => {});
      let top = false;
      try { top = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch { /* a request with no frame */ }
      if (top && !this.reloading) { this.left = request.url(); return route.fulfill({ status: 204 }).catch(() => {}); }
      return route.fallback().catch(() => {});
    };
  }
  /** Asked only while there is more to do, so a yes means the rule stops short. */
  over(need = 0) { const over = this.signal?.aborted === true || Date.now() + need > this.end || this.page.isClosed(); this.short ||= over; return over; }
  ask(fn, arg = null) { return inPage(this.page, `(k, a) => { const W = window[Symbol.for('${KEY}')] ??= (${tools})(); return (${fn})(k, W, a); }`, arg); }
  async start() {
    this.page.on('dialog', this.onDialog); this.page.on('popup', this.onPopup);
    await this.page.route('**/*', this.onRoute);
    if (this.page.url() === 'about:blank') this.html = await this.page.content();
    this.cdp = await this.page.context().newCDPSession(this.page).catch(() => null);
    await this.settle();
  }
  async stop() {
    this.page.off('dialog', this.onDialog); this.page.off('popup', this.onPopup);
    await this.page.unroute('**/*', this.onRoute).catch(() => {});
    await this.cdp?.detach().catch(() => {});
  }
  /** Waits for what opens by itself (a banner comes seconds after the page), and learns what moves by itself. */
  async settle(ms = 3_500) {
    await this.page.mouse.move(1, 1);
    await this.ask((k, W) => { W.snap(); });
    const until = Date.now() + (this.local ? 250 : ms);
    while (Date.now() < until && !await this.ask((k, W) => { W.now = W.seen(); return !!W.front()?.blocks; })) await sleep(this.local ? 80 : 400);
    await this.ask((k, W) => { W.snap(); });
    await sleep(this.local ? 80 : 500);
    await this.ask((k, W) => { for (const el of W.spoke) W.noise.add(el); for (const el of W.fresh()) if (!W.front()) W.noise.add(el); });
  }
  async reload() {
    const paths = await this.ask((k, W) => { W.paths.length = W.list.length; return W.paths; });
    this.reloading = true;
    try { if (this.html) await this.page.setContent(this.html); else await this.page.reload({ waitUntil: 'load', timeout: 12_000 }); } finally { this.reloading = false; }
    await this.ask((k, W, paths) => { W.paths.push(...paths); W.list.length = paths.length; }, paths);
    await this.settle(1_200);
    await this.past();
  }
  async snap() { this.left = ''; await this.ask((k, W) => { W.snap(); }); }
  /** Reads until fn gives something, at most ms. */
  async until(ms, fn, arg) { for (const end = Date.now() + ms; ;) { const got = await this.ask(fn, arg); if (got || Date.now() > end) return got; await sleep(60); } }
  shows(i) { return this.ask((k, W, i) => { const el = W.el(i); return W.seen().has(el); }, i); }
  gone(i, ms = 350) { return this.until(ms, (k, W, i) => { const el = W.el(i); return !el?.isConnected || !W.seen().has(el); }, i); }
  focus(i) { return this.ask((k, W, i) => { const el = W.el(i); el?.focus?.(); return !!el && W.active() === el; }, i); }
  async click(i) { const at = await this.ask((k, W, i) => W.aim(W.el(i)), i); if (at) await this.page.mouse.click(at.x, at.y); return !!at; }
  /** What Chromium tells assistive technology about an element; null where that cannot be read. */
  async tree(i) {
    try {
      const { result } = await this.cdp.send('Runtime.evaluate', { expression: `window[Symbol.for('${KEY}')].el(${i})` });
      const { nodes: [n] } = await this.cdp.send('Accessibility.getPartialAXTree', { objectId: result.objectId, fetchRelatives: false });
      return { ignored: n.ignored, role: n.role?.value ?? '', name: (n.name?.value ?? '').trim(), has: Object.fromEntries((n.properties ?? []).map((p) => [p.name, p.value.value])) };
    } catch { return null; }
  }
  /** Elements that show (or all of them) and have one of these listeners set right on them, by reference. */
  async listening(types, hidden = false) {
    // React listens at the root of the page and keeps each element's own handlers in a property.
    const react = await this.ask((k, W, [types, hidden]) => [...document.querySelectorAll('body *')].filter((el) => (hidden || W.base.has(el)) && Object.keys(el).some((key) => /^__react(Props|EventHandlers)\$/.test(key) && Object.keys(el[key] ?? {}).some((on) => el[key][on] && types.includes(on.slice(2).toLowerCase())))).slice(0, 400).map(W.ref), [types, hidden]);
    try {
      const { result } = await this.cdp.send('Runtime.evaluate', { expression: 'document' });
      const { listeners } = await this.cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId, depth: -1, pierce: true });
      const nodes = [...new Set(listeners.filter((l) => types.includes(l.type)).map((l) => l.backendNodeId))].slice(0, 900);
      const refs = await Promise.all(nodes.map(async (backendNodeId) => {
        const { object } = await this.cdp.send('DOM.resolveNode', { backendNodeId });
        const { result: r } = await this.cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, functionDeclaration: `function () { const W = window[Symbol.for('${KEY}')]; return this instanceof Element && this !== document.body && this !== document.documentElement && (${hidden} || W.base.has(this)) ? W.ref(this) : -1; }` });
        return r.value;
      }).map((p) => p.catch(() => -1)));
      return [...new Set([...react, ...refs.filter((i) => i >= 0)])];
    } catch { return react; }
  }
  /** Gets a banner or window that opened by itself out of the way, without agreeing to anything. */
  async past() {
    for (let i = 0; i < 3; i += 1) {
      const b = await this.ask((k, W) => {
        W.now = W.seen();
        const REFUSE = /reject|refuse|decline|\bdeny|necessary|essential|odrzu|niezb|ablehnen|notwendig|refuser|continuer sans|rechazar|rifiuta|weiger|not now|no,? thanks/i, CLOSE = /^(close|dismiss|zamknij|schlie(ß|ss)en|fermer|cerrar|chiudi|[×x✕✖])\b|^[×✕✖]$/i;
        const f = W.front();
        const banner = f?.blocks ? f.box : [...W.now].find((el) => /fixed|sticky/.test(getComputedStyle(el).position) && !el.matches('header') && !W.near(el, 'nav') && !el.querySelector('nav, header') && /cookie|consent|zgod|datenschutz|privacy|prywatno/i.test(el.innerText) && [...W.now].some((n) => W.inside(el, n) && n.matches('button, [role=button]')));
        if (!banner) return null;
        const buttons = [...W.now].filter((n) => W.inside(banner, n) && W.control(n) && !W.leaves(n) && !n.matches('input[type=checkbox], [role=switch], [role=tab], [aria-expanded]'));
        const pick = buttons.find((n) => REFUSE.test(k.name(n))) ?? buttons.find((n) => CLOSE.test(k.name(n)) || (!k.name(n) && /close|dismiss/i.test(n.className)));
        return { box: W.ref(banner), cover: f?.blocks ? W.ref(f.cover) : null, pick: pick ? W.ref(pick) : null };
      });
      if (!b) return;
      if (b.pick !== null && i < 2 && await this.click(b.pick) && await this.gone(b.box, 1_500)) continue;
      await this.ask((k, W, b) => { // no way to refuse it from here: put aside, as a person who has answered it would find the page
        for (const i of [b.box, b.cover]) { const el = W.el(i); if (el?.matches?.(':modal')) el.close(); el?.style?.setProperty('display', 'none', 'important'); }
        for (const el of [document.documentElement, document.body]) el.style.setProperty('overflow', 'visible', 'important');
        for (const el of document.querySelectorAll('[inert]')) el.inert = false;
      }, b);
    }
  }
  async add(rule, wcag, at, detail, certainty = 'fail') {
    if (this.findings.some((f) => f.rule === rule && (f.selector === at.selector || (rule.startsWith('dialog') && f.element === at.element)))) return;
    const finding = { rule, wcag, selector: at.selector, element: at.element, detail: detail + (at.more ? ` (and ${at.more} more like it)` : ''), certainty };
    this.findings.push(finding);
    finding.shot = at.shot ?? await moment(this.page, at.selector); // its own when the fault was proven twice and is gone by now
  }
}

const rule = (id, wcag, body) => ({
  id, wcag, mutates: true,
  run: async (page, { signal } = {}) => {
    const v = new Visit(page, signal);
    try {
      await v.start();
      let timer; // one slow step (a reload) must not carry the rule past its time
      const work = v.over() ? null : body(v);
      await Promise.race([work, new Promise((resolve) => { timer = setTimeout(() => { v.short = true; resolve(); }, Math.max(0, v.end + 1_000 - Date.now())); })]).finally(() => clearTimeout(timer));
      work?.catch(() => {});
    } catch (err) { if (!v.over() && !/closed|destroyed|navigat|Timeout/i.test(err.message)) throw err; v.short = true; } finally { await Promise.race([v.stop(), sleep(1_500)]); } // a page that hangs answers nothing, not even this
    if (v.short) v.findings.incomplete = true;
    return v.findings;
  },
});

// ---------------------------------------------------------------- Opened: menus, dialogs, toggles

/** A window that opened: is it a dialog for a screen reader, has it a name, and does the keyboard get into it? */
async function checkDialog(v, own) {
  const d = await v.until(own ? 0 : 200, (k, W, own) => {
    const fresh = own === null ? null : W.fresh(W.el(own));
    W.now ??= W.seen();
    const f = W.front(fresh);
    const named = (fresh ?? [...W.now]).find((n) => /^(alert)?dialog$/.test(k.role(n) ?? ''));
    if (!f?.blocks) return named ? { role: W.info(k, named), box: W.info(k, named) } : null;
    const role = W.dialogOf(k, f.box, f.stops);
    return { box: W.keep(k, f.box), role: role ? W.info(k, role) : null, blocks: true, frame: f.frame, menu: f.menu, stops: f.stops.length, title: W.clean(f.box.innerText).slice(0, 50) };
  }, own?.i ?? null);
  if (!d) return null;
  const opened = own ? `opened by ${own.element}` : 'that opens by itself';
  if (d.role) {
    const tree = await v.tree(d.role.i);
    if (tree ? !tree.ignored && /dialog$/.test(tree.role) && tree.name === '' : d.role.name === '') await v.add('dialog-name', '4.1.2', d.role, `the dialog ${opened} has no name, so a screen reader says only "dialog"; point aria-labelledby at its title, or give it an aria-label`);
  } else if (!d.menu && !d.frame) await v.add('dialog-role', '4.1.2', d.box, `the window ${opened} (${JSON.stringify(d.title)}) covers and blocks the page, but has no dialog role, so a screen reader is not told that a dialog opened or that the rest is out of reach; use <dialog> with showModal(), or role="dialog" with aria-modal="true" and a name`);
  if (!d.blocks || d.frame || !d.stops) return d;
  const where = (ms) => v.until(ms, (k, W, i) => W.inside(W.el(i), W.active()) || W.inside(W.active(), W.el(i)) && W.active() !== document.body, d.box.i);
  d.entered = await where(v.local ? 700 : 2_500); // some move focus only when their animation ends
  if (d.entered) return d;
  const met = [];
  for (let i = 0; i < 3; i += 1) {
    await v.page.keyboard.press('Tab');
    await sleep(40);
    if (await where(0)) return d;
    // In another window that lies on top of this one: that is where focus belongs now.
    if (await v.ask((k, W, i) => { const a = W.active(), top = W.near(a, 'dialog, [role=dialog], [role=alertdialog], [aria-modal=true]'), r = a.getBoundingClientRect(), hit = W.hitAt(r.left + r.width / 2, r.top + r.height / 2); return !!top && !W.inside(top, W.el(i)) && !!hit && W.inside(a, hit); }, d.box.i)) return d;
    met.push(await v.ask((k, W) => (W.active() === document.body ? '' : k.describe(W.active()))));
  }
  if (!met.some(Boolean) || !await v.shows(d.box.i)) return d;
  if (own && !await staysOut(v, own, d.box.i)) return d;
  const before = await v.ask((k, W, i) => { const all = [...W.seen()].filter(W.tabbable), first = all.findIndex((n) => W.inside(W.el(i), n)); return first - all.indexOf(W.active()); }, d.box.i);
  if (before > 0 && before <= 3) return d; // next in line: the presses above came while it was still opening
  await v.add('dialog-focus', '2.4.3', d.role ?? d.box, `the window ${opened} covers the page, but focus stays behind it: three presses of Tab went to ${met.filter(Boolean).join(', ')}${before > 0 ? `, and its first control is ${before} more stops away` : ', and its controls come earlier in the page'}; move focus into it when it opens (showModal() does)`);
  return d;
}

/** Opens it once more and only waits, since looking at a page can disturb it: true when focus is still outside. */
async function staysOut(v, own, box) {
  await close(v, own, { i: box });
  if (await v.shows(box) || !await v.focus(own.i)) return false;
  await v.page.keyboard.press('Enter');
  await sleep(v.local ? 500 : 2_000);
  return v.ask((k, W, i) => { const a = W.active(), box = W.el(i); return W.seen().has(box) && !W.inside(box, a); }, box);
}

/** Controls that came into view with no name. */
async function namelessIn(v, own) {
  const all = await v.ask((k, W, own) => {
    const groups = {};
    for (const el of W.fresh(W.el(own))) {
      if (!W.control(el) || k.name(el) || !/^(button|link|checkbox|radio|switch|tab|menuitem|textbox|combobox|searchbox|slider|spinbutton)$/.test(k.role(el) ?? '') || W.near(el, '[aria-hidden=true]')) continue;
      (groups[W.group(el)] ??= []).push(el);
    }
    return Object.values(groups).slice(0, 5).map((g) => ({ ...W.info(k, g[0]), role: k.role(g[0]), more: g.length - 1 }));
  }, own.i);
  for (const c of all) {
    const tree = await v.tree(c.i);
    if (tree && (tree.ignored || tree.name)) continue;
    await v.add('opened-name', '4.1.2', c, `a ${c.role} in what ${own.element} opens has no name, so a screen reader says only "${c.role}"; give it text or an aria-label that says what it does`);
  }
}

/** Switches drawn over a checkbox that is hidden from the keyboard as well. */
async function deadSwitches(v, own) {
  const all = await v.ask((k, W, own) => {
    const now = W.seen(), fresh = own === null ? null : new Set(W.fresh(W.el(own))), groups = {};
    for (const input of document.querySelectorAll('input[type=checkbox], input[type=radio]')) {
      if (input.disabled || input.checkVisibility({ visibilityProperty: true }) || W.near(input, '[inert]')) continue;
      const label = [...(input.labels ?? [])].flatMap((l) => [l, ...l.querySelectorAll('*')]).find((l) => now.has(l) && (!fresh || fresh.has(l)));
      if (!label || [...input.labels].some((l) => l.querySelector('a[href], button, [tabindex]'))) continue;
      let up = label, held = false;
      for (let i = 0; up && i < 4; i += 1, up = W.up(up)) held ||= W.tabbable(up);
      const twin = [...(W.up(W.up(label) ?? label)?.querySelectorAll('[role=checkbox], [role=switch], [role=radio], [aria-pressed]') ?? [])].some(W.tabbable);
      if (held || twin || W.danger(k, label)) continue;
      (groups[`${input.type}.${label.className}.${input.className}`] ??= []).push([input, label]);
    }
    return Object.values(groups).slice(0, 3).map((g) => ({ ...W.info(k, g[0][0]), label: W.ref(g[0][1]), text: W.clean([...g[0][0].labels].map((l) => l.textContent).join(' ')).slice(0, 60), type: g[0][0].type, more: g.length - 1 }));
  }, own?.i ?? null);
  for (const c of all) {
    if (v.over()) return;
    const checked = () => v.ask((k, W, i) => W.el(i).checked, c.i);
    const before = await checked();
    if (!await v.click(c.label)) continue;
    await sleep(120);
    if (await checked() === before) continue;
    if (c.type === 'checkbox' && await v.shows(c.label)) await v.click(c.label);
    await v.add('mouse-only', '2.1.1, 4.1.2', c, `${c.text ? `the ${c.type} ${JSON.stringify(c.text)}` : `this ${c.type}`} changes with a click on its picture, but the real field is hidden with display:none or visibility:hidden, so Tab skips it and a screen reader does not find it; hide it by clipping or opacity instead, and show focus on the picture`);
  }
}

async function opened(v) {
  const banner = await checkDialog(v, null);
  if (banner) { // its settings, which nobody else looks into
    const c = await v.ask((k, W, i) => {
      const SETTINGS = /settings|preferences|manage|customi[sz]e|options|choices|ustawieni|zaawans|dostosuj|zarządzaj|einstellung|anpassen|paramètre|personnalis|configur|preferenc|gestionar|personalizza/i;
      const el = [...W.seen()].find((n) => W.inside(W.el(i), n) && W.control(n) && !W.leaves(n) && SETTINGS.test(k.name(n)) && !W.DANGER.test(k.name(n)));
      return el ? W.info(k, el) : null;
    }, banner.box.i);
    if (c) {
      await v.snap();
      if (await v.click(c.i) && await v.until(1_500, (k, W, i) => W.fresh(W.el(i)).length, c.i)) { await sleep(300); await namelessIn(v, c); await deadSwitches(v, c); await chosen(v, c); }
    }
  }
  await v.past();
  const triggers = await v.ask((k, W) => {
    const now = W.snap(), turn = {};
    return [...now].filter((el) => !el.matches('input:not([readonly]), select, textarea, iframe, video, audio, summary, label, option') && W.usable(el) && !W.leaves(el) && !W.near(el, '[aria-hidden=true]')
      && (el.matches('button, input[readonly], [role=button], [aria-expanded], [aria-haspopup], a[href^="#"], a[href^="javascript:"], [popovertarget]') || (W.tabbable(el) && getComputedStyle(el).cursor === 'pointer'))
      && !(/^#./.test(el.getAttribute('href') ?? '') && now.has(document.getElementById(el.getAttribute('href').slice(1)))) && !(el.form && el.type === 'submit') && !el.matches('[role=tab], [role=option]') && !W.danger(k, el))
      .slice(0, 400).map((el, n) => { const g = W.group(el); turn[g] = (turn[g] ?? 0) + 1; return { ...W.keep(k, el), g, n, turn: turn[g], likely: el.matches('[aria-haspopup], [aria-expanded], [popovertarget]') || !!W.near(el, 'header, [role=banner]') || /dialog|modal|popup|menu|toggle|tooltip|dropdown|expand|open/i.test(`${el.className} ${el.id}`) ? 0 : 1 }; })
      .filter((c) => c.turn <= 5).map((c) => ({ ...c, more: turn[c.g] - 1 })).sort((a, b) => a.turn + 2 * a.likely - b.turn - 2 * b.likely || a.n - b.n);
  });
  const done = new Set(), idle = {};
  for (const c of triggers) {
    if ((idle[c.g] ?? 0) >= 2) continue; // two of its kind opened nothing
    if (v.over(1_200)) return;
    if (!await v.shows(c.i)) continue;
    const got = await open(v, c);
    if (!got) idle[c.g] = (idle[c.g] ?? 0) + 1;
    if (!got || done.has(got.what)) { if (got) await close(v, c, got); continue; }
    done.add(got.what);
    await checkOpened(v, c, got);
  }
}

const stateOf = (v, c) => v.ask((k, W, i) => { const el = W.el(i); return el?.isConnected ? { told: W.told(k, el), expanded: el.getAttribute('aria-expanded') ?? '', shows: W.seen().has(el) } : { told: '', expanded: '', shows: false }; }, c.i);

/** Uses a control with Enter, or with a click when Enter does nothing, and says what came into view. */
async function open(v, c) {
  c.before = await stateOf(v, c);
  if (c.before.expanded === 'true') return null; // open already
  await v.snap(); // before focus, which may open it already
  const focused = await v.focus(c.i);
  if (focused) await v.page.keyboard.press('Enter');
  const look = async (ms) => await seek(ms, true) ?? seek(0, false);
  const seek = (ms, wait) => v.until(ms, (k, W, [i, wait]) => {
    if (location.href.split('#')[0] !== W.url.split('#')[0]) return { away: true };
    const own = W.el(i), els = W.tops(W.fresh(own)).filter((el) => !W.inside(el, own) && W.clean(el.textContent) + el.querySelectorAll('button, input, img, svg').length !== '0');
    if (!els.length) return null;
    const area = (el) => { const r = el.getBoundingClientRect(); return r.width * r.height; };
    // The part it names comes first: a header may come back at the same time, because the page was scrolled.
    const part = document.getElementById(own.getAttribute('aria-controls') ?? ''), named = (el) => !!part && (W.inside(part, el) || W.inside(el, part));
    if (wait && part && !els.some(named)) return null; // not there yet
    const main = els.sort((a, b) => named(b) - named(a) || area(b) - area(a)).find((el) => W.clean(el.textContent)) ?? els[0];
    // One like it went away as it came: the next slide or another page of results, nothing that opened.
    const instead = W.tops([...W.base].filter((el) => !W.now.has(el) && !W.inside(own, el))).some((el) => W.clean(el.textContent) && (W.group(el) === W.group(main) || (W.up(el) && W.up(el) === W.up(main) && el.localName === main.localName)));
    return { i: W.ref(main), what: `${k.locate(main)}`, title: W.clean(main.innerText).slice(0, 50), instead };
  }, [c.i, wait]);
  let got = await look(focused ? 450 : 0);
  if (!got && !v.left && (await stateOf(v, c)).expanded === c.before.expanded && await v.click(c.i)) { got = await look(450); if (got) got.clicked = true; await v.page.mouse.move(1, 1); }
  if (got?.away) { await v.reload(); return null; }
  if (got) { await sleep(v.local ? 60 : 250); got.shot = await moment(v.page, c.selector); return got; }
  await falseState(v, c);
  return null;
}

/** Says "collapsed" while its content is there to see, and using it changes only the word. */
async function falseState(v, c) {
  if (c.before.expanded !== 'false') return;
  const after = await v.ask((k, W, i) => {
    const el = W.el(i);
    if (!el.isConnected || el.getAttribute('aria-expanded') !== 'true' || W.fresh().length) return null;
    let part = document.getElementById(el.getAttribute('aria-controls') ?? '');
    for (let n = el, d = 0; !part && n && d < 3; n = W.up(n), d += 1) part = n.nextElementSibling;
    const r = part?.getBoundingClientRect();
    if (!part || !W.base.has(part) || !W.now.has(part) || r.height < 20 || W.clean(part.innerText).length < 3) return null;
    const more = [...W.now].filter((n) => n !== el && W.group(n) === W.group(el) && n.getAttribute('aria-expanded') === 'false').length;
    return { shown: W.clean(part.innerText).slice(0, 50), more, part: W.ref(part), high: r.height };
  }, c.i);
  await v.page.keyboard.press('Enter');
  await sleep(v.local ? 60 : 400);
  // The same height both ways: nothing was cut off that it opens.
  const same = after && Math.abs(await v.ask((k, W, i) => W.el(i).getBoundingClientRect().height, after.part) - after.high) < 4;
  if (same && !v.findings.some((f) => /only the word/.test(f.detail))) await v.add('toggle-state', '4.1.2', { ...c, more: after.more }, `says it is collapsed (aria-expanded="false") while its content (${JSON.stringify(after.shown)}) is in full view, and pressing it changes only the word; leave aria-expanded and the button out where the content is always open`);
}

async function checkOpened(v, c, got) {
  const s = await v.ask((k, W, [i, box]) => {
    const el = W.el(box), own = W.el(i), all = [...W.now].filter(W.tabbable), stops = all.filter((n) => W.inside(el, n));
    let over = false; for (let n = el; n && n !== document.body; n = W.up(n)) over ||= /fixed|absolute/.test(getComputedStyle(n).position);
    return { focusIn: W.inside(el, W.active()), moved: W.active() !== own && W.active() !== document.body, spoke: W.spoke.length > 0, stops: stops.length, field: stops.some((n) => n.matches('input:not([type=checkbox]):not([type=radio]), textarea')), over,
      gap: stops.length ? all.indexOf(stops[0]) - all.indexOf(own) : 0, popup: own.matches('[aria-haspopup]:not([aria-haspopup=false]), [popovertarget], [commandfor]') };
  }, [c.i, got.i]);
  const after = await stateOf(v, c);
  const d = await checkDialog(v, c);
  // Focus may follow only once the panel has come in.
  if (s.over && !s.focusIn && !s.moved && !d?.entered) s.moved = await v.until(v.local ? 300 : 800, (k, W, i) => W.active() !== W.el(i) && W.active() !== document.body, c.i);
  if (!v.over()) await namelessIn(v, c);
  if (!v.over()) await deadSwitches(v, c);
  if (!v.over(1_500) && await v.shows(got.i)) await chosen(v, c);
  let past = false;
  // A panel laid over the page that the next presses of Tab do not lead into.
  if (!d?.blocks && !d?.entered && s.over && !s.focusIn && !s.moved && s.stops && (s.field || s.stops >= 3) && (s.gap < 0 || s.gap >= 5) && await v.focus(c.i) && await v.shows(got.i)) {
    const inIt = () => v.ask((k, W, i) => W.inside(W.el(i), W.active()) || !!W.active().getAttribute('aria-activedescendant'), got.i);
    let entered = false;
    for (const key of ['ArrowDown', 'Tab', 'Tab', 'Tab']) { await v.page.keyboard.press(key); await sleep(50); entered ||= await inIt(); }
    past = !entered && await v.shows(got.i);
  }
  let how = await close(v, c, got);
  // What does not close again was brought by scrolling or belongs to the page.
  if (past && how) await v.add('popup-focus', '2.4.3', { ...c, more: 0, shot: got.shot }, `opens a panel over the page (${JSON.stringify(got.title)}), but focus stays here and Tab goes on past it: ${s.gap < 0 ? 'the panel comes earlier in the page' : `its first control is ${s.gap} stops away`}; move focus into the panel, or put it right after this control`);
  // Did anything tell a screen reader that it opened? Only for what this control opens and shuts.
  if (!how || got.instead || !after.shows || d?.blocks || s.focusIn || s.moved || s.spoke || c.before.told !== after.told || (s.popup && how !== 'itself')) return;
  const stale = c.before.expanded !== '';
  if (v.silent.has(c.g)) return; // one finding for all of its kind
  if (!stale) {
    // The arrows of a slider bring what comes next and a player's buttons its captions, they open nothing; a tooltip comes with the mouse, not with the press.
    const at = await v.ask((k, W, i) => (/\b(next|previous|prev)\b|slide|następn|poprzedni|nächste|vorherige|suivant|précédent|siguiente|anterior|næste|neste|forrige|nästa|föregående|volgende|vorige|successiv|precedente|\b(play|pause|(un)?mute|sound|volume)\b|\blyd\b|dźwięk|odtw[aó]rz|abspielen|\bton\b/i.test(k.name(W.el(i))) || /\b(next|previous|prev)\b|swiper|carousel/i.test(W.el(i).getAttribute('class')) ? 'slider' : W.aim(W.el(i))), c.i);
    if (at === 'slider') return;
    if (at) await v.page.mouse.move(at.x, at.y);
    const there = (k, W, [i, title]) => W.seen().has(W.el(i)) || !!title && W.tops(W.fresh()).some((n) => W.clean(n.innerText).slice(0, 50) === title); // some draw it anew each time
    const hovered = at && await v.until(500, there, [got.i, got.title]);
    await v.page.mouse.move(1, 1);
    // Then it is a tooltip. One that focus brings up as well needs no state, nor one that came with the mouse on its way to click; one that waits for Enter does.
    if (hovered && (got.clicked || !await v.gone(got.i, 900) || !await v.focus(c.i) || await v.until(500, there, [got.i, got.title]))) return;
    if (hovered) how = 'the mouse';
  }
  v.silent.add(c.g);
  await v.add('toggle-state', '4.1.2', { ...c, shot: got.shot }, stale ? `opens ${JSON.stringify(got.title)}, but aria-expanded stays "${after.expanded}", so a screen reader says it is still closed; change it to "true" when it opens`
    : `opens and closes ${JSON.stringify(got.title)}, but nothing says so: no aria-expanded, the same name, and focus stays here; put aria-expanded="false" on ${c.tag === 'button' ? 'it' : 'a <button>'} and change it to "true" when it opens`, how === 'itself' || stale ? 'fail' : 'review');
}

/** Shuts what a control opened: with the control itself, Escape, its close button, or a reload. Says which worked. */
async function close(v, c, got) {
  if (!await v.shows(got.i)) { await v.ask((k, W) => W.active().blur?.()); return ''; }
  if (await v.focus(c.i)) { await v.page.keyboard.press('Enter'); if (await v.gone(got.i, 500)) return 'itself'; }
  if (await v.click(c.i)) { await v.page.mouse.move(1, 1); if (await v.gone(got.i, 400)) return 'itself'; }
  await v.page.keyboard.press('Escape');
  if (await v.gone(got.i)) return 'Escape';
  const x = await v.ask((k, W, i) => { const fresh = new Set(W.fresh()), el = [...W.now].find((n) => (W.inside(W.el(i), n) || fresh.has(n)) && W.control(n) && !W.leaves(n) && (/^(close|dismiss|cancel|zamknij|anuluj|schließen|fermer|cerrar|[×✕✖x]$)/i.test(k.name(n)) || /close|dismiss/i.test(`${n.className} ${n.id}`))); return el ? W.ref(el) : -1; }, got.i);
  if (x >= 0 && await v.click(x) && await v.gone(got.i, 1_000)) return 'its close button';
  if (!v.over(6_000)) await v.reload();
  return '';
}

// ---------------------------------------------------------------- Chosen: which one of a set is on

/** Sets of alike controls where the one that is on differs only in colour or line. Proved by choosing another one. */
async function chosen(v, own) {
  const sets = await v.ask((k, W, own) => {
    const now = W.seen(), fresh = own === null ? null : new Set(W.fresh(W.el(own))), sets = new Map();
    const items = [...now].filter((el) => (!fresh || fresh.has(el)) && W.control(el) && !el.matches('input, select, textarea, summary, label, iframe') && !W.near(el, '[aria-hidden=true]'));
    const count = new Map();
    for (const el of items) for (let n = W.up(el); n; n = W.up(n)) count.set(n, (count.get(n) ?? 0) + 1);
    for (const el of items) {
      let wrap = el;
      while (W.up(wrap) && count.get(W.up(wrap)) === 1) wrap = W.up(wrap);
      const box = W.up(wrap); // rows of a calendar are one set
      const key = box?.matches('tr, [role=row]') ? W.up(box) : box;
      if (key) sets.set(key, [...(sets.get(key) ?? []), { el, wrap }]);
    }
    const out = [];
    for (const [box, all] of sets) {
      const first = all[0].el, r = box.getBoundingClientRect();
      const mates = all.filter((m) => m.el.localName === first.localName && m.el.getAttribute('role') === first.getAttribute('role'));
      if (mates.length < 2 || mates.length > 100 || r.width < 20) continue;
      const looks = mates.map((m) => W.look(m.el, m.wrap)), tally = {};
      for (const l of looks) tally[l] = (tally[l] ?? 0) + 1;
      const usual = Object.entries(tally).sort((a, b) => b[1] - a[1])[0];
      const odd = mates.filter((m, i) => looks[i] !== usual[0]);
      if (!odd.length || (mates.length > 2 && odd.length > mates.length * .4)) continue;
      const states = (m) => W.told(k, m.el).split('|').slice(1).join('|');
      const plain = mates.filter((m, i) => looks[i] === usual[0]);
      if (odd.some((m) => states(m) !== states(plain[0]))) continue; // told already
      const pages = mates.map((m) => Number(W.clean(m.el.textContent)));
      const numbered = pages.every((n) => Number.isInteger(n) && n > 0) && pages.every((n, i) => !i || n > pages[i - 1]) && pages[0] === 1;
      const paging = numbered && odd.length === 1 && [box, W.up(box), first].some((n) => n && /\bpag(e|er|es|inat\w*)\b|pagination|paginat/i.test(`${n.className} ${n.id} ${n.getAttribute('aria-label') ?? ''} ${n.getAttribute('href') ?? ''}`));
      const said = /current|selected|aktualn|wybran|aktuell|ausgewählt|actuel|actual/i.test(k.name(odd[0].el));
      if (paging && !said) { out.push({ ...W.info(k, odd[0].el), paging: true }); continue; }
      const next = plain.concat(mates.length === 2 ? odd : []).find((m) => !W.leaves(m.el) && !W.danger(k, m.el) && !(m.el.form && m.el.type === 'submit'));
      if (!next || said) continue;
      out.push({ ...W.info(k, odd[0].el), next: W.keep(k, next.el).i, wrap: W.ref(next.wrap), other: k.describe(next.el), odd: [...new Set(odd.map((m) => W.look(m.el, m.wrap)).concat(mates.length === 2 ? usual[0] : []))], mates: mates.map((m) => [W.ref(m.el), W.ref(m.wrap)]), n: mates.length });
    }
    return out.sort((a, b) => !!b.paging - !!a.paging).slice(0, 10);
  }, own?.i ?? null);
  for (const s of sets) {
    if (s.paging) { await v.add('chosen-by-looks', '4.1.2, 1.3.1', s, 'is the page the person is on, but only its look says so; put aria-current="page" on it'); continue; }
    if (v.over(900)) return;
    if (!await v.shows(s.next)) continue;
    const told = () => v.ask((k, W, i) => (W.el(i).isConnected ? W.told(k, W.el(i)) : null), s.next);
    let hit = null;
    for (const [i, wrap] of s.n === 2 ? s.mates : [[s.next, s.wrap]]) {
      s.next = i;
      const was = await told();
      const looked = await v.ask((k, W, [i, w]) => W.look(W.el(i), W.el(w)), [i, wrap]);
      if (!await v.click(i)) continue;
      await v.page.mouse.move(1, 1);
      await v.ask((k, W) => { W.active().blur?.(); });
      await sleep(v.local ? 80 : 300);
      if (v.left) { v.left = ''; continue; }
      hit = await v.ask((k, W, [i, w, odd, looked]) => { const now = W.seen(), el = W.el(i); if (!now.has(el) || W.left) return null; const l = W.look(el, W.el(w)); return l !== looked && odd.includes(l) ? { told: W.told(k, el), alone: true, name: k.describe(el) } : null; }, [i, wrap, s.odd, looked]);
      if (hit && hit.told !== was) hit = null;
      if (hit) break;
    }
    if (hit) await v.add('chosen-by-looks', '4.1.2, 1.3.1', s, `is one of a set of ${s.n}; choosing ${hit.name} gives that one the look of the chosen one, but no aria-pressed, aria-selected or aria-current, so a screen reader does not say which is chosen; set the state together with the look`);
  }
}

// ---------------------------------------------------------------- Hovered: what the mouse brings up

async function hovered(v) {
  await v.past();
  await v.snap();
  // Style sheets of another address cannot be read in the page, but the browser gives their text.
  let foreign = [];
  try {
    const sheets = [];
    v.cdp.on('CSS.styleSheetAdded', ({ header }) => { if (header.sourceURL && header.length < 2e6) sheets.push(header); });
    await v.cdp.send('DOM.enable'); await v.cdp.send('CSS.enable');
    const closed = await v.ask(() => [...document.styleSheets].filter((s) => { try { return !s.cssRules; } catch { return true; } }).map((s) => s.href));
    foreign = await Promise.all(sheets.filter((h) => closed.includes(h.sourceURL)).slice(0, 12).map(async (h) => (await v.cdp.send('CSS.getStyleSheetText', { styleSheetId: h.styleSheetId })).text));
    foreign = foreign.map((text) => (text.match(/[^{}]*:hover[^{}]*\{[^{}]*\}/g) ?? []).join('\n'));
    await v.cdp.send('CSS.disable');
  } catch { /* not Chromium */ }
  const heard = await v.listening(['mouseenter', 'mouseover', 'pointerenter', 'pointerover']);
  const spots = await v.ask((k, W, [foreign, heard]) => {
    const now = W.base, found = new Map(), turn = {};
    const add = (el, sure) => { const r = el?.getBoundingClientRect(); if (el && now.has(el) && !found.has(el) && r.width * r.height < innerWidth * innerHeight * .4) found.set(el, sure); };
    const read = (list) => { for (const r of list) {
      if (r.cssRules?.length && !r.selectorText) { if (!r.media || matchMedia(r.media.mediaText).matches) read(r.cssRules); continue; }
      if (!r.selectorText?.includes(':hover') || !/display|visibility|opacity|height|transform|clip|left|top|scale/.test(r.style.cssText)) continue;
      for (const part of r.selectorText.split(/,(?![^(]*\))/)) {
        const at = part.lastIndexOf(':hover'), host = part.slice(0, at).trim(), rest = part.slice(at + 6);
        if (at < 0 || !/[\s>+~]/.test(rest.trim() ? rest : '')) continue;
        try { for (const el of [...document.querySelectorAll(host + rest)].filter((n) => !now.has(n)).slice(0, 4)) { let h = el; while (h && !h.matches(host)) h = /[+~]/.test(rest) ? h.previousElementSibling ?? W.up(h) : W.up(h); add(h, true); } } catch { /* not a selector on its own */ }
      }
    } };
    for (const s of document.styleSheets) try { read(s.cssRules); } catch { /* another address */ }
    for (const text of foreign) try { const s = new CSSStyleSheet(); s.replaceSync(text); read(s.cssRules); } catch { /* cannot be read */ }
    for (const i of heard) add(W.el(i), false);
    for (const el of now) if (el.matches('[aria-haspopup], [data-tooltip], [data-tip], [data-tippy-content], [class*=tooltip i], header li, nav li, header [tabindex], nav [tabindex]')) add(el, false);
    // An element that only wraps another one of the same size is the same place for the mouse.
    const size = (el) => { const r = el.getBoundingClientRect(); return [r.left, r.top, r.right, r.bottom].map((n) => Math.round(n / 4)).join(); };
    for (const el of [...found.keys()]) for (let n = W.up(el); n; n = W.up(n)) if (found.has(n) && size(n) === size(el)) { found.set(n, found.get(n) || found.get(el)); found.delete(el); break; }
    // Menus at the top matter most and often open slowly: they come early and get more time.
    return [...found].map(([el, sure], n) => { const g = W.group(el); turn[g] = (turn[g] ?? 0) + 1; return { ...W.keep(k, el), g, n, turn: turn[g], sure: sure ? 0 : W.near(el, 'header, nav') || el.getBoundingClientRect().bottom + scrollY < 200 ? 1 : 2 }; }).filter((s) => s.turn <= 4).sort((a, b) => a.turn + a.sure - b.turn - b.sure || a.n - b.n);
  }, [foreign, heard]);
  const kinds = new Set(), idle = {};
  let fading = false; // the layer behind the last menu may still lie over the page
  for (const s of spots) {
    if ((idle[s.g] ?? 0) >= 2) continue;
    if (v.over(1_500)) return;
    await v.page.mouse.move(1, 1);
    await sleep(60);
    // Back to the top: the keys pressed for the last one may have scrolled the page, and headers slide away then.
    fading = await v.ask(() => { const moved = scrollY > 0; scrollTo({ top: 0, behavior: 'instant' }); return moved; }) || fading;
    const at = await v.until(fading ? 1_200 : 0, (k, W, i) => W.aim(W.el(i), true), s.i);
    fading = false;
    if (!at) continue;
    await v.snap();
    await v.page.mouse.move(at.x, at.y, { steps: 3 });
    const show = () => v.ask((k, W, i) => {
      const own = W.el(i), or = own.getBoundingClientRect();
      const box = W.tops(W.fresh()).map((el) => [el, el.getBoundingClientRect()]).filter(([el, r]) => r.width * r.height > 300 && (W.clean(el.innerText).length > 1 || W.tabbable(el))).sort((a, b) => b[1].width * b[1].height - a[1].width * a[1].height)[0];
      if (!box) return null;
      const [el, r] = box, under = new Set(), x = (f) => r.left + r.width * f, y = (f) => r.top + r.height * f;
      for (const fx of [.05, .3, .5, .7, .95]) for (const fy of [.1, .35, .6, .9]) if (x(fx) < or.left || x(fx) > or.right || y(fy) < or.top || y(fy) > or.bottom)
        for (const n of document.elementsFromPoint(x(fx), y(fy))) if (!W.inside(el, n) && !W.inside(n, el) && !W.inside(own, n) && W.base.has(n) && ([...n.childNodes].some((t) => t.nodeType === 3 && W.clean(t.data)) || (n.localName === 'img' && k.name(n)) || W.near(n, 'a[href], button, input, select, textarea'))) under.add(n); // a picture that only decorates may be covered
      const controls = [...W.now].filter((n) => W.inside(el, n) && W.control(n)), buttons = controls.filter((n) => !W.leaves(n) && k.name(n) && ![...W.base].some((o) => o !== n && W.inside(own, o) && W.tabbable(o) && k.name(o) === k.name(n)));
      return { ...W.info(k, el), what: `${el.className}|${Math.round(r.width / 20)}|${W.group(own)}`, text: W.clean(el.innerText).slice(0, 60) || k.name(el), covers: under.size, window: !!W.near(el, '[role=dialog], [role=alertdialog], [aria-modal=true]') || !!el.querySelector('[role=dialog], [aria-modal=true]'), controls: controls.length, button: buttons[0] ? W.info(k, buttons[0]) : null, wasThere: controls.some((n) => W.base.has(n)) };
    }, s.i);
    let box = null;
    const most = Date.now() + 2_000;
    for (let end = Date.now() + (s.sure < 2 ? 600 : 300); !box && Date.now() < end;) {
      await sleep(70);
      box = await show();
      // The mouse may have brushed a menu on its way here, whose layer now lies on top for a moment.
      if (!box && !await v.until(0, (k, W, i) => W.aim(W.el(i), true), s.i)) end = Math.min(most, Date.now() + 600);
    }
    if (!box) { idle[s.g] = (idle[s.g] ?? 0) + 1; continue; }
    if (kinds.has(box.what) || kinds.has(box.selector)) continue;
    const kind = [box.what, box.selector];
    for (const name of kind) kinds.add(name);
    const late = async () => { // a cookie window that came late: out of the way, and this spot once more
      if (s.twice) return;
      s.twice = true;
      await v.past();
      if (await v.shows(box.i)) return; // it was something else
      for (const name of kind) kinds.delete(name);
      spots.splice(spots.indexOf(s) + 1, 0, s);
    };
    fading = true;
    await sleep(250); // a panel that is still sliding in
    box = await show() ?? box;
    if (box.window) { // one that stays when the mouse leaves opened by the clock
      await v.page.mouse.move(1, 1);
      if (!await v.gone(box.i, 900)) { await late(); continue; }
      await v.page.mouse.move(at.x, at.y, { steps: 3 });
      await sleep(400);
      box = await show() ?? box;
    }
    const words = JSON.stringify(box.text);
    s.shot = await moment(v.page, s.selector);
    if (box.button) box.button.shot = await moment(v.page, box.button.selector);
    let stuck = false;
    if (box.covers) {
      await v.page.keyboard.press('Escape');
      stuck = !await v.gone(box.i, 450);
      if (stuck) s.shot = await moment(v.page, s.selector);
    }
    await v.page.mouse.move(1, 1);
    const left = await v.gone(box.i, 900);
    if (!left) { await late(); continue; }
    // Once more, or a slow menu of the spot before this one gets blamed on it.
    await v.until(1_200, (k, W, i) => W.aim(W.el(i), true), s.i); // its own layer may still be fading over it
    await v.page.mouse.move(at.x, at.y, { steps: 3 });
    let again = null; // it may be drawn anew each time
    for (const end = Date.now() + 1_000; again?.text !== box.text && Date.now() < end;) { await sleep(70); again = await show(); }
    let lost = false;
    if (again?.text === box.text) { // straight to the nearest edge of it: it must wait for the pointer
      const to = await v.ask((k, W, [i, at]) => { const r = W.el(i).getBoundingClientRect(); return { x: Math.min(Math.max(at.x, r.left + 3), r.right - 3), y: Math.min(Math.max(at.y, r.top + 3), r.bottom - 3) }; }, [again.i, at]);
      if (Math.hypot(to.x - at.x, to.y - at.y) < 300) { // what shows further off, such as a slide, is not for the pointer to go to
        await v.page.mouse.move(to.x, to.y, { steps: 2 });
        await sleep(400);
        lost = !await v.shows(again.i);
      }
    }
    await v.page.mouse.move(1, 1);
    if (again?.text !== box.text || !await v.gone(again.i, 900)) continue;
    box = again;
    if (stuck) await v.add('hover-dismiss', '1.4.13', s, `shows ${words} when the mouse is on it, laid over other content, and Escape does not close it; only moving the pointer away does, which people who use magnification cannot do without losing their place; let Escape close it`);
    if (lost) await v.add('hover-content', '1.4.13', s, `shows ${words} on hover, which goes away when the pointer moves onto it, so it cannot be read magnified; keep it open while the pointer is on it`);
    if (!v.over()) await hoverOnly(v, s, box, words);
    if (box.controls > 3 && !v.over(3_000)) await deeper(v, at, box);
  }
}

/** Menus in a menu: the mouse goes on to the first items of the panel, and what those open is checked in the same way. */
async function deeper(v, at, box) {
  const enter = async () => { await v.page.mouse.move(at.x, at.y, { steps: 3 }); return v.until(700, (k, W, i) => W.seen().has(W.el(i)), box.i); };
  await v.page.mouse.move(1, 1);
  if (!await v.gone(box.i, 900) || !await enter()) return;
  await sleep(250);
  const items = await v.ask((k, W, i) => [...W.snap()].filter((el) => el.matches('li, [role^=menuitem], a[href], button') && W.inside(W.el(i), el) && !W.near(W.up(el), 'li, [role^=menuitem]') && (W.tabbable(el) || [...el.querySelectorAll('a[href], button')].some((n) => W.base.has(n)))).slice(0, 2).map((el) => W.keep(k, el)), box.i);
  for (const item of items) {
    const to = await v.ask((k, W, i) => W.aim(W.el(i), true), item.i);
    if (!to || v.over(2_000)) return;
    await v.page.mouse.move(to.x, to.y, { steps: 6 });
    const sub = await v.until(600, (k, W, i) => {
      const own = W.el(i), panel = W.tops(W.fresh()).map((el) => [el, [...W.now].filter((n) => W.inside(el, n) && W.control(n)).length]).sort((a, b) => b[1] - a[1])[0];
      return panel?.[1] > 2 && !W.inside(panel[0], own) ? { ...W.info(k, panel[0]), controls: panel[1], button: null, text: W.clean(panel[0].innerText).slice(0, 60) } : null;
    }, item.i);
    if (!sub) continue;
    item.shot = await moment(v.page, item.selector);
    if (await enter() && await v.gone(sub.i, 900)) await hoverOnly(v, item, sub, JSON.stringify(sub.text));
    return;
  }
}

/** 2.1.1: is what the mouse brings up there for the keyboard too? */
async function hoverOnly(v, s, box, words) {
  const tries = await v.ask((k, W, [i, b, name]) => {
    const own = W.el(i), box = W.el(b), now = W.seen();
    if ([...box.querySelectorAll('a[href], button, [tabindex]')].concat(box).some((n) => W.tabbable(n) && n.checkVisibility({ visibilityProperty: true }))) return null; // only see-through: Tab gets there
    // The control itself, one around it, those in it, and a button beside it that may open the same.
    const all = [own, W.near(own, 'a[href], button, [tabindex]'), ...own.querySelectorAll('a[href], button, [tabindex], summary'), ...[...(W.up(own)?.children ?? [])].flatMap((n) => [n, ...n.querySelectorAll(':scope > button, :scope > * > button')]).filter((n) => n.matches('button, [role=button]'))];
    return { stops: [...new Set(all)].filter((n) => n && now.has(n) && W.tabbable(n) && !W.inside(box, n)).slice(0, 6).map((n) => ({ ...W.info(k, n), safe: !W.leaves(n) && !W.danger(k, n) && !(n.form && n.type === 'submit') })),
      // Does it take focus itself? A button beside it may be there for something else.
      mine: [own, W.near(own, 'a[href], button, [tabindex]'), ...own.querySelectorAll('a[href], button, [tabindex], summary')].some((n) => n && now.has(n) && W.tabbable(n) && !W.inside(box, n)),
      // The same button in plain view, or a menu in the header whose link may lead to the same.
      soft: !!box && [...now].some((n) => !W.inside(box, n) && W.tabbable(n) && k.name(n) === name) || !!W.near(own, 'header, nav, [role=banner]') };
  }, [s.i, box.i, box.button?.name]);
  if (!tries) return;
  // The same element, or the same panel drawn anew.
  const brought = (ms) => v.until(ms, (k, W, [i, text]) => { const el = W.el(i); return el.isConnected && W.seen().has(el) || !!text && W.tops(W.fresh()).some((n) => W.clean(n.innerText).slice(0, 60) === text); }, [box.i, box.text]);
  for (const t of tries.stops) {
    if (v.over()) return;
    if (!await v.focus(t.i)) continue;
    if (await brought(200)) return;
    for (const key of ['ArrowDown', 'ArrowRight', ...(t.safe ? ['Enter'] : [])]) { await v.page.keyboard.press(key); if (await brought(key === 'Enter' ? 700 : 300)) { await v.page.keyboard.press('Escape'); if (!await v.gone(box.i)) await v.page.keyboard.press(key); return; } }
    await v.ask((k, W) => { W.active().blur?.(); });
  }
  if (!box.controls) { if (tries.mine) await v.add('hover-only', '2.1.1', s, `shows ${words} on hover, but not on focus or Enter, so keyboard users never see it; show it on focus too`, tries.stops.every((n) => n.safe) ? 'fail' : 'review'); }
  else if (box.button && tries.stops.length) await v.add('hover-only', '2.1.1', box.button, `comes into view only while the mouse is on ${s.element}: Tab skips it, and focus on ${tries.stops[0].element} does not bring it up, so it cannot be used with a keyboard; show it on :focus-within too, or keep it in view`, s.leaves || tries.soft ? 'review' : 'fail');
  else if (!tries.mine) await v.add('hover-only', '2.1.1', s, `opens ${words} for the mouse only: it takes no focus and nothing in it or beside it does, so the ${box.controls} controls it opens cannot be reached with a keyboard; make it a <button aria-expanded> that opens the same on Enter`, box.controls > 1 ? 'fail' : 'review');
  else await v.add('hover-only', '2.1.1', s, `opens ${words} for the mouse only: neither focus nor the keys on ${tries.stops[0].element} brings up its ${box.controls} controls; add a button that opens it, unless the page the link goes to has all of them`, 'review');
}

// ---------------------------------------------------------------- Pressed: controls that answer only a mouse

async function pressed(v) {
  await v.past();
  await v.snap();
  const clicks = await v.listening(['click', 'mousedown', 'mouseup', 'pointerdown', 'pointerup'], true);
  const [plain, spots] = await v.ask((k, W, heard) => {
    heard = new Set(heard.map(W.el));
    const now = W.base, turn = {}, plain = {}, spots = [];
    for (const el of now) {
      const cs = getComputedStyle(el);
      if ((cs.cursor !== 'pointer' && !(heard.has(el) && W.tabbable(el))) || !W.usable(el) || W.near(el, '[aria-hidden=true]')) continue;
      const text = W.clean(el.textContent);
      const around = W.up(el) && W.near(W.up(el), 'a[href], button, summary, label, [tabindex]:not([tabindex="-1"])');
      if (W.tabbable(el)) { // takes focus, but as what?
        if (!el.matches('a[href], button, input, select, textarea, summary, iframe, label, [role], [contenteditable]') && text.length > 0 && text.length < 80 && ![...el.querySelectorAll('*')].some(W.tabbable) && (el.scrollHeight <= el.clientHeight + 4 || cs.overflowY === 'visible')) (plain[W.group(el)] ??= []).push(el);
        continue;
      }
      const parent = W.up(el);
      if ((!heard.has(el) && parent && getComputedStyle(parent).cursor === 'pointer') || el.matches('a[href], button, input, select, textarea, label, option, summary, video, audio, iframe')) continue;
      if (around && (!heard.has(el) || !around.matches('a[href]') || !W.leaves(around))) continue; // part of a control that takes focus
      if (W.near(el, '[role=tab], [role=option], [role^=menuitem], [role=radio], [role=slider], [role=treeitem], [role=gridcell]') || W.near(el, 'label') || [...el.querySelectorAll('a[href], button, input, select, [tabindex]')].some((n) => W.tabbable(n))) continue;
      // A drawn list or switch over a real field that takes focus, though it does not show.
      let real = parent; for (let d = 0; d < 2 && real; d += 1) real = [...real.querySelectorAll('select, input')].some((n) => W.tabbable(n) && n.checkVisibility({ visibilityProperty: true })) ? null : W.up(real);
      if (!real) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 8 || r.height < 8 || r.width * r.height > innerWidth * innerHeight * .5 || W.danger(k, el) || W.DANGER.test(text.slice(0, 80))) continue;
      const g = W.group(el); turn[g] = (turn[g] ?? 0) + 1;
      if (turn[g] <= 2) spots.push({ ...W.keep(k, el), g, n: spots.length, turn: turn[g], link: around ? W.ref(around) : null });
    }
    // Those that come into view with the mouse on what is around them, such as the arrows on a photo.
    for (const el of heard) {
      const r = el.getBoundingClientRect(), g = W.group(el);
      let host = W.up(el);
      while (host && (!now.has(host) || host.getBoundingClientRect().width < 60)) host = W.up(host);
      if (now.has(el) || !el.isConnected || r.width < 16 || r.height < 16 || r.width * r.height > 20_000 || getComputedStyle(el).cursor !== 'pointer' || !host || W.tabbable(el) || el.matches('button, input, select, textarea, label') || [...el.querySelectorAll('a[href], button, input')].length || W.danger(k, el) || W.DANGER.test(W.clean(el.textContent).slice(0, 80))) continue;
      const around = W.near(W.up(el), 'a[href], button, summary, label, [tabindex]:not([tabindex="-1"])'); turn[g] = (turn[g] ?? 0) + 1;
      if (turn[g] <= 2 && (!around || around.matches('a[href]') && W.leaves(around))) spots.push({ ...W.keep(k, el), g, n: spots.length, turn: turn[g], link: around ? W.ref(around) : null, host: W.ref(host) });
    }
    for (const s of spots) s.more = turn[s.g] - 1;
    return [Object.values(plain).slice(0, 8).map((g) => ({ ...W.info(k, g[0]), more: g.length - 1 })), spots.sort((a, b) => a.turn - b.turn || a.n - b.n)];
  }, clicks);
  for (const c of plain) {
    const tree = await v.tree(c.i);
    if (tree && /^(generic|none|StaticText|paragraph|LabelText|)$/.test(tree.role)) await v.add('role-missing', '4.1.2', c, `takes focus and looks like something to press, but has no role: a screen reader reads ${c.name || c.element} as plain text; use a <button> or a link${/expanded|haspopup/.test(Object.keys(tree.has).join()) ? '' : ' (with aria-expanded if it opens something)'}`);
  }
  await deadSwitches(v, null);
  const found = new Set();
  for (const s of spots) {
    if (v.over(1_200)) return;
    if (found.has(s.g)) continue;
    const hit = await useIt(v, s);
    if (!hit) continue;
    const other = await sameByKeys(v, s, hit);
    if (other === null) return;
    if (!other) { found.add(s.g); await v.add('mouse-only', '2.1.1', s, `${hit.does} with a click, but takes no focus, and no control near it does the same from the keyboard; make it a <button>`, hit.sure ? 'fail' : 'review'); }
    if (hit.shown !== null && await v.shows(hit.shown)) { await v.page.keyboard.press('Escape'); if (!await v.gone(hit.shown) && await v.click(s.i) && !await v.gone(hit.shown)) { if (v.over(6_000)) return; await v.reload(); } }
  }
}

/** Clicks it and says what that did, leaving out what the page does by itself, on any click, or for a mouse just passing. */
async function useIt(v, s) {
  await v.page.mouse.move(1, 1);
  if (s.host !== undefined) {
    const on = await v.ask((k, W, i) => W.aim(W.el(i), true), s.host);
    if (!on) return null;
    await v.page.mouse.move(on.x, on.y, { steps: 3 });
    if (!await v.until(600, (k, W, i) => W.seen().has(W.el(i)), s.i)) return null;
  }
  const at = await v.ask((k, W, i) => W.aim(W.el(i)), s.i);
  if (!at) return null;
  await v.snap();
  await v.page.mouse.move(at.x, at.y);
  await v.ask((k, W) => { for (const type of ['pointerdown', 'mousedown', 'pointerup', 'mouseup', 'click']) document.body.dispatchEvent(new MouseEvent(type, { bubbles: true })); });
  await sleep(v.local ? 60 : 250);
  if (await v.ask((k, W) => { const n = W.tops(W.fresh()).length; W.quiet = new Set(W.touched); W.base = W.now; W.touched = new Set(); W.left = ''; return n; })) return null; // it opens on hover: another rule's
  v.left = '';
  await v.page.mouse.click(at.x, at.y);
  await sleep(v.local ? 100 : 400);
  const hit = await v.ask((k, W, i) => {
    const own = W.el(i), els = W.tops(W.fresh(own)).filter((el) => W.clean(el.textContent) || el.querySelector('img, svg, input'));
    const moved = [...W.touched].filter((el) => !W.quiet.has(el) && el !== document.body && el !== document.documentElement && el !== own && !W.inside(own, el) && el.isConnected && (W.now.has(el) || W.base.has(el)));
    return { away: W.left, shown: els[0] ? W.ref(els[0]) : null, text: els[0] ? W.clean(els[0].innerText).slice(0, 50) : '', changed: moved.slice(0, 40).map(W.ref), near: moved.some((el) => W.inside(W.up(W.up(own) ?? own) ?? own, el)) };
  }, s.i);
  const away = hit.away || v.left;
  if (away) return s.link === null && /^https?:/.test(away) ? { ...hit, away, does: 'opens another page', sure: true } : null;
  if (hit.shown !== null) return { ...hit, does: `opens ${JSON.stringify(hit.text)}`, sure: hit.text !== '' };
  return hit.changed.length && hit.near ? { ...hit, does: 'changes what is shown beside it', sure: s.link !== null || s.element.startsWith('<a>') } : null;
}

/** Tries the controls around it that take focus: does one of them do the same? null when time ran out. */
async function sameByKeys(v, s, hit) {
  if (hit.away) return v.ask((k, W, url) => [...document.querySelectorAll('a[href]'), ...W.seen()].some((a) => a.href?.split?.('#')[0] === url.split('#')[0] && W.tabbable(a)), hit.away); // seen() looks into shadow roots too
  const tries = await v.ask((k, W, i) => {
    const own = W.el(i), name = k.clean(own.textContent).toLowerCase(), now = W.seen();
    let box = own;
    for (let d = 0; d < 5 && W.up(box) && W.up(box) !== document.body && W.up(box).getBoundingClientRect().height < innerHeight; d += 1) box = W.up(box);
    const all = [...now].filter((n) => W.tabbable(n) && n !== own), alike = (n) => name.length > 2 && k.name(n).toLowerCase() === name;
    return [...new Set([...all.filter(alike), ...all.filter((n) => W.inside(box, n) || W.inside(n, own))])].filter((n) => !W.danger(k, n)).slice(0, 6).map((n) => ({ i: W.ref(n), press: !W.leaves(n) && !(n.form && n.type === 'submit') && !n.matches('input, select, textarea') }));
  }, s.i);
  for (const t of tries) {
    if (v.over()) return null;
    if (!await v.focus(t.i)) continue;
    for (const key of [...(t.press ? ['Enter'] : []), 'ArrowRight']) {
      await v.ask((k, W) => { W.touched = new Set(); });
      await v.page.keyboard.press(key);
      await sleep(v.local ? 60 : 250);
      if (await v.ask((k, W, ids) => ids.some((i) => W.touched.has(W.el(i))), hit.changed.concat(hit.shown ?? []))) return true;
    }
  }
  return false;
}

// ---------------------------------------------------------------- Told: suggestions and counts nobody hears

async function told(v) {
  await v.past();
  await suggestions(v);
  if (!v.over(3_000)) await counts(v);
}

async function suggestions(v) {
  const fields = await v.ask((k, W) => {
    const SEARCH = /search|find|where|destination|city|location|\bfrom\b|\bto\b|szuk|dokąd|skąd|miast|such|wohin|ort\b|recherch|ville|busca|dónde|destino|cerca/i;
    const PERSONAL = /mail|phone|tel|name|imi|nazw|address|adres|post ?code|zip|card|pass|hasł|kod/i;
    return [...W.seen()].filter((el) => el.matches('input:not([type]), input[type=text], input[type=search], [role=combobox][contenteditable], [role=searchbox]') && W.tabbable(el)).filter((el) => { const says = `${k.name(el)} ${el.getAttribute('placeholder') ?? ''} ${el.id} ${el.name ?? ''}`; return el.type === 'search' || el.matches('[role=combobox], [role=searchbox]') || (SEARCH.test(says) && !PERSONAL.test(says)); }).slice(0, 2).map((el) => W.keep(k, el));
  });
  for (const f of fields) {
    if (v.over(2_000)) return;
    await v.snap();
    if (!await v.click(f.i)) continue;
    await sleep(150);
    await v.ask((k, W, i) => { W.el(i).select?.(); }, f.i); // some fields are filled in already
    await v.page.keyboard.type('par', { delay: 60 });
    const list = () => v.ask((k, W, i) => {
      const own = W.el(i), r = own.getBoundingClientRect(), fresh = W.fresh(own);
      const items = fresh.filter((n) => (n.matches('[role=option], li, a[href], button, [role=button]') || getComputedStyle(n).cursor === 'pointer') && W.clean(n.innerText).length > 1 && n.getBoundingClientRect().bottom > r.bottom && n.getBoundingClientRect().left < r.right + 200 && n.getBoundingClientRect().right > r.left - 200);
      const rows = W.tops(items);
      if (rows.length < 2) return null;
      const box = W.tops(fresh).find((n) => W.inside(n, rows[0]) && W.inside(n, rows[1])) ?? W.up(rows[0]);
      const at = own.getAttribute.bind(own);
      return { ...W.keep(k, box), first: W.keep(k, rows[0]).i, words: rows.slice(0, 2).map((n) => W.clean(n.innerText).slice(0, 30)), n: rows.length, own: W.active() === own, spoke: W.spoke.length > 0 || fresh.some((n) => n.matches(W.LIVE)) || !!W.near(box, W.LIVE),
        says: ['aria-expanded', 'aria-controls', 'aria-owns', 'aria-haspopup', 'aria-autocomplete', 'aria-activedescendant', 'list', 'aria-describedby'].some((a) => at(a)) || /combobox/.test(at('role') ?? '') || !!W.near(own, '[role=combobox]') };
    }, f.i);
    let got = null;
    for (const end = Date.now() + (v.local ? 500 : 2_500); !got && Date.now() < end;) { await sleep(120); got = await list(); }
    if (!got) continue;
    await sleep(v.local ? 60 : 400);
    got = await list() ?? got;
    const words = got.words.map((w) => JSON.stringify(w)).join(', ');
    if (got.own && !got.spoke && !got.says) await v.add('suggestions-silent', '4.1.2, 4.1.3', f, `typing brings up ${got.n} suggestions (${words}) below the field, but nothing says so: the field has no role="combobox" or aria-expanded, and no live region speaks; build it as a combobox with a listbox, or say the number of suggestions in a role="status" element`);
    // Arrow keys, then Tab: does either get into the list?
    const state = () => v.ask((k, W, [i, b]) => { const own = W.el(i), box = W.el(b), a = W.active(); return { mark: `${own.getAttribute('aria-activedescendant')}|${own.value ?? own.textContent}|${a === own}|${[...box.querySelectorAll('*')].slice(0, 60).map((n) => n.className?.baseVal ?? `${n.className}${n.getAttribute('aria-selected')}${getComputedStyle(n).backgroundColor}`).join()}`, in: W.inside(box, a), open: box.isConnected && W.seen().has(box), stops: [...box.querySelectorAll('*'), box].some((n) => W.tabbable(n)) }; }, [f.i, got.i]);
    await v.focus(f.i);
    const before = await state();
    await v.page.keyboard.press('ArrowDown'); await sleep(80); await v.page.keyboard.press('ArrowDown'); await sleep(120);
    const arrows = await state();
    if (arrows.in || arrows.mark !== before.mark || !arrows.open || arrows.stops) continue;
    await v.page.keyboard.press('Tab');
    await sleep(80);
    if ((await state()).in) continue;
    await v.focus(f.i);
    await sleep(150);
    if (!await v.shows(got.first)) { await v.page.keyboard.type('i'); await sleep(v.local ? 100 : 900); }
    await v.ask((k, W) => { W.left = ''; W.touched = new Set(); W.base = W.seen(); }); v.left = '';
    const was = (await state()).mark;
    if (!await v.shows(got.first) || !await v.click(got.first)) continue;
    await sleep(v.local ? 80 : 400);
    const now = await state();
    if (v.left || await v.ask((k, W) => W.left || W.url !== location.href) || now.mark !== was || !now.open) await v.add('mouse-only', '2.1.1', { ...got, more: 0 }, `the suggestions below ${f.element} (${words}) work with a click, but Arrow Down in the field changes nothing and Tab passes them by, so they cannot be chosen with a keyboard; move through them with the arrow keys (aria-activedescendant) and choose with Enter`);
    return;
  }
}

/** Ticks a filter and watches for a number that changes elsewhere on the page. */
async function counts(v) {
  const filters = await v.ask((k, W) => {
    const now = W.seen(), turn = {};
    return [...document.querySelectorAll('input[type=checkbox], input[type=radio], [role=checkbox], [role=switch], button[aria-pressed]')].flatMap((el) => {
      const face = now.has(el) ? el : [...(el.labels ?? [])].find((l) => now.has(l)), form = el.form;
      const g = W.group(el); turn[g] = (turn[g] ?? 0) + 1;
      if (!face || turn[g] > 2 || el.checked || !W.usable(el) || el.required || W.danger(k, el) || /consent|zgod|agree|terms|regulamin|newsletter|remember/i.test(`${k.name(el)} ${el.id} ${el.name ?? ''}`)) return [];
      if (form && form.querySelector('input[type=email], input[type=password], input[type=tel], textarea')) return [];
      return [{ ...W.keep(k, el), face: W.ref(face), turn: turn[g] }];
    }).sort((a, b) => a.turn - b.turn).slice(0, 4);
  });
  const texts = `(W) => { const out = []; for (const el of W.seen()) {
    if (![...el.childNodes].some((n) => n.nodeType === 3 && /\\d/.test(n.data)) || W.near(el, 'label, button, option, a, time, input, [role=button], [role=timer]')) continue;
    let n = el; for (let i = 0; i < 2 && !/\\p{L}{3}/u.test(n.textContent); i += 1) n = W.up(n) ?? n;
    const text = W.clean(n.innerText);
    if (text.length < 100 && /\\p{L}{3}/u.test(text) && !/[€$£%]|\\bzł|\\bPLN|\\bEUR|\\d[:.]\\d\\d\\b/.test(text)) out.push([n, text]);
  } return out; }`;
  for (const f of filters) {
    if (v.over(2_500)) return;
    await v.snap();
    await v.ask(`(k, W) => { W.counts = new Map((${texts})(W)); }`);
    await sleep(v.local ? 150 : 700); // a clock or a carousel counts by itself
    await v.ask(`(k, W) => { const now = new Map((${texts})(W)); for (const [el, t] of W.counts) if (now.get(el) !== t) W.counts.delete(el); W.spoke = []; }`);
    if (!(await v.focus(f.i))) await v.click(f.face); else await v.page.keyboard.press('Space');
    const hit = await v.until(v.local ? 700 : 4_500, `(k, W) => {
      if (W.left || location.pathname !== new URL(W.url).pathname) return { away: true };
      const mould = (t) => t.replace(/\\d[\\d\\s.,]*/g, '# ');
      const was = new Map([...W.counts].map(([el, t]) => [mould(t), t])), gone = new Set([...W.counts.values()]);
      const now = (${texts})(W);
      for (const [, t] of now) gone.delete(t);
      for (const [el, t] of now) { const old = W.counts.get(el) ?? was.get(mould(t)); if (old && old !== t && mould(old) === mould(t) && gone.has(old)) return { ...W.info(k, el), old, text: t, live: !!W.near(el, W.LIVE) || !!el.querySelector(W.LIVE) }; }
      return null; }`);
    if (!hit) continue;
    if (hit.away || v.left) { v.left = ''; continue; }
    await sleep(v.local ? 150 : 1_000); // a live region may be filled last
    const heard = await v.ask((k, W, i) => ({ spoke: W.spoke.some((el) => !W.near(el, '[aria-roledescription=carousel], [class*=carousel i], [class*=slider i], [class*=slick i], [class*=swiper i]')), stays: W.active() === W.el(i) || W.active() === document.body || !W.el(i).isConnected }), f.i);
    if (!hit.live && !heard.spoke && heard.stays) await v.add('count-silent', '4.1.3', hit, `changes from ${JSON.stringify(hit.old)} to ${JSON.stringify(hit.text)} after ticking ${f.element}, but nobody hears it: it is in no live region and focus does not move to it; put it in an element with role="status" that is there from the start`);
    return;
  }
}

export const rules = [
  rule('opened', '4.1.2, 2.4.3, 2.1.1', opened), // dialog-name, dialog-role, dialog-focus, popup-focus, opened-name, toggle-state, mouse-only (switches), chosen-by-looks
  rule('hovered', '1.4.13, 2.1.1', hovered), // hover-dismiss, hover-content, hover-only
  rule('pressed', '2.1.1, 4.1.2', pressed), // mouse-only, role-missing
  rule('chosen', '4.1.2, 1.3.1', async (v) => { await v.past(); await v.snap(); await chosen(v, null); }), // chosen-by-looks
  rule('told', '4.1.2, 4.1.3, 2.1.1', told), // suggestions-silent, count-silent, mouse-only (suggestions)
];
