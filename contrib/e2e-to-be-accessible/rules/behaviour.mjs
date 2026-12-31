// Rules that use the page the way a keyboard, screen-reader or shaky-hand user does, and watch what happens. Zero AI.
//
//   import { rules, states } from './behaviour.mjs';
//   for (const rule of rules) findings.push(...await rule.run(freshPage, { signal }));
//   for await (const label of states(page)) ...audit the page again, now with that menu, tab or dialog open...
//
// While a rule runs, every non-GET request is dropped and the page cannot navigate away (the attempt is still seen).
// Links to other pages are never pressed. On a site that is not local, neither are submit buttons nor anything whose
// name sounds like buying, deleting, signing out, sending or consenting; forms are filled and sent (to nowhere) only on local pages.
// A `fail` was seen twice, the second time on a reloaded page, wherever it rests on something not happening.
import { moment } from './moments.mjs';

const KEY = 'a11y.behaviour';
const LOCAL = /^(file|data|about|blob):|^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:]*\.(localhost|test))([:/]|$)/;
const STILL = new Set(); // addresses where nothing moved by itself in a full first look: later looks at them are shorter
const ARROWS = ['ArrowRight', 'ArrowDown', 'ArrowLeft', 'ArrowUp'];

// Runs in the page. Knows which elements a person can see, what changed since the last look, and how to name an element.
function kit(key) {
  const at = Symbol.for(key);
  if (window[at]) return;
  const STATES = ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-expanded', 'aria-current', 'aria-valuenow', 'aria-valuetext', 'aria-activedescendant', 'aria-sort'];
  const LIVE = '[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log], [role=timer], [role=progressbar], output';
  const DIALOG = 'dialog, [role=dialog], [role=alertdialog], [aria-modal=true]';
  const NATIVE = 'a[href], button, input, select, textarea, summary, audio, video, iframe, object, embed, area[href]';
  const DANGER = /\b(buy|order|pay|check ?out|purchase|donate|subscribe|unsubscribe|delete|remove|erase|clear|reset|sign ?(out|in|up)|log ?(out|in)|register|send|submit|publish|post|share|confirm|accept|agree|allow|consent|reject|decline|cookies?|book|reserve|call|install|download|print|upload|save|follow|like|vote|report|block|add to)\b|kup|zapłać|zamów|usuń|wyloguj|zaloguj|wyślij|akceptuj|zgadzam|zgod|odrzuć|zapisz|dodaj do|rezerw|kaufen|bestellen|löschen|abmelden|senden|akzeptieren|acheter|supprimer|envoyer|accepter|comprar|eliminar|enviar|aceptar/i;
  // Putting something in a basket buys nothing. What is left of the name still counts: "Order and add to basket" does not pass.
  const BASKET = /\b(add|put|place)\b.{0,40}?\b(to|in|into) (your |the |my )?(shopping )?(basket|cart|bag|trolley)\b|\b(in den|zum) (waren|einkaufs)korb( (legen|hinzufügen))?|(dodaj )?do koszyka|(ajouter )?au panier|(añadir )?(al carrito|a la cesta)|(aggiungi )?al carrello/i;
  const NOW = /\b(added|saved|sent|copied|updated|removed|deleted|subscribed|success(ful(ly)?)?|thank(s| you)|error|failed|invalid|required|incorrect|wrong|please (enter|select|choose|fill|check)|must (be|contain|have)|can.t be (blank|empty)|not (available|found|valid)|no (results|matches)|loading|saving|searching|applied|expired|unavailable|complete[d]?|confirmed|submitted|booked|reserved|undo|unsaved|sold out|in (your|the) (basket|cart|bag))\b|\b\d+ (results?|items?|matches|products?|found|left|remaining)\b|dodano|zapisano|wysłano|skopiowano|usunięto|błąd|błęd|nieprawidł|wymagan|dziękujemy|znaleziono|wyników|gespeichert|hinzugefügt|gesendet|fehler|im (waren|einkaufs)korb|w koszyku|ajouté|enregistré|envoyé|erreur|añadido|guardado|enviado/i;
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const kids = (el) => (el.shadowRoot ? [...el.shadowRoot.children, ...el.children] : [...el.children]);
  const up = (el) => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const inside = (outer, el) => { for (let n = el; n; n = up(n)) if (n === outer) return true; return false; };
  const near = (el, css) => { for (let n = el; n; n = up(n)) if (n.matches(css)) return n; return null; };
  const active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el && el !== document.documentElement ? el : document.body; };
  const byId = (el, ids) => (ids ?? '').split(/\s+/).filter(Boolean).map((id) => el.getRootNode().getElementById?.(id)).filter(Boolean);
  const stack = (x, y, root = document) => root.elementsFromPoint(x, y).filter((el) => el.getRootNode() === root).flatMap((el) => (el.shadowRoot ? [...stack(x, y, el.shadowRoot), el] : [el]));
  const hitAt = (x, y) => { let el = document.elementFromPoint(x, y); while (el?.shadowRoot) { const deeper = el.shadowRoot.elementFromPoint(x, y); if (!deeper || deeper === el) break; el = deeper; } return el; };

  const ROLES = { button: 'button', a: 'link', summary: 'button', select: 'combobox', textarea: 'textbox', img: 'img', nav: 'navigation', dialog: 'dialog', li: 'listitem', form: 'form' };
  const TYPES = { checkbox: 'checkbox', radio: 'radio', range: 'slider', number: 'spinbutton', button: 'button', submit: 'button', reset: 'button', image: 'button', search: 'searchbox' };
  const role = (el) => clean(el.getAttribute('role')).split(' ')[0] || (el.localName === 'input' ? TYPES[el.type] ?? 'textbox' : el.localName === 'a' && !el.hasAttribute('href') ? '' : ROLES[el.localName] ?? '');
  const spoken = (el) => { // text a screen reader would speak for the inside of an element
    let out = '';
    for (const n of el.childNodes) {
      if (n.nodeType === 3) out += n.data;
      else if (n.nodeType === 1 && n.getAttribute('aria-hidden') !== 'true' && !/^(script|style|template)$/.test(n.localName) && getComputedStyle(n).display !== 'none') out += ` ${n.getAttribute('aria-label') ?? n.getAttribute('alt') ?? (n.localName === 'svg' ? n.querySelector('title')?.textContent ?? '' : spoken(n))} `;
    }
    return out;
  };
  const name = (el) => clean(byId(el, el.getAttribute('aria-labelledby')).map((l) => l.textContent).join(' ')) || clean(el.getAttribute('aria-label'))
    || clean([...(el.labels ?? [])].map((l) => l.textContent).join(' ')) || clean(el.getAttribute('alt')) || (/^(button|submit|reset)$/.test(el.type) && el.localName === 'input' ? clean(el.value) : '')
    || (/^(input|select|textarea)$/.test(el.localName) ? '' : clean(spoken(el))) || clean(el.getAttribute('title')) || clean(el.getAttribute('placeholder'));
  const describe = (el) => {
    const r = role(el), n = name(el).slice(0, 60);
    return r && n ? `${r} ${JSON.stringify(n)}` : `<${el.localName}${el.getAttribute('role') ? ` role=${r}` : ''}>${n ? ` ${JSON.stringify(n)}` : ''}`;
  };
  const locate = (el) => { // as locateElement in the patch: from the nearest stable id, by position
    const MADE_UP = /[:«»]|^_r_|[a-z]\d+[a-z]|\d[a-z]+\d/i;
    const root = el.getRootNode();
    const steps = [];
    for (let n = el; n; n = n.parentElement) {
      const id = n.getAttribute('id') ?? '';
      if (id && !MADE_UP.test(id) && root.querySelectorAll(`#${CSS.escape(id)}`).length === 1) { steps.unshift(`#${CSS.escape(id)}`); break; }
      const twins = [...(n.parentNode?.children ?? [])].filter((o) => o.localName === n.localName);
      steps.unshift(CSS.escape(n.localName) + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(n) + 1})` : ''));
      if (n === document.body) break;
    }
    const path = steps.join(' > ');
    return root instanceof ShadowRoot ? `${locate(root.host)} >> ${path}` : path;
  };
  const find = (selector) => { let root = document, el = null; for (const part of selector.split(' >> ')) { el = root?.querySelector(part) ?? null; root = el?.shadowRoot; } return el; };

  // What the page does, noted as it happens, so nothing is scanned when nothing moved.
  let dirty = 0, opened = 0, scrolls = 0;
  const observer = new MutationObserver((records) => { dirty += records.length; });
  const watched = new WeakSet();
  const roots = [document]; // and the open shadow roots, as the first look comes upon them
  /** Every element that matches, in shadow roots too. */
  const every = (css, from) => roots.flatMap((root) => [...root.querySelectorAll(css)]).filter((el) => el.isConnected && (!from || (el !== from && inside(from, el))));
  const watch = (root) => { if (!watched.has(root)) { watched.add(root); if (root !== document) roots.push(root); observer.observe(root, { subtree: true, childList: true, characterData: true, attributes: true }); } };
  watch(document);
  for (const type of ['input', 'change', 'beforetoggle', 'toggle', 'play', 'pause']) addEventListener(type, () => { dirty += 1; }, true);
  addEventListener('scroll', () => { scrolls += 1; }, true);
  const open = window.open;
  window.open = () => { opened += 1; return null; };
  const focused = [];
  addEventListener('focus', (e) => { focused.push(e.composedPath()[0]); }, true); // focusin comes too late: after a handler that passes focus on
  let left = '', aimed = null, landed = false;
  for (const type of ['pointerdown', 'mousedown']) addEventListener(type, (e) => { landed ||= e.composedPath().includes(aimed); }, true);
  addEventListener('click', (e) => { // a link that would leave: noted, not followed
    const link = e.composedPath().find((n) => n instanceof Element && n.matches('a[href], area[href]'));
    if (e.defaultPrevented || !link || link.href.startsWith('javascript:') || link.href.split('#')[0] === location.href.split('#')[0]) return;
    left = link.href; e.preventDefault();
  });
  addEventListener('submit', (e) => { if (!e.defaultPrevented) { left = 'submit'; e.preventDefault(); } });

  // Every element a person can see, with its text, state and look. Clipped, transparent and off-screen ones are left out.
  const scan = () => {
    for (const a of document.getAnimations()) if (a.playState === 'running' && a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { /* cannot be finished */ }
    const out = new Map();
    let n = 0;
    const doc = document.documentElement;
    const page = { l: -scrollX, t: -scrollY, r: Math.max(innerWidth, /hidden|clip/.test(getComputedStyle(doc).overflowX + getComputedStyle(document.body).overflowX) ? 0 : doc.scrollWidth - scrollX), b: Infinity };
    const view = { l: 0, t: 0, r: innerWidth, b: innerHeight };
    const cut = (a, r) => ({ l: Math.max(a.l, r.left), t: Math.max(a.t, r.top), r: Math.min(a.r, r.right), b: Math.min(a.b, r.bottom) });
    const visit = (el, path, clip, absClip, alpha) => {
      if (n > 9000) return; // shortcut: the first 9,000 elements only, raise it if a page that long has widgets at its end
      const cs = getComputedStyle(el);
      if (cs.display === 'none') return;
      n += 1;
      if (el.shadowRoot) watch(el.shadowRoot);
      const r = el.getBoundingClientRect();
      const own = cs.position === 'fixed' ? view : cs.position === 'absolute' ? absClip : clip;
      const seen = cut(own, r);
      const opacity = alpha * Number(cs.opacity);
      if (opacity > 0.05 && cs.visibility === 'visible' && seen.r - seen.l > 1 && seen.b - seen.t > 1 && !/inset\((50|100)%/.test(cs.clipPath)) {
        let text = '';
        for (const c of el.childNodes) if (c.nodeType === 3) text += c.data;
        out.set(el, {
          n, path, text: clean(text), state: STATES.map((s) => el.getAttribute(s) ?? '').join('|'),
          val: /^(input|select|textarea)$/.test(el.localName) ? `${el.value}|${el.checked}` : '',
          look: [cs.color, cs.backgroundColor, cs.backgroundImage, cs.borderTopColor, cs.borderBottomColor, cs.borderTopWidth, cs.boxShadow, cs.opacity, cs.transform, cs.fontWeight, cs.textDecorationLine, cs.left, cs.width === 'auto' ? '' : cs.fill,
            el.localName === 'svg' ? [...el.querySelectorAll('use, path')].slice(0, 3).map((p) => p.getAttribute('href') ?? p.getAttribute('d')?.slice(0, 80)).join() : el.localName === 'img' ? el.currentSrc : ''].join('|'),
        });
      }
      if (el.localName === 'svg' || cs.contentVisibility === 'hidden') return;
      const top = el === doc || el === document.body;
      const clips = !top && (/hidden|clip/.test(cs.overflowX + cs.overflowY) || (cs.overflowY !== 'visible' && (r.height <= 1 || r.width <= 1)));
      const inner = clips ? cut(own, r) : own;
      const innerAbs = cs.position !== 'static' || cs.transform !== 'none' ? inner : absClip;
      const nth = {};
      for (const c of kids(el)) {
        if (el.localName === 'details' && !el.open && c.localName !== 'summary') continue;
        nth[c.localName] = (nth[c.localName] ?? 0) + 1;
        visit(c, `${path}/${c.localName}${nth[c.localName]}`, inner, innerAbs, opacity);
      }
    };
    visit(doc, '', page, page, 1);
    return out;
  };
  const values = () => every('input, select, textarea').map((f) => `${f.value}|${f.checked}`).join('\n');
  const live = () => new Map(every(LIVE).map((el) => [el, clean(el.textContent)]));

  const noise = new Set();
  const noisy = (el) => { for (let n = el; n; n = up(n)) if (noise.has(n)) return true; return false; };
  // Numbered from the clock, so that a number from before a reload names nothing now instead of another element.
  const list = [], first = Date.now() * 1_000;
  const ids = new WeakMap();
  const everything = (root) => [...root.querySelectorAll('*')].flatMap((el) => (el.shadowRoot ? [el, ...everything(el.shadowRoot)] : [el]));
  const initial = new WeakSet(everything(document));
  let base, map = new Map(), last;

  const K = {
    // Not heard, but still under the pointer: a frame keeps the press to itself, and some pages stop it before anyone hears it.
    landed: ({ x, y }) => { const hit = hitAt(x, y); return landed || !!aimed && !!hit && inside(aimed, hit); },
    active, inside, near, every, roots, stack, name, role, describe, clean, up, find, noisy, initial, hitAt, DIALOG, LIVE, NOW, focused,
    get last() { return last; }, get map() { return map; }, get base() { return base; },
    el: (c) => { const el = list[c.i - first]; return el?.isConnected ? el : find(c.selector); },
    info: (el) => {
      if (!ids.has(el)) { ids.set(el, first + list.length); list.push(el); }
      const r = role(el), link = el.localName === 'a' && el.hasAttribute('href');
      const href = link ? el.getAttribute('href').trim() : '';
      const basket = BASKET.test(name(el)); // its id often says "buy"
      return {
        i: ids.get(el), selector: locate(el), element: describe(el), role: r, name: name(el), tag: el.localName,
        native: el.matches(NATIVE), custom: !el.matches(NATIVE) || (link && /^(#|javascript:.*)$/i.test(href)),
        leaves: link && !/^(#|javascript:.*)$/i.test(href), basket, danger: DANGER.test(basket ? name(el).replace(BASKET, ' ') : `${name(el)} ${el.id} ${el.getAttribute('title') ?? ''}`) || !!near(el, '[id*=cookie i], [class*=cookie i], [id*=consent i], [class*=consent i]'),
        submits: !!el.form && (el.type === 'submit' || el.type === 'image'), popup: el.matches('[aria-haspopup]:not([aria-haspopup=false]), [aria-expanded], [popovertarget], [commandfor], [aria-controls]'),
        group: `${el.localName}.${el.getAttribute('class') ?? ''}.${r}.${up(el)?.getAttribute('class') ?? ''}`,
      };
    },
    look: () => { map = scan(); return map; },
    seen: (el) => {
      if (map.has(el)) return true;
      // The scan stops at a drawing; a link in one is seen where the drawing is.
      let drawing = el.ownerSVGElement;
      while (drawing?.ownerSVGElement) drawing = drawing.ownerSVGElement;
      const r = drawing && map.has(drawing) && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }) ? el.getBoundingClientRect() : null;
      return !!r && r.width > 1 && r.height > 1;
    },
    snap: () => { observer.takeRecords(); map = scan(); left = ''; base = { map, dirty, loads: performance.getEntriesByType('resource').length, opened, scrolls, url: location.href, values: values(), live: live(), focus: active() }; focused.length = 0; },
    // What changed since snap(). `own` is the control being used: its own colours and icons are told apart from the rest.
    diff: (c) => {
      dirty += observer.takeRecords().length;
      const own = c ? K.el(c) : null;
      const none = { any: false, shown: 0, hidden: 0, text: 0, state: 0, val: 0, look: 0, ownLook: false, moved: false, away: '', scrolled: false, focus: active() !== base.focus };
      const away = left ? 'opens another page' : opened > base.opened ? 'opens a new window' : location.href !== base.url ? 'changes the address' : '';
      last = { shown: [], hidden: [], text: [], state: [], val: [], look: [] };
      const vals = values();
      if (dirty === base.dirty && vals === base.values) return { ...none, any: !!away || scrolls > base.scrolls, away, scrolled: scrolls > base.scrolls };
      map = scan();
      const gone = new Map();
      for (const [el, a] of base.map) if (!map.has(el)) gone.set(a.path, [el, a]);
      let before = -1, moved = false;
      for (const [el, b] of map) {
        let a = base.map.get(el);
        if (!a) { const twin = gone.get(b.path); if (twin && !twin[0].isConnected) { a = twin[1]; gone.delete(b.path); } } // drawn again by a framework
        if (noisy(el)) continue;
        if (!a) { last.shown.push(el); continue; }
        if (a.n < before) moved = true; else before = a.n;
        for (const k of ['text', 'state', 'val', 'look']) if (a[k] !== b[k]) last[k].push(el);
      }
      last.hidden = [...gone.values()].map(([el]) => el).filter((el) => !noisy(el));
      const related = (el) => own && (inside(own, el) || inside(el, own));
      const ownLook = last.look.some((el) => own && inside(own, el));
      const outLook = last.look.filter((el) => !related(el)).length;
      const out = { shown: last.shown.length, hidden: last.hidden.length, text: last.text.length, state: last.state.length, val: last.val.length, look: outLook, ownLook, moved, away, scrolled: scrolls > base.scrolls, focus: active() !== base.focus };
      return { ...out, any: !!(out.shown || out.hidden || out.text || out.state || out.val || outLook || moved || away || out.scrolled || vals !== base.values) };
    },
    // How much changed or loaded since snap().
    stir: () => { dirty += observer.takeRecords().length; return dirty - base.dirty + performance.getEntriesByType('resource').length - base.loads + (document.readyState === 'complete' ? 0 : 1); },
    // Whatever moves by itself (a carousel, a clock) is left out of every later comparison.
    hush: () => { K.diff(); for (const el of Object.values(last).flat()) { const p = el.isConnected ? up(el) : null; noise.add(p && p !== document.body && p !== document.documentElement && !p.matches('main') ? p : el); } },
    controls: (tabs = false) => {
      K.look();
      // A menu may be a transparent checkbox laid over its picture (role=button): there to use, though not itself seen.
      const laid = tabs ? every('input[role=button], input[aria-haspopup]').filter((el) => !map.has(el) && map.has(up(el))) : [];
      return [...map.keys(), ...laid].filter((el) => (el.tabIndex >= 0 || (tabs && /^(tab|radio|option|menuitemradio|menuitemcheckbox)$/.test(el.getAttribute('role')))) && !el.disabled && el.getAttribute('aria-disabled') !== 'true' && !near(el, '[inert], [aria-hidden=true]') && !noisy(el) && el !== document.body && el !== document.documentElement);
    },
    // Where to press an element: a point where it, and no control inside or on top of it, takes the pointer.
    aim: (c) => {
      const el = typeof c.i === 'number' ? K.el(c) : c;
      aimed = el; landed = false;
      if (!el) return null;
      el.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      const r = el.getBoundingClientRect();
      for (const [fx, fy] of [[.5, .5], [.2, .5], [.8, .5], [.5, .2], [.5, .8], [.08, .5], [.92, .5], [.1, .15], [.9, .85]]) {
        const x = r.left + r.width * fx, y = r.top + r.height * fy;
        const hit = x >= 0 && y >= 0 && x < innerWidth && y < innerHeight ? hitAt(x, y) : null;
        if (!hit || !inside(el, hit)) continue;
        let n = hit;
        while (n !== el && !(n.tabIndex >= 0) && !n.matches('label')) n = up(n);
        if (n === el) return { x, y };
      }
      return null;
    },
    // The box around an element that keeps the page behind it out of use: a modal dialog, or one over a sheet that covers the window.
    holds: (el) => {
      const modal = near(el, '[aria-modal=true], dialog:modal');
      if (modal) return modal;
      let box = null;
      for (let n = el; n && n !== document.body; n = up(n)) if (getComputedStyle(n).position === 'fixed') box = n;
      if (!box) return null;
      const corners = [[8, 8], [innerWidth - 8, 8], [8, innerHeight - 8], [innerWidth - 8, innerHeight - 8]].map(([x, y]) => hitAt(x, y));
      const sheet = corners.find((n) => n && !inside(n, document.body) && corners.filter((o) => o === n).length >= 3);
      if (!sheet || inside(box, sheet) && box === sheet) return null;
      const cs = getComputedStyle(sheet), r = sheet.getBoundingClientRect();
      return /fixed|absolute/.test(cs.position) && r.width >= innerWidth * .9 && r.height >= innerHeight * .9 && !/^rgba\(.*, 0\)$|transparent/.test(cs.backgroundColor) ? box : null;
    },
    // Whether a dialog that was open all along, as for cookies, took the focus that Tab moved on from control c: what c opened cannot be judged behind it.
    pulled: (c, box) => {
      const own = K.el(c), a = active(), into = K.holds(a) ?? near(a, DIALOG);
      if (!own || !into || into === box || inside(into, own) || (box && inside(box, into))) return false;
      const stops = K.tabbables(), next = stops[stops.indexOf(own) + 1];
      return !next || !inside(into, next);
    },
    // The topmost of a set of elements.
    tops: (els) => { const set = new Set(els); return els.filter((el) => { for (let n = up(el); n; n = up(n)) if (set.has(n)) return false; return true; }); },
    tabbables: (root) => K.controls().filter((el) => !root || inside(root, el)),
    // The dialog that just opened, by its role or by covering the page.
    dialog: (c) => {
      const own = K.el(c);
      const fresh = last.shown.filter((el) => !own || !inside(own, el));
      const cover = fresh.find((el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect(); return /fixed|absolute/.test(cs.position) && r.width >= innerWidth * .9 && r.height >= innerHeight * .9 && !/^rgba\(.*, 0\)$|transparent/.test(cs.backgroundColor); });
      let box = fresh.find((el) => el.matches(DIALOG));
      const by = box ? 'role' : 'cover';
      // A sheet that is itself the button to close with is no window, only what lies behind the one that opened.
      if (!box && cover) box = K.tabbables(cover).some((el) => el !== cover) ? cover : K.tops(fresh).find((el) => el !== cover && /fixed|absolute/.test(getComputedStyle(el).position) && K.tabbables(el).length);
      if (!box) return null;
      const modal = !!cover || box.matches('[aria-modal=true]') || box.matches(':modal');
      const close = K.tabbables(box).filter((el) => /^(button|link|)$/.test(role(el)) && !(el.localName === 'a' && el.matches('[href]:not([href^="#"])')));
      const CLOSE = /close|dismiss|cancel|got it|^ok(ay)?$|not now|no,? thanks|done|back|zamknij|anuluj|schließen|fermer|cerrar|^[×✕✖xX]$/i;
      return { ...K.info(box), modal, by, initial: initial.has(box), stops: K.tabbables(box).length, close: close.filter((el) => CLOSE.test(name(el)) || /close|dismiss/i.test(`${el.className} ${el.id}`)).map(K.info)[0] ?? null };
    },
  };
  window[at] = K;
}

/** One page under test: the guard, the clock and the hands. */
class Hands {
  constructor(page, signal, budget) {
    Object.assign(this, { page, signal, end: Date.now() + budget, findings: [], away: 0, letNavigate: false, local: LOCAL.test(page.url()) });
    this.onDialog = (dialog) => { this.away += 1; dialog.dismiss().catch(() => {}); };
    this.onRoute = (route) => {
      const request = route.request();
      if (request.method() !== 'GET') return route.abort().catch(() => {});
      let top = false;
      try { top = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch { /* a request with no frame */ }
      if (top && !this.letNavigate) { this.away += 1; return route.fulfill({ status: 204 }).catch(() => {}); }
      return route.fallback().catch(() => {});
    };
  }
  /** Asked only while there is more to do, so a yes means the rule stops short. */
  get over() { const over = this.signal?.aborted === true || Date.now() > this.end || this.page.isClosed(); this.short ||= over; return over; }
  get left() { return this.end - Date.now(); }
  async start() {
    this.page.on('dialog', this.onDialog);
    await this.page.route('**/*', this.onRoute);
    if (this.page.url() === 'about:blank') this.html = await this.page.content(); // set with setContent: nothing to reload
    await this.ready();
    return this;
  }
  async stop() {
    this.page.off('dialog', this.onDialog);
    await this.page.unroute('**/*', this.onRoute).catch(() => {});
  }
  async ready(ms = this.local ? 150 : 500, step = STILL.has(this.page.url()) ? 150 : ms) {
    await this.page.evaluate(`(${kit})(${JSON.stringify(KEY)})`);
    await this.page.mouse.move(1, 1);
    await this.ask((K) => K.snap());
    await this.quiet(ms, step);
    await this.ask((K) => K.hush());
  }
  /** The page as a person finds it, with nothing focused or pointed at, to see later whether it is still so. */
  async trace() {
    await this.page.mouse.move(1, 1);
    return this.ask((K) => { K.active().blur?.(); scrollTo({ top: 0, left: 0, behavior: 'instant' }); return location.href + [...K.look()].filter(([el]) => !K.noisy(el)).map(([, s]) => [s.path, s.text, s.state, s.val, s.look].join('|')).join('\n'); });
  }
  /** Lets the page settle: up to ms, or until nothing changed or loaded for one step. */
  async quiet(ms, step) {
    const until = Date.now() + ms;
    for (let last = 0; ;) {
      await this.wait(step);
      const now = await this.ask((K) => K.stir());
      if (now === 0 && ms >= 500 && step === ms) STILL.add(this.page.url());
      if (now === last || Date.now() >= until) return;
      last = now;
    }
  }
  /** The page as it was on load. */
  async reset() {
    this.letNavigate = true;
    try {
      if (this.html) await this.page.setContent(this.html); else await this.page.reload({ waitUntil: 'load', timeout: 10_000 });
    } finally { this.letNavigate = false; }
    await (this.local ? this.ready() : this.ready(1_500, STILL.has(this.page.url()) ? 300 : 1_500));
  }
  ask(fn, arg = null) { return this.page.evaluate(`((K) => { if (!K) throw new Error('destroyed: the page replaced itself'); return (${fn})(K, ${JSON.stringify(arg)}); })(window[Symbol.for(${JSON.stringify(KEY)})])`); }
  wait(ms) { return new Promise((resolve) => { setTimeout(resolve, ms); }); }
  press(key) { return this.page.keyboard.press(key); }
  /** May this control be used? Never a way off the page; on a site that is not local, nothing that could commit to anything. */
  ok(c) { return !c.leaves && (this.local || (!c.danger && (!c.submits || c.basket))); }
  async controls(filter = () => true, tabs = false) {
    const all = (await this.ask((K, tabs) => K.controls(tabs).slice(0, 300).map(K.info), tabs)).filter((c) => this.ok(c) && filter(c));
    // One of each kind first, so a page of forty equal cards does not use up the time.
    const seen = {};
    return all.map((c, n) => ({ c, n, turn: (seen[c.group] = (seen[c.group] ?? 0) + 1) })).sort((a, b) => a.turn - b.turn || a.n - b.n).map(({ c }) => c);
  }
  async snap() { this.away = 0; await this.ask((K) => K.snap()); }
  async diff(c) { const d = await this.ask((K, c) => K.diff(c), c ?? null); return this.away ? { ...d, any: true, away: d.away || 'leaves the page' } : d; }
  /** Waits for the page to answer, up to ms. */
  async answer(c, ms, wanted = (d) => d.any) {
    const until = Date.now() + ms;
    for (;;) {
      await this.wait(30);
      const d = await this.diff(c);
      if (wanted(d) || Date.now() > until) return d;
    }
  }
  focus(c) { return this.ask((K, c) => { const el = K.el(c); el?.scrollIntoView({ block: 'center', behavior: 'instant' }); el?.focus(); return !!el && K.active() === el; }, c); }
  async click(c) {
    const at = await this.down(c);
    if (at) await this.page.mouse.up();
    return !!at;
  }
  /** Presses the mouse on it. The page may still be scrolling from a key, or not be drawn yet: a press that did not arrive is made again. */
  async down(c, ready = async () => {}) {
    for (let n = 0; n < 4; n += 1) {
      const at = await this.ask((K, c) => K.aim(c), c);
      if (!at) return null;
      await this.page.mouse.move(at.x, at.y);
      await ready();
      await this.page.mouse.down();
      if (await this.ask((K, at) => K.landed(at), at)) return at;
      await this.page.mouse.move(1, 1); // let go elsewhere, so that nothing is clicked
      await this.page.mouse.up();
      await this.wait(150 * (n + 1));
    }
    this.short = true;
    return null;
  }
  /** The first of these keys that does anything, with what it did. Space scrolling the page does not count. */
  async keys(c, keys, ms) {
    for (const key of keys) {
      await this.press(key);
      const d = await this.answer(c, ms, (d) => d.any && !(d.scrolled && key !== 'Enter' && !d.shown && !d.hidden && !d.text && !d.state && !d.val && !d.look && !d.moved && !d.away));
      const onlyScroll = d.scrolled && key !== 'Enter' && !(d.shown || d.hidden || d.text || d.state || d.val || d.look || d.moved || d.away);
      if ((d.any && !onlyScroll) || d.ownLook) return { key, ...d };
    }
    return null;
  }
  /** Puts the page back after a control changed it: Escape, then the same control again, then a reload where that is quick. */
  async restore(c) {
    const same = async () => { const d = await this.diff(c); return !(d.shown || d.hidden || d.text || d.val || d.state); };
    await this.press('Escape');
    await this.wait(60);
    if (await same()) return;
    if (this.local) return this.reset();
    if (await this.focus(c)) { await this.press('Enter'); await this.wait(120); }
    if (!(await same()) && await this.ask((K) => K.last.shown.length > 5)) await this.reset();
  }
  async add(rule, wcag, at, detail, certainty = 'fail') {
    if (this.findings.some((f) => f.rule === rule && f.selector === at.selector)) return;
    const finding = { rule, wcag, selector: at.selector, element: at.element, detail, certainty };
    this.findings.push(finding);
    finding.shot = at.shot ?? await moment(this.page, at.selector); // its own when the fault was proven twice and is gone by now
  }
}

/** Checks that share one page, each with its own time (ms). The page is loaded again between two only when the first left a trace. */
const rule = (id, wcag, ...checks) => ({
  id, wcag, mutates: true,
  run: async (page, { signal } = {}) => {
    const t = await new Hands(page, signal, 0).start();
    try {
      const fresh = await t.trace();
      for (const [n, [budget, body]] of checks.entries()) {
        if (signal?.aborted || page.isClosed()) { t.short = true; break; }
        t.end = Date.now() + budget;
        try {
          if (n && await t.trace() !== fresh) await t.reset();
          await body(t);
        } catch (err) { if (!t.over && !/closed|destroyed|navigat/i.test(err.message)) throw err; t.short = true; if (/destroyed/.test(err.message)) await t.ready().catch(() => {}); }
      }
    } finally { await t.stop(); }
    if (t.short) t.findings.incomplete = true;
    return t.findings;
  },
});

const did = (d) => d.away || (d.shown ? 'opens content' : d.hidden ? 'hides content' : d.val || d.state ? 'changes a value' : d.scrolled && !d.text ? 'scrolls' : 'changes the page');
const TYPING = /^(textbox|searchbox|combobox)$/;

// 2.1.1: a control that takes focus and a click, but no key.
async function deadKeys(t) {
  // Widgets where one stop holds the focus and arrows move inside: is there an item no key gets to?
  const widgets = await t.ask((K) => {
    const ITEMS = { tablist: '[role=tab]', radiogroup: '[role=radio]', listbox: '[role=option]', menubar: '[role^=menuitem]', menu: '[role^=menuitem]', tree: '[role=treeitem]', toolbar: 'button, [role=button]' };
    K.look();
    return [...K.map.keys()].filter((el) => ITEMS[el.getAttribute('role')] && !K.noisy(el)).flatMap((box) => {
      const items = [...box.querySelectorAll(ITEMS[box.getAttribute('role')])].filter((el) => K.seen(el) && !el.disabled && el.getAttribute('aria-disabled') !== 'true');
      const stops = (el) => el.tabIndex >= 0 || [...el.querySelectorAll('a[href], button, input, [tabindex]')].some((d) => d.tabIndex >= 0);
      const reach = items.filter(stops), rest = items.filter((el) => !stops(el));
      const driven = box.id && box.getRootNode().querySelector(`[aria-controls~="${CSS.escape(box.id)}"][role=combobox], [aria-owns~="${CSS.escape(box.id)}"], input[aria-controls~="${CSS.escape(box.id)}"]`);
      if (items.length < 2 || !rest.length || driven) return [];
      return [{ entry: box.tabIndex >= 0 ? K.info(box) : reach[0] ? K.info(reach[0]) : null, item: K.info(rest.find((el) => el.getAttribute('aria-selected') !== 'true' && el.getAttribute('aria-checked') !== 'true') ?? rest[0]), kind: box.getAttribute('role') }];
    }).slice(0, 8);
  });
  for (const { entry, item, kind } of widgets) {
    if (t.over) return;
    if (!t.ok(item)) continue;
    const silent = async (ms) => {
      if (entry && !await t.focus(entry)) return false;
      await t.snap();
      if (!entry) return true;
      for (const key of [...ARROWS, 'End']) {
        await t.press(key);
        const d = await t.answer(entry, ms, (d) => d.any || d.focus);
        if (d.focus || d.state || d.shown || d.text || d.ownLook || d.look || d.val) return false;
      }
      return true;
    };
    const works = async () => { await t.snap(); return await t.click(item) && (await t.answer(item, 600)).any; };
    if (!await silent(90) || !await works()) continue;
    await t.reset();
    if (await silent(250) && await works()) await t.add('keyboard-activation', '2.1.1', item, `answers a click, but ${entry ? `no arrow key moves to it from ${entry.element}` : `nothing in this ${kind} takes keyboard focus`}; move focus inside the ${kind} with the arrow keys, or give every item tabindex="0"`);
    await t.reset();
  }
  for (const c of await t.controls((c) => c.custom && !TYPING.test(c.role))) {
    if (t.over) return;
    const drag = c.role === 'slider' || c.role === 'spinbutton' || c.role === 'separator' || c.role === 'scrollbar';
    const keys = drag ? ARROWS : /^(button|link|checkbox|switch|)$/.test(c.role) ? ['Enter', ' '] : ['Enter', ' ', ...ARROWS];
    const byKey = async (ms) => {
      if (!await t.focus(c)) return null;
      await t.wait(40);
      await t.snap();
      return await t.keys(c, keys, ms) ?? false;
    };
    const byMouse = async () => {
      await t.snap();
      const inner = await t.ask((K, c) => [...K.el(c).querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].some((el) => el.tabIndex >= 0 && K.seen(el)), c);
      const at = await t.down(c, async () => { await t.wait(40); await t.snap(); }); // what hovering alone changed does not count
      if (!at) return null;
      if (drag) await t.page.mouse.move(at.x + 40, at.y + 8, { steps: 4 });
      await t.page.mouse.up();
      const d = await t.answer(c, 600);
      return d.any ? { ...d, inner } : null;
    };
    const key = await byKey(110);
    if (key === null) continue;
    if (key) { await t.restore(c); continue; }
    if (!await byMouse()) continue;
    await t.reset();
    const slowly = await byKey(400);
    if (slowly !== false) { t.short ||= slowly === null; await t.reset(); continue; }
    const mouse = await byMouse();
    if (!mouse) t.short = true; // it answered a moment ago: too slow now to say
    // With a link or button inside, that may do the same: a person has to say.
    if (mouse) await t.add('keyboard-activation', '2.1.1', c, `${drag ? 'dragging it' : 'a click on it'} ${did(mouse)}, but ${drag ? 'the arrow keys do' : keys.length > 2 ? 'Enter, Space and the arrow keys do' : 'Enter and Space do'} nothing${mouse.inner ? '; check that a control inside it does the same' : `; ${drag ? 'use <input type="range"> or handle the arrow keys' : 'use a <button>, or handle keydown as well as click'}`}`, mouse.inner ? 'review' : 'fail');
    await t.reset();
  }
}

// 4.1.2: what a control shows and what it tells a screen reader part ways.
async function silentState(t) {
  const STATEFUL = { checkbox: 'aria-checked', switch: 'aria-checked', radio: 'aria-checked', menuitemcheckbox: 'aria-checked', menuitemradio: 'aria-checked', tab: 'aria-selected', option: 'aria-selected' };
  const read = (c) => t.ask((K, c) => {
    const el = K.el(c);
    if (!el) return null;
    const NAMES = ['aria-checked', 'aria-pressed', 'aria-selected', 'aria-expanded', 'aria-current'];
    const attrs = (n) => NAMES.map((a) => n.getAttribute(a) ?? '').join('|') + (n.matches('input') ? n.checked : '');
    const look = (n) => {
      const parts = [];
      for (const d of [n, ...n.querySelectorAll('*')].slice(0, 40)) for (const pseudo of [null, '::before', '::after']) {
        const s = getComputedStyle(d, pseudo);
        if (pseudo && s.content === 'none') continue;
        parts.push([s.color, s.backgroundColor, s.backgroundImage, s.borderTopColor, s.borderBottomColor, s.borderTopWidth, s.borderBottomWidth, s.boxShadow, s.fontWeight, s.opacity, s.display, s.transform, s.left, s.content, s.fill, s.textDecorationLine, d.getAttribute('d') ?? d.getAttribute('href') ?? ''].join());
      }
      return parts.join('\n');
    };
    for (const a of document.getAnimations()) if (a.effect?.getComputedTiming().iterations !== Infinity) try { a.finish(); } catch { /* cannot be finished */ }
    const peers = [...(K.up(el)?.children ?? [])].flatMap((p) => (p === el ? [] : p.localName === el.localName ? [p] : []));
    const cousins = peers.length ? peers : [...(K.up(K.up(el) ?? el)?.children ?? [])].map((p) => p.querySelector(el.localName)).filter((p) => p && p !== el);
    const pair = [el, K.up(el), K.up(K.up(el) ?? el)].filter((n) => n && n !== document.body);
    // How many of its set say they are the chosen one, where only one can be.
    const set = K.near(el, '[role=tablist]:not([aria-multiselectable=true]), [role=radiogroup], [role=listbox]:not([aria-multiselectable=true])');
    const chosen = set ? [...set.querySelectorAll(`[role=${el.getAttribute('role')}]`)].filter((n) => n.getAttribute(el.getAttribute('role') === 'radio' ? 'aria-checked' : 'aria-selected') === 'true').length : 0;
    return { chosen, gone: el.getBoundingClientRect().width === 0, state: [...pair, ...el.querySelectorAll('*')].map(attrs).join(), own: attrs(el), name: K.name(el), look: look(el), peers: cousins.slice(0, 12).map(look), here: K.active() === el, desc: K.describe(el), held: NAMES.filter((a) => el.hasAttribute(a)), told: el.matches('[popovertarget], [commandfor]') };
  }, c);
  const use = async (c) => {
    if (!await t.click(c)) return null;
    await t.page.mouse.move(1, 1);
    const d = await t.answer(c, 300, (d) => d.any || d.ownLook);
    await t.wait(60);
    const out = await t.ask((K, c) => { const d = K.diff(c); const own = K.el(c); const out = (els) => els.filter((el) => !own || !K.inside(own, el)); return { ...d, shownOut: out(K.last.shown).length, hiddenOut: out(K.last.hidden).length, dialog: !!K.dialog(c), live: K.last.shown.some((el) => K.near(el, K.LIVE)) }; }, c);
    return { ...out, away: d.away, now: await read(c) };
  };
  const all = await t.controls((c) => (STATEFUL[c.role] && !(c.native && /^(checkbox|radio|option)$/.test(c.role) && c.tag === 'input')) || c.role === 'button' || (c.custom && /^(link|)$/.test(c.role)), true);
  for (const c of all.sort((a, b) => !!STATEFUL[b.role] - !!STATEFUL[a.role] || b.popup - a.popup)) {
    if (t.over) return;
    if (c.tag === 'summary') continue;
    const attempt = async (pictured) => {
      if (!await t.focus(c) && !STATEFUL[c.role]) return null; // an option the arrows point at takes no focus itself
      await t.page.mouse.move(1, 1);
      await t.wait(30);
      const before = await read(c);
      await t.snap();
      const first = before && await use(c);
      if (!first?.now) return null;
      if (pictured) c.shot = await moment(t.page, c.selector);
      const content = first.shownOut + first.hiddenOut > 0, look = first.now.look !== before.look;
      if (STATEFUL[c.role] && before.chosen === 1 && first.now.chosen > 1 && !first.away) return { changed: true, why: 'becomes the chosen one when used, but the one chosen before still says it is chosen too, so a screen reader finds two; set its state to false at the same time' };
      if (first.away || first.dialog || first.now.state !== before.state || (before.told && first.shownOut + first.hiddenOut)) return { changed: true };
      const attr = STATEFUL[c.role];
      if (attr) {
        if (before.own.includes('true')) return null; // the chosen tab or radio: choosing it again changes nothing
        if (first.now.gone || (c.role === 'option' && !look)) return { changed: true }; // a list that closes, or acts at once: nothing stays chosen in it
        return content || look || first.text || first.val ? { changed: true, wide: c.role === 'option' && !before.held.includes(attr), why: `shows a new state when used, but ${before.held.includes(attr) ? `its ${attr} stays the same` : `has no ${attr}`}, so a screen reader ${before.held.includes(attr) ? 'keeps saying the old one' : 'cannot say whether it is on'}; update ${attr} together with the look` } : null;
      }
      if (first.now.name !== before.name || !first.now.here || first.live) return { changed: true };
      // One of a set: it took the look of the chosen one, which took its own.
      const swapped = look && before.peers.some((p, i) => p === first.now.look && first.now.peers[i] === before.look);
      if (swapped) return { changed: true, why: 'is drawn as the chosen one of its group after a click, but nothing says so to a screen reader; set aria-pressed, aria-current or aria-checked on the chosen one' };
      if (!content && !look) return first.any ? { changed: true } : null;
      if (first.shownOut && first.hiddenOut) return { changed: true }; // a slide or a page of results, not a toggle
      const second = await use(c);
      const back = second?.now && second.now.look === before.look && !second.shownOut && !second.hiddenOut && !second.text;
      if (!back) return { changed: true };
      const third = await use(c);
      if (!third?.now || third.now.look !== first.now.look || !!third.shownOut !== !!first.shownOut || !!third.hiddenOut !== !!first.hiddenOut || third.now.state !== before.state || third.now.name !== before.name) return { changed: true };
      const held = before.held.find((a) => a === 'aria-expanded' || a === 'aria-pressed');
      const want = content ? 'aria-expanded' : 'aria-pressed';
      return { changed: true, wide: first.look > 10, why: `turns something on and off, but ${held ? `its ${held} stays the same` : `has no ${want} and its name stays the same`}, so a screen reader cannot tell which; ${held ? `update ${held}` : `set ${want}`} with each use` };
    };
    const one = await attempt();
    if (one?.why) {
      await t.reset();
      const two = await attempt(true);
      if (two?.why) await t.add('state-not-exposed', '4.1.2', c, two.why, two.wide ? 'review' : 'fail');
      await t.reset();
    } else if (one?.changed) await t.restore(c);
  }
}

/** After focus fell to the page: does Tab go on from around `c`, or start over? */
async function nextStop(t, c) {
  await t.press('Tab');
  await t.wait(40);
  return t.ask((K, c) => {
    const own = K.el(c), stops = K.tabbables(), now = K.active();
    const place = own && stops.includes(own) ? stops.indexOf(own) : -1;
    return { close: place >= 0 && Math.abs(stops.indexOf(now) - place) <= 1 && now !== document.body, to: now === document.body ? 'the browser' : K.describe(now) };
  }, c);
}

// 2.4.3, 2.1.1, 2.1.2: dialogs, menus and other things that open, used with the keyboard alone.
async function openers(t) {
  const openIt = async (c) => {
    if (!await t.focus(c)) return null;
    await t.wait(30);
    await t.snap();
    await t.press('Enter');
    let d = await t.answer(c, t.local ? 350 : 250);
    if (!d.any && await t.click(c)) d = await t.answer(c, 350);
    if (!d.any || d.away) return null;
    await t.wait(80);
    await t.diff(c);
    return { d, box: await t.ask((K, c) => K.dialog(c), c) };
  };
  const where = (box) => t.ask((K, box) => { const el = K.el(box), a = K.active(); return a === document.body ? 'page' : el && K.inside(el, a) ? 'in' : 'out'; }, box);
  const pulled = (c, box) => t.ask((K, [c, box]) => K.pulled(c, K.el(box)), [c, box]);
  const isOpen = (box) => t.ask((K, box) => { K.look(); const el = K.el(box); return !!el && K.seen(el); }, box);
  const closed = async (box, ms) => { for (const until = Date.now() + ms; Date.now() < until;) { if (!await isOpen(box)) return true; await t.wait(40); } return !await isOpen(box); };
  const all = await t.controls((c) => /^(button|link|menuitem|)$/.test(c.role) && c.tag !== 'summary' && !c.submits);
  for (const c of all.sort((a, b) => b.popup - a.popup)) {
    if (t.over) return;
    const o = await openIt(c);
    if (!o) continue;
    const { box } = o;
    if (!box) { await popup(t, c, openIt); await t.restore(c); continue; }
    const at = box.initial ? box : c;
    const called = `the dialog ${box.element} opened by ${c.element}`;
    let state = 'page';
    for (let i = 0; i < 12 && state !== 'in'; i += 1) { state = await where(box); if (state !== 'in') await t.wait(40); }
    if (state !== 'in') {
      await t.press('Tab');
      await t.wait(40);
      const tabbed = await where(box);
      if (tabbed !== 'in' && await pulled(c, box)) { await t.reset(); continue; }
      if (tabbed !== 'in' && box.modal && box.stops) await t.add('dialog-focus', '2.4.3', at, `${called} does not take focus, and Tab goes on behind it; move focus into it when it opens (showModal() does)`);
      else if (box.modal || tabbed !== 'in') await t.add('dialog-focus', '2.4.3', at, `${called} does not take focus when it opens, so a screen reader may not notice it`, 'review');
    }
    // Tab off either end: a modal must not let focus out to what it covers.
    if (box.modal && box.stops && !t.over) {
      for (const key of ['Tab', 'Shift+Tab']) {
        await t.ask((K, [box, last]) => { const stops = K.tabbables(K.el(box)); (last ? stops.at(-1) : stops[0])?.focus(); }, [box, key === 'Tab']);
        let out = null;
        for (let i = 0; i < 3 && !out; i += 1) {
          await t.press(key);
          await t.wait(30);
          if (await where(box) !== 'out' || await pulled(c, box)) continue;
          out = await t.ask((K, box) => { const a = K.active(), r = a.getBoundingClientRect(); const hit = K.hitAt(r.left + r.width / 2, r.top + r.height / 2); return a.matches('iframe') || !r.width ? null : { to: K.describe(a), covered: !!hit && !K.inside(a, hit) && !K.inside(hit, a) && K.last.shown.some((el) => K.inside(el, hit)) }; }, box);
        }
        if (out && await isOpen(box)) { await t.add('dialog-background', '2.4.3', at, `while ${called} is open, ${key} moves focus to ${out.to} behind it; make the rest of the page inert (showModal() does)`, out.covered && !/^(<nav|navigation|menu)/.test(box.element) ? 'fail' : 'review'); break; } // a menu that fills the window may leave the header in use
      }
    }
    // Leave it, first with Escape and then with its own button: focus must come back to where the person was.
    const leave = async (how) => {
      if (!await closed(box, 350)) return false;
      const active = await t.ask((K, c) => { const a = K.active(); K.look(); return a === K.el(c) ? 'back' : a === document.body || !K.seen(a) ? 'lost' : 'other'; }, c);
      if (active !== 'lost') return true;
      await t.wait(200);
      if (await t.ask((K) => K.active() !== document.body && K.look().has(K.active()))) return true;
      const next = await nextStop(t, c);
      if (await t.ask((K, c) => { const el = K.el(c); return !!el && K.seen(el); }, c)) await t.add('dialog-return', '2.4.3', c, `closing the dialog it opens with ${how} drops focus, and Tab goes on from ${next.to}; put focus back on this control`, next.close ? 'review' : 'fail');
      return true;
    };
    await t.ask((K, box) => { const el = K.el(box); if (el && !K.inside(el, K.active())) (K.tabbables(el)[0] ?? el).focus(); }, box);
    await t.press('Escape');
    const escaped = await leave('Escape');
    if (!escaped && !box.stops && box.modal) await t.add('dialog-focus', '2.1.2', at, `${called} covers the page, does not close with Escape and holds no control that takes focus`);
    if (box.close && !t.over) {
      if (escaped) { await t.reset(); if (!(await openIt(c))?.box) continue; }
      const button = await t.ask((K, b) => { const el = K.el(b); return el ? K.info(el) : null; }, box.close);
      if (button && await t.focus(button)) { await t.press('Enter'); await leave(`its ${button.element}`); }
    }
    await t.reset();
  }
}

/** What a control opened that is no dialog: can the keyboard get into it, and without a tour of the page? */
async function popup(t, c, openIt) {
  const find = () => t.ask((K, c) => {
    const own = K.el(c), a = K.active();
    if (own && a === document.body) return { lost: true };
    const boxes = K.tops(K.last.shown).filter((el) => !own || !K.inside(own, el));
    const items = (el) => [...K.map.keys()].filter((d) => K.inside(el, d) && (d.tabIndex >= 0 || d.matches('[role=option], [role^=menuitem], [role=button], [role=link], [onclick]') || getComputedStyle(d).cursor === 'pointer' && getComputedStyle(K.up(d)).cursor !== 'pointer'));
    const box = boxes.map((el) => [el, items(el)]).sort((x, y) => y[1].length - x[1].length)[0];
    if (!box?.[1].length) return null;
    const stops = K.tabbables();
    const inBox = stops.filter((el) => K.inside(box[0], el));
    // One of a row that slides by was there before, only out of view.
    const rect = box[0].getBoundingClientRect(), slide = [...K.up(box[0])?.children ?? []].filter((el) => { const r = el.getBoundingClientRect(); return el !== box[0] && el.localName === box[0].localName && r.width > 1 && r.height > 1 && Math.abs(r.top - rect.top) < 4 && Math.abs(r.left - rect.left) > 20; }).length >= 2;
    return { slide: slide && K.initial.has(box[0]), box: K.info(box[0]), initial: K.initial.has(box[0]), item: K.info(box[1][0]), entered: K.inside(box[0], a), stops: inBox.length, gap: inBox.length ? stops.indexOf(inBox[0]) - stops.indexOf(own) - 1 : -1, moved: a !== own };
  }, c);
  let p = await find();
  if (p?.lost) {
    const next = await nextStop(t, c);
    await t.add('focus-lost', '2.4.3', c, `using it with the keyboard drops focus, and Tab goes on from ${next.to}; move focus to what replaced it, or keep this control in place`, 'review');
    return;
  }
  if (!p || p.entered || p.moved || p.slide) return;
  const got = async (key) => {
    await t.press(key);
    await t.wait(70);
    return t.ask((K, [c, box]) => { const el = K.el(box); K.diff(c); K.look(); const a = K.active(); const pointed = a.getAttribute('aria-activedescendant'); return { in: !!el && (K.inside(el, a) || !!pointed || [...K.last.state, ...K.last.look].some((n) => K.inside(el, n))), open: !!el && K.seen(el) }; }, [c, p.box]);
  };
  await t.ask((K) => K.snap());
  if ((await got('ArrowDown')).in) return;
  await t.focus(c);
  await t.ask((K) => K.snap());
  const tab = await got('Tab');
  if (tab.in || await t.ask((K, [c, box]) => K.pulled(c, K.el(box)), [c, p.box])) return;
  const at = p.initial ? p.box : c;
  if (p.stops && tab.open) {
    if (p.gap >= 5 || p.gap < -1) await t.add('popup-order', '2.4.3', at, `opens from ${c.element}, but Tab goes on past it: ${p.gap >= 5 ? `it comes ${p.gap} stops later` : 'it comes earlier in the page'}; put it right after the control, or move focus into it`, p.gap >= 5 ? 'fail' : 'review');
    return;
  }
  // Nothing in it takes focus, or it shuts before focus gets there. Does it do anything for a mouse?
  await t.reset();
  if (!await openIt(c)) return;
  const again = await find();
  if (!again?.item || again.entered || !t.ok(again.item)) { if (again?.item?.leaves && p.stops) await t.add('popup-keyboard', '2.1.1', at, `opens from ${c.element} and closes before Tab gets into it, so its links cannot be used with a keyboard; keep it open while focus moves in`); return; }
  p = again;
  await t.snap();
  if (!await t.click(p.item) || !(await t.answer(p.item, 400)).any) return;
  await t.add('popup-keyboard', '2.1.1', p.initial ? p.item : c, `${p.item.element} in what ${c.element} opens answers a click, but neither Tab nor the arrow keys get to it; make it focusable, or move through it with the arrow keys`);
}

// 2.1.2, 3.2.1, 2.4.3, 2.4.7: Tab from the top of the page to the end, and what happens on the way.
async function tabWalk(t) {
  await t.ask((K) => {
    K.look();
    const a = K.active();
    if (K.near(a, K.DIALOG) || a.localName === 'iframe') return;
    const mark = document.createElement('span'); mark.tabIndex = -1; document.body.prepend(mark); mark.focus({ preventScroll: true }); mark.remove();
  });
  const total = await t.ask((K) => K.controls().length);
  await t.snap();
  const stops = []; // each stop as the person met it
  const step = async (key = 'Tab') => {
    t.away = 0;
    await t.ask((K) => { K.focused.length = 0; });
    await t.press(key);
    await t.wait(12);
    const s = await t.ask((K) => {
      const a = K.active(), first = K.focused.find((el) => el instanceof Element);
      const r = a.getBoundingClientRect();
      const real = (el) => el && el.isConnected && el !== document.body && el.getBoundingClientRect().width > 1 && K.name(el) !== '';
      const thrown = first && first !== a && real(first) && !K.inside(first, a) && !K.inside(a, first) && !(K.holds(a) && !K.inside(K.holds(a), first)) ? K.info(first) : null; // an open modal must hold focus
      const cs = getComputedStyle(a), parent = K.up(a);
      return { none: a === document.body, frame: a.localName === 'iframe', ...K.info(a), thrown, to: a === document.body ? 'nothing' : K.describe(a), x: r.left + scrollX, y: r.top + scrollY, w: r.width, h: r.height, field: /^(input|select|textarea)$/.test(a.localName) && !/^(checkbox|radio|file|hidden)$/.test(a.type), label: K.name(a), pos: cs.position, parent: parent ? K.info(parent).i : -1 };
    });
    s.away = t.away ? 'leaves the page' : '';
    return s;
  };
  const max = Math.min(total + 10, 150);
  let last = null, stuckAt = null, idle = 0, skips = 0;
  for (let n = 0; n < max && !t.over; n += 1) {
    const s = await step();
    if (s.none && !s.thrown) { if ((idle += 1) > 1) break; last = null; if (stops.length) break; continue; }
    if (last && s.i === last.i && !s.frame) stuckAt = [s];
    else if (s.thrown) {
      if (last && last.i === s.i) stuckAt = [s];
      // Some Tab patterns lead from one tab into its panel and only then to the next: what keeps focus when it gets it in another way can be used.
      else if (await t.focus(s.thrown) && (await t.wait(60), await t.ask((K, c) => K.active() === K.el(c), s.thrown))) await t.focus(s);
      else await t.add('focus-moves', '3.2.1', s.thrown, `throws focus to ${s.to} as soon as it gets it, so nobody can use it with a keyboard; leave focus where the person put it`);
    }
    if (s.away) await t.add('focus-moves', '3.2.1', s, `${s.away} or opens a window as soon as it gets focus; wait for Enter or a click`);
    else if (n < 60 || s.field) {
      const d = await t.diff(s);
      if (d.away && d.away !== 'changes the address') await t.add('focus-moves', '3.2.1', s, `${d.away} as soon as it gets focus; wait for Enter or a click`);
      else if (d.shown) {
        const box = await t.ask((K, c) => K.dialog(c), s);
        // Suggestions under a field that keeps the focus and stays uncovered are no change of context, though a sheet may dim the rest.
        const typing = s.field && box?.by === 'cover' && await t.ask((K, c) => { const el = K.el(c), r = el?.getBoundingClientRect(), hit = r && K.hitAt(r.left + r.width / 2, r.top + r.height / 2); return !!hit && K.active() === el && (K.inside(el, hit) || K.inside(hit, el)) && getComputedStyle(hit).position !== 'fixed'; }, s);
        if (box?.modal && !typing) { // twice, or it is a window that opens by the clock
          await t.reset(); await t.focus(s);
          const again = await t.answer(s, 600, (d) => d.shown);
          if (again.shown && (await t.ask((K, c) => K.dialog(c), s))?.modal) { await t.add('focus-moves', '3.2.1', s, `opens ${box.element} as soon as it gets focus; wait for Enter or a click`); await t.reset(); await t.focus(s); }
        }
      }
      if (d.any) await t.snap();
    }
    if (!stuckAt && !s.frame && !s.none) {
      const loop = stops.findIndex((o) => o.i === s.i);
      if (loop >= 0) { if (stops.length - loop < total - 1) stuckAt = stops.slice(loop); else break; }
    }
    if (stuckAt) {
      await trap(t, stuckAt, step);
      const on = (skips += 1) < 3 && await t.ask((K, is) => { // go on behind it
        const stops = K.tabbables(), after = Math.max(...is.map((c) => stops.indexOf(K.el(c)))) + 1;
        const next = stops.slice(after).find((el) => el.localName !== 'iframe');
        next?.focus();
        return next && K.active() === next ? K.info(next) : null;
      }, stuckAt);
      stuckAt = null;
      if (!on) break;
      stops.push(on); last = on;
      continue;
    }
    if (!s.none) { stops.push(s); last = s; }
  }
  await unseen(t, stops);
  await order(t, stops);
}

async function trap(t, ring, step) {
  const ids = new Set(ring.map((s) => s.i));
  const free = (s) => s.none || (!ids.has(s.i) && !s.frame);
  const modal = await t.ask((K, c) => { const el = K.el(c); const box = el && K.near(el, K.DIALOG); if (box) return K.tabbables(box).some((b) => /button|link/.test(K.role(b))); for (let n = el; n; n = K.up(n)) { const r = n.getBoundingClientRect(); if (getComputedStyle(n).position === 'fixed' && r.width >= innerWidth * .9 && r.height >= innerHeight * .9) return true; } const held = el && K.holds(el); return !!held && K.tabbables(held).some((b) => K.role(b) === 'button'); }, ring[0]);
  if (modal) return; // holding focus is what an open modal should do, as long as a button in it can end it
  await t.focus(ring[0]);
  let back = false;
  for (let i = 0; i <= ring.length && !back; i += 1) back = free(await step('Shift+Tab'));
  await t.focus(ring.at(-1));
  await t.press('Escape');
  await t.wait(60);
  if (free(await step())) return; // Escape and then Tab is a usual way out of an editor
  for (const key of ARROWS) { await t.focus(ring.at(-1)); if (free(await step(key))) return; }
  const what = ring.length > 1 ? `Tab goes round ${ring.length} controls from here and never gets past them` : 'Tab does not leave it';
  await t.add('keyboard-trap', '2.1.2', ring[0], `${what}${back ? '; only Shift+Tab gets out, backwards' : ', nor do Shift+Tab, Escape or the arrow keys'}; let Tab move on`, back ? 'review' : 'fail');
}

// Focus on something nobody can see: the links of a closed menu, a slide that is not showing.
async function unseen(t, stops) {
  const suspects = await t.ask((K, stops) => {
    K.look();
    // A window over the whole page that keeps it from scrolling, as for cookies, is answered first: what lies further down waits for that.
    const still = getComputedStyle(document.body).position === 'fixed' || [document.documentElement, document.body].some((n) => /hidden|clip/.test(getComputedStyle(n).overflowY));
    const front = still && K.every(K.DIALOG).find((n) => { const r = n.getBoundingClientRect(); return K.seen(n) && getComputedStyle(n).position === 'fixed' && r.width >= innerWidth * .9 && r.height >= innerHeight * .9; });
    return stops.filter((s) => { const el = K.el(s); return el && s.label && !s.frame && !/^(checkbox|radio|file)$/.test(el.type) && el.isConnected && !K.seen(el) && (!front || K.inside(front, el)); });
  }, stops.filter((s) => s.label !== undefined));
  // The box of an inline link round a block has no size: what it holds is what people see.
  const look = (s) => t.ask((K, s) => { K.look(); const el = K.el(s), a = K.active(); return !!el && a === el && !K.seen(el) && !K.near(el, '[aria-hidden=true]') && ![...K.map].some(([n, at]) => n !== el && K.inside(el, n) && (at.text || n.matches('img, svg, video, canvas'))); }, s);
  const hidden = [];
  for (const s of suspects) {
    if (hidden.length >= 5 || t.over) break;
    if (!await t.focus(s)) continue;
    await t.wait(hidden.length ? 60 : 350); // it may slide or fade in
    if (await look(s)) hidden.push(s);
  }
  // A header that slides away on the way down is seen at the top, and still takes focus further down.
  const down = hidden.length > 0 && await t.ask(() => { const was = scrollY; scrollTo({ top: 0, behavior: 'instant' }); return was > 0; });
  if (down) await t.wait(400);
  for (const s of hidden) {
    const top = down && await t.focus(s) && (await t.wait(60), !await look(s));
    await t.add('focus-unseen', '2.4.7', s, top ? 'takes keyboard focus while it cannot be seen once the page is scrolled down (it is seen at the top); bring it back when it gets focus, or make it inert while it is away' : 'takes keyboard focus while it cannot be seen (transparent, clipped or off the screen); hide it with display: none, visibility: hidden or inert until it shows');
  }
}

// Fields side by side that Tab visits in another order than they are drawn.
async function order(t, stops) {
  const groups = Object.values(Object.groupBy(stops.filter((s) => s.field && s.w > 1 && s.pos !== 'fixed'), (s) => (s.x > 0 ? 'on' : 'off')));
  for (const fields of groups) {
    if (fields.length < 3) continue;
    // Read by rows, or by columns where that is how the fields stand: only an order that fits neither is wrong.
    const row = (a, b) => (Math.abs(a.y - b.y) < Math.min(a.h, b.h) / 2 ? a.x - b.x : a.y - b.y);
    const column = (a, b) => (Math.abs(a.x - b.x) < 40 ? a.y - b.y : a.x - b.x);
    const wrong = (by) => { let n = 0; for (let i = 1; i < fields.length; i += 1) if (by(fields[i - 1], fields[i]) > 0) n += 1; return n; };
    const jumps = Math.min(wrong(row), wrong(column));
    if (!jumps) continue;
    const single = fields.every((f) => Math.abs(f.x - fields[0].x) < 40);
    const first = fields.find((f, i) => i && row(fields[i - 1], f) > 0) ?? fields[0];
    await t.add('focus-order-visual', '2.4.3', first, `Tab gets to it after ${fields[Math.max(0, fields.indexOf(first) - 1)].element}, though it is drawn before it; put the fields in the source in the order people see them`, single ? 'fail' : 'review');
  }
}

// 2.5.2: something happens the moment the button goes down, with no way to change one's mind.
async function pointerCancel(t) {
  for (const c of await t.controls((c) => c.tag !== 'summary' && !TYPING.test(c.role) && !/^(slider|spinbutton|scrollbar|separator|application)$/.test(c.role) && !['select', 'input', 'iframe', 'video', 'audio'].includes(c.tag))) {
    if (t.over) return;
    const point = async () => { const at = await t.ask((K, c) => K.aim(c), c); if (at) await t.page.mouse.move(at.x, at.y); return !!at; };
    const press = async (keep) => {
      if (!await point()) return null;
      await t.wait(30);
      if (!keep) await t.snap();
      await t.page.mouse.down();
      const down = await t.answer(c, keep ? 60 : 70, (d) => d.any && !(d.scrolled && !d.text && !d.shown && !d.hidden));
      const undo = await t.ask((K, c) => { const el = K.el(c); return !el ? '' : K.last?.shown.some((n) => /undo|cofnij|rückgängig|annuler/i.test(K.name(n))) ? 'undo' : ''; }, c);
      await t.page.mouse.move(1, 1, { steps: 2 });
      await t.page.mouse.up();
      return { ...down, undo };
    };
    const real = (d) => d && (d.text || d.shown || d.hidden || d.val || d.moved || d.away);
    const first = await press();
    if (!real(first)) continue;
    const stays = async () => { await t.wait(150); return real(await t.diff(c)); };
    if (first.undo || first.state || c.popup || !await stays()) { await t.restore(c); continue; } // a menu, a toggle, or let go outside took it back
    await press(true); // pressing again undoes a toggle
    if (!first.away && !await stays()) { await t.restore(c); continue; }
    await t.reset();
    // Cards that the page draws in once they are in view do not come from the press: let it finish, and look without pressing first.
    if (await point()) { await t.quiet(1_500, 250); await t.snap(); await t.wait(200); if (real(await t.diff(c))) { await t.reset(); continue; } }
    const second = await press();
    if (real(second) && await stays()) {
      const repeat = /^[+\-−–]$|increase|decrease|more|less|plus|minus|next|prev|zoom|scroll|więcej|mniej/i.test(c.name);
      await t.add('pointer-cancel', '2.5.2', c, `${did(second)} the moment the pointer goes down, so sliding off does not cancel it; act on click instead`, repeat ? 'review' : 'fail');
      await t.reset();
      if (await t.focus(c)) { await t.snap(); if (!await t.keys(c, ['Enter', ' '], 400)) await t.add('keyboard-activation', '2.1.1', c, `a press of the mouse ${did(second)}, but Enter and Space do nothing; act on click instead`); }
    }
    await t.reset();
  }
}

// 1.4.13 and 2.1.1: what shows on hover must be reachable with the pointer, dismissible, and there for the keyboard too.
async function hoverContent(t) {
  const spots = await t.ask((K) => {
    K.look();
    const found = new Map();
    const add = (el, wait) => { if (!el || !K.seen(el) || K.noisy(el) || found.has(el)) return; const r = el.getBoundingClientRect(); if (r.width * r.height < innerWidth * innerHeight * .4) found.set(el, wait); };
    const rules = (list, root) => { for (const r of list) { if (r.cssRules && !r.selectorText) { if (!r.media || matchMedia(r.media.mediaText).matches) rules(r.cssRules, root); continue; }
      if (!r.selectorText?.includes(':hover') || !/display|visibility|opacity|height|transform|clip|left|top|pointer-events|scale/.test(r.style?.cssText ?? '')) continue;
      for (const part of r.selectorText.split(',')) { const m = part.match(/^(.*?):hover(.*)$/); if (!m || !/[\s>+~]|::/.test(m[2])) continue; try { [...root.querySelectorAll(m[1].trim() || '*')].slice(0, 4).forEach((el) => add(el, 60)); } catch { /* not a selector on its own */ } } } };
    for (const root of K.roots) for (const sheet of [...root.styleSheets, ...root.adoptedStyleSheets]) try { rules(sheet.cssRules, root); } catch { /* another origin's */ }
    for (const el of K.every('[aria-describedby], [data-tooltip], [data-tip], [data-tippy-content], [onmouseenter], [onmouseover], [onpointerenter], abbr, [class*=tooltip i], [class*=hint i], [aria-haspopup]')) add(el, 500);
    return [...found].slice(0, 25).map(([el, wait]) => ({ ...K.info(el), wait }));
  });
  for (const at of await listeners(t, ['mouseenter', 'mouseover', 'pointerenter', 'pointerover'])) if (!spots.some((s) => s.i === at.i) && spots.length < 30 && at.small) spots.push({ ...at, wait: 500 });
  for (const s of spots) {
    if (t.over) return;
    // Scrolled to first: a bar that sticks once the page moves is not shown by the pointer.
    const point = async () => { await t.page.mouse.move(1, 1); const moved = await t.ask((K, s) => { const was = scrollY; K.aim(s); return Math.abs(scrollY - was) > 4; }, s); await t.wait(moved ? 300 : 60); await t.snap(); return t.ask((K, s) => K.aim(s) ?? (() => { const el = K.el(s); if (!el) return null; const r = el.getBoundingClientRect(); const x = r.left + r.width / 2, y = r.top + Math.min(r.height / 2, 20); const hit = K.hitAt(x, y); return hit && K.inside(el, hit) ? { x, y } : null; })(), s); };
    const shows = () => t.ask((K, s) => {
      const el = K.el(s);
      const d = K.diff(); // no shortcut: hover styles leave no trace in the DOM
      K.look();
      const fresh = [...K.map.keys()].filter((n) => !K.base.map.has(n) && !K.noisy(n));
      const box = K.tops(fresh).find((n) => K.clean(n.innerText).length > 1 && !K.clean(el?.innerText ?? '').replace(K.clean(n.innerText), '').includes(K.clean(n.innerText)));
      if (!box || d.away) return null;
      const r = box.getBoundingClientRect();
      const under = []; // below it: not a banner that lies on top of both
      for (const fx of [.1, .5, .9]) for (const fy of [.15, .5, .85]) for (const [i, n, all] of K.stack(r.left + r.width * fx, r.top + r.height * fy).map((n, i, all) => [i, n, all])) if (!all.slice(i).some((o) => K.inside(box, o)) && !K.inside(box, n) && !K.inside(n, box) && !K.inside(el, n) && K.base.map.get(n)?.text) under.push(n);
      return { ...K.info(box), text: K.clean(box.innerText).slice(0, 60), x: r.left + r.width / 2, y: r.top + r.height / 2, covers: under.length > 0, left: r.left, top: r.top, right: r.right, bottom: r.bottom };
    }, s);
    const wait = async (ms) => { for (const until = Date.now() + ms; ;) { const box = await shows(); if (box || Date.now() > until) return box; await t.wait(50); } };
    const from = await point();
    if (!from) continue;
    await t.page.mouse.move(from.x, from.y, { steps: 2 });
    const box = await wait(s.wait);
    if (!box) continue;
    s.shot = await moment(t.page, s.selector);
    const still = () => t.ask((K, b) => { K.look(); const el = K.el(b); return !!el && K.seen(el); }, box);
    const words = JSON.stringify(box.text);
    // Straight and quick to the nearest edge of it, then inside: it must wait for the pointer.
    const spot = { x: Math.min(Math.max(from.x, box.left + 3), box.right - 3), y: Math.min(Math.max(from.y, box.top + 3), box.bottom - 3) };
    // Not where a banner fixed over the page lies on it: there the pointer would be on the banner. Undefined when that is everywhere.
    const to = await t.ask((K, [s, b, spot, r]) => {
      const el = K.el(s), box = K.el(b);
      const free = ({ x, y }) => { for (let n = K.hitAt(x, y); n && n !== document.body; n = K.up(n)) if (getComputedStyle(n).position === 'fixed') return K.inside(n, el) || K.inside(n, box); return true; };
      return [spot, ...[.1, .5, .9].flatMap((fx) => [.1, .5, .9].map((fy) => ({ x: r.left + (r.right - r.left) * fx, y: r.top + (r.bottom - r.top) * fy })))].find(free);
    }, [s, box, spot, { left: box.left, right: box.right, top: box.top, bottom: box.bottom }]);
    if (!to) continue;
    await t.page.mouse.move(to.x, to.y, { steps: 2 });
    await t.wait(400);
    const stays = await still();
    if (!stays) await t.add('hover-content', '1.4.13', s, `shows ${words} on hover, which goes away when the pointer moves onto it, so it cannot be read magnified; keep it open while the pointer is on it`);
    if (stays && box.covers) {
      await t.press('Escape');
      await t.wait(150);
      // A bar fixed to the window that is there without the pointer too came with the scrolling.
      const own = async () => { if (!await t.ask((K, [s, b]) => { for (let n = K.el(b); n && n !== document.body; n = K.up(n)) if (getComputedStyle(n).position === 'fixed') return !K.inside(n, K.el(s)); return false; }, [s, box])) return true; await t.page.mouse.move(1, box.top < 2 && box.left < 2 ? box.bottom + 5 : 1); await t.wait(700); return !await still(); };
      if (await still() && await own()) await t.add('hover-content', '1.4.13', s, `shows ${words} on hover over other content, and Escape does not close it; let Escape dismiss it`);
    }
    // The same content without a mouse: on focus of it, of something around or inside it, or on Enter.
    await point();
    const reachable = await t.ask((K, [s, b]) => {
      const el = K.el(s), box = K.el(b);
      const near = [el, ...[el, box].filter(Boolean).flatMap((n) => K.every('a[href], button, input, [tabindex]', n))];
      const up = K.up(el) && K.near(K.up(el), 'a[href], button, [tabindex]');
      return [...new Set([...near, up].filter((n) => n && n.tabIndex >= 0))].slice(0, 6).map(K.info);
    }, [s, box]);
    // A menu of links that all stand elsewhere on the page too, where Tab gets to them, keeps nothing from anybody. When only most do,
    // the page the item itself leads to may offer the rest, which a person has to look up.
    const twins = await t.ask((K, [s, b]) => {
      const el = K.el(s), box = K.el(b), inBox = box ? K.every('a[href], button, input, select, textarea, [tabindex]', box) : [];
      const place = (n) => n.href.replace(/\/(?=$|[?#])/, ''), leads = (n) => n.localName === 'a' && /^(https?|file):/.test(n.href) && !n.getAttribute('href').startsWith('#');
      const outside = K.tabbables().filter((n) => leads(n) && !K.inside(box, n)), others = new Set(outside.map(place));
      const there = inBox.filter((n) => leads(n) && others.has(place(n))).length;
      return { all: inBox.length > 0 && there === inBox.length, most: there >= inBox.length / 2 && there > 0 && outside.some((n) => K.inside(el, n) || n === el) };
    }, [s, box]);
    let ok = twins.all;
    const elsewhere = ok;
    for (const r of ok ? [] : reachable) {
      await t.snap();
      await t.focus(r);
      if (await still() || (s.wait > 60 && (await t.wait(450), await still()))) { ok = true; break; }
      if (!r.leaves && t.ok(r)) { await t.press('Enter'); await t.wait(120); if (await still()) { ok = true; break; } }
      await t.ask((K) => K.active().blur?.());
    }
    const spokenAnyway = await t.ask((K, [s, b]) => { const el = K.el(s), box = K.el(b); const text = K.clean(box?.textContent ?? b.text); return !!el && text !== '' && K.name(el).includes(text); }, [s, box]);
    if (!ok && reachable.length) await t.add('hover-only', '2.1.1', s, `shows ${words} on hover, but not on focus or Enter, so keyboard users never get it; ${twins.most ? 'not all of its links are elsewhere on the page: check that the page this item leads to has the rest, or show it on focus too' : 'show it on focus too'}`, spokenAnyway || s.leaves || twins.most ? 'review' : 'fail');
    else if (!ok) await t.add('hover-only', '2.1.1', s, `shows ${words} on hover only and cannot take focus; put it on a <button> and show it on focus too`, 'review');
    if (ok && !elsewhere) await t.restore(s);
  }
}

/** Elements with a listener of these types set right on them, not on the page as a whole (Chromium only). */
async function listeners(t, types) {
  const cdp = await t.page.context().newCDPSession(t.page).catch(() => null);
  if (!cdp) return [];
  try {
    const { result } = await cdp.send('Runtime.evaluate', { expression: 'document' });
    const { listeners: all } = await cdp.send('DOMDebugger.getEventListeners', { objectId: result.objectId, depth: -1, pierce: true });
    const nodes = [...new Set(all.filter((l) => types.includes(l.type)).map((l) => l.backendNodeId))].slice(0, 60);
    const found = [];
    for (const backendNodeId of nodes) {
      const { object } = await cdp.send('DOM.resolveNode', { backendNodeId }).catch(() => ({}));
      if (!object) continue;
      const { result } = await cdp.send('Runtime.callFunctionOn', { objectId: object.objectId, returnByValue: true, arguments: [{ value: KEY }], functionDeclaration: `function (key) {
        const K = window[Symbol.for(key)];
        if (!K || !(this instanceof Element) || this === document.body || this === document.documentElement || !K.seen(this)) return null;
        const r = this.getBoundingClientRect();
        return { ...K.info(this), small: r.width * r.height < innerWidth * innerHeight * .4, box: { x: r.left, y: r.top, w: r.width, h: r.height } };
      }` });
      if (result?.value) found.push(result.value);
    }
    return found;
  } catch { return []; } finally { await cdp.detach().catch(() => {}); }
}

// 2.5.7: things moved by dragging, with no button and no second click that does the same.
async function dragOnly(t) {
  await t.ask((K) => K.look());
  const own = await listeners(t, ['pointerdown', 'mousedown', 'touchstart', 'dragstart']);
  const handles = await t.ask((K, own) => {
    const els = new Set([...K.map.keys()].filter((el) => el.getAttribute('draggable') === 'true' || (el.getAttribute('role') === 'slider' && el.localName !== 'input')));
    for (const o of own) { const el = K.el(o); if (el && !el.matches('button, a[href], input, select, textarea, [role=button]')) els.add(el); }
    const MOVE = /up|down|left|right|move|before|after|next|prev|previous|earlier|later|first|last|zoom|[+\-−‹›<>←→↑↓«»]|increase|decrease|wyżej|niżej|przenieś|następn|poprzedn/i;
    return [...els].filter((el) => !K.noisy(el)).slice(0, 8).map((el) => {
      const box = K.up(el), around = K.up(box) ?? box;
      const peers = [...box.children].filter((p) => p.localName === el.localName && K.seen(p));
      const buttons = [...around.querySelectorAll('button, [role=button], a[href], select, input:not([type=hidden])')].filter((b) => K.seen(b) && !K.inside(b, el));
      return { ...K.info(el), peer: peers.length > 1 ? K.info(peers.find((p, i) => i > peers.indexOf(el) && i >= 1) ?? peers[0]) : null, buttons: buttons.length, moves: buttons.some((b) => MOVE.test(K.name(b)) || /^(select|input)$/.test(b.localName)) };
    });
  }, own);
  const seen = new Set();
  for (const h of handles) {
    if (t.over) return;
    if (h.moves || seen.has(h.group)) continue;
    seen.add(h.group);
    const place = (c) => t.ask((K, c) => { const el = K.el(c); if (!el) return null; el.scrollIntoView({ block: 'center', behavior: 'instant' }); const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2, h: r.height }; }, c);
    const from = await place(h);
    const to = h.peer ? await place(h.peer) : from && { x: from.x + 90, y: from.y };
    if (!from || !to) continue;
    const start = await place(h);
    const end = h.peer ? await t.ask((K, c) => { const r = K.el(c).getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height * .7 }; }, h.peer) : { x: start.x + 90, y: start.y };
    // Plain clicks first, on the thing and on where it should go: that is another way to do it.
    await t.snap();
    await t.page.mouse.click(start.x, start.y);
    await t.wait(80);
    if (h.peer) { await t.page.mouse.click(end.x, end.y); await t.wait(80); } else { await t.page.mouse.click(end.x, end.y); await t.wait(80); }
    const clicked = await t.diff(h);
    if (clicked.moved || clicked.shown || clicked.val || clicked.state || clicked.text || clicked.look) { await t.restore(h); continue; }
    await t.snap();
    await t.page.mouse.move(start.x, start.y);
    await t.page.mouse.down();
    await t.page.mouse.move((start.x + end.x) / 2, (start.y + end.y) / 2, { steps: 4 });
    await t.page.mouse.move(end.x, end.y, { steps: 4 });
    await t.page.mouse.up();
    const d = await t.answer(h, 250, (d) => d.moved || d.val || d.state || d.text);
    if (d.moved || d.val || d.state || d.text || d.ownLook) await t.add('drag-only', '2.5.7', h, `${d.moved ? 'is put in another place' : 'changes'} by dragging only; add buttons, or let a click pick it up and a second one put it down`, d.moved && !h.buttons ? 'fail' : 'review');
    await t.reset();
  }
}

// 4.1.3: the page answers in writing, and only the people who see it know.
async function silentMessage(t) {
  const message = (c) => t.ask((K, c) => {
    K.diff(c);
    const own = K.el(c), a = K.active();
    const spoke = K.every(K.LIVE).some((el) => { const text = K.clean(el.textContent); return text !== '' && text !== K.base.live.get(el); });
    if (spoke || K.dialog(c)) return null;
    if (a !== own && a !== document.body && a !== K.base.focus) return null; // focus went to the answer, or to the field at fault
    const els = [...K.tops(K.last.shown), ...K.last.text].filter((el) => (!own || (!K.inside(own, el) && !K.inside(el, own))) && !K.near(el, '[aria-hidden=true], details')); // what a person unfolds is no message
    const said = els.map((el) => [el, K.clean(el.innerText)]).filter(([el, text]) => text.length > 1 && text.length <= 200 && /\p{L}/u.test(text) && el.querySelectorAll('a[href], button, [tabindex]').length <= 2 && !el.querySelector('input, select, textarea') && !el.matches('button, a[href], option, input'));
    const clear = said.filter(([, text]) => K.NOW.test(text));
    const hit = clear[0] ?? said.find(([el]) => /fixed|sticky/.test(getComputedStyle(el).position));
    if (!hit) return null;
    let at = hit[0];
    while (at && !K.initial.has(at)) at = K.up(at);
    if (!at || at.matches('body, main, html, form, section, article')) at = own;
    return { ...K.info(hit[0]), at: at ? K.info(at) : c, text: hit[1].slice(0, 80), sure: clear.length > 0 };
  }, c);
  const tell = (c, m) => t.add('silent-message', '4.1.3', m.at, `${JSON.stringify(m.text)} appears after using ${c.element}, but nothing speaks it: it is in no live region and focus does not move to it; put it in an element with role="status" (role="alert" for an error) that is there from the start`, m.sure ? 'fail' : 'review');
  // Forms, sent to nowhere: once empty, once filled in.
  if (t.local) {
    const forms = await t.ask((K) => { K.look(); return [...document.forms].filter((f) => K.seen(f)).slice(0, 3).map((f) => [...f.querySelectorAll('button, input[type=submit], input[type=image]')].find((b) => b.type !== 'button' && b.type !== 'reset' && K.seen(b) && !b.disabled)).filter(Boolean).map(K.info); });
    for (const b of forms) for (const filled of [false, true]) {
      if (t.over) return;
      if (filled) await t.ask((K, b) => {
        const VALUE = { email: 'test@example.com', tel: '600100200', number: '1', date: '2030-01-01', url: 'https://example.com', password: 'Test-1234567', month: '2030-01', time: '12:00' };
        for (const f of K.el(b).form.elements) {
          if (f.type === 'checkbox' || (f.type === 'radio' && f.required)) { if (!f.checked) f.click(); continue; }
          if (f.localName === 'select') { if (f.selectedIndex <= 0 && f.options.length > 1) f.selectedIndex = 1; } else if (/^(input|textarea)$/.test(f.localName) && !f.value && !f.readOnly && !/^(hidden|submit|button|image|reset|file|range|color|radio)$/.test(f.type)) {
            Object.getOwnPropertyDescriptor(Object.getPrototypeOf(f), 'value').set.call(f, VALUE[f.type] ?? (/mail/i.test(f.name + f.id) ? VALUE.email : /phone|tel/i.test(f.name + f.id) ? VALUE.tel : /zip|post/i.test(f.name + f.id) ? '00-001' : 'Test'));
          } else continue;
          f.dispatchEvent(new Event('input', { bubbles: true })); f.dispatchEvent(new Event('change', { bubbles: true }));
        }
      }, b);
      if (!await t.focus(b)) continue;
      await t.wait(60);
      await t.snap();
      await t.press('Enter');
      const d = await t.answer(b, 900, (d) => d.shown || d.text);
      if (!d.any) continue;
      await t.wait(120);
      const m = await message(b);
      if (m) await tell(b, m);
      await t.reset();
    }
  }
  for (const c of await t.controls((c) => (c.role === 'button' || c.custom) && (!c.submits || (c.basket && !t.local)) && c.tag !== 'summary' && !TYPING.test(c.role))) {
    if (t.over) return;
    if (!await t.focus(c)) continue;
    await t.wait(30);
    await t.snap();
    await t.press('Enter');
    let d = await t.answer(c, t.local ? 450 : 250, (d) => d.shown || d.text || d.away);
    if (!d.any && c.custom && await t.click(c)) d = await t.answer(c, 300, (d) => d.shown || d.text || d.away);
    if (!(d.shown || d.text) || d.away) { if (d.any) await t.restore(c); continue; }
    await t.wait(120);
    const m = await message(c);
    if (m) m.at.shot = await moment(t.page, m.at.selector);
    if (m && !await t.ask((K, c) => K.last.state.includes(K.el(c)), c)) {
      // Text the same button hides again is content it opens, not a message.
      if (await t.focus(c)) { await t.press('Enter'); await t.wait(150); }
      if (await t.ask((K, m) => { K.look(); const el = K.el(m); return !el || K.seen(el) || !el.isConnected; }, m)) await tell(c, m);
      await t.reset();
    } else await t.restore(c);
  }
}

// At most 46 s each, on a page that keeps every check busy: the caller stops a rule at 60 s and drops what it found, and a page is loaded again between checks.
export const rules = [
  rule('controls', '2.1.1, 4.1.2, 2.4.3', [16_000, deadKeys], [14_000, silentState], [16_000, openers]), // keyboard-activation, state-not-exposed, dialog-focus, dialog-background, dialog-return, popup-order, popup-keyboard, focus-lost
  rule('moving-around', '2.1.2, 3.2.1, 2.4.3, 2.4.7, 2.5.2, 1.4.13, 2.5.7', [14_000, tabWalk], [16_000, hoverContent], [6_000, dragOnly], [8_000, pointerCancel]), // keyboard-trap, focus-moves, focus-unseen, focus-order-visual, hover-content, hover-only, drag-only, pointer-cancel
  rule('messages', '4.1.3', [30_000, silentMessage]), // silent-message
];

/**
 * Puts the page in each state its own controls lead to (every menu, tab, disclosure, dialog) and yields what was opened,
 * so the caller can audit what is hidden on load. The page is put back between states and at the end.
 */
export async function* states(page, { signal, max = 12, budget = 60_000 } = {}) {
  const t = await new Hands(page, signal, budget).start();
  try {
    const seen = new Set();
    let count = 0;
    const all = await t.controls((c) => /^(button|tab|link|switch|menuitem|combobox|)$/.test(c.role) && (c.tag !== 'input' || c.popup) && !['select', 'textarea', 'iframe', 'video', 'audio'].includes(c.tag), true);
    const likely = (c) => (c.popup || c.tag === 'summary' || c.role === 'tab' ? 1 : 0);
    for (const c of all.sort((a, b) => likely(b) - likely(a))) {
      if (count >= max || t.over) return;
      await t.snap();
      if (!await t.click(c)) continue;
      const d = await t.answer(c, 350, (d) => d.shown || d.away);
      await t.page.mouse.move(1, 1);
      if (!d.shown || d.away) { if (d.any) await t.restore(c); continue; }
      await t.wait(150);
      const what = await t.ask((K, c) => { K.diff(c); const own = K.el(c); const tops = K.tops(K.last.shown).filter((el) => !own || !K.inside(own, el)); return tops.map((el) => K.info(el).selector).join(); }, c);
      if (!what) { await t.restore(c); continue; }
      if (!seen.has(what)) {
        seen.add(what);
        count += 1;
        yield `after ${c.element}`;
      }
      if (t.local) await t.reset(); else await t.restore(c);
    }
  } finally { await t.stop(); }
}
