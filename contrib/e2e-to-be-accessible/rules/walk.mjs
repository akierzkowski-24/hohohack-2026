// Rules that press Tab and Shift+Tab through a page and judge what a sighted keyboard user sees at each stop. Zero AI.
//
//   walk-forward  focus nobody can see (2.4.7), focus under another layer (2.4.11), focus on aria-hidden controls (4.1.2)
//   walk-back     the same page from the end with Shift+Tab, where bars at the top cover what scrolls to the edge (2.4.11)
//   walk-opened   opens menus, panels and answers with Enter, walks on, closes with Escape, and watches where focus is
//
// What is seen is decided by pictures: with and without focus for 2.4.7, with and without a loud colour on the control for
// 2.4.11 (so a see-through layer hides nothing). While a rule runs, only GET requests pass and the page cannot navigate.
//
// shortcut: Chromium only (screenshots over CDP), main frame only; walk the frames too once an audit needs it.
import { inflateSync } from 'node:zlib';
import { inPage } from './content.mjs';
import { moment } from './moments.mjs';

const KEY = 'a11y.walk';
const BUDGET = 23_000;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// ---------------------------------------------------------------- pictures

/** Decodes the PNGs Chromium writes: 8 bits a channel, RGB or RGBA, not interlaced. */
function decodePng(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), size = file[25] === 6 ? 4 : 3;
  const parts = [];
  for (let at = 8; at < file.length;) {
    const length = file.readUInt32BE(at);
    if (file.toString('latin1', at + 4, at + 8) === 'IDAT') parts.push(file.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = inflateSync(Buffer.concat(parts)), stride = width * size, data = new Uint8Array(stride * height);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)], from = y * (stride + 1) + 1, to = y * stride;
    for (let i = 0; i < stride; i += 1) {
      const left = i >= size ? data[to + i - size] : 0, up = y > 0 ? data[to + i - stride] : 0;
      let guess = 0;
      if (filter === 1) guess = left;
      else if (filter === 2) guess = up;
      else if (filter === 3) guess = (left + up) >> 1;
      else if (filter === 4) {
        const corner = i >= size && y > 0 ? data[to + i - stride - size] : 0;
        const a = Math.abs(up - corner), b = Math.abs(left - corner), c = Math.abs(left + up - 2 * corner);
        guess = a <= b && a <= c ? left : b <= c ? up : corner;
      }
      data[to + i] = raw[from + i] + guess;
    }
  }
  return { width, height, size, data };
}

/** The window as it is painted. Equal pictures have equal bytes, so they are decoded only when they differ. */
class Picture {
  constructor(base64) { this.bytes = base64; }
  get png() { this.decoded ??= decodePng(Buffer.from(this.bytes, 'base64')); return this.decoded; }
}
/** Pixels that differ between a and b, inside `box` and outside it. With `again`, only those where `again` looks like `a`. */
function changed(a, b, box, again) {
  if (a.bytes === b.bytes) return { near: 0, far: 0 };
  const { width, height, size, data: p } = a.png, q = b.png.data, r = again?.png.data;
  if (p.length !== q.length || (r && r.length !== p.length)) return { near: Infinity, far: Infinity };
  const apart = (u, v, i) => Math.max(Math.abs(u[i] - v[i]), Math.abs(u[i + 1] - v[i + 1]), Math.abs(u[i + 2] - v[i + 2]));
  let near = 0, far = 0;
  for (let y = 0, i = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1, i += size) {
      if (apart(p, q, i) < 6 || (r && apart(p, r, i) >= 6)) continue;
      if (x >= box.x - 12 && x <= box.x + box.w + 12 && y >= box.y - 12 && y <= box.y + box.h + 12) near += 1; else far += 1;
    }
  }
  return { near, far };
}

// ---------------------------------------------------------------- in the page

function kit(key) {
  const at = Symbol.for(key);
  if (window[at]) return;
  const W = window[at] = { seen: new Set() };
  const numbers = new Map(), list = [];
  W.id = (el) => { if (!numbers.has(el)) { numbers.set(el, list.length); list.push(el); } return numbers.get(el); };
  W.el = (id) => list[id];
  const up = (el) => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const inside = W.inside = (outer, el) => { for (let n = el; n; n = up(n)) if (n === outer) return true; return false; };
  const chain = (el) => { const out = []; for (let n = el; n; n = up(n)) out.push(n); return out; };
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  W.active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el && el !== document.documentElement ? el : document.body; };
  const hitAt = (x, y) => { let el = document.elementFromPoint(x, y); while (el?.shadowRoot) { const deeper = el.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === el) break; el = deeper; } return el; };
  W.name = (el) => clean(el.getAttribute('aria-label') || el.innerText || el.labels?.[0]?.innerText || el.title || el.querySelector?.('[alt]')?.alt || el.querySelector?.('[aria-label]')?.getAttribute('aria-label')).slice(0, 60);
  const all = (css) => {
    const out = [];
    const visit = (root) => { for (const el of root.querySelectorAll('*')) { if (el.matches(css)) out.push(el); if (el.shadowRoot) visit(el.shadowRoot); } };
    visit(document);
    return out;
  };
  const shown = W.shown = (el) => el.isConnected && el.checkVisibility({ visibilityProperty: true });
  /** What Tab should stop at, in source order: only used to look ahead and to count. */
  W.stops = () => all('a[href], button, input, select, textarea, summary, [tabindex], [contenteditable=true], iframe').filter((el) => el.tabIndex >= 0 && !el.matches(':disabled, input[type=hidden]')
    && !(el.type === 'radio' && el.name && !el.checked) && shown(el) && !el.closest('[inert]'));
  const hiddenRoot = (el) => chain(el).filter((n) => n.getAttribute('aria-hidden') === 'true').at(-1);

  /** Boxes that cut off what is drawn outside them: ancestors with overflow, as far as positioning lets them. */
  const clips = (el) => {
    const out = [];
    let pos = getComputedStyle(el).position;
    for (let n = up(el); n && n !== document.body && n !== document.documentElement && pos !== 'fixed'; n = up(n)) {
      const s = getComputedStyle(n);
      if (pos === 'absolute' && s.position === 'static' && s.transform === 'none') continue;
      if (s.overflowX !== 'visible' || s.overflowY !== 'visible' || s.clipPath !== 'none' || /paint|strict|content/.test(s.contain)) out.push(n);
      pos = s.position;
    }
    return out;
  };
  const faint = (el) => chain(el).some((n) => Number(getComputedStyle(n).opacity) < 0.05);
  const drawn = (el) => { const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1 && !faint(el) && !/^rect\((0|1)px,? (0|1)px,? (0|1)px,? (0|1)px\)$|^inset\((50|100)%/.test(getComputedStyle(el).clip.replace('auto', '') || getComputedStyle(el).clipPath); };
  /** What a person sees of a control: itself, or what is drawn for it (a label, a picture that sticks out of an empty link). */
  const looks = (el) => {
    if (drawn(el)) return [el];
    if (el.matches('input, select, textarea')) {
      for (const n of [...(el.labels ?? []), up(el), up(up(el) ?? el)]) if (n && n !== document.body && drawn(n) && n.getBoundingClientRect().height < innerHeight * 0.6) return [n];
      return [];
    }
    return faint(el) ? [] : [...el.querySelectorAll('*')].slice(0, 200).filter((n) => shown(n) && drawn(n));
  };
  /** The part of these elements that is inside the window and not cut off. */
  const seenBox = (parts) => {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const el of parts) {
      const r = el.getBoundingClientRect();
      let [a, b, c, d] = [Math.max(0, r.left), Math.max(0, r.top), Math.min(innerWidth, r.right), Math.min(innerHeight, r.bottom)];
      for (const n of clips(el)) { const k = n.getBoundingClientRect(); a = Math.max(a, k.left); b = Math.max(b, k.top); c = Math.min(c, k.right); d = Math.min(d, k.bottom); }
      if (c - a < 2 || d - b < 2) continue;
      x0 = Math.min(x0, a); y0 = Math.min(y0, b); x1 = Math.max(x1, c); y1 = Math.max(y1, d);
    }
    return x1 > x0 ? { x: x0, y: y0, w: x1 - x0, h: y1 - y0 } : null;
  };
  /** The bar, panel or window an element belongs to that does not also hold `el`. */
  const layerOf = (hit, el) => chain(hit).filter((n) => !inside(n, el) && (/fixed|sticky/.test(getComputedStyle(n).position) || n.matches('dialog, [role=dialog], [aria-modal=true]') || (getComputedStyle(n).position === 'absolute' && Number(getComputedStyle(n).zIndex) > 0 && n.offsetWidth >= innerWidth * 0.5))).at(-1);
  W.where = (el) => {
    const parts = looks(el), box = seenBox(parts);
    if (!box) return { state: 'off', box: { x: 0, y: 0, w: 0, h: 0 } };
    let layer = null;
    for (let i = 0; i < 9; i += 1) {
      for (let j = 0; j < 5; j += 1) {
        const hit = hitAt(box.x + 1 + (box.w - 2) * i / 8, box.y + 1 + (box.h - 2) * j / 4);
        const over = hit && !inside(el, hit) && !parts.some((p) => inside(p, hit)) && !inside(hit, el) ? layerOf(hit, el) : null;
        if (!over) return { state: 'visible', box };
        layer ??= over;
      }
    }
    return { state: 'covered', box, layer: W.id(layer) };
  };

  const plain = (el) => clean(el?.getAttribute('class')).replace(/\d+/g, '#');
  W.kind = (el) => `${el.localName}|${el.type ?? ''}|${el.getAttribute('role') ?? ''}|${plain(el)}|${up(el) ? up(el).localName + plain(up(el)) : ''}`;
  /** One of each look is enough: the same classes, in the same state, cut off on the same sides. */
  const signature = (el) => {
    const r = el.getBoundingClientRect(), sides = [0, 0, 0, 0];
    for (const n of clips(el)) {
      const k = n.getBoundingClientRect();
      if (k.right <= r.left || k.left >= r.right) continue; // a slide further on: it scrolls into view when it gets focus
      [r.left - k.left, r.top - k.top, k.right - r.right, k.bottom - r.bottom].forEach((room, i) => { if (room < 1) sides[i] = 1; });
    }
    const state = ['aria-selected', 'aria-expanded', 'aria-current', 'aria-checked', 'aria-pressed'].map((a) => el.getAttribute(a) ?? '').join() + (el.checked ?? '');
    return `${W.kind(el)}|${state}|${sides.join('')}|${r.width < 2 || r.height < 2 ? 'empty' : ''}${r.right + scrollX <= 0 || r.left >= document.documentElement.scrollWidth ? 'out' : ''}`;
  };
  /** The control that has focus, as the walk needs it. */
  W.look = () => {
    const el = W.active();
    if (el === document.body) return null;
    const sign = signature(el), root = hiddenRoot(el);
    return {
      id: W.id(el), sign, known: W.seen.has(sign), kind: W.kind(el), name: W.name(el),
      foreign: el.matches('iframe, video, audio, object, embed'), // has stops of its own that cannot be told apart from here
      typing: el.matches('textarea, [contenteditable=true], input:not([type=checkbox]):not([type=radio]):not([type=button]):not([type=submit]):not([type=reset]):not([type=image]):not([type=file]):not([type=range]):not([type=color])'), // the caret shows
      scroller: el.tabIndex < 0 && !el.hasAttribute('tabindex'), hidden: root ? W.id(root) : -1, ...W.where(el),
    };
  };
  /** The same, once bars that move with the page have moved. */
  W.scrolled = async () => { await frame(); if (W.y !== scrollY) { W.y = scrollY; await frame(); await frame(); } return W.look(); };
  W.outline = (id) => {
    const el = W.el(id), s = getComputedStyle(el), r = el.getBoundingClientRect(), cut = clips(el)[0];
    return { ring: s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0, shadow: s.boxShadow !== 'none', focusVisible: el.matches(':focus-visible'), w: Math.round(r.width), h: Math.round(r.height), faint: faint(el), cut: !!cut, huge: r.width > innerWidth * 0.85 && r.height > innerHeight * 0.85 };
  };
  W.more = (kind, id) => W.stops().filter((el) => W.kind(el) === kind && W.id(el) !== id).length;
  /** Past the stops that look like ones already judged, so that the next Tab meets something new. */
  W.skip = () => {
    const stops = W.stops(), from = stops.indexOf(W.active());
    if (from < 0) return;
    let to = from + 1;
    while (to < stops.length && W.seen.has(signature(stops[to]))) to += 1;
    if (to - from > 2) stops[to - 1].focus();
  };
  const frame = () => new Promise((done) => { const t = setTimeout(done, 80); requestAnimationFrame(() => { clearTimeout(t); done(); }); });
  /** Waits until the focused control stands still, with every transition at its end. */
  W.settle = async (least) => {
    const start = performance.now();
    for (let same = 0, last = ''; performance.now() - start < Math.max(900, least + 200);) {
      const el = W.active();
      for (const a of document.getAnimations()) if (a.playState === 'running' && (a instanceof CSSTransition || (a.effect?.getComputedTiming().endTime !== Infinity && a.timeline === document.timeline && inside(up(el) ?? el, a.effect?.target)))) try { a.finish(); } catch { /* has no end */ }
      await frame();
      const r = el.getBoundingClientRect(), now = [r.x, r.y, r.width, r.height, scrollY].map(Math.round).join();
      same = now === last ? same + 1 : 0;
      last = now;
      if (same >= 2 && performance.now() - start >= least) return;
    }
  };
  W.rest = async (id, on, ms) => { // focus on or off, and wait for what that changes
    const el = W.el(id);
    if (on) el?.focus({ preventScroll: true }); else el?.blur();
    await W.settle(ms);
    return !on || W.active() === el;
  };
  // A loud colour on the control and its pictures, to see whether any of it shows. No filter or opacity: they would lift it above the layer.
  W.paint = async (id, on) => {
    if (on) {
      W.old = [W.el(id), ...W.el(id).querySelectorAll('*')].slice(0, 100).map((el) => [el, el.getAttribute('style')]);
      for (const [el] of W.old) for (const [p, v] of [['background', '#f0f'], ['color', '#0f0'], ['transition', 'none'], ['object-position', '-9999px'], ...(el === W.el(id) ? [['outline', '3px solid #f0f']] : [])]) el.style.setProperty(p, v, 'important');
    } else for (const [el, style] of W.old) if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style);
    await frame(); await frame();
  };
  W.top = () => { const mark = document.createElement('span'); mark.tabIndex = -1; document.body.prepend(mark); mark.focus({ preventScroll: true }); mark.remove(); scrollTo({ top: 0, behavior: 'instant' }); };
  W.hiddenRoots = () => {
    const roots = new Map();
    for (const el of W.stops()) { const root = hiddenRoot(el); if (root && looks(el).length) roots.set(root, (roots.get(root) ?? 0) + 1); }
    return [...roots].map(([el, count]) => ({ id: W.id(el), count, visible: !!looks(el).length })).sort((a, b) => b.count - a.count);
  };
  /** Controls that open something and are safe to press, the likeliest and the first of each kind first. */
  W.openers = () => {
    const RISKY = /\b(buy|order|pay|checkout|purchase|donate|subscribe|delete|remove|sign ?(out|in|up)|log ?(out|in)|register|send|submit|share|accept|agree|allow|confirm|book|reserve|call|chat|install|download|print|upload|save|add|play)\b|kup|zapłać|zamów|usuń|zaloguj|wyślij|akceptuj|zgadzam|zapisz|dodaj|rezerw|kaufen|bestellen|löschen|anmelden|senden|akzeptieren|acheter|supprimer|envoyer|accepter|comprar|eliminar|enviar|aceptar/i;
    const turns = {};
    return all('button, summary, [role=button], [aria-haspopup], [aria-expanded]').filter((el) => el.tabIndex >= 0 && shown(el) && !el.matches(':disabled, [aria-disabled=true], [aria-expanded=true], [role=tab]:not([aria-expanded]), [role=switch], [role=checkbox], input, select, textarea') && !hiddenRoot(el)
      && !(el.localName === 'a' && !/^(#|javascript:|$)/.test(el.getAttribute('href') ?? '')) && !(el.type === 'submit' && el.form) && looks(el).length > 0 && !RISKY.test(W.name(el))).map((el, n) => {
      const kind = W.kind(el), turn = turns[kind] = (turns[kind] ?? 0) + 1;
      const says = el.matches('[aria-haspopup]:not([aria-haspopup=false]), [aria-expanded], [aria-controls], summary');
      return { id: W.id(el), n, turn, rank: (says ? 0 : el.closest('header, nav, form, [role=banner], [role=search]') ? 1 : 2) + (turn - 1) * 3 };
    }).filter((c) => c.turn <= 2).sort((a, b) => a.rank - b.rank || a.n - b.n);
  };
  const smooth = new CSSStyleSheet();
  smooth.replaceSync('* { scroll-behavior: auto !important; }'); // the same end, without the wait
  document.adoptedStyleSheets = [...document.adoptedStyleSheets, smooth];
}

/** The button that refuses or closes a consent box or another window that came by itself. Runs in every frame. */
function findRefusal() {
  const REFUSE = /^(i )?(reject|refuse|decline|deny|disagree|do not (accept|consent)|don.t (accept|allow)|no,? thanks|continue without (accepting|consent)|(use |accept |allow )?(only )?(strictly )?(necessary|essential|required)( cookies)?( only)?$)|only (necessary|essential|required)|(necessary|essential) (cookies )?only|(odrzu[ćc]|nie zgadzam|nie akceptuj|tylko (niezbędne|wymagane)|(zezwól|akceptuj) (tylko )?(na )?niezbędne|przejdź (dalej )?bez)|ablehnen|nur (notwendige|erforderliche|essenzielle|technisch)|refuser|continuer sans accepter|rechazar|solo (necesarias|esenciales)|rifiuta|continua senza accettare|weigeren|alleen (noodzakelijke|functionele)|avvis|bare nødvendige|neka|avböj|endast nödvändiga|afvis|kun nødvendige|hylkää|vain välttämättömät|odmítnout|elutasít|recusar|rejeitar|refuz/i;
  const CLOSE = /^(close|dismiss|not now|maybe later|zamknij|nie teraz|schließen|fermer|cerrar|chiudi|sluiten|[x×✕✖]$).{0,30}$/i;
  const MORE = /settings|preferences|manage|options|customi[sz]e|ustawienia|zarządzaj|dostosuj|pokaż cele|purposes|zwecke|finalités|einstellungen|paramètr|personnaliser|configur|personalizza|instellingen/i;
  const CONFIRM = /^(confirm|save)\b|^(zapisz|potwierd|zatwierd|speichern|auswahl (speichern|bestätigen)|enregistrer|confirmer|guardar|confirmar|salva|conferma)/i;
  const ABOUT = /cookie|consent|privacy|gdpr|rodo|prywatno|datenschutz|confidentialité|newsletter|notification|powiadom|country|location|language/i;
  const found = { refuse: null, close: null, more: null };
  const visit = (root) => {
    for (const el of root.querySelectorAll('*')) {
      if (el.shadowRoot) visit(el.shadowRoot);
      if (!el.matches('button, a, [role=button], input[type=button], input[type=submit]') || !el.checkVisibility({ visibilityProperty: true, opacityProperty: true })) continue;
      const name = (el.innerText?.trim() || el.getAttribute('aria-label') || el.value || el.title || '').replace(/\s+/g, ' ').trim();
      if (!name || name.length > 70 || !el.getBoundingClientRect().width) continue;
      const refuses = REFUSE.test(name), confirms = CONFIRM.test(name);
      if (!refuses && !confirms && !MORE.test(name) && !CLOSE.test(name) && !CLOSE.test(el.getAttribute('aria-label') ?? '')) continue;
      let box = null;
      for (let n = el; n && !box; n = n.parentElement ?? n.getRootNode().host) if (/fixed|sticky/.test(getComputedStyle(n).position) || n.matches('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]') || /cookie|consent|gdpr|onetrust|cmp/i.test(`${n.id} ${n.getAttribute('class')}`)) box = n;
      if (!box && window === window.top) continue;
      if (refuses) found.refuse ??= el;
      else if (!ABOUT.test((box ?? document.body).innerText ?? '') || (el.closest('footer') && !confirms)) continue;
      else if (confirms) { // the same as refusing while every choice that can be made is off
        const choices = [...(box ?? document.body).querySelectorAll('input[type=checkbox]:not(:disabled), [role=switch]:not(:disabled):not([aria-disabled=true]):not(input)')];
        if (choices.length && !choices.some((c) => c.checked || c.getAttribute('aria-checked') === 'true')) found.refuse ??= el;
      }
      else if (!MORE.test(name)) found.close ??= el;
      else if (!window[Symbol.for('a11y.walk.more')]) found.more ??= el;
    }
  };
  visit(document);
  if (found.refuse) return found.refuse;
  if (found.more) window[Symbol.for('a11y.walk.more')] = true; // the button that refuses is often one step further; pressed once
  return found.more ?? found.close;
}

// ---------------------------------------------------------------- the walker

class Walker {
  constructor(page, signal) {
    Object.assign(this, { page, signal, end: Date.now() + BUDGET, findings: [], groups: new Map(), letNavigate: false, short: false });
    this.onRoute = (route) => {
      const r = route.request();
      const top = r.isNavigationRequest() && r.frame() === page.mainFrame();
      if (top && !this.letNavigate) return route.fulfill({ status: 204 }).catch(() => {}); // keeps the page; an abort would show an error page
      return (r.method() === 'GET' ? route.fallback() : route.abort()).catch(() => {});
    };
    this.onDialog = (d) => { d.dismiss().catch(() => {}); };
    this.onPopup = (p) => { p.close().catch(() => {}); };
  }
  get over() { const over = this.signal?.aborted === true || Date.now() > this.end || this.page.isClosed(); this.short ||= over; return over; }
  ask(fn, arg = null) { return this.page.evaluate(`(${fn})(window[Symbol.for(${JSON.stringify(KEY)})], ${JSON.stringify(arg)})`); }
  async start() {
    this.page.on('dialog', this.onDialog);
    this.page.on('popup', this.onPopup);
    await this.page.route('**/*', this.onRoute);
    this.cdp = await this.page.context().newCDPSession(this.page);
    if (this.page.url() === 'about:blank') this.html = await this.page.content();
    await this.ready();
  }
  /** The mouse out of the window: over a link in its corner it would change how that link looks. */
  park() { return this.page.mouse.move(-1, -1); }
  async ready() { await this.park(); await this.page.evaluate(`(${kit})(${JSON.stringify(KEY)})`); }
  async stop() {
    this.page.off('dialog', this.onDialog);
    this.page.off('popup', this.onPopup);
    await this.cdp?.detach().catch(() => {});
    await this.page.unroute('**/*', this.onRoute).catch(() => {});
  }
  async reload() {
    this.letNavigate = true;
    try { if (this.html) await this.page.setContent(this.html); else await this.page.reload({ waitUntil: 'load', timeout: 8_000 }); } finally { this.letNavigate = false; }
    await sleep(this.html ? 0 : 500);
    await this.ready();
    await this.refuse();
  }
  async refusal() {
    for (const frame of this.page.frames()) {
      const handle = await frame.evaluateHandle(findRefusal).catch(() => null);
      if (handle?.asElement()) return handle.asElement();
    }
    return null;
  }
  /** Gets past what came up by itself: refuses it or closes it, never accepts. */
  async refuse(first) {
    await this.pressAway(first);
    // A window still in the middle of the screen hides the page: nothing found behind it is not a clean page.
    if (await this.page.evaluate(() => !!document.elementFromPoint(innerWidth / 2, innerHeight / 2)?.closest('dialog[open], [role=dialog], [role=alertdialog], [aria-modal=true], [id*=consent i], [id*=cookie i]'))) this.short = true;
  }
  async pressAway(first) {
    for (let i = 0; i < 4 && !this.over; i += 1) {
      let button = i ? await this.refusal() : first ?? await this.refusal();
      for (let n = 0; !this.html && !button && n < (i ? 3 : 2); n += 1) { await sleep(300); button = await this.refusal(); } // it may take a moment to come
      if (!button) return;
      await button.click({ timeout: 1_500 }).catch(() => button.evaluate((el) => el.click()).catch(() => {}));
      await sleep(400);
    }
    await this.park();
  }
  async shoot() { return new Picture((await this.cdp.send('Page.captureScreenshot', { format: 'png', optimizeForSpeed: true })).data); }
  async press(key, least = 0) { await this.page.keyboard.press(key); await this.ask((W, ms) => W.settle(ms), least); return this.ask((W) => W.look()); }
  async add(rule, wcag, id, detail, certainty) {
    const at = await inPage(this.page, `(k, [key, id]) => { const el = window[Symbol.for(key)].el(id); return { selector: k.locate(el), element: k.describe(el) }; }`, [KEY, id]);
    const finding = { rule, wcag, ...at, detail, certainty };
    this.findings.push(finding);
    finding.shot = await moment(this.page, at.selector);
    return finding;
  }

  /** 4.1.2: focus on something a screen reader is told to skip. One finding for a page hidden behind a window, else one for each kind. */
  async hidden(s, how) {
    const roots = await this.ask((W) => W.hiddenRoots());
    const own = roots.find((r) => r.id === s.hidden);
    const wide = (own?.count ?? 0) >= 5;
    const key = `hidden ${wide ? 'page' : s.kind}`;
    if (this.groups.has(key)) return;
    this.groups.set(key, true);
    if (wide) {
      const big = roots.filter((r) => r.count >= 5), total = big.reduce((n, r) => n + r.count, 0);
      await this.add('focus-aria-hidden', '4.1.2', big[0].id, `has aria-hidden="true" but can still be used: ${how} moves focus to "${s.name}", and ${total} visible controls in ${big.length === 1 ? 'it' : `${big.length} such parts of the page`} stay in the Tab order. A screen reader user lands on controls that are not announced; while a window is open make the rest inert (showModal() does), and take aria-hidden away otherwise`, 'fail');
    } else {
      await this.add('focus-aria-hidden', '4.1.2', s.id, `gets keyboard focus (${how}) while aria-hidden="true" takes it out of what a screen reader reads, so its user hears nothing and loses their place; ${how === 'Tab' ? 'remove aria-hidden, or take it out of the Tab order' : 'send focus to the control people see instead'}`, s.name || s.state === 'visible' || how !== 'Tab' ? 'fail' : 'review');
    }
  }

  /** 2.4.11: under another layer. One finding for each layer, with the names of the others it hid. */
  async covered(s, how, user = false) {
    if (this.groups.get(`layer ${s.layer}`)?.names.length >= 6) return true;
    await this.ask((W) => W.settle(250));
    const now = await this.ask((W) => W.look());
    if (now?.id !== s.id || now.state !== 'covered') return false;
    const key = `layer ${now.layer}`, group = this.groups.get(key) ?? { names: [], tries: 0, box: now.box };
    this.groups.set(key, group);
    if (group.finding) {
      if (group.names.length < 6 && !group.names.includes(now.name)) group.names.push(now.name);
      return true;
    }
    if (group.tries >= 5) return true;
    group.tries += 1;
    // A bar that slides away or a page that still scrolls would clear it: look once more, then paint the control.
    await this.ask((W) => W.settle(700));
    const plain = await this.shoot();
    await this.ask((W, id) => W.paint(id, true), now.id);
    const loud = await this.shoot();
    await this.ask((W, id) => W.paint(id, false), now.id);
    const still = await this.ask((W) => W.look());
    if (still?.id !== s.id || still.state !== 'covered') return false;
    const { near } = changed(plain, loud, now.box);
    if (near >= 4) return false; // it shows through, or its ring sticks out
    if (user) {
      await this.page.keyboard.press('Escape');
      await this.ask((W) => W.settle(500));
      const after = await this.ask((W) => W.look());
      if (after?.id !== s.id || after.state !== 'covered') return 'cleared'; // allowed: what the person opened, Escape takes away
    }
    const b = now.box, bar = await this.ask((W, id) => { const r = W.el(id).getBoundingClientRect(); return { h: Math.round(r.height), top: Math.round(r.top) }; }, now.layer);
    group.finding = await this.add('focus-under-layer', '2.4.11', now.id, '', 'fail');
    group.names.push(now.name);
    group.tell = (names) => `has keyboard focus but is entirely hidden: ${how} leaves it at y ${Math.round(b.y)}-${Math.round(b.y + b.h)} px, under ${user ? 'the opened panel' : 'a layer that stays in place'}${bar.h < 700 ? ` (${bar.h} px high, from y ${bar.top})` : ''}, and not one pixel of it shows. Sighted keyboard users cannot see where they are; ${user ? 'keep focus inside the panel until it closes, and let Escape close it' : bar.h > 400 ? 'while it is open, keep focus inside it and make the rest of the page inert, or do not let it lie over the page' : 'set scroll-padding on the page to the height of that layer'}${names.length > 1 ? `. The same happens to ${names.slice(1).map((n) => `"${n || 'a control without a name'}"`).join(', ')}${names.length > 5 ? ' and maybe more' : ''}` : ''}`;
    return true;
  }

  /** 2.4.7: the window with and without focus on this control. */
  async unmarked(s) {
    const marked = await this.shoot();
    await this.ask((W, id) => W.rest(id, false, 0), s.id);
    const plain = await this.shoot();
    const first = changed(marked, plain, s.box);
    if (!await this.ask((W, id) => W.rest(id, true, 0), s.id) || first.near >= 20) return;
    // Nothing yet. A mark may come late, or be far from the control, or something else may be moving: look again.
    await this.ask((W) => W.settle(350));
    const again = await this.shoot();
    const late = changed(again, plain, s.box), steady = changed(marked, plain, s.box, again);
    if (late.near >= 20 || steady.far >= 20) return;
    const at = await this.ask((W, id) => W.outline(id), s.id);
    if (!at.focusVisible) return;
    const some = Math.max(first.near, late.near);
    const key = `mark ${s.kind}`;
    if (this.groups.has(key)) return;
    this.groups.set(key, true);
    const more = await this.ask((W, [kind, id]) => W.more(kind, id), [s.kind, s.id]);
    const off = s.state === 'off';
    const why = off && !(at.faint && at.w > 1) ? `it is ${at.w}x${at.h} px, off the screen, clipped or transparent, and nothing is shown for it`
      : at.faint ? 'the control itself is transparent, and what is drawn in its place does not change'
        : at.w < 2 || at.h < 2 ? `its box is ${at.w}x${at.h} px, so there is nothing for an outline to go round`
          : (at.ring || at.shadow) && at.cut ? 'its focus ring is cut off by a box around it with overflow hidden'
            : at.ring ? 'its outline cannot be told from what it is drawn on' : 'it has no outline and nothing else changes';
    const fix = off ? 'show it when it gets focus, or take it out of the Tab order (display: none, visibility: hidden or inert) while it is not in use'
      : at.faint ? 'style the drawn part with input:focus-visible + … or :has(:focus-visible)'
        : at.w < 2 || at.h < 2 ? 'give the link the size of what it holds' : (at.ring || at.shadow) && at.cut ? 'draw the ring inside with a negative outline-offset, or give the box room' : 'add a clear :focus-visible outline';
    const sure = some < 4 && !at.huge && !s.scroller && (s.name !== '' || !off);
    await this.add('focus-unmarked', '2.4.7', s.id, `looks the same with keyboard focus as without: ${some} pixels differ in pictures of the window, because ${why}. Sighted keyboard users cannot see where they are; ${fix}${more ? `. The page has ${more} more control${more > 1 ? 's' : ''} of this kind` : ''}`, sure ? 'fail' : 'review');
  }

  /** Everything there is to say about one stop. */
  async judge(s, how) {
    if (s.hidden >= 0) await this.hidden(s, how);
    if (s.state === 'covered') { if (await this.covered(s, how)) return; }
    if (s.known || s.foreign || (s.typing && s.state !== 'off') || this.over) return;
    if (s.state !== 'visible') { // it may still be on its way
      await this.ask((W) => W.settle(350));
      const now = await this.ask((W) => W.look());
      if (now?.id !== s.id || now.state === 'covered' || (now.typing && now.state !== 'off')) return;
      Object.assign(s, now);
    }
    await this.ask((W, sign) => { W.seen.add(sign); }, s.sign);
    await this.unmarked(s);
  }
  done() {
    for (const g of this.groups.values()) if (g.finding) g.finding.detail = g.tell(g.names);
    if (this.short) this.findings.incomplete = true;
    return this.findings;
  }
}

/** Forward from the top until the page ends, `max` stops or `until`. Stops that look like ones already judged are passed over. */
async function forward(w, max, until) {
  const met = new Set();
  await w.ask((W) => W.top());
  for (let n = 0, idle = 0; n < max && !w.over && Date.now() < until; n += 1) {
    const s = await w.press('Tab');
    if (!s) { if ((idle += 1) > 1 || met.size) return; continue; }
    if (met.has(s.id) && !s.foreign) { // round again: all of the page, or only a window that holds focus and that nothing here could refuse
      if (until === Infinity && await w.ask((W, ids) => { const box = W.el(ids[0])?.closest('dialog, [role=dialog], [role=alertdialog], [aria-modal=true], [id*=consent i], [id*=cookie i]'); return !!box && ids.every((id) => W.inside(box, W.el(id))); }, [...met])) w.short = true;
      return;
    }
    met.add(s.id);
    await w.judge(s, 'Tab');
    await w.ask((W) => W.skip());
  }
}

async function walkForward(w) {
  const banner = await w.refusal();
  if (banner) { // the page as it first meets a person, then the page itself
    await forward(w, 40, Date.now() + 6_000);
  }
  await w.refuse(banner ?? undefined);
  await forward(w, 600, Infinity);
}

async function walkBack(w) {
  await w.refuse();
  const met = new Set();
  // Where Shift+Tab gives up or goes round, go on from the last control in the source not met yet, a few times.
  const further = (from) => w.ask((W, ids) => { const next = W.stops().filter((el) => !el.matches('iframe') && !ids.includes(W.id(el))).at(-1); next?.focus(); return next && W.active() === next ? W.look() : null; }, from);
  let s = await w.press('Shift+Tab') ?? await w.press('Shift+Tab') ?? await further([]);
  for (let last = -1, same = 0, jumps = 0; !w.over;) {
    same = s && s.id === last ? same + 1 : 0; // a date field has several stops of its own, and a window that is closing may hold on
    if (same) await sleep(100);
    if (!s || same > 3 || (!same && met.has(s.id) && !s.foreign)) {
      if ((jumps += 1) > 5 || !(s = await further([...met]))) return;
      same = 0;
    }
    met.add(last = s.id);
    if (s.state === 'covered' && !same) await w.covered(s, 'Shift+Tab');
    await w.page.keyboard.press('Shift+Tab');
    s = await w.ask((W) => W.scrolled());
  }
}

async function walkOpened(w) {
  await w.refuse();
  const tried = new Set();
  for (;;) {
    const next = (await w.ask((W) => W.openers().map((c) => ({ ...c, path: `${W.kind(W.el(c.id))} ${W.name(W.el(c.id))}` })))).find((c) => !tried.has(c.path));
    if (!next || w.over) return;
    tried.add(next.path);
    const before = await w.ask((W, id) => { const el = W.el(id); W.before = new Set(W.stops()); el.scrollIntoView({ block: 'center', behavior: 'instant' }); el.focus(); return { on: W.active() === el && W.where(el).state === 'visible', name: W.name(el) }; }, next.id);
    if (!before.on) continue;
    const label = `"${before.name || 'a button without a name'}"`;
    let s = await w.press('Enter', 300);
    const opened = await w.ask((W, id) => { const el = W.el(id); W.fresh = W.stops().filter((n) => !W.before.has(n)); return { stops: W.fresh.length, moved: W.active() !== el, said: el.getAttribute('aria-expanded') === 'true' || el.parentElement?.open === true }; }, next.id);
    if (!opened.stops && !opened.moved && !opened.said) continue;
    if (s && s.hidden >= 0 && opened.moved) { await w.ask((W) => W.settle(400)); s = await w.ask((W) => W.look()); if (s && s.hidden >= 0) await w.hidden(s, `pressing Enter on ${label}`); }
    // On through what opened, and a few stops past it.
    let cleared = false;
    for (let n = 0, past = 0; n < Math.min(opened.stops + 4, 24) && past < 4 && !w.over; n += 1) {
      s = await w.press('Tab');
      if (!s) break;
      const fresh = await w.ask((W) => W.fresh.includes(W.active()));
      if (!fresh) past += 1;
      if (s.state === 'covered') { const was = await w.covered(s, `Tab, with what ${label} opens still open,`, true); if (was === 'cleared') { cleared = true; break; } if (was) break; }
      if (fresh && !s.known) await w.judge(s, 'Tab');
      if (fresh) await w.ask((W) => W.skip());
    }
    if (!cleared) {
      await w.ask((W, id) => { if (W.active() === document.body) W.el(id)?.focus({ preventScroll: true }); }, next.id);
      const from = await w.ask((W) => W.id(W.active()));
      s = await w.press('Escape', 300);
      if (s && s.hidden >= 0 && s.id !== from) await w.hidden(s, `closing what ${label} opened with Escape`);
    }
    const open = () => w.ask((W) => W.fresh.some((el) => W.shown(el)));
    if (opened.stops && await open()) {
      await w.ask((W, id) => W.el(id)?.focus(), next.id);
      await w.press('Enter', 250);
      if (await open()) { if (w.over || w.end - Date.now() < 5_000) { w.short = true; return; } await w.reload(); }
    }
  }
}

const rule = (id, wcag, body) => ({
  id, wcag, mutates: true,
  run: async (page, { signal } = {}) => {
    const w = new Walker(page, signal);
    try {
      await w.start();
      if (!w.over) await body(w);
    } catch (err) {
      if (!w.over && !/closed|destroyed|navigat|detached/i.test(err.message)) throw err;
      w.short = true;
    } finally { await w.stop(); }
    return w.done();
  },
});

export const rules = [
  rule('walk-forward', '2.4.7, 2.4.11, 4.1.2', walkForward), // focus-unmarked, focus-under-layer, focus-aria-hidden
  rule('walk-back', '2.4.11', walkBack), // focus-under-layer
  rule('walk-opened', '2.4.7, 2.4.11, 4.1.2', walkOpened), // all three, in what the page opens
];
