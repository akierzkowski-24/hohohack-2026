// Zero-AI rules about what the eye cannot make out: pale words, icons and switches (also behind the cookie banner and in
// opened panels, frames and shadow roots), text cut at 320 px or with wider spacing, and movement nobody can stop.
//
// visual.mjs asks some of the same questions of the page as it loads; these rules get past the banner first, open what
// opens, and look at one or two of each repeated component so that a long page still fits the time.
//
// 'fail' needs two proofs that agree: the CSS value and the pixels, or a loss that comes and goes with the one change made.
// shortcut: Chromium only (screenshots come over CDP); use page.screenshot when another browser is audited.
import { inflateSync } from 'node:zlib';
import { inPage } from './content.mjs';
import { moment, moments, wanted } from './moments.mjs';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

/** Runs a rule with a clock, and with the page held: nothing is sent, nothing leaves, no window stays open. */
const rule = (id, wcag, ms, work) => ({
  id, wcag, mutates: true,
  run: async (page, { signal } = {}) => {
    const end = Date.now() + ms, out = [];
    const over = () => { const late = signal?.aborted === true || page.isClosed() || Date.now() > end; if (late) out.incomplete = true; return late; };
    const onRoute = (route) => {
      const request = route.request();
      if (request.method() !== 'GET') return route.abort().catch(() => {});
      let leaves = false;
      try { leaves = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch { /* a request with no frame */ }
      return (leaves ? route.fulfill({ status: 204 }) : route.fallback()).catch(() => {});
    };
    const onDialog = (dialog) => dialog.dismiss().catch(() => {}), onPopup = (popup) => popup.close().catch(() => {});
    await page.route('**/*', onRoute);
    page.on('dialog', onDialog); page.on('popup', onPopup);
    const cdp = await page.context().newCDPSession(page);
    try { if (!over()) await work({ page, cdp, over, out, end, add: (wcag, about, detail, certainty) => out.push({ rule: id, wcag, ...about, detail, certainty }) }); } finally {
      page.off('dialog', onDialog); page.off('popup', onPopup);
      await cdp.detach().catch(() => {});
      await page.unroute('**/*', onRoute).catch(() => {});
    }
    return out;
  },
});

// ---------------------------------------------------------------- pixels

/** Decodes the PNGs Chromium writes: 8 bits a channel, RGB or RGBA, not interlaced. */
function decodePng(file) {
  const width = file.readUInt32BE(16), height = file.readUInt32BE(20), size = file[25] === 6 ? 4 : 3, parts = [];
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

const SCALE = 2;
/** The window as it looks now. at(x, y) is where the pixel of a CSS point starts, or -1 outside. */
async function shoot({ page, cdp }) {
  const view = await page.evaluate(() => ({ x: scrollX, y: scrollY, width: innerWidth, height: innerHeight }));
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...view, scale: SCALE }, optimizeForSpeed: true });
  const png = decodePng(Buffer.from(data, 'base64')), k = png.width / view.width;
  return { ...png, at: (x, y) => { const col = Math.round(x * k), row = Math.round(y * k); return col < 0 || row < 0 || col >= png.width || row >= png.height ? -1 : (row * png.width + col) * png.size; } };
}
const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const light = (c) => 0.2126 * LINEAR[c[0]] + 0.7152 * LINEAR[c[1]] + 0.0722 * LINEAR[c[2]];
const contrast = (a, b) => { const [x, y] = [light(a), light(b)]; return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const colourAt = (shot, i) => [shot.data[i], shot.data[i + 1], shot.data[i + 2]];
const apart = (a, b) => Math.max(Math.abs(a[0] - b[0]), Math.abs(a[1] - b[1]), Math.abs(a[2] - b[2]));
const quantile = (list, share) => list.toSorted((a, b) => a - b)[Math.min(list.length - 1, Math.floor(list.length * share))];
const rgb = (c) => `rgb(${c.slice(0, 3).map(Math.round).join(', ')})`;
const times = (n) => `${(Math.floor(n * 100) / 100).toFixed(2)}:1`;

/** The colour most of these have, and the share of them near it. */
function mainColour(colours) {
  const bins = new Map();
  for (const c of colours) { const key = (c[0] >> 3 << 10) | (c[1] >> 3 << 5) | c[2] >> 3, bin = bins.get(key); if (bin) bin.n += 1; else bins.set(key, { n: 1, c }); }
  const top = [...bins.values()].sort((a, b) => b.n - a.n)[0]?.c;
  return top && { colour: top, share: colours.filter((c) => apart(c, top) <= 12).length / colours.length };
}
const pixels = (shot, x0, y0, x1, y1) => { const out = []; for (let y = y0; y < y1; y += 1 / SCALE) for (let x = x0; x < x1; x += 1 / SCALE) { const i = shot.at(x, y); if (i >= 0) out.push(colourAt(shot, i)); } return out; };
const ring = (shot, [x, y, w, h], gap) => [...pixels(shot, x - gap - 1, y - gap - 1, x + w + gap + 1, y - gap), ...pixels(shot, x - gap - 1, y + h + gap, x + w + gap + 1, y + h + gap + 1), ...pixels(shot, x - gap - 1, y - gap, x - gap, y + h + gap), ...pixels(shot, x + w + gap, y - gap, x + w + gap + 1, y + h + gap)];

/** The strongest contrast anything drawn in a box has with what is around it or with its own fill. Undefined over a picture, or when nothing is drawn. */
function strongest(shot, box, gap) {
  const around = mainColour(ring(shot, box, gap)), inside = pixels(shot, box[0], box[1], box[0] + box[2], box[1] + box[3]);
  if (!around || around.share < 0.8 || !inside.length) return undefined;
  const fill = mainColour(inside).colour, drawn = inside.filter((c) => apart(c, around.colour) > 6);
  if (drawn.length < inside.length * 0.02) return undefined;
  // Past the few pixels that could be a neighbour's.
  const best = (base) => { const list = drawn.map((c) => [contrast(c, base), c]).sort((a, b) => b[0] - a[0]); return [...list[Math.floor(list.length * 0.03)], base]; };
  const [value, colour, next] = [best(around.colour), best(fill)].sort((a, b) => b[0] - a[0])[0];
  return { value, colour, next, around: around.colour };
}

/** An empty field's frame: the best of its four sides, against the page or the field's own fill. */
function frameContrast(shot, [x, y, w, h]) {
  const around = mainColour(ring(shot, [x, y, w, h], 5)), fill = mainColour(pixels(shot, x + 5, y + 5, x + w - 5, y + h - 5));
  if (!around || !fill || around.share < 0.8 || fill.share < 0.9) return undefined;
  let best = { value: contrast(around.colour, fill.colour), colour: fill.colour, next: around.colour };
  for (let gap = -3; gap <= 3; gap += 1 / SCALE) {
    const px = 1 / SCALE, sides = [[x + w * 0.3, y - gap, x + w * 0.7, y - gap + px], [x + w * 0.3, y + h + gap - px, x + w * 0.7, y + h + gap], [x - gap, y + h * 0.3, x - gap + px, y + h * 0.7], [x + w + gap - px, y + h * 0.3, x + w + gap, y + h * 0.7]];
    for (const side of sides) for (const next of [around.colour, fill.colour]) { const line = mainColour(pixels(shot, ...side)), value = line?.share > 0.6 ? contrast(line.colour, next) : 0; if (value > best.value) best = { value, colour: line.colour, next }; }
  }
  return best;
}

// ---------------------------------------------------------------- in the page

/** What the page functions below share, on top of the kit of content.mjs. Elements keep their number between calls. */
function tools(k) {
  const S = window[Symbol.for('looks.rules')] ??= { ids: new Map(), list: [], sheets: {}, before: new Set() };
  const all = (root = document) => { const out = []; for (const el of root.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) out.push(...all(el.shadowRoot)); } return out; };
  const up = (el) => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  const chain = (el) => { const out = []; for (let n = el; n; n = up(n)) out.push(n); return out; };
  const near = (el, selector, levels = 99) => chain(el).slice(0, levels).find((n) => n.matches(selector)) ?? null;
  const id = (el) => { if (!S.ids.has(el)) { S.ids.set(el, S.list.length); S.list.push(el); } return S.ids.get(el); };
  const seen = (el) => { if (!el.checkVisibility({ opacityProperty: true, visibilityProperty: true }) || /^inset\((50|100)%/.test(getComputedStyle(el).clipPath)) return false; const r = el.getBoundingClientRect(); return r.width > 1 && r.height > 1; };
  /** Text only a screen reader gets: clipped to nothing. */
  const clipped = (el) => chain(el).slice(0, 6).some((n) => { const s = getComputedStyle(n); return /^rect\((0|1)px,? (0|1)px,? (0|1)px,? (0|1)px\)$/.test(s.clip) || /^inset\((50|100)%/.test(s.clipPath) || (/hidden|clip/.test(s.overflowX) && s.position === 'absolute' && n.getBoundingClientRect().width <= 2); });
  const pen = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const inks = new Map();
  const rgba = (value) => { if (!inks.has(value)) { pen.clearRect(0, 0, 1, 1); pen.fillStyle = '#0000'; pen.fillStyle = value; pen.fillRect(0, 0, 1, 1); const d = pen.getImageData(0, 0, 1, 1).data; inks.set(value, [d[0], d[1], d[2], d[3] / 255]); } return inks.get(value); };
  const textNodes = (el) => [...el.childNodes].filter((n) => n.nodeType === 3 && /[\p{L}\p{N}]/u.test(n.data));
  const leaves = () => all(document.body).filter((el) => el instanceof HTMLElement && !/^(script|style|noscript|template|title|option|textarea|select)$/.test(el.localName) && textNodes(el).length > 0 && seen(el) && !clipped(el));
  const lines = (el) => textNodes(el).flatMap((n) => { const r = document.createRange(); r.selectNodeContents(n); return [...r.getClientRects()]; }).filter((r) => r.width > 1 && r.height > 1);
  const cls = (el) => (el?.getAttribute('class') ?? '').replace(/\S*\d\S*/g, '').split(/\s+/).filter((c) => !/^(is-|has-|active|hover|focus|selected|open)/.test(c)).sort().join('.');
  const sig = (el) => `${el.localName}.${cls(el)}<${up(el)?.localName}.${cls(up(el))}`;
  const off = (el) => chain(el).some((n) => n.matches(':disabled, [aria-disabled=true], [inert]')) || el.closest('label')?.control?.disabled === true || /disabled|inactive|unavailable/i.test(`${el.getAttribute('class')} ${el.parentElement?.getAttribute('class')}`);
  const brand = (el) => chain(el).slice(0, 5).some((n) => /logo(?!ut|n|ff)|wordmark|brand|flag|avatar/i.test(`${n.id} ${n.getAttribute('class') ?? ''} ${n.getAttribute('aria-label') ?? ''} ${n.getAttribute('src')?.split('/').pop().slice(0, 60) ?? ''}`));
  const paints = (el) => { const s = getComputedStyle(el); return s.backgroundImage !== 'none' || rgba(s.backgroundColor)[3] > 0.05 || el.matches('img, video, canvas, iframe, picture, svg'); };
  /** A stylesheet everywhere without touching the DOM; no css takes it away. */
  const style = (name, css) => {
    const old = S.sheets[name], sheet = css ? new CSSStyleSheet() : null;
    sheet?.replaceSync(css);
    for (const root of [document, ...all().map((el) => el.shadowRoot).filter(Boolean)]) root.adoptedStyleSheets = [...root.adoptedStyleSheets.filter((s) => s !== old), ...(sheet ? [sheet] : [])];
    S.sheets[name] = sheet;
  };
  const settled = () => new Promise((resolve) => { const t = setTimeout(resolve, 300); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); resolve(); })); });
  const words = (el) => k.clean(el.innerText ?? el.textContent);
  const label = (el) => k.clean(el.getAttribute('aria-label') || words(el) || el.labels?.[0]?.innerText || el.value || el.getAttribute('title') || el.querySelector?.('[alt]')?.alt || el.getAttribute('placeholder'));
  const about = (el) => ({ selector: k.locate(el), element: k.describe(el) });
  const CONTROL = 'button, a[href], summary, [role=button], [role=link], [role=tab], [role=switch], [role=menuitem], input:not([type=hidden]), select, textarea';
  return { ...k, S, all, up, chain, near, id, el: (n) => S.list[n], seen, clipped, rgba, textNodes, leaves, lines, sig, off, brand, paints, style, settled, words, label, about, CONTROL };
}
const ask = (frame, fn, arg = null) => inPage(frame, `(k, arg) => (${fn})((${tools})(k), arg)`, arg);

/** The page and every frame a person can see in it, with where each starts in the window. */
async function views(page) {
  const out = [{ frame: page, x: 0, y: 0 }], window = page.viewportSize() ?? { width: 1280, height: 800 };
  for (const frame of page.frames()) {
    if (frame === page.mainFrame() || /doubleclick|googlesyndication|adservice|adsystem|safeframe|recaptcha|hcaptcha/.test(frame.url())) continue;
    try {
      const host = await frame.frameElement(), box = await host.boundingBox();
      if (!box || box.width < 40 || box.height < 24 || box.x > window.width || box.y > window.height || box.x + box.width < 0 || box.y + box.height < 0 || !await host.isVisible()) continue;
      await host.evaluate((el) => { window[Symbol.for('looks.frame')] = el; });
      const at = await ask(frame.parentFrame(), (k) => k.locate(window[Symbol.for('looks.frame')]));
      out.push({ frame, x: box.x, y: box.y, width: box.width, name: { frame: at, frameUrl: frame.url().split(/[?#]/)[0].slice(0, 100) } });
    } catch { /* gone since */ }
  }
  return out;
}
const everywhere = async (list, fn, arg) => { for (const v of list) await ask(v.frame, fn, arg).catch(() => {}); };
const setStyle = (list, name, css = '') => everywhere(list, (k, a) => { k.style(a.name, a.css); return k.settled(); }, { name, css });

// ---------------------------------------------------------------- the cookie banner

const COOKIE = 'cookie|consent|privacy|gdpr|zgod[aęyn]|prywatno|ciastecz|datenschutz|einwillig|confidentialit|privacidad|samtykke|toestemming';
const PRESS = {
  settings: 'settings|preferences|manage|custom[iy]|options|purposes|choose|ustawieni|dostosuj|zaawansowan|preferencj|cele\\b|zarządzaj|einstellungen|anpassen|param[eè]tr|personnalis|configur|gestionar|preferenze|gestisci|instellingen',
  refuse: 'reject|decline|refuse|deny|disagree|(only|strictly) (necessary|essential|required)|(necessary|essential|required)( cookies)? only|use (necessary|essential)|without accept|odrzu[cć]|tylko niezbędn|nie zgadzam|ablehnen|nur (notwendig|erforderlich)|refuser|continuer sans|rechazar|solo necesari|rifiuta|weiger|alleen nood',
  save: '(save|confirm|submit|apply).{0,24}(choice|preference|setting|selection)?|zapisz|potwierd|speichern|auswahl|enregistrer|guardar|salva|opslaan',
  close: '^(close|dismiss|zamknij|schließen|fermer|cerrar|chiudi|sluiten|[×✕✖x])\\b|^[×✕✖]$',
};
/** Where the banner's button of one kind is, or null. */
function bannerButton(k, { cookie, names, framed }) {
  const about = new RegExp(cookie, 'i'), fits = new RegExp(names, 'i'), agrees = /accept|agree|allow all|akcept|zgadzam się|zezwól|zustimm|akzeptier|accepter|aceptar|accetta/i;
  for (const el of k.all().filter((n) => n.matches('button, a, [role=button], input[type=button], input[type=submit], summary') && k.seen(n))) {
    const name = k.label(el);
    if (!name || name.length > 60 || !fits.test(name) || (agrees.test(name) && !/without|sans|nie zgadzam/i.test(name)) || /policy|polityk|statement|erklärung/i.test(name)) continue;
    const box = framed ? document.body : k.chain(el).find((n) => n !== el && (n.matches('dialog, [role=dialog], [role=alertdialog], [aria-modal=true]') || /^(fixed|sticky)$/.test(getComputedStyle(n).position) || /cookie|consent|gdpr/i.test(`${n.id} ${n.getAttribute('class')}`)));
    if (!box || !about.test(`${box.textContent} ${box.id} ${box.getAttribute('class')} ${box.shadowRoot?.textContent ?? ''}`) || (!framed && box === document.body)) continue;
    el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  }
  return null;
}
async function press(page, kind) {
  for (const v of await views(page)) {
    const at = await ask(v.frame, bannerButton, { cookie: COOKIE, names: PRESS[kind], framed: v.frame !== page }).catch(() => null);
    if (!at) continue;
    await page.mouse.click(at.x + v.x, at.y + v.y);
    await page.mouse.move(1, 1);
    await sleep(700);
    return true;
  }
  return false;
}
/** Refuses the cookies. A banner with no way to refuse is taken off the page, since accepting is not ours to do. */
export async function pastBanner(page) {
  for (const kind of ['refuse', 'save', 'close']) if (await press(page, kind)) break;
  await ask(page, (k, cookie) => {
    const about = new RegExp(cookie, 'i'), AGREE = /^(i |yes, |alle |tout )?(accept|agree|allow|akcept|zgadzam|zezw|zustimm|akzeptier|accepter|aceptar|accetta|ok$|got it)/i; // a header may well link to the cookie policy
    const boxes = k.all(document.body).filter((el) => (el.matches('dialog[open], [role=dialog], [aria-modal=true]') || /fixed|absolute/.test(getComputedStyle(el).position)) && k.seen(el));
    const banner = boxes.filter((el) => (el.matches('dialog, [role=dialog], [aria-modal=true]') || getComputedStyle(el).position === 'fixed') && about.test(`${el.textContent} ${el.shadowRoot?.textContent ?? ''} ${el.id} ${el.getAttribute('class')} ${el.getAttribute('title') ?? ''}`) && k.words(el).length < 6000 && !el.matches('header, nav') && !el.querySelector('main, nav, header, [role=navigation], h1 ~ article') && k.all(el).concat(el.shadowRoot ? k.all(el.shadowRoot) : []).some((n) => n.matches('button, [role=button], a, input[type=button]') && AGREE.test(k.label(n))) && !k.all(el).some((n) => n.matches('input[type=search], button, [role=button]') && (n.type === 'search' || /^(menu|search|szukaj|suche|recherche[r]?|buscar)$/i.test(k.label(n)))));
    // On top at most of the window's edges: a decoration that size lies behind the words, or lets the mouse through.
    const onTop = (el) => [[0.02, 0.5], [0.98, 0.5], [0.5, 0.02], [0.5, 0.98], [0.02, 0.98]].filter(([x, y]) => el.contains(document.elementFromPoint(innerWidth * x, innerHeight * y))).length >= 3;
    const sheets = boxes.filter((el) => k.words(el) === '' && el.getBoundingClientRect().width >= innerWidth * 0.9 && el.getBoundingClientRect().height >= innerHeight * 0.9 && onTop(el));
    // Its dimming sheet may stay when what the banner sends is held back.
    if (!banner.length && !sheets.some((el) => k.paints(el))) return;
    for (const el of [...banner, ...sheets]) { if (el.matches('dialog:modal')) el.close(); el.style.setProperty('display', 'none', 'important'); }
    for (const el of [document.documentElement, document.body]) if (/hidden|clip/.test(getComputedStyle(el).overflowY)) el.style.setProperty('overflow', 'visible', 'important');
  }, COOKIE).catch(() => {});
}

// ---------------------------------------------------------------- 1.4.3, 1.4.11 and 1.4.1 on one screen

/** Texts and controls to measure, with their boxes in the window. `whole`: only what kinds there are and how far down. */
function toMeasure(k, { whole, fresh }) {
  const { S } = k, texts = [], controls = [], links = [], out = { texts, controls, links };
  const inView = (r) => r.width > 0 && r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  const want = (el) => k.seen(el) && (!fresh || !S.before.has(el));
  if (!whole) k.style('probe', '* { pointer-events: auto !important; }');
  const modal = k.all().filter((el) => el.matches('dialog:modal')).at(-1);
  // The dimming may be painted by ::before or ::after of a box that has no colour of its own.
  const dims = (s, width, height) => { const a = k.rgba(s.backgroundColor)[3] * Number(s.opacity); return /fixed|absolute/.test(s.position) && width >= innerWidth * 0.9 && height >= innerHeight * 0.9 && ((a > 0.05 && a < 1) || s.backdropFilter !== 'none'); };
  const sheets = k.all(document.body).filter((el) => {
    const r = el.getBoundingClientRect();
    return (dims(getComputedStyle(el), r.width, r.height) || ['::before', '::after'].some((part) => { const s = getComputedStyle(el, part); return s.content !== 'none' && s.display !== 'none' && dims(s, parseFloat(s.width), parseFloat(s.height)); })) && k.seen(el);
  });
  const stack = (x, y) => { let list = document.elementsFromPoint(x, y); for (let n = 0; n < 5 && list[0]?.shadowRoot; n += 1) { const inner = list[0].shadowRoot.elementsFromPoint(x, y).filter((el) => !list.includes(el)); if (!inner.length) break; list = [...inner, ...list]; } return list; };
  /** Under a dimming sheet it is out of use for now; `bare` also asks that nothing solid lies on top. */
  const inUse = (el, r, bare) => {
    if (modal && !k.chain(el).includes(modal)) return false;
    const list = stack(r.x + r.width / 2, r.y + r.height / 2), mine = new Set(k.chain(el));
    // Behind a see-through bar that stays while the page scrolls: measured when it has scrolled free.
    const bar = (node) => k.paints(node) && k.chain(node).some((n) => !mine.has(n) && /fixed|sticky/.test(getComputedStyle(n).position));
    for (const node of list) {
      if (mine.has(node) || el.contains(node) || el.shadowRoot?.contains(node)) return true;
      if (sheets.includes(node) || bar(node) || (bare && k.paints(node) && k.seen(node))) return false; // a closed menu may lie there unseen
    }
    return !bare;
  };
  const opacity = (el) => k.chain(el).reduce((all, n) => all * Number(getComputedStyle(n).opacity), 1);
  const at = (r) => [r.x, r.y, r.width, r.height];
  const place = (r) => r.y + scrollY;
  const HIDDEN = 'input[type=checkbox], input[type=radio], [role=checkbox], [role=radio], [role=switch]';

  for (const el of k.all(document.body)) {
    const field = el.matches('input, textarea, select');
    if (!field && !k.textNodes(el).length) continue;
    if (!(el instanceof HTMLElement) || /^(script|style|noscript|template|option)$/.test(el.localName) || !want(el) || k.off(el) || k.brand(el)) continue;
    const s = getComputedStyle(el), box = el.getBoundingClientRect();
    let ink = s, kind = 'text', boxes;
    if (field) {
      if (/^(hidden|checkbox|radio|range|color|file|image)$/.test(el.type)) continue;
      kind = el.localName === 'select' || el.value ? 'value' : 'placeholder';
      const said = el.localName === 'select' ? el.selectedOptions[0]?.text : el.value || el.placeholder;
      if (!/[\p{L}\p{N}]/u.test(said ?? '') || Math.abs(parseFloat(s.textIndent)) > 500) continue;
      if (kind === 'placeholder') ink = getComputedStyle(el, '::placeholder');
      const [l, t, r, b] = ['Left', 'Top', 'Right', 'Bottom'].map((e) => parseFloat(s[`padding${e}`]) + parseFloat(s[`border${e}Width`]));
      boxes = [new DOMRect(box.x + l, box.y + t, box.width - l - r, box.height - t - b)];
      if (boxes[0].width < 8 || boxes[0].height < 6) continue;
    } else if (k.clipped(el) || s.backgroundClip === 'text' || parseFloat(s.fontSize) < 2) continue;
    const fill = kind === 'placeholder' ? (ink.webkitTextFillColor !== s.webkitTextFillColor ? ink.webkitTextFillColor : ink.color) : ink.webkitTextFillColor;
    const colour = [...k.rgba(fill)];
    colour[3] *= opacity(el) * (kind === 'placeholder' ? Number(ink.opacity) : 1);
    if (colour[3] < 0.05) continue;
    const size = parseFloat(ink.fontSize), large = size >= 24 || (size >= 18.66 && Number(ink.fontWeight) >= 700);
    const item = { id: k.id(el), kind, colour, large, sig: `${kind} ${k.sig(el)} ${colour.map((c) => c.toFixed(1))}` };
    if (whole) { texts.push({ sig: item.sig, y: place(box) }); continue; }
    if (!field) {
      boxes = [];
      for (const node of k.textNodes(el)) for (const word of node.data.matchAll(/[\p{L}\p{N}][^\s]*/gu)) {
        if (boxes.length >= 24) break;
        const range = document.createRange();
        range.setStart(node, word.index); range.setEnd(node, word.index + word[0].length);
        const r = range.getClientRects()[0];
        if (r && inView(r)) boxes.push(r);
      }
    }
    if (!boxes.length || !inView(boxes[0]) || !inUse(el, boxes[0], false)) continue;
    // Blends and shadows paint something else than the colour says; pictures of an interface and hidden words may only decorate.
    const odd = s.textShadow !== 'none' || k.chain(el).some((n) => { const c = getComputedStyle(n); return c.mixBlendMode !== 'normal' || /brightness|invert|contrast/.test(c.filter); });
    texts.push({ ...item, boxes: boxes.map(at), odd, decor: k.near(el, '[role=img]') !== null || (k.near(el, '[aria-hidden=true]') !== null && k.near(el, `${k.CONTROL}, label`) === null) });
  }

  for (const el of k.all(document.body).filter((n) => n.matches(`${k.CONTROL}, ${HIDDEN}`) && !k.off(n))) {
    const s = getComputedStyle(el), tick = el.matches(HIDDEN);
    const push = (kind, drawn, r, extra = {}) => {
      if (r.width < 6 || r.height < 6) return;
      const item = { id: k.id(el), kind, box: at(r), sig: `${kind} ${k.sig(drawn)}`, ...extra };
      if (whole) controls.push({ sig: item.sig, y: place(r) });
      else if (r.top >= 2 && r.bottom <= innerHeight - 2 && r.left >= 2 && r.right <= innerWidth - 2 && inUse(drawn, r, true)) controls.push(item);
    };
    if (tick) {
      if (el.localName === 'input' && s.appearance !== 'none' && want(el) && el.getBoundingClientRect().width > 8 && Number(s.opacity) === 1) continue; // drawn by the browser: exempt
      // A picture or a sample of a colour shows the thing itself.
      const sample = (n) => n.matches('img, picture') || n.querySelector('img, picture') !== null || /^url/.test(getComputedStyle(n).backgroundImage) || /swatch|colou?r/i.test(`${n.getAttribute('class')} ${el.name}`);
      const fits = (n, r = n.getBoundingClientRect()) => want(n) && !k.words(n) && !sample(n) && r.width >= 10 && r.width <= 80 && r.height >= 10 && r.height <= 44;
      const shape = (n) => { const c = getComputedStyle(n); return k.paints(n) || parseFloat(c.borderTopWidth) > 0 || c.boxShadow !== 'none' || n.matches('svg'); };
      if (fits(el) && opacity(el) > 0.05) { push('tick', el, el.getBoundingClientRect()); continue; }
      // The real box is hidden, and a neighbour or its ::before is drawn in its place.
      const label = el.labels?.[0] ?? null, home = label?.contains(el) ? label : el.parentElement;
      const around = [...new Set([el.nextElementSibling, label, ...(home?.querySelectorAll('*') ?? [])])].filter((n) => n && n !== el && (!home || home === n || home.querySelectorAll('input').length <= 1 || n === el.nextElementSibling || n === label));
      const drawn = around.find((n) => fits(n) && shape(n));
      if (drawn) { push('tick', drawn, drawn.getBoundingClientRect()); continue; }
      for (const n of around.filter(want)) for (const p of ['::before', '::after']) {
        const c = getComputedStyle(n, p), w = parseFloat(c.width), h = parseFloat(c.height), r = n.getBoundingClientRect();
        if (c.content === 'none' || !(w >= 10 && w <= 64 && h >= 10 && h <= 40) || !(parseFloat(c.borderTopWidth) > 0 || k.rgba(c.backgroundColor)[3] > 0.05) || c.position !== 'absolute' || getComputedStyle(n).position === 'static') continue;
        const more = c.boxSizing === 'border-box' ? 0 : 2 * parseFloat(c.borderTopWidth);
        push('tick', n, new DOMRect(r.x + parseFloat(c.left) + parseFloat(c.marginLeft || 0), r.y + parseFloat(c.top) + parseFloat(c.marginTop || 0), w + more, h + more));
        break;
      }
      continue;
    }
    if (!want(el)) continue;
    if (el.matches('input:not([type=button], [type=submit], [type=reset], [type=image], [type=range], [type=file], [type=color]), textarea')) {
      // Words, a sign or an icon inside show where to type; an empty box has only its frame.
      const r = el.getBoundingClientRect(), frame = k.chain(el).slice(1, 4).filter((n) => n.getBoundingClientRect().height < r.height + 30 && n.querySelectorAll('input:not([type=hidden]), textarea').length === 1);
      if (el.value || el.placeholder || /^(date|time|month|week|datetime-local|number)$/.test(el.type) || frame.some((n) => n.querySelector('svg, img, i, button') || k.words(n)) || s.backgroundImage !== 'none' || r.width < 40) continue;
      push('field', el, (frame.at(-1) ?? el).getBoundingClientRect(), { inner: at(r) });
      continue;
    }
    if (el.matches('input, select') || k.brand(el) || k.all(el).concat(el).some((n) => k.textNodes(n).some((t) => /[\p{L}\p{N}]/u.test(t.data)) && k.seen(n) && !k.clipped(n) && parseFloat(getComputedStyle(n).fontSize) > 2 && k.lines(n).length)) continue;
    const icons = k.all(el).filter((n) => n.matches('svg, i, img, [class*=icon i]') && want(n) && !n.parentElement?.closest('svg') && n.getBoundingClientRect().width <= 64);
    if (icons.some((n) => k.brand(n) || (n.localName === 'img' && !/\.svg|image\/svg/.test(n.currentSrc)))) continue;
    if (!icons.length && el.querySelector('img, video, canvas, picture')) continue;
    const pseudo = ['::before', '::after'].some((p) => !/^(none|normal|"")$/.test(getComputedStyle(el, p).content));
    const own = el.getBoundingClientRect(), painted = pseudo || k.paints(el) || parseFloat(s.borderTopWidth) > 0 || [...el.children].some(k.paints);
    if (!icons.length && !painted) continue;
    const edges = icons.map((n) => n.getBoundingClientRect()), r = icons.length ? new DOMRect(Math.min(...edges.map((e) => e.left)), Math.min(...edges.map((e) => e.top)), Math.max(...edges.map((e) => e.right)) - Math.min(...edges.map((e) => e.left)), Math.max(...edges.map((e) => e.bottom)) - Math.min(...edges.map((e) => e.top))) : own;
    if (r.width > 64 || r.height > 64 || r.width > r.height * 2.5) continue;
    // The same link in words beside the picture does the job.
    const href = el.getAttribute('href');
    if (href && k.all(document.body).some((n) => n !== el && n.getAttribute('href') === href && k.words(n) && k.seen(n))) continue;
    const inks = icons.flatMap((n) => [n, ...n.querySelectorAll('*')]).filter((n) => k.seen(n)).flatMap((n) => { const c = getComputedStyle(n); return n instanceof SVGElement ? (n.localName === 'svg' ? [] : [c.fill, c.stroke]) : [c.color]; }).filter((v) => v !== 'none' && !v.startsWith('url')).map(k.rgba).filter((c) => c[3] > 0.9).slice(0, 12);
    push('icon', el, r, { inks: icons.some((n) => n.localName === 'img') ? [] : inks });
  }
  // A picture that may hold a word: small, wide, and drawn by CSS, so there is no text to measure. Its size is known once it has loaded.
  const picture = (s) => { const url = s.backgroundImage.slice(4, s.backgroundImage.indexOf(')')).replace(/^["']|["']$/g, ''), images = S.images ??= new Map(); if (!images.has(url)) { images.set(url, new Image()); images.get(url).src = url; } return images.get(url); };
  if (whole) { for (const el of k.all(document.body)) { const s = getComputedStyle(el); if (/^url/.test(s.backgroundImage) && s.backgroundSize === 'auto' && !k.words(el) && (S.images?.size ?? 0) < 20) picture(s); } return out; }
  k.style('probe', '');

  // A link in a sentence that nothing but its colour, or not even that, sets apart.
  for (const link of k.all(document.body).filter((n) => n.matches('a[href], [role=link]') && want(n) && k.words(n) && inView(n.getBoundingClientRect()))) {
    let block = k.up(link);
    while (block && /^(inline|contents)/.test(getComputedStyle(block).display)) block = k.up(block);
    const inner = k.textNodes(link).length ? link : [...link.querySelectorAll('*')].find((n) => k.textNodes(n).length), line = inner && k.lines(inner)[0];
    if (!block || !line || link.closest('nav, [role=navigation], [role=menu]') || !inUse(link, line, false)) continue;
    const others = [block, ...block.querySelectorAll('*')].filter((n) => !n.closest('a, button, [role=link], script, style') && k.textNodes(n).length && k.seen(n));
    const beside = others.find((n) => k.lines(n).some((r) => Math.min(r.bottom, line.bottom) - Math.max(r.top, line.top) > line.height * 0.5));
    const around = others.flatMap(k.textNodes).map((n) => n.data).join('').replace(/[^\p{L}]/gu, '').length;
    if (!beside || around < 4) continue;
    const a = getComputedStyle(inner), b = getComputedStyle(beside), shell = [...k.chain(inner).slice(0, k.chain(inner).indexOf(block)), ...link.querySelectorAll('*')];
    const marked = shell.some((n) => { const c = getComputedStyle(n); return c.textDecorationLine !== 'none' || c.boxShadow !== 'none' || k.paints(n) || n.matches('i') || ['Top', 'Bottom'].some((e) => parseFloat(c[`border${e}Width`]) > 0 && k.rgba(c[`border${e}Color`])[3] > 0) || ['::before', '::after'].some((p) => !/^(none|normal|"")$/.test(getComputedStyle(n, p).content) || parseFloat(getComputedStyle(n, p).height) > 0); });
    if (marked || ['fontWeight', 'fontStyle', 'fontFamily', 'fontSize', 'textTransform'].some((p) => a[p] !== b[p]) || a.color === b.color) continue;
    links.push({ id: k.id(link), a: k.rgba(a.color), b: k.rgba(b.color), sig: `link ${k.sig(block)}`, short: around < 20 });
  }
  for (const el of k.all(document.body).filter((n) => /^url/.test(getComputedStyle(n).backgroundImage) && want(n) && !k.words(n) && !k.brand(n) && !n.matches(k.CONTROL)).slice(0, 20)) {
    const r = el.getBoundingClientRect(), s = getComputedStyle(el), img = picture(s);
    const [w, h] = [img.naturalWidth, img.naturalHeight];
    if (!w || w < 24 || w > 260 || h < 6 || h > 40 || w < h * 2 || s.backgroundSize !== 'auto' || !inView(r)) continue;
    const [px, py] = s.backgroundPosition.split(' ').map((v, n) => (v.endsWith('%') ? (parseFloat(v) / 100) * (n ? r.height - h : r.width - w) : parseFloat(v)));
    const box = new DOMRect(r.x + px, r.y + py, w, h);
    if (inView(box) && inUse(el, box, true)) out.controls.push({ id: k.id(el), kind: 'word', box: at(box), sig: `word ${s.backgroundImage.slice(-60)}` });
  }
  return out;
}

/** Whether the pixels of a small picture stand in a row like letters: several narrow shapes of one height, with gaps. */
function looksWritten(shot, [x, y, w, h], base) {
  const runs = [];
  let open = null;
  for (let col = x; col < x + w; col += 1 / SCALE) {
    const rows = []; for (let row = y; row < y + h; row += 1 / SCALE) { const i = shot.at(col, row); if (i >= 0 && apart(colourAt(shot, i), base) > 20) rows.push(row); }
    if (rows.length) { open ??= { from: col, top: Infinity, bottom: 0 }; open.to = col; open.top = Math.min(open.top, ...rows); open.bottom = Math.max(open.bottom, ...rows); } else if (open) { runs.push(open); open = null; }
  }
  if (open) runs.push(open);
  const tall = Math.max(...runs.map((r) => r.bottom - r.top));
  return runs.length >= 4 && tall >= 5 && runs.filter((r) => r.bottom - r.top > tall * 0.6 && r.to - r.from < tall * 1.6).length >= 4;
}

/** The contrast of one text: its CSS colour on the pixels behind its glyphs, and what the pixels themselves show. */
function readText(real, bare, t) {
  let worst;
  for (const [x, y, w, h] of t.boxes) {
    const found = [];
    for (let row = y; row < y + h; row += 1 / SCALE) for (let col = x; col < x + w; col += 1 / SCALE) { const i = real.at(col, row); if (i < 0) continue; const a = colourAt(real, i), b = colourAt(bare, i), d = apart(a, b); if (d > 4) found.push([d, a, b]); }
    if (found.length < 16) continue;
    const full = quantile(found.map((f) => f[0]), 0.97), solid = found.filter((f) => f[0] >= full * 0.85);
    const seen = quantile(solid.map(([, a, b]) => contrast(a, b)), 0.75), behind = solid[solid.length >> 1][2];
    const blend = (b) => [0, 1, 2].map((n) => Math.round(t.colour[n] * t.colour[3] + b[n] * (1 - t.colour[3])));
    const css = quantile(solid.map(([, , b]) => contrast(blend(b), b)), 0.75);
    if (!worst || css < worst.css) worst = { css, seen, ink: blend(behind), behind };
  }
  return worst;
}

const FREEZE = '*, *::before, *::after { transition: none !important; animation-play-state: paused !important; caret-color: transparent !important; scroll-behavior: auto !important; }';
const INK = '*, *::placeholder { -webkit-text-fill-color: transparent !important; text-shadow: none !important; }';

/** Measures what is on screen now, and measures what falls short once more, so nothing caught halfway counts. */
async function sight(t, bag, { fresh = false, when = '' } = {}) {
  const { page } = t, list = await views(page);
  await setStyle(list, 'freeze', FREEZE);
  try {
    let doubts = null;
    for (const round of [1, 2]) {
      const real = [], items = [];
      for (const v of list) {
        // Under the page's own dimming sheet a frame is out of use, which the frame cannot see.
        if (v.name && !await ask(page, (k, p) => { const host = k.all().find((el) => el.localName === 'iframe' && k.locate(el) === p.at), top = document.elementFromPoint(p.x, p.y); return !host || !top || k.chain(host).includes(top) || top.shadowRoot?.contains(host); }, { at: v.name.frame, x: Math.min(v.x + v.width / 2, (page.viewportSize()?.width ?? 1280) - 2), y: v.y + 12 }).catch(() => false)) continue;
        const found = await ask(v.frame, toMeasure, { fresh: fresh && v.frame === page }).catch(() => null);
        if (!found) continue;
        const move = (b) => [b[0] + v.x, b[1] + v.y, b[2], b[3]];
        for (const x of found.texts) items.push({ ...x, v, boxes: x.boxes.map(move) });
        for (const x of found.controls) items.push({ ...x, v, box: move(x.box) });
        for (const x of found.links) items.push({ ...x, v, kind: 'link' });
      }
      const mine = doubts ? items.filter((x) => doubts.has(`${x.v.name?.frame} ${x.id} ${x.kind}`)) : items;
      if (!mine.length) return;
      real[0] = await shoot(t);
      await setStyle(list, 'ink', INK);
      try { real[1] = await shoot(t); } finally { await setStyle(list, 'ink'); }
      const low = mine.map((x) => judge(x, real[0], real[1])).filter(Boolean);
      if (round === 1) { doubts = new Set(low.map(({ x }) => `${x.v.name?.frame} ${x.id} ${x.kind}`)); if (!low.length) return; await sleep(300); continue; }
      for (const r of low) {
        const key = `${r.x.v.name?.frame} ${r.x.sig}`, known = bag.get(key);
        if (known) { known.ids.add(r.x.id); continue; }
        const names = await ask(r.x.v.frame, (k, id) => (k.el(id)?.isConnected ? k.about(k.el(id)) : null), r.x.id).catch(() => null);
        const shot = names && !r.x.v.name ? await moment(page, names.selector, { near: true }) : undefined;
        if (names) bag.set(key, { ids: new Set([r.x.id]), wcag: r.wcag, about: { ...names, ...r.x.v.name, shot }, detail: r.detail, when, certainty: r.certainty });
      }
    }
  } finally { await setStyle(list, 'freeze'); }
}

/** One measured thing as a failure, or nothing. */
function judge(x, real, bare) {
  const tell = (wcag, detail, certainty = 'fail') => ({ x, wcag, detail, certainty });
  if (x.kind === 'link') {
    const value = contrast(x.a, x.b);
    return value < 3 && tell('1.4.1', `is a link inside a sentence that differs from the words around it by colour alone, and only by ${times(value)} (${rgb(x.a)} next to ${rgb(x.b)}, 3:1 needed), so many people cannot tell it is a link; underline it`, x.short ? 'review' : 'fail'); // beside a word or two it may stand out by its place
  }
  if (x.boxes) {
    const r = readText(real, bare, x), need = x.large ? 3 : 4.5;
    if (!r || (x.odd ? r.seen : r.css) >= need * 0.985 || r.seen >= need) return undefined;
    const what = { text: 'is text', placeholder: 'has a placeholder', value: 'has a value' }[x.kind];
    return tell('1.4.3', `${what} with contrast ${times(x.odd ? r.seen : r.css)} (${rgb(r.ink)} on ${rgb(r.behind)}), under ${need}:1, so people with low vision cannot read it; make the text darker or lighter`, x.odd || x.decor ? 'review' : 'fail');
  }
  if (x.kind === 'field') {
    const tries = [frameContrast(real, x.box), frameContrast(real, x.inner)];
    if (tries.includes(undefined)) return undefined;
    const r = tries.sort((a, b) => b.value - a.value)[0];
    return r.value < 2.95 && r.value > 1.08 && tell('1.4.11', `is an empty field whose frame is the only sign of it, drawn with ${times(r.value)} (${rgb(r.colour)} next to ${rgb(r.next)}), under 3:1, so people with low vision do not see where to type; darken the border`);
  }
  const r = strongest(real, x.box, x.kind === 'tick' ? 3 : 1);
  if (!r || r.value >= (x.kind === 'word' ? 4.4 : 2.95)) return undefined;
  if (x.kind === 'word') return looksWritten(real, x.box, r.around) && tell('1.4.3', `is a small picture that looks like a written word, at most ${times(r.value)} (${rgb(r.colour)} on ${rgb(r.next)}), under 4.5:1; if it is text, write it as real text in a darker colour`, 'review');
  if (x.kind === 'icon') {
    if (x.inks.some((c) => contrast(c, r.around) >= 3)) return undefined; // a thin line that the screen softens
    return tell('1.4.11', `shows only an icon or shape, drawn with ${times(r.value)} (${rgb(r.colour)} next to ${rgb(r.next)}), under 3:1, so people with low vision do not see the control; make it darker or lighter`);
  }
  return tell('1.4.11', `is a tick box or switch drawn with ${times(r.value)} (${rgb(r.colour)} next to ${rgb(r.next)}), under 3:1, so people with low vision do not see the control or its state; darken its border or fill`);
}

const pour = (t, bag) => { for (const f of bag.values()) t.add(f.wcag, f.about, `${f.detail}${f.ids.size > 1 ? ` (and ${f.ids.size - 1} more like it)` : ''}${f.when ? `; seen ${f.when}` : ''}`, f.certainty); };

/** The page as loaded, then without its banner, stopping where the most kinds of component not seen yet are. */
async function pageLooks(t) {
  const { page, over } = t, bag = new Map();
  try {
    await sight(t, bag);
    await pastBanner(page);
    const { texts, controls } = await ask(page, toMeasure, { whole: true });
    const { view, height } = await page.evaluate(() => ({ view: innerHeight, height: document.documentElement.scrollHeight }));
    const step = view * 0.75, stops = new Map(), taken = new Map();
    for (const x of [...controls, ...texts]) { const n = Math.floor(Math.max(0, x.y) / step); if (x.y < height) stops.set(n, (stops.get(n) ?? []).concat(x.sig)); }
    const gain = (sigs) => [...new Set(sigs)].reduce((sum, s) => sum + [3, 1][taken.get(s) ?? 0] ?? 0, 0);
    for (let n = 0; stops.has(n) || stops.size;) {
      if (over()) return;
      await page.evaluate((y) => window.scrollTo({ top: y, behavior: 'instant' }), Math.max(0, n * step - 40));
      await sleep(250); // sections that fade in, a bar that changes colour
      await sight(t, bag);
      for (const s of new Set(stops.get(n) ?? [])) taken.set(s, (taken.get(s) ?? 0) + 1);
      stops.delete(n);
      const next = [...stops].map(([at, sigs]) => [at, gain(sigs) || 0]).sort((a, b) => b[1] - a[1] || a[0] - b[0])[0];
      if (!next || next[1] === 0) return;
      n = next[0];
    }
  } finally { pour(t, bag); }
}

/** Buttons that open something, one of each kind, search and menus first. */
function openers(k) {
  const NEVER = /\b(buy|add|order|pay|checkout|delete|remove|submit|send|accept|agree|allow|subscribe|download|print|share|sign ?out|log ?out|play|save|like|book|apply)\b|kup|dodaj|zamów|zapłać|usuń|wyślij|akceptuj|zapisz|wyloguj|pobierz|udostępnij|kaufen|bestellen|löschen|senden|abmelden|herunterladen|acheter|ajouter|supprimer|envoyer|comprar|añadir|eliminar|enviar/i;
  const LIKELY = [[/search|szukaj|wyszukaj|such|recherch|buscar|cerca\b|zoek/i, 6], [/menu|filter|filtr|sort|account|konto|login|log ?in|sign ?in|zaloguj|language|język|sprache|date|guest|passenger|location|settings/i, 2]];
  const kinds = new Set();
  return k.all(document.body).filter((el) => el.matches('button, summary, [role=button], [role=combobox], [aria-haspopup], [aria-expanded], a[href="#"], a[href^="javascript"], a:not([href])') && k.seen(el) && !k.off(el)).map((el) => {
    const said = `${k.label(el)} ${el.id} ${cssName(el)}`, r = el.getBoundingClientRect();
    function cssName(n) { return n.getAttribute('class') ?? ''; }
    if (NEVER.test(k.label(el)) || (el.type === 'submit' && el.form) || r.right < 0 || r.x > innerWidth) return null;
    const popup = el.matches('summary, [aria-haspopup]:not([aria-haspopup=false]), [aria-expanded=false]');
    return { id: k.id(el), name: k.describe(el), sig: k.sig(el), score: LIKELY.reduce((sum, [re, n]) => sum + (re.test(said) ? n : 0), 0) + (popup ? 3 : 0) + (el.closest('header, [role=banner], form, [role=search]') ? 2 : 0) };
  }).filter((c) => c && c.score > 0).sort((a, b) => b.score - a.score).filter((c) => !kinds.has(c.sig + (c.score > 7)) && kinds.add(c.sig + (c.score > 7))).slice(0, 14);
}

/** The cookie settings, then what the page's own buttons open. */
async function openedLooks(t) {
  const { page, over } = t, bag = new Map();
  try {
    if (await press(page, 'settings')) { await sleep(800); await sight(t, bag, { when: 'in the cookie settings' }); }
    await pastBanner(page);
    for (const c of await ask(page, openers)) {
      if (over()) return;
      const at = await ask(page, (k, id) => {
        const el = k.el(id);
        if (!el?.isConnected || !k.seen(el)) return null;
        k.S.before = new Set(k.all(document.body).filter(k.seen));
        el.scrollIntoView({ block: 'nearest', behavior: 'instant' });
        const r = el.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2, hit = document.elementFromPoint(x, y);
        return hit && (el.contains(hit) || hit.shadowRoot || hit.contains(el)) ? { x, y } : null;
      }, c.id);
      if (!at) continue;
      await page.mouse.click(at.x, at.y);
      await sleep(600);
      const shown = () => ask(page, (k) => k.all(document.body).filter((el) => !k.S.before.has(el) && k.seen(el) && (k.textNodes(el).length || el.matches(k.CONTROL))).length);
      if (await shown() === 0) continue;
      await page.mouse.move(1, 1);
      await sight(t, bag, { fresh: true, when: `after using ${c.name}` });
      await page.keyboard.press('Escape');
      await sleep(250);
      if (await shown() > 0) { await page.mouse.click(at.x, at.y).catch(() => {}); await sleep(300); }
    }
  } finally { pour(t, bag); }
}

// ---------------------------------------------------------------- 1.4.10 and 1.4.12: text that no longer fits

/** For every text and every filled field: how much of it is cut away, by what, and what would make that harmless. */
function fits(k, edge) {
  const ARROW = /^(go to |show )?(the )?(next|prev(ious)?|nast[eę]pn\w*|poprzedni\w*|weiter|zur[uü]ck|n[aä]chst\w*|vorherig\w*|suivante?|pr[eé]c[eé]dente?|siguiente|anterior)( (slide|item)s?)?$/i;
  const page = document.scrollingElement, locked = /hidden|clip/.test(getComputedStyle(document.documentElement).overflowX + getComputedStyle(document.body).overflowX);
  const reach = locked || page.scrollWidth <= innerWidth ? edge.right : Infinity, kinds = new Map(), out = [];
  const all = k.leaves().slice(0, 2500), said = new Map();
  for (const el of all) said.set(k.words(el), (said.get(k.words(el)) ?? 0) + 1);
  for (const el of all) {
    const lines = k.lines(el), chain = k.chain(el), size = parseFloat(getComputedStyle(el).fontSize);
    if (!lines.length || chain.some((n) => Number(getComputedStyle(n).opacity) < 0.1)) continue;
    const kept = lines.map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }));
    let how = '', by = null, held = false, scrolls = false, placed = getComputedStyle(el).position, pinned = false;
    for (const [n, node] of chain.entries()) {
      const s = getComputedStyle(node);
      if (s.position === 'fixed') pinned = true;
      if (node === document.body || node === document.documentElement || held) continue;
      // An absolutely placed box is not clipped by ancestors it is not placed in.
      if (n > 0 && (placed === 'fixed' || (placed === 'absolute' && s.position === 'static' && s.transform === 'none'))) continue;
      if (n > 0) placed = s.position;
      if (/^(inline|contents)$/.test(s.display)) continue;
      const box = node.getBoundingClientRect();
      if (/auto|scroll/.test(s.overflowX + s.overflowY)) { held = true; scrolls = true; continue; }
      if (s.overflowX === 'visible' && s.overflowY === 'visible') continue;
      for (const q of kept) {
        const before = { ...q };
        if (s.overflowX !== 'visible') { q.l = Math.max(q.l, box.left); q.r = Math.min(q.r, box.right); }
        if (s.overflowY !== 'visible') { q.t = Math.max(q.t, box.top); q.b = Math.min(q.b, box.bottom); }
        if (!by && (q.r < before.r - 1 || q.b < before.b - 1 || q.l > before.l + 1 || q.t > before.t + 1)) { by = node; how = s.webkitLineClamp !== 'none' ? 'clamp' : s.textOverflow === 'ellipsis' ? 'ellipsis' : 'clip'; }
      }
    }
    if (!scrolls) for (const q of kept) { const a = Math.max(q.l, edge.left), b = Math.min(q.r, pinned ? edge.right : reach); if ((a > q.l + 1 || b < q.r - 1) && !by) how = 'edge'; q.l = a; q.r = b; }
    let lost = 0, visible = 0, wide = 0;
    kept.forEach((q, n) => { const r = lines[n], w = Math.max(0, q.r - q.l), h = Math.max(0, q.b - q.t); visible += w * h; if (h < r.height * 0.55 || w === 0) lost += r.width; else if (w < r.width - (how === 'ellipsis' ? 1.5 : Math.max(5, size * 0.45))) lost += r.width - w; wide += r.width; });
    // One of a row of boxes that slide by is meant to be cut.
    const steps = by && chain.slice(chain.indexOf(by) + 1).filter((n) => n !== document.body).slice(0, 3).some((n) => [...n.querySelectorAll('button, [role=button]')].some((b) => !by.contains(b) && k.seen(b) && ARROW.test(k.label(b))));
    const many = steps ? 2 : 3;
    const row = chain.slice(0, 7).some((n) => { const r = n.getBoundingClientRect(), p = n.parentElement; return p && p.children.length >= many && p.scrollWidth > (by ?? p).getBoundingClientRect().width * 1.3 && [...p.children].filter((c) => Math.abs(c.getBoundingClientRect().top - r.top) < 4 && c.getBoundingClientRect().width > 0).length >= many && r.width > 60; });
    const text = k.words(el), sig = k.sig(el);
    kinds.set(sig, (kinds.get(sig) ?? 0) + 1);
    const more = by && [...(by.parentElement?.querySelectorAll('button, summary, [role=button], [aria-expanded], label[for]') ?? [])].some((n) => !n.contains(el) && !by.contains(n) && k.seen(n) && /more|less|expand|show|read|więcej|rozwiń|pokaż|czytaj|mehr|plus|más|altro/i.test(k.label(n)));
    out.push({ id: k.id(el), sig, text: text.slice(0, 60), state: lost > 0 ? (visible > 0 ? 'cut' : 'gone') : 'whole', how, lost: Math.round(lost), wide: Math.round(wide), row: row || scrolls || more,
      titled: k.chain(el).slice(0, 4).some((n) => k.clean(n.title).includes(text)) || said.get(text) > 1, root: k.id(chain.find((n) => /fixed|absolute/.test(getComputedStyle(n).position)) ?? el), decor: k.near(el, '[aria-hidden=true]') !== null && k.near(el, `${k.CONTROL}, label`) === null });
  }
  for (const el of k.all(document.body).filter((n) => n.matches('input:not([type=hidden], [type=checkbox], [type=radio], [type=range], [type=color], [type=file], [type=image], [type=password]), select') && k.seen(n))) {
    const s = getComputedStyle(el), pen = k.S.pen ??= document.createElement('canvas').getContext('2d'), text = el.localName === 'select' ? el.selectedOptions[0]?.text ?? '' : el.value || el.placeholder;
    if (!text.trim() || /^(date|time|month|week|number)/.test(el.type)) continue;
    Object.assign(pen, { font: s.font, letterSpacing: s.letterSpacing === 'normal' ? '0px' : s.letterSpacing, wordSpacing: s.wordSpacing });
    const need = pen.measureText(text).width, room = el.getBoundingClientRect().width - ['paddingLeft', 'paddingRight', 'borderLeftWidth', 'borderRightWidth'].reduce((sum, p) => sum + parseFloat(s[p]), 0);
    out.push({ id: k.id(el), sig: `field ${k.sig(el)}`, field: el.localName === 'select' ? 'select' : el.value ? (el.readOnly || el.matches('[type=submit], [type=button]') ? 'fixed' : 'value') : 'placeholder', text: text.slice(0, 60), state: need > room + 2 ? 'cut' : 'whole', how: 'field', lost: Math.round(need - room), wide: Math.round(need), room: Math.round(room) });
  }
  // Controls pushed past the edge of a bar that is itself still partly on screen.
  for (const el of k.all(document.body).filter((n) => n.matches(k.CONTROL) && k.seen(n))) {
    const box = el.getBoundingClientRect(), chain = k.chain(el), pinned = chain.some((n) => getComputedStyle(n).position === 'fixed');
    const past = (q) => Math.max(edge.left - q.left, q.right - (pinned ? edge.right : reach));
    // The words and pictures in it are what must be seen; its empty edge may stick out.
    const held = past(box) > 8 ? [el, ...k.all(el)].filter(k.seen).flatMap((n) => (n.matches('img, svg, canvas, video') ? [n.getBoundingClientRect()] : k.lines(n))).filter((q) => q.right > box.left && q.left < box.right && q.bottom > box.top && q.top < box.bottom) : [];
    const from = Math.min(...held.map((q) => q.left)), r = held.length ? new DOMRect(from, box.top, Math.max(...held.map((q) => q.right)) - from, box.height) : box;
    const gone = past(r), root = chain.find((n) => { const q = n.getBoundingClientRect(); return n !== el && q.right > edge.left + 20 && q.left < edge.right - 20; });
    const slides = chain.some((n) => n !== document.body && n !== document.documentElement && n !== el && /auto|scroll|hidden|clip/.test(getComputedStyle(n).overflowX) && n.scrollWidth > n.clientWidth + 2);
    out.push({ id: k.id(el), sig: `box ${k.sig(el)}`, box: true, text: k.label(el).slice(0, 60), state: gone > Math.max(8, r.width * 0.3) && root ? 'cut' : 'whole', how: 'edge', lost: Math.round(Math.min(past(box), box.width)), wide: Math.round(box.width), row: slides });
  }
  for (const x of out) x.kin = kinds.get(x.sig) ?? 1;
  return out;
}

/** Every frame's texts, measured against the edges of the window rather than the frame's own. */
async function measureFits(page) {
  const out = [], { width } = page.viewportSize() ?? { width: 1280 };
  for (const v of await views(page)) {
    const edge = v.frame === page ? { left: 0, right: width } : { left: Math.max(0, -v.x), right: Math.min(v.width, width - v.x) };
    for (const x of await ask(v.frame, fits, edge).catch(() => [])) out.push({ ...x, v, key: `${v.name?.frameUrl} ${x.id} ${!!x.box}` });
  }
  return out;
}

/** What is whole without the change, cut with it, and whole again once it is undone. */
async function tellCuts(t, [before, during, after], { wcag, when, fix }) {
  const was = new Map(before.map((x) => [x.key, x])), then = new Map(after.map((x) => [x.key, x])), groups = new Map();
  for (const x of during) {
    if (x.state === 'whole' || (x.state === 'gone' && !x.box) || (x.box && x.row) || was.get(x.key)?.state !== 'whole' || then.get(x.key)?.state !== 'whole') continue;
    const key = x.how === 'edge' && x.v.name ? x.v.name.frame : x.sig, group = groups.get(key);
    if (group) group.push(x); else groups.set(key, [x]);
  }
  for (const list of groups.values()) {
    const x = list.sort((a, b) => b.lost - a.lost)[0], { frame, name } = x.v;
    if (x.box && during.some((y) => y !== x && !y.box && y.state === 'cut' && y.v === x.v && y.how === 'edge' && y.text === x.text)) continue; // told by its words
    const more = list.length > 1 ? ` (and ${list.length - 1} more like it)` : '';
    // A teaser shortened in a card, or a cut the reader can undo, is for a person to weigh.
    const soft = x.how === 'clamp' || (x.how === 'ellipsis' && (x.titled || x.kin >= 3)) || x.row || x.decor || x.field === 'placeholder' || x.field === 'select' || x.field === 'value' || (x.how === 'clip' && x.titled) || (x.box && !name && x.lost >= x.wide); // wholly outside: perhaps put away on purpose
    const about = await ask(frame, (k, id) => k.about(k.el(id)), x.id).catch(() => null);
    if (!about) continue;
    if (x.how === 'edge' && name) {
      const host = await ask(t.page, (k, at) => { const el = document.querySelector(at); return el ? k.about(el) : null; }, name.frame).catch(() => null);
      t.add(wcag, host ?? { selector: name.frame, element: '<iframe>' }, `runs past the edge of the window ${when}: ${list.slice(0, 3).map((y) => JSON.stringify(y.text)).join(', ')} ${list.length > 1 ? 'are' : 'is'} cut off or out of reach (${x.lost} of ${x.wide} px outside), and nothing scrolls there; ${fix}`, soft ? 'review' : 'fail');
      continue;
    }
    const detail = x.field ? `shows ${JSON.stringify(x.text)} in ${x.room} px where it needs ${x.wide} px ${when}, so its end is cut off; ${fix}`
      : x.box ? `is pushed past the edge of the window ${when} (${x.lost} of its ${x.wide} px outside), where nothing scrolls to it; ${fix}`
        : `is cut off ${when}: ${x.lost} of ${x.wide} px of ${JSON.stringify(x.text)} ${x.how === 'edge' ? 'run past the edge of the window, which does not scroll there' : `are hidden${x.how === 'clip' ? '' : ' behind "..."'}`}; ${fix}`;
    t.add(wcag, { ...about, ...name }, detail + more, soft ? 'review' : 'fail');
  }
}

/** What was cut is told once the page is whole again: this makes the same change once more, for the pictures. The page is not used after it. */
async function seenAgain({ page, out, end }, change) {
  if (!out.length || !wanted(page) || Date.now() > end) return;
  await change();
  await moments(page, out.filter((f) => !f.frame));
}

async function narrowCuts(t) {
  const { page, over } = t, size = page.viewportSize() ?? { width: 1280, height: 800 };
  const resize = async (to) => { await page.setViewportSize(to); await sleep(900); };
  const before = await measureFits(page);
  if (over()) return;
  await resize({ width: 320, height: 640 });
  const during = await measureFits(page);
  await resize(size);
  await tellCuts(t, [before, during, await measureFits(page)], { wcag: '1.4.10', when: 'at 320 px width (400% zoom)', fix: 'let it wrap or shrink' });
  await seenAgain(t, () => resize({ width: 320, height: 640 }));
}

// Icon fonts keep their own spacing: their glyphs are pictures.
const SPACING = '*:not(i, svg, svg *, [class*=icon i]) { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }';
async function spacingCuts(t) {
  const { page, over } = t;
  const spaced = async (css) => { await setStyle(await views(page), 'spacing', css); await sleep(300); };
  const again = async () => {
    const before = await measureFits(page);
    if (over()) return;
    await spaced(SPACING);
    const during = await measureFits(page);
    await spaced('');
    await tellCuts(t, [before, during, await measureFits(page)], { wcag: '1.4.12', when: 'with the text spacing of WCAG 1.4.12 (letters 0.12em, words 0.16em, lines 1.5)', fix: 'let its box grow with the text instead of a fixed size' });
    await seenAgain(t, () => spaced(SPACING));
  };
  await again();
}

// ---------------------------------------------------------------- 2.2.2 movement

/** Notes for some seconds what moves, fades or changes its picture by itself, compared with the box it sits in. */
function watchMotion(k) {
  const watch = k.S.motion = { moved: new Map(), n: 0 };
  const boxes = k.all(document.body).filter((el) => el instanceof HTMLElement && !/^(script|style|video|br)$/.test(el.localName) && el.offsetWidth >= 48 && el.offsetHeight >= 20 && k.seen(el)).slice(0, 4000);
  // Slides that wait their turn unseen fade in later.
  for (const el of k.all(document.body)) if (el instanceof HTMLElement && el.offsetWidth >= 200 && el.offsetHeight >= 60 && !boxes.includes(el) && getComputedStyle(el).position === 'absolute' && boxes.length < 5000) boxes.push(el);
  for (const el of boxes.filter((n) => n.offsetWidth >= 200 && n.offsetHeight >= 60).slice(0, 600)) for (const next of el.parentElement?.children ?? []) if (next.localName === el.localName && !boxes.includes(next) && getComputedStyle(next).display === 'none' && boxes.length < 5000) boxes.push(next);
  const look = (el) => { const r = el.getBoundingClientRect(), p = el.parentElement?.getBoundingClientRect() ?? r; return [Math.round(r.x - p.x), Math.round(r.y - p.y), Math.round(el.checkVisibility({ visibilityProperty: true }) ? Number(getComputedStyle(el).opacity) * 4 : 0), el.localName === 'img' ? el.currentSrc : '']; };
  let last = boxes.map(look);
  watch.timer = setInterval(() => {
    watch.n += 1;
    const now = boxes.map(look);
    now.forEach((a, i) => {
      const b = last[i];
      // Only sideways, or up and down inside a box that clips: content pushed down by a late advert is no movement.
      const slid = a[0] !== b[0] || (a[1] !== b[1] && /hidden|clip/.test(getComputedStyle(boxes[i].parentElement ?? boxes[i]).overflowY)), changed = a[2] !== b[2] || a[3] !== b[3];
      if (!slid && !changed) return;
      const seen = watch.moved.get(boxes[i]) ?? { at: [], slid: 0 };
      seen.at.push(watch.n); if (slid) seen.slid += 1; watch.moved.set(boxes[i], seen);
    });
    last = now;
  }, 400);
}

/** What kept moving: script-driven boxes in at least two separate moments, and CSS animations without an end or over 5 s. */
function whatMoved(k, { stop, reduced }) {
  const watch = k.S.motion, PAUSE = /\b(pause|stop|play|freeze)\b|wstrzymaj|zatrzymaj|pauz|pausieren|anhalten|arrêter|lecture|pausar|detener|ferma|animation|animacj|autoplay/i, LOAD = /skeleton|shimmer|load(ing|er)|spinner|placeholder|progress/i;
  if (stop) clearInterval(watch.timer);
  const controls = k.all(document.body).filter((el) => el.matches('button, [role=button], [role=switch], input[type=checkbox], a, summary') && k.seen(el));
  if (controls.some((el) => PAUSE.test(k.label(el)) && !el.matches('a[href]:not([href^="#"])') && !el.closest('video, audio'))) return [];
  const exempt = (el) => k.near(el, '[role=progressbar], [role=status], [role=timer], [aria-busy=true], time, video') !== null || LOAD.test(`${el.getAttribute('class')} ${el.id}`) || !k.seen(el);
  const blank = (el) => k.words(el) === '' && !el.matches('img, svg') && !el.querySelector('img, svg, canvas, picture') && !/^url/.test(getComputedStyle(el).backgroundImage);
  const found = new Map(), small = new Map();
  const add = (el, how, more) => { if (![...found.keys()].some((n) => n.contains(el))) { for (const n of [...found.keys()]) if (el.contains(n)) found.delete(n); found.set(el, { id: k.id(el), how, ...more }); } };
  for (const a of document.getAnimations()) {
    const el = a.effect?.target, time = a.effect?.getComputedTiming();
    if (!(el instanceof Element) || a.playState !== 'running' || a.timeline !== document.timeline || !(time.endTime > 5000) || exempt(el)) continue;
    const r = el.getBoundingClientRect();
    if ((r.width < 48 && r.height < 48) || (el instanceof SVGElement && el.closest('svg').getBoundingClientRect().width < 48)) { // a small mark; several together are a scene
      if (r.width >= 8 && time.endTime === Infinity && !blank(el)) small.set(el.parentElement, [...(small.get(el.parentElement) ?? []), el]);
      continue;
    }
    const frames = a.effect.getKeyframes(), props = Object.keys(frames[0] ?? {}).filter((p) => !/^(offset|computedOffset|easing|composite)$/.test(p) && new Set(frames.map((f) => f[p])).size > 1);
    if (!props.length || (blank(el) && props.every((p) => /opacity|background|color|filter|shadow/i.test(p)))) continue;
    add(el, 'css', { endless: time.endTime === Infinity, seconds: Math.round(time.endTime / 1000), faint: blank(el) || props.every((p) => /color|shadow|filter/i.test(p)) });
  }
  for (const [parent, marks] of small) if (parent && marks.length >= 3) add(parent, 'css', { endless: true, seconds: 0, faint: false });
  if (!reduced) for (const [parent, moves] of Map.groupBy([...(watch?.moved ?? [])].filter(([el]) => el.isConnected && !el.getAnimations().some((a) => a.effect?.getComputedTiming().endTime > 5000)), ([el]) => el.parentElement)) {
    // Separate moments: ticks with a rest between them, or movement that never rests.
    const ticks = [...new Set(moves.flatMap(([, m]) => m.at))].sort((a, b) => a - b), starts = ticks.filter((n, i) => !i || n - ticks[i - 1] > 2);
    const span = (ticks.at(-1) - ticks[0]) * 0.4, always = ticks.length > watch.n * 0.7;
    if (!parent || !(starts.length >= 2 || always) || span < 2.5 || exempt(parent) || moves.every(([el]) => exempt(el) && el.checkVisibility()) || moves.every(([el]) => blank(el))) continue;
    const r = parent.getBoundingClientRect(), box = [parent, ...k.chain(parent).slice(1, 6)].find((n) => /hidden|clip|auto|scroll/.test(getComputedStyle(n).overflowX) && n !== document.body && n !== document.documentElement) ?? parent;
    if (r.width < 100 || r.height < 16) continue;
    add(box, 'script', { always, every: starts.length > 1 ? Math.round((starts.at(-1) - starts[0]) / (starts.length - 1) * 0.4) : 0, slid: moves.some(([, m]) => m.slid > 0), arrows: k.chain(box).slice(0, 4).some((n) => n !== document.body && n.getBoundingClientRect().height < innerHeight && [...n.querySelectorAll('button, [role=button], [role=tab]')].some((b) => k.seen(b) && !k.words(b).includes(' '))) });
  }
  return [...found].map(([el, f]) => ({ ...f, sig: k.sig(el), about: k.about(el) }));
}

async function motion(t) {
  const { page, over, end } = t;
  await pastBanner(page);
  // A tall window puts the sliders further down on screen too, where they start.
  const { width } = page.viewportSize() ?? { width: 1280 };
  await page.setViewportSize({ width, height: 2600 });
  await sleep(1200);
  const list = await views(page);
  await everywhere(list, watchMotion);
  const until = Math.min(end - 3000, Date.now() + 17_500);
  while (Date.now() < until && !over()) await sleep(250);
  const kinds = new Map();
  for (const v of list) for (const f of await ask(v.frame, whatMoved, { stop: true }).catch(() => [])) { const same = kinds.get(f.sig); if (same) same.count += 1; else kinds.set(f.sig, { ...f, v, count: 1 }); }
  if (!kinds.size) return;
  // The system's "reduce motion" setting is a way to stop it that a page may count on.
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await sleep(300);
  const still = new Set();
  for (const v of list) for (const f of await ask(v.frame, whatMoved, { reduced: true }).catch(() => [])) still.add(f.about.selector);
  await page.emulateMedia({ reducedMotion: null });
  for (const f of kinds.values()) {
    const obeys = f.how === 'css' && !still.has(f.about.selector);
    const what = f.how === 'css' ? (f.endless ? 'moves without end' : `moves for ${f.seconds} s`) : f.always ? 'keeps moving' : `changes about every ${f.every} s`;
    t.add('2.2.2', { ...f.about, ...f.v.name }, `${what} by itself, and nothing on the page pauses it${f.count > 1 ? ` (and ${f.count - 1} more like it)` : ''}${obeys ? '; only the system setting for less motion stops it' : f.arrows ? '; check whether its own arrows or dots stop it' : ''}, so people who are easily distracted or read slowly lose their place; add a pause button`, obeys || f.faint || f.arrows ? 'review' : 'fail');
  }
}

export const rules = [
  rule('looks-page', '1.4.3, 1.4.11, 1.4.1', 20_000, pageLooks),
  rule('looks-opened', '1.4.3, 1.4.11, 1.4.1', 20_000, openedLooks),
  rule('looks-narrow', '1.4.10', 20_000, narrowCuts),
  rule('looks-spacing', '1.4.12', 20_000, spacingCuts),
  rule('looks-motion', '2.2.2', 22_000, motion),
];
