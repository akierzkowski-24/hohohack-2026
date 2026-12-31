// Zero-AI accessibility rules that judge the page as painted: pixels for colour and flashing, boxes for layout and order.
// They look where engines that read CSS values stop (text on pictures, blends, states, other window sizes) and leave to
// axe and the toBeAccessible() rules what a CSS value already decides. What pixels cannot settle is a 'review'.
//
// shortcut: Chromium only (screenshots and forced states come over CDP); use page.screenshot when another browser is audited.
import { inflateSync } from 'node:zlib';
import { moment, moments } from './moments.mjs';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
/** Rules that share one page. Each compares the page with how it finds it, and puts the window back; the last one need not. */
const inTurn = (...runs) => async (page, options) => {
  const out = [];
  for (const run of runs) { const found = await run(page, options); out.push(...found); if (found.incomplete) out.incomplete = true; }
  return out;
};
/** Runs a rule with `stop`, true once the caller gave up or the rule has used its time. Findings cut short that way say so. */
const within = (ms, body) => async (page, { signal } = {}) => {
  const end = Date.now() + ms;
  let short = false;
  const out = await body(page, () => { const over = signal?.aborted === true || Date.now() > end; short ||= over; return over; });
  if (short) out.incomplete = true;
  return out;
};

// ---------------------------------------------------------------- pixels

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

/** A picture of part of the document (CSS px from its top left corner), drawn `scale` times larger so glyphs are solid. */
async function shoot(cdp, clip, scale) {
  const { data } = await cdp.send('Page.captureScreenshot', { format: 'png', clip: { ...clip, scale }, optimizeForSpeed: true });
  const png = decodePng(Buffer.from(data, 'base64'));
  const k = png.width / clip.width;
  return { ...png, k, clip, at: (x, y) => (Math.round((y - clip.y) * k) * png.width + Math.round((x - clip.x) * k)) * png.size };
}

const LINEAR = Float64Array.from({ length: 256 }, (_, i) => (i / 255 <= 0.04045 ? i / 255 / 12.92 : ((i / 255 + 0.055) / 1.055) ** 2.4));
const luminance = (data, i) => 0.2126 * LINEAR[data[i]] + 0.7152 * LINEAR[data[i + 1]] + 0.0722 * LINEAR[data[i + 2]];
const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
const apart = (a, i, b, j) => Math.max(Math.abs(a[i] - b[j]), Math.abs(a[i + 1] - b[j + 1]), Math.abs(a[i + 2] - b[j + 2]));
const quantile = (sorted, share) => sorted[Math.min(sorted.length - 1, Math.floor(sorted.length * share))];
const css = (data, i) => `rgb(${data[i]}, ${data[i + 1]}, ${data[i + 2]})`;
const contrast = (a, b) => ratio(luminance(a, 0), luminance(b, 0));

/** The colour most of these pixels have, and the share of them near it. */
function mainColour(data, indexes) {
  const bins = new Map();
  for (const i of indexes) {
    const key = ((data[i] >> 3) << 10) | ((data[i + 1] >> 3) << 5) | (data[i + 2] >> 3);
    const bin = bins.get(key);
    if (bin) bin.count += 1; else bins.set(key, { count: 1, i });
  }
  const top = [...bins.values()].sort((a, b) => b.count - a.count)[0];
  if (!top) return undefined;
  const colour = [data[top.i], data[top.i + 1], data[top.i + 2]];
  return { colour, share: indexes.filter((i) => apart(data, i, colour, 0) <= 16).length / indexes.length };
}

// ---------------------------------------------------------------- in the page

/** Helpers every page function gets as its first argument. Kept on `window` so elements keep their number between calls. */
function toolkit() {
  const key = Symbol.for('visual.rules');
  if (window[key]) return window[key];
  const ids = new WeakMap(), byId = [];
  const L = window[key] = { sheets: {}, clipped: [], inline: new Map(), undimmed: new Map() };
  L.restyle = (el, style) => { if (style === null) el.removeAttribute('style'); else el.setAttribute('style', style); };
  L.id = (el) => { if (!ids.has(el)) { ids.set(el, byId.length); byId.push(new WeakRef(el)); } return ids.get(el); };
  L.el = (id) => byId[id]?.deref();
  /** Every element, open shadow roots included. */
  L.all = (root = document.body) => {
    const out = [];
    const visit = (node) => { for (const el of node.querySelectorAll('*')) { out.push(el); if (el.shadowRoot) visit(el.shadowRoot); } };
    if (root) visit(root);
    return out;
  };
  L.up = (el) => el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null);
  L.chain = (el) => { const out = []; for (let node = el; node; node = L.up(node)) out.push(node); return out; };
  L.closest = (el, selector) => { for (let node = el; node; node = node.getRootNode().host) { const found = node.closest(selector); if (found) return found; } return null; };
  /** What is painted at a point, topmost first, inside open shadow roots too. */
  L.stack = (x, y, root = document) => root.elementsFromPoint(x, y).filter((el) => el.getRootNode() === root).flatMap((el) => (el.shadowRoot ? [...L.stack(x, y, el.shadowRoot), el] : [el]));
  /** The element a selector of L.locate names. */
  L.find = (selector) => { let root = document, el = null; for (const part of selector.split(' >> ')) { el = root?.querySelector(part) ?? null; root = el?.shadowRoot; } return el; };
  L.says = (el) => (el.innerText ?? el.textContent ?? '').replace(/\s+/g, ' ').trim();
  L.name = (el) => (el.getAttribute('aria-label') || L.says(el) || el.labels?.[0]?.innerText || el.getAttribute('title') || el.getAttribute('alt') || el.querySelector?.('[alt]')?.getAttribute('alt') || el.getAttribute('placeholder') || el.value || '').toString().replace(/\s+/g, ' ').trim();
  // The same selector the audit's own rules give (locateElement in the patch), so findings can be matched.
  L.locate = (element) => {
    const MADE_UP = /[:«»]|^_r_|[a-z]\d+[a-z]|\d[a-z]+\d/i;
    const root = element.getRootNode(), steps = [];
    for (let node = element; node !== null; node = node.parentElement) {
      const own = node.getAttribute('id') ?? '', id = `#${CSS.escape(own)}`;
      if (own !== '' && !MADE_UP.test(own) && root.querySelectorAll(id).length === 1) { steps.unshift(id); break; }
      const twins = [...(node.parentNode?.children ?? [])].filter((other) => other.localName === node.localName);
      steps.unshift(CSS.escape(node.localName) + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(node) + 1})` : ''));
      if (node === document.body) break;
    }
    return root instanceof ShadowRoot ? `${L.locate(root.host)} >> ${steps.join(' > ')}` : steps.join(' > ');
  };
  L.about = (el) => ({ selector: L.locate(el), element: `<${el.localName}${el.getAttribute('role') ? ` role=${el.getAttribute('role')}` : ''}>${L.name(el) ? ` ${JSON.stringify(L.name(el).slice(0, 60))}` : ''}` });
  L.visible = (el) => {
    if (!el.isConnected || !el.checkVisibility({ opacityProperty: true, visibilityProperty: true, contentVisibilityAuto: false })) return false;
    const box = el.getBoundingClientRect();
    if (box.width <= 1 || box.height <= 1) return getComputedStyle(el).display === 'contents';
    if (box.right + scrollX <= 0 || box.bottom + scrollY <= 0) return false;
    // Visually hidden text: clipped to nothing.
    return !L.chain(el).some((node) => { const s = getComputedStyle(node); return /^rect\((0|1)px,? (0|1)px,? (0|1)px,? (0|1)px\)$/.test(s.clip) || /^inset\((50|100)%/.test(s.clipPath); });
  };
  L.textNodes = (el) => [...el.childNodes].filter((node) => node.nodeType === 3 && /[\p{L}\p{N}]/u.test(node.data));
  L.lines = (el) => L.textNodes(el).flatMap((node) => { const r = document.createRange(); r.selectNodeContents(node); return [...r.getClientRects()]; }).filter((r) => r.width > 1 && r.height > 1);
  L.leaves = () => L.all().filter((el) => !/^(script|style|noscript|template|title|option|desc)$/.test(el.localName) && L.textNodes(el).length > 0 && L.visible(el));
  L.disabled = (el) => L.chain(el).some((node) => node.matches(':disabled, [aria-disabled=true], [inert]')) || L.closest(el, 'label')?.control?.disabled === true;
  // Logotypes are exempt; pictures of an interface and hidden decoration are for a person to judge.
  L.logo = (el) => L.chain(el).slice(0, 5).some((node) => /logo(?!ut|n|ff)|wordmark/i.test(`${node.id} ${node.getAttribute('class') ?? ''} ${node.getAttribute('aria-label') ?? ''}`));
  L.decor = (el) => L.chain(el).some((node) => node.matches('[aria-hidden=true], [role=img], [role=presentation]:not(table)'));
  const paint = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  /** Any CSS colour as [r, g, b, a 0-1]. */
  L.rgba = (value) => { paint.clearRect(0, 0, 1, 1); paint.fillStyle = '#000'; paint.fillStyle = value; paint.fillRect(0, 0, 1, 1); const d = paint.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2], d[3] / 255]; };
  const lum = (c) => { const f = (v) => (v / 255 <= 0.04045 ? v / 255 / 12.92 : ((v / 255 + 0.055) / 1.055) ** 2.4); return 0.2126 * f(c[0]) + 0.7152 * f(c[1]) + 0.0722 * f(c[2]); };
  L.contrast = (a, b) => (Math.max(lum(a), lum(b)) + 0.05) / (Math.min(lum(a), lum(b)) + 0.05);
  /** Whether a box is laid over the whole window and stays there: fixed, or placed in something fixed. */
  L.sheet = (el) => {
    if (!/fixed|absolute/.test(getComputedStyle(el).position)) return false;
    const box = el.getBoundingClientRect();
    return box.width >= innerWidth * 0.9 && box.height >= innerHeight * 0.9 && L.chain(el).some((node) => getComputedStyle(node).position === 'fixed');
  };
  L.usable = (el) => el.matches('button, [role=button], summary') && L.visible(el) && !L.disabled(el);
  // Cut at the bottom of a box with a button right after it (or on its lower edge), which may well unfold it.
  L.folds = (clipper) => {
    if (!clipper) return false;
    const cut = clipper.getBoundingClientRect();
    for (let node = clipper, n = 0; node && node !== document.body && n < 2; node = L.up(node), n += 1) {
      const next = node.nextElementSibling, buttons = [...clipper.querySelectorAll('button, [role=button]'), ...(next ? [next, ...next.querySelectorAll('button, [role=button]')] : [])].filter(L.usable);
      if (buttons.some((b) => { const r = b.getBoundingClientRect(); return Math.abs(r.top - cut.bottom) < 60 && (clipper.contains(b) || L.says(next) === L.says(b)); })) return true;
      if (next) break;
    }
    return false;
  };
  /** Adds a stylesheet everywhere without touching the DOM, so no observer of the page sees it; empty css takes it away. */
  L.style = (name, text) => {
    const roots = [document, ...L.all().map((el) => el.shadowRoot).filter(Boolean)];
    const old = L.sheets[name];
    const sheet = text ? new CSSStyleSheet() : undefined;
    sheet?.replaceSync(text);
    for (const root of roots) root.adoptedStyleSheets = [...root.adoptedStyleSheets.filter((s) => s !== old), ...(sheet ? [sheet] : [])];
    L.sheets[name] = sheet;
  };
  /** Lays out until the page has painted twice. */
  L.painted = () => new Promise((resolve) => { const t = setTimeout(resolve, 250); requestAnimationFrame(() => requestAnimationFrame(() => { clearTimeout(t); resolve(); })); });
  return L;
}
const inPage = (page, fn, arg) => page.evaluate(`(${fn})((${toolkit})(), ${JSON.stringify(arg ?? null)})`);
const setStyle = (page, name, text = '') => inPage(page, (L, a) => { L.style(a.name, a.text); return L.painted(); }, { name, text });

/**
 * Stops motion, so pictures taken one after another differ only by what the rule changed, and clears the see-through
 * sheet a consent box or dialog lays over the page: what it dims is out of use for now, and is judged as it looks after.
 */
async function freeze(page) {
  await inPage(page, (L) => {
    for (const a of document.getAnimations()) {
      // Paused ones too: a fade that began after the first freeze is held half way by our own sheet.
      try { if (a.effect?.getComputedTiming().endTime !== Infinity && a.timeline === document.timeline && a.playState !== 'finished') a.finish(); } catch { /* scroll-driven or without an end */ }
    }
    for (const el of L.all()) {
      const s = getComputedStyle(el);
      if (L.undimmed.has(el) || !L.sheet(el) || !L.visible(el)) continue;
      const alpha = L.rgba(s.backgroundColor)[3] * Number(s.opacity);
      if (alpha < 0.05 || alpha >= 1) continue;
      L.undimmed.set(el, el.getAttribute('style'));
      if (L.says(el) === '') el.style.setProperty('opacity', '0', 'important');
      else { el.style.setProperty('background', 'none', 'important'); el.style.setProperty('backdrop-filter', 'none', 'important'); }
    }
  });
  await setStyle(page, 'freeze', 'dialog::backdrop { background: none !important; backdrop-filter: none !important; } *, *::before, *::after { transition: none !important; animation-play-state: paused !important; caret-color: transparent !important; scroll-behavior: auto !important; }');
}
const thaw = async (page) => {
  await inPage(page, (L) => { for (const [el, style] of L.undimmed) L.restyle(el, style); L.undimmed.clear(); });
  await setStyle(page, 'freeze');
};
const scrollTo = (page, y) => inPage(page, (L, top) => { window.scrollTo({ top, behavior: 'instant' }); return L.painted(); }, y);
const finding = (rule, wcag, about, detail, certainty) => ({ rule, wcag, selector: about.selector, element: about.element, detail, certainty });

// ---------------------------------------------------------------- 1.4.3 text contrast from pixels

/**
 * The text on screen whose contrast a CSS value does not give (or all of it), as words with their boxes. With `ids`,
 * only the text inside those elements.
 */
function textOnScreen(L, { every, ids, cap }) {
  const wanted = ids && new Set(ids.flatMap((id) => { const el = L.el(id); return el ? [el, ...L.all(el), ...(el.shadowRoot ? L.all(el.shadowRoot) : [])] : []; }));
  L.style('probe', '* { pointer-events: auto !important; }');
  const plain = /^rgba?\(/;
  /** Whether the colours behind and of the text follow from the CSS of its ancestors alone. */
  const simple = (el, line) => {
    const own = getComputedStyle(el);
    if (!plain.test(own.color) || own.webkitTextFillColor !== own.color || own.textShadow !== 'none' || own.backgroundClip === 'text') return false;
    const chain = L.chain(el);
    let solid;
    for (const node of chain) {
      const s = getComputedStyle(node);
      if (Number(s.opacity) < 1 || s.mixBlendMode !== 'normal' || s.filter !== 'none') return false;
      if (solid) continue;
      if (s.backgroundImage !== 'none' || !plain.test(s.backgroundColor) || s.backdropFilter !== 'none') return false;
      if (['::before', '::after'].some((p) => { const d = getComputedStyle(node, p); return d.content !== 'none' && d.content !== 'normal' && (d.backgroundImage !== 'none' || L.rgba(d.backgroundColor)[3] > 0); })) return false;
      if (L.rgba(s.backgroundColor)[3] >= 1) solid = node;
    }
    // What is really stacked there: a sibling laid under or over the text is not among its ancestors.
    for (const node of el.getRootNode().elementsFromPoint(line.x + line.width / 2, line.y + line.height / 2)) {
      if (node === solid) break;
      if (!chain.includes(node) && !el.contains(node)) {
        const s = getComputedStyle(node);
        if (node.matches('img, video, canvas, svg, svg *, picture, iframe') || s.backgroundImage !== 'none' || L.rgba(s.backgroundColor)[3] > 0 || s.backdropFilter !== 'none') return false;
      }
    }
    return true;
  };
  const inView = (r) => r.bottom > 0 && r.top < innerHeight && r.right > 0 && r.left < innerWidth;
  // A sheet over the whole window that could not be cleared puts what is under it out of use.
  const covers = L.all().filter((el) => !L.undimmed.has(el) && L.sheet(el));
  const outOfUse = (el, r) => covers.some((cover) => { if (cover.contains(el)) return false; const stack = L.stack(r.x + r.width / 2, r.y + r.height / 2), at = stack.indexOf(cover); return at >= 0 && !stack.slice(0, at).includes(el); });
  // A see-through bar that stays while the page scrolls: the text under it is read once it has moved on.
  const paints = (node) => [null, '::before', '::after'].some((p) => { const d = getComputedStyle(node, p); return (!p || !/^(none|normal)$/.test(d.content)) && (d.backgroundImage !== 'none' || L.rgba(d.backgroundColor)[3] > 0 || d.backdropFilter !== 'none'); });
  const passing = (node) => paints(node) && L.chain(node).some((up) => /fixed|sticky/.test(getComputedStyle(up).position) && !L.sheet(up));
  // Whether something solid, as an open consent window, lies on part of a word: its own letters would be read for the word's.
  const covered = (el, r) => [[0.5, 0.5], [0.02, 0.1], [0.98, 0.1], [0.02, 0.9], [0.98, 0.9]].some(([fx, fy]) => {
    const stack = L.stack(r.x + r.width * fx, r.y + r.height * fy), around = L.chain(el), at = stack.findIndex((node) => el.contains(node) || around.includes(node));
    return stack.slice(0, Math.max(0, at)).some((node) => passing(node) || (node.matches('iframe, img, video, canvas') || L.rgba(getComputedStyle(node).backgroundColor)[3] >= 1) && L.chain(node).every((up) => Number(getComputedStyle(up).opacity) === 1));
  });
  const out = [];
  const push = (el, words, kind) => {
    const s = getComputedStyle(el), size = parseFloat(s.fontSize);
    out.push({
      id: L.id(el), kind, words, about: L.about(el), needed: size >= 24 || (size >= 18.66 && Number(s.fontWeight) >= 700) ? 3 : 4.5,
      halo: s.textShadow !== 'none' || parseFloat(s.webkitTextStrokeWidth) > 0, decor: L.decor(el) || L.chain(el).some((node) => /blur/.test(getComputedStyle(node).filter)), clip: s.backgroundClip === 'text', // blurred: a slide that waits its turn, or text nobody can read
    });
  };
  const box = (r, text) => ({ text, x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height });
  for (const el of L.all()) {
    if (out.length >= cap) break;
    if (wanted && !wanted.has(el)) continue;
    if (el.matches('input, textarea, select')) {
      if (/^(hidden|checkbox|radio|range|color|file|image)$/.test(el.type) || !L.visible(el) || L.disabled(el)) continue;
      const r = el.getBoundingClientRect(), s = getComputedStyle(el);
      const text = el.localName === 'select' ? el.selectedOptions[0]?.text : el.value || el.placeholder;
      if (!inView(r) || !/[\p{L}\p{N}]/u.test(text ?? '') || outOfUse(el, r) || covered(el, r)) continue;
      const inner = { x: r.x + parseFloat(s.paddingLeft), y: r.y + parseFloat(s.paddingTop), width: r.width - parseFloat(s.paddingLeft) - parseFloat(s.paddingRight), height: r.height - parseFloat(s.paddingTop) - parseFloat(s.paddingBottom) };
      if (inner.width > 4 && inner.height > 4) push(el, [box(inner, text.slice(0, 40))], el.value || el.localName === 'select' ? 'value' : 'placeholder');
      continue;
    }
    if (/^(script|style|noscript|template|title|option|desc)$/.test(el.localName) || L.textNodes(el).length === 0) continue;
    const lines = L.lines(el).filter(inView);
    if (lines.length === 0 || !L.visible(el) || L.disabled(el) || L.logo(el) || outOfUse(el, lines[0])) continue;
    if (!every && simple(el, lines[0])) continue;
    const words = [];
    for (const node of L.textNodes(el)) {
      for (const match of node.data.matchAll(/[\p{L}\p{N}][^\s]*/gu)) {
        if (words.length >= 60) break;
        const range = document.createRange();
        range.setStart(node, match.index); range.setEnd(node, match.index + match[0].length);
        const r = [...range.getClientRects()].find((q) => q.width > 1 && inView(q));
        if (r && !covered(el, r)) words.push(box(r, match[0]));
      }
    }
    if (words.length) push(el, words, 'text');
  }
  L.style('probe', '');
  // Text painted as a hole in its own background has to lose the background to disappear.
  L.clipped = out.filter((t) => t.clip).map((t) => L.el(t.id));
  return out;
}

const INK = (colour) => `*, *::placeholder { -webkit-text-fill-color: ${colour} !important; } svg text, svg tspan { fill: ${colour} !important; }`;

/**
 * Contrast of each text as painted. Four pictures: as is, with no ink (what is behind each glyph), and with white and
 * black ink, whose difference shows which pixels the glyphs cover whole, so the soft edges do not count as faint text.
 */
async function measureText(page, cdp, texts, stop = () => false) {
  const words = texts.flatMap((t) => t.words);
  if (words.length === 0) return [];
  const view = await inPage(page, () => ({ x: scrollX, y: scrollY, width: document.documentElement.clientWidth, height: innerHeight }));
  const x = Math.max(view.x, Math.floor(Math.min(...words.map((w) => w.x)) - 6)), y = Math.max(view.y, Math.floor(Math.min(...words.map((w) => w.y)) - 6));
  const clip = { x, y, width: Math.min(view.x + view.width, Math.ceil(Math.max(...words.map((w) => w.x + w.width)) + 6)) - x, height: Math.min(view.y + view.height, Math.ceil(Math.max(...words.map((w) => w.y + w.height)) + 6)) - y };
  if (clip.width < 4 || clip.height < 4) return [];
  const scale = clip.width * clip.height > 350_000 ? 2 : 3;
  const shots = [];
  try {
    shots.push(await shoot(cdp, clip, scale));
    for (const colour of ['transparent', '#fff', '#000']) {
      if (stop()) return [];
      await inPage(page, (L, off) => {
        for (const el of L.clipped) {
          if (off) { L.inline.set(el, el.getAttribute('style')); el.style.setProperty('background', 'none', 'important'); }
          else if (L.inline.has(el)) { L.restyle(el, L.inline.get(el)); L.inline.delete(el); }
        }
      }, colour === 'transparent');
      await setStyle(page, 'ink', INK(colour));
      shots.push(await shoot(cdp, clip, scale));
    }
  } finally {
    await setStyle(page, 'ink').catch(() => undefined);
  }
  const [real, bare, white, black] = shots;
  if (shots.some((s) => s.width !== real.width || s.height !== real.height || s.size !== real.size)) return [];
  const { data, size, width, height, k } = real;
  const results = [];
  for (const text of texts) {
    let worst;
    for (const word of text.words) {
      const left = Math.max(0, Math.round((word.x - clip.x) * k)), right = Math.min(width, Math.round((word.x + word.width - clip.x) * k));
      const top = Math.max(0, Math.round((word.y - clip.y) * k)), bottom = Math.min(height, Math.round((word.y + word.height - clip.y) * k));
      if (right - left < 4 || bottom - top < 4) continue;
      const cover = [];
      for (let row = top; row < bottom; row += 1) for (let col = left; col < right; col += 1) { const i = (row * width + col) * size; cover.push(apart(white.data, i, black.data, i)); }
      const full = quantile(Float64Array.from(cover).sort(), 0.995);
      if (full < 40) continue; // covered by something, or not painted yet
      const glyph = [], rest = [];
      let moved = 0;
      cover.forEach((c, n) => {
        const i = ((top + Math.floor(n / (right - left))) * width + left + (n % (right - left))) * size;
        if (c >= full * 0.9) glyph.push(i);
        else if (c <= 2) { rest.push(i); if (apart(data, i, bare.data, i) > 14) moved += 1; }
      });
      if (glyph.length < 12 || moved > rest.length * 0.05) continue; // too little to judge, or the picture moved between shots
      const ratios = glyph.map((i) => ({ i, value: ratio(luminance(data, i), luminance(bare.data, i)) })).sort((a, b) => a.value - b.value);
      const at = (share) => quantile(ratios, share);
      if (text.halo && at(0.75).value < text.needed) {
        // A shadow or outline around the letters carries them: judge the letters against the ring next to them.
        const reach = Math.ceil(1.5 * k), ink = luminance(data, at(0.5).i), ring = [];
        for (const i of glyph) for (const j of [i - reach * size, i + reach * size, i - reach * width * size, i + reach * width * size]) if (j >= 0 && j < data.length && apart(white.data, j, black.data, j) <= 8) ring.push(ratio(ink, luminance(data, j)));
        ring.sort((a, b) => a - b);
        if (ring.length > 8 && quantile(ring, 0.5) >= text.needed) continue;
      }
      const result = { word: word.text, at: word, low: at(0.25).value, mid: at(0.5).value, high: at(0.75).value, ink: css(data, at(0.5).i), behind: css(bare.data, at(0.5).i) };
      if (!worst || result.high < worst.high) worst = result;
    }
    if (worst) results.push({ ...text, ...worst });
  }
  return results;
}

/**
 * Measures, and measures what falls short again a moment later: text caught while it fades in is no finding, nor is text
 * under the soft edge of a box that scrolls, or on a slide that peeps in, when it reads well once brought to the middle.
 */
async function measureTwice(page, cdp, texts, stop) {
  const first = await measureText(page, cdp, texts, stop), low = first.filter((r) => r.mid < r.needed);
  if (low.length === 0) return first;
  await sleep(300);
  await freeze(page);
  const again = new Map((await measureText(page, cdp, texts.filter((t) => low.some((r) => r.id === t.id)), stop)).map((r) => [r.id, r]));
  let looks = 0;
  for (const [id, r] of again) {
    if (r.mid >= r.needed) continue;
    const moved = await inPage(page, toMiddle, { id, at: r.at });
    if (!moved) { if (await inPage(page, waitsAtEdge, id)) again.set(id, { ...r, unsure: true }); continue; }
    if ((looks += 1) > 12 || stop?.()) { await inPage(page, toMiddle, { back: true }); again.set(id, { ...r, unsure: true }); continue; }
    try {
      // The same word only: the lines after it may lie under the soft edge now.
      const [text] = (await inPage(page, textOnScreen, { cap: 1, ids: [id], every: true })).filter((t) => t.id === id);
      const words = text?.words.filter((w) => w.text === r.word && Math.abs(w.x - r.at.x - moved.x) + Math.abs(w.y - r.at.y - moved.y) < 6) ?? [];
      const [there] = await measureText(page, cdp, words.length ? [{ ...text, words }] : [], stop);
      // Under a banner now, or faint for as long as it is folded away: for a person to unfold.
      again.set(id, there && { ...there, unsure: moved.folded } || { ...r, unsure: true });
    } finally { await inPage(page, toMiddle, { back: true }); }
  }
  return first.map((r) => { const second = again.get(r.id) ?? (stop?.() ? { ...r, unsure: true } : undefined); return !low.includes(r) ? r : second && { ...second, unsteady: second.unsure || Math.abs(second.mid - r.mid) >= 0.3 }; }).filter(Boolean);
}
/** Whether a text runs past the side of a box that cuts it off and that only a script moves, as the next card of a carousel does: the soft edge there is no fault of its colour. */
const waitsAtEdge = (L, id) => {
  const el = L.el(id), r = el?.getBoundingClientRect();
  return !!el && L.chain(el).slice(1).some((box) => box !== document.body && box !== document.documentElement && /hidden|clip/.test(getComputedStyle(box).overflowX) && ((b) => r.right > b.right + 4 || r.left < b.left - 4)(box.getBoundingClientRect()));
};
/** Scrolls the boxes around a text, not the window, until the word `at` is in their middle, and tells how far it moved. Null when none of them scrolls. */
function toMiddle(L, { id, at, back }) {
  if (back) { for (const [box, left, top] of L.scrolled) box.scrollTo({ left, top, behavior: 'instant' }); return L.painted(); }
  L.scrolled = [];
  const el = L.el(id), before = el?.getBoundingClientRect();
  for (const box of el ? L.chain(el).slice(1) : []) {
    if (box === document.body || box === document.documentElement || getComputedStyle(box).overflow === 'visible' || (box.scrollHeight <= box.clientHeight + 4 && box.scrollWidth <= box.clientWidth + 4)) continue;
    const was = [box, box.scrollLeft, box.scrollTop], now = el.getBoundingClientRect(), b = box.getBoundingClientRect();
    const mid = (from, to, end) => (Math.max(0, from) + Math.min(end, to)) / 2; // of the part of the box that is on screen
    box.scrollBy({ left: at.x - scrollX + now.x - before.x + at.width / 2 - mid(b.left, b.right, innerWidth), top: at.y - scrollY + now.y - before.y + at.height / 2 - mid(b.top, b.bottom, innerHeight), behavior: 'instant' });
    if (box.scrollLeft !== was[1] || box.scrollTop !== was[2]) L.scrolled.push(was);
  }
  const after = el?.getBoundingClientRect();
  return L.scrolled.length > 0 && Math.abs(after.x - before.x) + Math.abs(after.y - before.y) > 4 ? L.painted().then(() => ({ x: after.x - before.x, y: after.y - before.y, folded: L.scrolled.some(([box]) => /hidden|clip/.test(getComputedStyle(box).overflowY) && L.folds(box)) })) : null;
}

/** A result under the minimum as a finding, or nothing. Judged by three quarters of the glyph pixels, so one stray corner is no failure. */
function contrastFinding(rule, r, when = '') {
  if (r.mid >= r.needed) return [];
  const certain = r.high < r.needed * 0.97 && !r.decor && !r.unsteady;
  const what = r.kind === 'placeholder' ? 'placeholder ' : r.kind === 'value' ? 'value ' : '';
  return [finding(rule, '1.4.3', r.about, `${what}${JSON.stringify(r.word)} is painted with contrast ${(Math.floor(r.mid * 100) / 100).toFixed(2)}:1${when}, under ${r.needed}:1 (${r.ink} on ${r.behind}, read from the pixels); darken or lighten the text, or put a solid layer behind it`, certain ? 'fail' : 'review')];
}

/** Goes down the page a screen at a time and measures the text on each. */
async function measurePage(page, cdp, stop, options, screens) {
  const { height, view, start } = await inPage(page, () => ({ height: document.documentElement.scrollHeight, view: innerHeight, start: scrollY }));
  const seen = new Map();
  try {
    for (let n = 0; n < screens && n * view < height && !stop(); n += 1) {
      await scrollTo(page, n * view);
      await sleep(n ? 120 : 0); // sections that fade in, pictures that load late
      await freeze(page);
      // The first screen is always finished, so a slow machine still gets an answer.
      const texts = (await inPage(page, textOnScreen, { cap: 250, ...options })).filter((t) => !seen.has(t.id));
      for (const r of await measureTwice(page, cdp, texts, n ? stop : undefined)) seen.set(r.id, r);
    }
  } finally {
    await thaw(page).catch(() => undefined);
    await scrollTo(page, start).catch(() => undefined);
  }
  return [...seen.values()];
}

const withCdp = async (page, work) => {
  const cdp = await page.context().newCDPSession(page);
  try { return await work(cdp); } finally { await cdp.detach().catch(() => undefined); }
};

const contrastPainted = (page, stop) => withCdp(page, async (cdp) => (await measurePage(page, cdp, stop, {}, 8)).flatMap((r) => contrastFinding('contrast-painted', r)));

/** Hover and focus colours, forced by the browser on every control at once, so nothing is clicked and no menu script runs. */
const contrastStates = (page, stop) => withCdp(page, async (cdp) => {
  const out = [];
  await freeze(page);
  const looks = (L, ids) => ids.map((id) => { const el = L.el(id); return !el ? '' : [el, ...el.querySelectorAll('*')].slice(0, 12).map((n) => { const s = getComputedStyle(n); return [s.color, s.backgroundColor, s.backgroundImage, s.opacity, s.filter].join(); }).join('|'); });
  const targets = await inPage(page, (L) => {
    const seen = new Map();
    for (const el of L.all()) {
      if (!el.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=menuitem], [role=option], tr, li, article')) continue;
      if (el.matches('tr, li, article') && el.querySelector('ul, ol')) continue; // a menu that would drop down
      if (!L.visible(el) || L.disabled(el)) continue;
      const s = getComputedStyle(el), kind = `${el.localName}${el.getAttribute('class')}${L.up(el)?.getAttribute('class')}${s.color}${s.backgroundColor}`;
      if (!seen.has(kind) && seen.size < 70) seen.set(kind, L.id(el)); // one of each look
    }
    return [...seen.values()];
  });
  if (targets.length === 0) { await thaw(page); return []; }
  await cdp.send('DOM.enable'); await cdp.send('CSS.enable'); await cdp.send('DOM.getDocument', { depth: 0 });
  const nodes = [];
  for (const id of targets) {
    if (stop()) break;
    const { result } = await cdp.send('Runtime.evaluate', { expression: `window[Symbol.for('visual.rules')].el(${id})` });
    if (result.objectId) nodes.push((await cdp.send('DOM.requestNode', { objectId: result.objectId })).nodeId);
  }
  const plain = await inPage(page, looks, targets);
  const start = await inPage(page, () => scrollY);
  for (const [state, forced] of [['on hover', ['hover']], ['on focus', ['focus', 'focus-visible']]]) {
    if (stop()) break;
    for (const nodeId of nodes) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: forced }).catch(() => undefined);
    const now = await inPage(page, looks, targets);
    const changed = targets.filter((id, n) => now[n] !== plain[n]);
    // Only screens that hold a changed control are visited.
    const tops = await inPage(page, (L, ids) => [...new Set(ids.map((id) => Math.max(0, Math.floor((L.el(id).getBoundingClientRect().top + scrollY) / innerHeight) * innerHeight)))].slice(0, 5), changed);
    for (const top of tops) {
      if (stop()) break;
      await scrollTo(page, top);
      const texts = await inPage(page, textOnScreen, { every: true, ids: changed, cap: 120 });
      for (const r of await measureTwice(page, cdp, texts, stop)) {
        if (!out.some((f) => f.selector === r.about.selector)) out.push(...await moments(page, contrastFinding('contrast-states', r, ` ${state}`), { near: true }));
      }
    }
    for (const nodeId of nodes) await cdp.send('CSS.forcePseudoState', { nodeId, forcedPseudoClasses: [] }).catch(() => undefined);
  }
  await scrollTo(page, start);
  // What is as faint at rest is not about the state.
  await thaw(page);
  const rest = new Set((await measureSame(page, cdp, out)).map((f) => f.selector));
  return out.filter((f) => !rest.has(f.selector));
});

/** Those of the findings that hold with no state forced too. */
async function measureSame(page, cdp, findings) {
  if (findings.length === 0) return [];
  const same = [];
  const spots = await inPage(page, (L, selectors) => selectors.map((s) => { const el = L.find(s); return el ? { id: L.id(el), top: el.getBoundingClientRect().top + scrollY } : null; }).filter(Boolean), findings.map((f) => f.selector));
  const view = await inPage(page, () => innerHeight);
  for (const [, group] of Object.entries(Object.groupBy(spots, (s) => Math.floor(s.top / view))).slice(0, 5)) {
    await scrollTo(page, Math.floor(group[0].top / view) * view);
    await freeze(page);
    const texts = await inPage(page, textOnScreen, { every: true, ids: group.map((s) => s.id), cap: 120 });
    same.push(...(await measureText(page, cdp, texts)).flatMap((r) => contrastFinding('contrast-states', r)));
  }
  await thaw(page);
  return same;
}

/** The page as a person with the system set to dark sees it: every text, as the other rules read the light page only. */
const contrastDark = (page, stop) => withCdp(page, async (cdp) => {
  const look = (L) => [document.documentElement, document.body, ...L.leaves().slice(0, 300)].map((el) => { const s = getComputedStyle(el); return s.color + s.backgroundColor; }).join('|');
  if (await inPage(page, () => matchMedia('(prefers-color-scheme: dark)').matches)) return [];
  const light = await inPage(page, look);
  await page.emulateMedia({ colorScheme: 'dark' });
  try {
    await sleep(250);
    if (await inPage(page, look) === light) return []; // no dark theme
    return await moments(page, (await measurePage(page, cdp, stop, { every: true }, 6)).flatMap((r) => contrastFinding('contrast-dark', r, ' in the dark theme')), { near: true });
  } finally {
    await page.emulateMedia({ colorScheme: null });
  }
});

// ---------------------------------------------------------------- 1.4.11 non-text contrast

/** Fields, tick boxes, switches, and buttons that are only an icon, with the box that draws each. */
function controlsOnScreen(L) {
  const out = [];
  const at = (el) => { const r = el.getBoundingClientRect(); return { x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height }; };
  const inView = (r) => r.top >= 4 && r.bottom <= innerHeight - 4 && r.left >= 0 && r.right <= innerWidth;
  const onTop = (el) => { const r = el.getBoundingClientRect(), hit = el.getRootNode().elementFromPoint(r.x + r.width / 2, r.y + r.height / 2); return hit !== null && (el.contains(hit) || hit.contains(el) || L.closest(hit, 'label')?.control === el); };
  // Pictures of icon size, drawn ones at the start or end of the box they belong to included.
  const icons = L.all().filter((el) => L.visible(el)).flatMap((el) => {
    const q = el.getBoundingClientRect();
    if (el.matches('svg, img, i, button')) return q.width <= 80 && q.height <= 80 ? [{ el, left: q.left, right: q.right, top: q.top, bottom: q.bottom }] : [];
    return ['::before', '::after'].flatMap((p) => { const s = getComputedStyle(el, p), width = parseFloat(s.width); return s.content !== 'none' && s.backgroundImage + s.maskImage !== 'nonenone' && width <= 80 ? [{ el, left: p === '::before' ? q.left : q.right - width, right: p === '::before' ? q.left + width : q.right, top: q.top, bottom: q.bottom }] : []; });
  });
  for (const el of L.all()) {
    if (out.length >= 60) break;
    const field = el.matches('input:not([type=hidden], [type=checkbox], [type=radio], [type=range], [type=submit], [type=button], [type=reset], [type=image], [type=file], [type=color]), textarea, select');
    const tick = el.matches('input[type=checkbox], input[type=radio], [role=checkbox], [role=radio], [role=switch]');
    const button = !field && !tick && el.matches('button, a[href], [role=button], summary, [role=tab]');
    if (!field && !tick && !button) continue;
    if (!el.isConnected || L.disabled(el)) continue;
    if (field) {
      if (!L.visible(el) || !inView(el.getBoundingClientRect()) || !onTop(el)) continue;
      const own = el.getBoundingClientRect(), boxes = [at(el)];
      let extra = false;
      // The frame people see may belong to a wrapper around this one field.
      for (let node = L.up(el), n = 0; node && n < 4; node = L.up(node), n += 1) {
        const r = node.getBoundingClientRect();
        if (r.height > own.height + 40 || node.querySelectorAll('input:not([type=hidden]), textarea, select').length > 1 || node === document.body) break;
        boxes.push(at(node));
        if (node.querySelector('svg, button, img, i')) extra = true;
      }
      // Words in the field and an icon on or beside it (a search box) show where to type as well: W3C asks for no edge then, though its own figures do.
      if (!extra && (el.placeholder || el.value) && icons.some((q) => ((q.right > own.left - 48 && q.left < own.right + 64) || (el.form && el.form.contains(q.el))) && q.top < own.top + own.height / 2 && q.bottom > own.top + own.height / 2)) extra = true;
      out.push({ kind: 'field', boxes, extra, about: L.about(el) });
    } else if (tick) {
      let drawn = el;
      const r = el.getBoundingClientRect();
      if (!L.visible(el) || r.width < 8) {
        // The real box is hidden and a neighbour is drawn in its place.
        const near = [el.nextElementSibling, ...(el.nextElementSibling?.children ?? []), ...(L.closest(el, 'label')?.querySelectorAll('span, div, i') ?? [])];
        drawn = near.find((n) => n && !L.says(n) && L.visible(n) && n.getBoundingClientRect().width >= 12 && n.getBoundingClientRect().width <= 72);
      }
      if (!drawn || L.says(drawn) || !inView(drawn.getBoundingClientRect()) || drawn.getBoundingClientRect().width > 90 || !onTop(drawn)) continue;
      if (drawn === el && el.localName === 'input' && getComputedStyle(el).appearance !== 'none') continue; // drawn by the browser: exempt
      out.push({ kind: 'tick', boxes: [at(drawn)], about: L.about(el) });
    } else {
      if (!L.visible(el) || !inView(el.getBoundingClientRect()) || L.logo(el) || L.decor(el) || !onTop(el)) continue;
      // Words beside the icon already say what it is.
      if ([el, ...L.all(el)].some((n) => L.textNodes(n).length > 0 && L.visible(n) && L.lines(n).length > 0)) continue;
      const icons = [...el.querySelectorAll('svg, i, img')].filter((n) => L.visible(n) && !L.closest(n.parentElement, 'svg'));
      const icon = icons.length === 1 ? icons[0] : null;
      if (!icon || (icon.localName === 'img' && !/\.svg|image\/svg/.test(icon.currentSrc))) continue;
      const r = icon.getBoundingClientRect();
      if (r.width < 6 || r.height < 6 || r.width > 64 || r.height > 64 || r.width > r.height * 2.2) continue; // larger or wider: a picture or a wordmark
      if (/logo|flag|brand|avatar/i.test(`${icon.getAttribute('class')} ${icon.getAttribute('src')} ${L.name(el)}`)) continue;
      out.push({ kind: 'icon', boxes: [at(icon)], about: L.about(el) });
    }
  }
  return out;
}

/** The pixels along a frame `gap` CSS px outside (or, when negative, inside) a box. */
function framePixels(shot, box, gap, side) {
  const out = [], step = 1 / shot.k;
  const x0 = box.x - gap, x1 = box.x + box.width + gap - step, y0 = box.y - gap, y1 = box.y + box.height + gap - step;
  const push = (x, y) => { if (x >= shot.clip.x && y >= shot.clip.y && x < shot.clip.x + shot.clip.width - step && y < shot.clip.y + shot.clip.height - step) out.push(shot.at(x, y)); };
  // The middle of each side: corners are round.
  const mx = box.width * 0.25, my = box.height * 0.3;
  if (side === undefined || side === 0 || side === 1) for (let x = box.x + mx; x < box.x + box.width - mx; x += step) { if (side !== 1) push(x, y0); if (side !== 0) push(x, y1); }
  if (side === undefined || side === 2 || side === 3) for (let y = box.y + my; y < box.y + box.height - my; y += step) { if (side !== 3) push(x0, y); if (side !== 2) push(x1, y); }
  return out;
}

/** How well a box stands out from what is around it: the best of its four sides and its fill. Undefined over a picture. */
function edgeContrast(shot, box) {
  const around = mainColour(shot.data, [6, 7, 8].flatMap((gap) => framePixels(shot, box, gap)));
  if (!around || around.share < 0.6) return undefined;
  let best = 1, colour = around.colour;
  for (let side = 0; side < 4; side += 1) {
    for (let gap = 4; gap >= -4; gap -= 0.5) {
      const line = mainColour(shot.data, framePixels(shot, box, gap, side));
      if (!line || line.share < 0.6) continue;
      const value = contrast(line.colour, around.colour);
      if (value > best) { best = value; colour = line.colour; }
    }
  }
  return { best, colour, around: around.colour };
}

/** The strongest contrast any sizeable part of a box has with the colour around its content. */
function insideContrast(shot, box, gaps) {
  const around = mainColour(shot.data, gaps.flatMap((gap) => framePixels(shot, box, gap)));
  if (!around || around.share < 0.75) return undefined;
  const values = [], base = luminance(around.colour, 0);
  for (let y = box.y; y < box.y + box.height; y += 1 / shot.k) for (let x = box.x; x < box.x + box.width; x += 1 / shot.k) { const i = shot.at(x, y); if (i >= 0 && i < shot.data.length) values.push({ i, value: ratio(luminance(shot.data, i), base) }); }
  const drawn = values.filter((v) => v.value > 1.08).sort((a, b) => b.value - a.value);
  if (drawn.length < values.length * 0.02) return undefined; // nothing drawn, or not loaded
  const top = drawn[Math.floor(drawn.length * 0.03)]; // past the few pixels that could be a neighbour or noise
  return { best: top.value, colour: [shot.data[top.i], shot.data[top.i + 1], shot.data[top.i + 2]], around: around.colour };
}

const nonTextContrast = (page, stop) => withCdp(page, async (cdp) => {
  const out = [], seen = new Set();
  const { height, view, start } = await inPage(page, () => ({ height: document.documentElement.scrollHeight, view: innerHeight, start: scrollY }));
  const say = (r) => `contrast ${(Math.floor(r.best * 100) / 100).toFixed(2)}:1 (rgb(${r.colour.join(', ')}) next to rgb(${r.around.join(', ')})), under 3:1`;
  try {
    for (let n = 0; n < 8 && n * view * 0.8 < height && !stop(); n += 1) {
      await scrollTo(page, n * view * 0.8);
      await sleep(n ? 80 : 0);
      await freeze(page);
      for (const control of await inPage(page, controlsOnScreen)) {
        if (stop()) break;
        if (seen.has(control.about.selector)) continue;
        seen.add(control.about.selector);
        const outer = control.boxes.at(-1), x = Math.max(0, outer.x - 10), y = Math.max(0, outer.y - 10);
        const shot = await shoot(cdp, { x, y, width: outer.x + outer.width + 10 - x, height: outer.y + outer.height + 10 - y }, 2);
        if (control.kind === 'icon') {
          const r = insideContrast(shot, control.boxes[0], [1, 2, 3]);
          if (r && r.best < 2.95) out.push(finding('non-text-contrast', '1.4.11', control.about, `shows only an icon, drawn with ${say(r)}; make the icon darker or lighter`, 'fail'));
          continue;
        }
        const edges = control.boxes.map((box) => edgeContrast(shot, box));
        if (edges.some((e) => e === undefined)) continue; // on a picture or against something else
        const r = edges.sort((a, b) => b.best - a.best)[0];
        if (r.best >= 2.95) continue;
        if (control.kind === 'tick') {
          const inside = insideContrast(shot, control.boxes[0], [6, 7, 8]);
          if (inside && inside.best >= 2.95) continue; // the knob or the tick itself shows it
          out.push(finding('non-text-contrast', '1.4.11', control.about, `is drawn with ${say(r)}, so people with low vision do not see the control; darken its border or fill`, r.best > 1.08 ? 'fail' : 'review'));
        } else {
          out.push(finding('non-text-contrast', '1.4.11', control.about, r.best > 1.08 ? `has an edge with ${say(r)}, so people with low vision do not see where to type; darken its border` : 'has no visible edge or fill to show where to type', r.best > 1.08 && !control.extra ? 'fail' : 'review'));
        }
      }
    }
  } finally {
    await thaw(page).catch(() => undefined);
    await scrollTo(page, start).catch(() => undefined);
  }
  return out;
});

/**
 * A tick box or file field made invisible, with a label or card drawn in its place: focus on it must change something
 * somewhere on the screen. Undefined when it does, or when there is no such stand-in (the behaviour rules report those).
 */
async function standInUnmarked(page, cdp, id) {
  const at = await inPage(page, (L, id) => {
    const el = L.el(id), drawn = [...(el.labels ?? []), L.up(el), L.up(L.up(el) ?? el)].find((n) => n && n !== document.body && L.visible(n) && n.getBoundingClientRect().height < innerHeight * 0.6);
    if (!drawn) return null;
    const r = drawn.getBoundingClientRect();
    if (r.top < 0 || r.bottom > innerHeight) drawn.scrollIntoView({ block: 'center', behavior: 'instant' });
    // Movement stands still while pictures are taken, so a mark that is an animation is for a person to see.
    const moves = document.getAnimations().some((a) => { const t = a.effect?.target; return t && (drawn.contains(t) || el.parentElement.contains(t)); });
    return L.painted().then(() => ({ x: scrollX, y: scrollY, width: innerWidth, height: innerHeight, moves, typed: !el.matches('[type=checkbox], [type=radio], [type=file], [type=range], [type=color], select'), drawn: L.about(drawn).element, about: L.about(el) }));
  }, id);
  if (!at) return undefined;
  const { x, y, width, height } = at, clip = { x, y, width, height };
  const focused = await shoot(cdp, clip, 1);
  await inPage(page, (L, id) => { L.el(id)?.blur(); return L.painted(); }, id);
  const plain = await shoot(cdp, clip, 1);
  if (!await inPage(page, (L, id) => { const el = L.el(id); el?.focus({ preventScroll: true }); return el?.isConnected === true; }, id)) return undefined;
  if (focused.data.length !== plain.data.length) return undefined;
  let changed = 0;
  for (let i = 0; i < focused.data.length; i += focused.size) if (apart(focused.data, i, plain.data, i) >= 6) changed += 1;
  if (changed >= 20) return undefined;
  return finding('focus-stand-in', '2.4.7', at.about, `is invisible, and what is drawn in its place (${at.drawn}) looks the same with keyboard focus as without, so nobody can see where they are; style it with input:focus-visible + … or :has(:focus-visible)`, at.moves || at.typed ? 'review' : 'fail');
}

/** Whether a focus mark is drawn in two colours side by side that stand apart by themselves, whatever is behind them. */
function twoTone(focused, plain) {
  const { data, size, width, k } = focused, reach = Math.round(1.5 * k) * size;
  const drawn = (i) => i >= 0 && i < data.length && apart(data, i, plain.data, i) >= 6;
  let all = 0, both = 0;
  for (let i = 0; i < data.length; i += size) {
    if (!drawn(i)) continue;
    all += 1;
    if ([i - reach, i + reach, i - reach * width, i + reach * width].some((j) => drawn(j) && ratio(luminance(data, i), luminance(data, j)) >= 2.95)) both += 1;
  }
  return both >= all * 0.4;
}

/** Whether a ring lies right against a control that it stands out from, as a pink one round a white button on a dark bar. `box` is the control in the picture, in its pixels. */
function againstControl(focused, plain, box) {
  const { data, size, width, k } = focused, reach = Math.round(1.5 * k), changed = (i) => apart(data, i, plain.data, i) >= 6;
  let all = 0, strong = 0;
  for (let i = 0; i < data.length; i += size) {
    const x = (i / size) % width, y = Math.floor(i / size / width);
    if (x < box.x || x >= box.x + box.width || y < box.y || y >= box.y + box.height || changed(i)) continue;
    const beside = [x - reach < box.x && i - reach * size, x + reach >= box.x + box.width && i + reach * size, y - reach < box.y && i - reach * width * size, y + reach >= box.y + box.height && i + reach * width * size].filter((j) => j !== false && j >= 0 && j < data.length);
    if (!beside.length) continue;
    all += 1;
    if (beside.some((j) => changed(j) && ratio(luminance(data, i), luminance(data, j)) >= 2.95)) strong += 1;
  }
  return all > 0 && strong >= all * 0.8;
}

/** Tabs through the page and compares each control with and without focus: the ring must differ from what it is drawn on. */
const focusContrast = (page, stop) => withCdp(page, async (cdp) => {
  const out = [], seen = new Set();
  const guard = (route) => (route.request().method() === 'GET' ? route.fallback() : route.abort());
  await page.route('**/*', guard);
  try {
    await freeze(page);
    for (let n = 0; n < 40 && !stop(); n += 1) {
      await page.keyboard.press('Tab');
      const at = await inPage(page, async (L) => {
        let el = document.activeElement;
        while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
        if (!el || el === document.body || el.localName === 'iframe') return null;
        await L.painted();
        const r = el.getBoundingClientRect(), s = getComputedStyle(el);
        // Focus on a box that only holds the controls, as a dialog takes when it opens, marks no control; what a sheet over the window puts out of use is judged once it is gone.
        const holder = !el.matches('a, button, input, select, textarea, summary, [contenteditable]') && /^(|dialog|alertdialog|document|region|group|main)$/.test(el.getAttribute('role') ?? '') && el.querySelector('a[href], button, input, select, textarea, [tabindex="0"]') !== null;
        const under = L.all().some((node) => !L.undimmed.has(node) && !node.contains(el) && !el.contains(node) && L.sheet(node) && L.visible(node) && L.rgba(getComputedStyle(node).backgroundColor)[3] > 0 && el.getRootNode().elementFromPoint(r.x + r.width / 2, r.y + r.height / 2) === node);
        const shown = !holder && !under && L.visible(el) && r.top >= 0 && r.bottom <= innerHeight && r.width < innerWidth && r.height < 300;
        // The browser's own ring has two tones and is exempt.
        // One of each kind: an input is told apart by its type and by what stands around it too.
        const unseen = el.matches('input, select') && !L.visible(el) && `${el.type} ${el.labels?.[0]?.getAttribute('class')} ${L.up(el)?.getAttribute('class')} `;
        return { id: L.id(el), unseen: !!unseen, shown: shown && !(s.outlineStyle === 'auto' && parseFloat(s.outlineWidth) > 0), key: `${unseen || ''}${el.localName}${el.getAttribute('class')}`, x: r.x + scrollX, y: r.y + scrollY, width: r.width, height: r.height, about: L.about(el) };
      });
      if (!at) continue;
      if (seen.has(at.id)) break;
      seen.add(at.id);
      if ((!at.shown && !at.unseen) || seen.has(at.key)) continue;
      seen.add(at.key);
      if (at.unseen) { out.push(...[await standInUnmarked(page, cdp, at.id)].filter(Boolean)); continue; } // its own box cannot be seen, so it has no picture
      const x = Math.max(0, at.x - 8), y = Math.max(0, at.y - 8), clip = { x, y, width: at.x + at.width + 8 - x, height: at.y + at.height + 8 - y };
      const focused = await shoot(cdp, clip, 2);
      await inPage(page, (L, id) => { L.el(id)?.blur(); return L.painted(); }, at.id);
      const plain = await shoot(cdp, clip, 2);
      const back = await inPage(page, (L, id) => { const el = L.el(id); el?.focus({ preventScroll: true }); return el?.isConnected === true; }, at.id);
      if (!back) break;
      if (focused.data.length !== plain.data.length) continue;
      const changes = [];
      let inner = 0;
      for (let i = 0; i < focused.data.length; i += focused.size) {
        if (apart(focused.data, i, plain.data, i) < 6) continue;
        const px = (i / focused.size) % focused.width / focused.k + x, py = Math.floor(i / focused.size / focused.width) / focused.k + y;
        if (px > at.x + 5 && px < at.x + at.width - 5 && py > at.y + 5 && py < at.y + at.height - 5) inner += 1;
        changes.push(ratio(luminance(focused.data, i), luminance(plain.data, i)));
      }
      if (changes.length < 40) continue; // no change: the focus-visible rule
      changes.sort((a, b) => a - b);
      const strong = quantile(changes, 0.9);
      if (strong >= 2.95) continue;
      const ring = inner < changes.length * 0.1;
      if (ring && twoTone(focused, plain)) continue;
      const { k } = focused, stands = ring && strong >= 2 && againstControl(focused, plain, { x: (at.x - x) * k, y: (at.y - y) * k, width: at.width * k, height: at.height * k });
      out.push(...await moments(page, [finding('focus-contrast', '1.4.11', at.about, `shows keyboard focus with a change of only ${strong.toFixed(2)}:1 ${ring ? 'around it' : 'in its colours'}, under 3:1${stands ? ', though the ring stands out from the control itself; check that it is easy to see' : '; use a darker or thicker outline'}`, ring && !stands ? 'fail' : 'review')], { near: true }));
    }
  } finally {
    await thaw(page).catch(() => undefined);
    await page.unroute('**/*', guard).catch(() => undefined);
  }
  return out;
});

// ---------------------------------------------------------------- layout: resize, reflow, spacing, overlap

/**
 * Where every text is and how much of it can be read: cut by a clipping box, painted over by other text. Taken before and
 * after a change of size or spacing, so only what the change broke is reported.
 */
function layoutState(L) {
  // On the next slide, which sticks out of the box that cuts it, with arrows beside the row that are there to use: not lost.
  // Without such arrows the slide is out of reach for whoever cannot swipe.
  const slide = (chain, clipper) => {
    const NAMED = /^(go to |show )?(the )?(next|prev(ious)?|nast[eę]pn\w*|poprzedni\w*|weiter|zur[uü]ck|n[aä]chst\w*|vorherig\w*|suivante?|pr[eé]c[eé]dente?|siguiente|anterior)( (slide|item)s?)?$/i;
    const item = chain.slice(0, chain.indexOf(clipper)).findLast((node) => { const r = node.getBoundingClientRect(); return [...(node.parentElement?.children ?? [])].filter((other) => { const q = other.getBoundingClientRect(); return q.width > 0 && Math.abs(q.top - r.top) < 4; }).length >= 2; });
    const many = item && item.parentElement.children.length >= 3; // two beside each other may be any two columns, so their arrows must say what they are
    if (!item) return false;
    const r = item.getBoundingClientRect(), cut = clipper.getBoundingClientRect();
    if (r.right <= cut.right + 4 && r.left >= cut.left - 4) return false;
    for (let around = L.up(item), n = 0; around && around !== document.body && n < 5; around = L.up(around), n += 1) {
      if (around.getBoundingClientRect().height > cut.height + 260) break;
      if ([...around.querySelectorAll('button, [role=button]')].some((b) => L.usable(b) && ((many && L.says(b).length <= 2) || NAMED.test((b.getAttribute('aria-label') ?? b.textContent).trim())) && !item.parentElement.contains(b))) return true;
    }
    return false;
  };
  const leaves = L.leaves().slice(0, 1500);
  const texts = leaves.map((el) => {
    const lines = L.lines(el).map((r) => ({ l: r.left, r: r.right, t: r.top, b: r.bottom }));
    if (lines.length === 0) return null;
    const chain = L.chain(el), own = getComputedStyle(el);
    let area = 0, seen = 0, out = own.position, side = false, lost = 0, held = false, scrolls = false;
    const kept = lines.map((q) => ({ ...q }));
    let soft = own.textOverflow === 'ellipsis' || own.webkitLineClamp !== 'none';
    let pinned = false, clipper = null;
    chain.forEach((node, n) => {
      const s = getComputedStyle(node);
      if (/fixed|sticky/.test(s.position)) pinned = true;
      if (node === document.documentElement) return;
      // An absolutely placed box is not clipped by ancestors it is not placed in.
      if (n > 0 && out === 'fixed') return;
      if (n > 0 && out === 'absolute' && s.position === 'static' && s.transform === 'none') return;
      if (n > 0) out = s.position;
      if (s.display === 'inline' || s.display === 'contents' || node === document.body) return;
      if (s.webkitLineClamp !== 'none' || (s.textOverflow === 'ellipsis' && s.overflowX !== 'visible')) soft = true;
      const box = node.getBoundingClientRect();
      const cut = (axis, from, to, a, b) => {
        if (axis === 'visible' || held) return;
        if (/auto|scroll/.test(axis)) { held = true; scrolls = true; return; }
        if (!clipper && lines.some((q) => q[a] < from - 2 || q[b] > to + 2)) clipper = node;
        for (const q of kept) { q[a] = Math.max(q[a], from); q[b] = Math.min(q[b], to); }
      };
      cut(s.overflowX, box.left, box.right, 'l', 'r');
      cut(s.overflowY, box.top, box.bottom, 't', 'b');
    });
    lines.forEach((q, n) => {
      const w = q.r - q.l, h = q.b - q.t, kw = Math.max(0, kept[n].r - kept[n].l), kh = Math.max(0, kept[n].b - kept[n].t);
      area += w * h; seen += kw * kh;
      // A line is lost when a third of its height or a letter's width is gone.
      if (kh < h * 0.65) lost += 1;
      else if (kw < w - Math.max(6, h * 0.5)) { lost += 1; side = true; }
    });
    const box = el.getBoundingClientRect();
    // One of a row of boxes that slide by: it is meant to be cut.
    const row = chain.slice(0, 6).some((node) => { const p = node.parentElement; if (!p || p.children.length < 3) return false; const r = node.getBoundingClientRect(); return [...p.children].filter((c) => { const q = c.getBoundingClientRect(); return q.width > 0 && Math.abs(q.top - r.top) < 4; }).length >= 3; });
    return {
      slid: side && slide(chain, clipper), folded: !side && lost > 0 && L.folds(clipper),
      id: L.id(el), decor: L.decor(el), text: L.says(el).slice(0, 80), size: parseFloat(own.fontSize), visible: seen > 0, cut: seen > 0 ? lost : 0, gone: seen === 0,
      side: side && row, soft, pinned, ownClip: /hidden|clip/.test(own.overflowY) && el.scrollHeight > el.clientHeight + 1, scrolls,
      right: Math.max(...lines.map((q) => q.r)) + scrollX, left: box.left + scrollX,
      kept: kept.filter((q) => q.r > q.l && q.b > q.t),
    };
  }).filter(Boolean);
  // Text on text: the bands where the letters are, so tight line spacing is no overlap.
  const bands = texts.filter((t) => t.visible).flatMap((t) => t.kept.map((q) => ({ t, l: q.l, r: q.r, a: q.t + (q.b - q.t) * 0.32, b: q.t + (q.b - q.t) * 0.72 }))).sort((p, q) => p.a - q.a);
  const overlaps = [];
  for (let i = 0; i < bands.length && overlaps.length < 40; i += 1) {
    for (let j = i + 1; j < bands.length && bands[j].a < bands[i].b; j += 1) {
      const p = bands[i], q = bands[j];
      if (p.t === q.t || p.t.pinned !== q.t.pinned || p.t.text === q.t.text) continue;
      const w = Math.min(p.r, q.r) - Math.max(p.l, q.l), h = Math.min(p.b, q.b) - Math.max(p.a, q.a);
      if (w < 8 || h < Math.min(p.b - p.a, q.b - q.a) * 0.4) continue;
      const a = L.el(p.t.id), b = L.el(q.t.id);
      if (a.contains(b) || b.contains(a)) continue;
      overlaps.push({ a: p.t.id, b: q.t.id, x: (Math.max(p.l, q.l) + Math.min(p.r, q.r)) / 2 + scrollX, y: (Math.max(p.a, q.a) + Math.min(p.b, q.b)) / 2 + scrollY });
    }
  }
  L.style('probe', '* { pointer-events: auto !important; }');
  const { x: sx, y: sy } = { x: scrollX, y: scrollY };
  const real = overlaps.map((o) => {
    window.scrollTo({ left: 0, top: o.y - innerHeight / 2, behavior: 'instant' });
    const stack = L.stack(o.x - scrollX, o.y - scrollY), a = L.el(o.a), b = L.el(o.b);
    const ia = stack.findIndex((n) => n === a), ib = stack.findIndex((n) => n === b);
    if (ia < 0 || ib < 0) return null;
    const [top, under] = ia < ib ? [ia, ib] : [ib, ia];
    // A solid box between them hides the lower one whole: a menu or a card over the page, not a mess of letters.
    const hides = stack.slice(top, under).some((n) => { const s = getComputedStyle(n); return s.backgroundImage !== 'none' || L.rgba(s.backgroundColor)[3] > 0.6 || n.matches('img, video, canvas'); });
    return { top: L.id(stack[top]), under: L.id(stack[under]), hides };
  }).filter(Boolean);
  window.scrollTo({ left: sx, top: sy, behavior: 'instant' });
  L.style('probe', '');
  const controls = L.all().filter((el) => el.matches('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=tab]') && L.visible(el)).slice(0, 600)
    .map((el) => ({ id: L.id(el), name: L.name(el).toLowerCase().slice(0, 80), href: el.localName === 'a' && !/^(#|javascript:)/.test(el.getAttribute('href')) ? el.href : '', main: L.closest(el, 'header, footer, nav, aside, [role=navigation], [role=banner], [role=dialog], [role=contentinfo]') === null }));
  const opener = L.all().some((el) => el.matches('summary, [aria-expanded], [aria-haspopup], [aria-controls], details, button, [role=button]') && L.visible(el) && (el.matches('summary, [aria-expanded], [aria-haspopup]') || /menu|more|filter|show|expand|details|więcej|pokaż|rozwiń|filtr/i.test(L.name(el))));
  return { texts: texts.map(({ kept, ...t }) => t), overlaps: real, controls, opener, width: innerWidth, scrollWidth: document.scrollingElement.scrollWidth, sideways: !/hidden|clip/.test(getComputedStyle(document.documentElement).overflowX + getComputedStyle(document.body).overflowX) };
}
const abouts = (page, ids) => inPage(page, (L, list) => list.map((id) => (L.el(id) ? L.about(L.el(id)) : null)), ids);

/** What reads worse after than before, as findings: text cut off and text printed over other text. */
async function layoutBroken(page, before, after, { rule, wcag, when, fix, certain = true, skipOwnClip = false }) {
  const was = new Map(before.texts.map((t) => [t.id, t]));
  const old = new Set(before.overlaps.map((o) => [o.top, o.under].sort().join()));
  const cut = after.texts.filter((t) => {
    const b = was.get(t.id);
    return t.cut > 0 && !t.slid && !t.decor && b && b.visible && b.cut === 0 && !b.gone && t.text.length > 1 && !t.scrolls && !(skipOwnClip && t.ownClip);
  }).slice(0, 12);
  const over = after.overlaps.filter((o) => !old.has([o.top, o.under].sort().join()) && was.get(o.under)?.visible && !was.get(o.under).decor && !was.get(o.top)?.decor).slice(0, 12);
  const names = await abouts(page, [...cut.map((t) => t.id), ...over.map((o) => o.under), ...over.map((o) => o.top)]);
  const out = cut.flatMap((t, n) => (names[n] ? [finding(rule, wcag, names[n], `is cut off ${when}; ${t.folded ? 'check that the button after it shows the rest' : fix}`, certain && !t.soft && !t.side && !t.pinned && !t.folded ? 'fail' : 'review')] : []));
  over.forEach((o, n) => {
    const under = names[cut.length + n], top = names[cut.length + over.length + n];
    if (under && top) out.push(finding(rule, wcag, under, `${o.hides ? 'is covered by' : 'runs into'} ${top.element} ${when}; ${fix}`, certain && !o.hides ? 'fail' : 'review'));
  });
  return moments(page, out);
}

/** Text and controls that were there and are not any more, with nothing visible that says the same. */
async function layoutLost(page, before, after, { rule, wcag, when }) {
  const shown = new Set(after.texts.filter((t) => t.visible).map((t) => t.id)), said = new Set(after.texts.filter((t) => t.visible).map((t) => t.text.toLowerCase()));
  const kept = new Set(after.controls.map((c) => c.id)), named = new Set(after.controls.flatMap((c) => [c.name, c.href]).filter(Boolean));
  const all = [...said].join(' ');
  const controls = before.controls.filter((c) => c.main && !kept.has(c.id) && c.name && !named.has(c.name) && !named.has(c.href));
  const texts = before.texts.filter((t) => t.visible && !t.pinned && !shown.has(t.id) && t.text.length >= 3 && !all.includes(t.text.toLowerCase()));
  const ids = [...controls.map((c) => c.id), ...texts.map((t) => t.id)], fresh = after.texts.filter((t) => t.visible && !before.texts.some((b) => b.id === t.id && b.visible)).map((t) => t.id);
  // Still in the page and switched off by the layout, not rebuilt by a script under another element.
  const hidden = await inPage(page, (L, [list, fresh, links]) => {
    const shown = fresh.map((id) => L.el(id)).filter(Boolean), words = (el) => L.says(el).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
    // A shorter wording of the same, shown beside it only now.
    const reworded = (top) => { const own = (top.textContent ?? '').toLowerCase(); return shown.some((el) => top.parentElement?.contains(el) && words(el).length > 1 && words(el).every((word) => own.includes(word))); };
    // The arrow of a row that slides sideways and that Tab still moves: 'scrolls', so everybody can, or 'drags' at best, which only a person can try.
    const arrow = (top) => {
      if (![top, ...top.querySelectorAll('*')].some((n) => n.matches('button, [role=button]')) || (top.textContent ?? '').trim().length > 2) return '';
      for (let node = L.up(top), n = 0; node && node !== document.body && n < 4; node = L.up(node), n += 1) {
        const row = [node, ...node.querySelectorAll('*')].find((r) => getComputedStyle(r).overflowX !== 'visible' && r.scrollWidth > r.clientWidth + 20 && L.visible(r));
        if (row) return [...row.querySelectorAll('a[href], button, [tabindex="0"]')].some((c) => c.tabIndex >= 0 && !L.closest(c, '[inert]') && c.getBoundingClientRect().left > row.getBoundingClientRect().right) ? (/auto|scroll/.test(getComputedStyle(row).overflowX) ? 'scrolls' : 'drags') : '';
      }
      return '';
    };
    // Nothing in it that is not still there under the same address.
    const linked = (top) => { const own = [top, ...top.querySelectorAll('a[href], button, input, select, textarea')].filter((n) => n.matches('a[href], button, input, select, textarea')); return own.length > 0 && own.every((n) => n.localName === 'a' && links.includes(n.href)) && own.map((n) => n.textContent).join('').replace(/\s/g, '') === (top.textContent ?? '').replace(/\s/g, ''); };
    // The first lines of an article, whose title is still there to follow.
    const teaser = (top) => {
      const card = L.closest(L.up(top) ?? top, 'article, [role=article], li, [role=listitem]');
      return !!card && !top.matches('button, input, select, textarea') && !top.querySelector('button, input, select, textarea') && [...card.querySelectorAll('a[href]')].some((a) => !top.contains(a) && L.visible(a) && a.textContent.trim() !== '' && (L.closest(a, 'h1, h2, h3, h4, h5, h6, [role=heading]') || a.querySelector('h1, h2, h3, h4, h5, h6, [role=heading]')));
    };
    const gone = new Set(list.map((id) => L.el(id)).filter((el) => el?.isConnected && !L.visible(el) && !L.decor(el)));
    // Inside something else that is gone: report the outermost once.
    return [...new Set([...gone].map((el) => { let top = el; for (const node of L.chain(el)) if (node !== document.body && node !== document.documentElement && !node.checkVisibility() && node.getBoundingClientRect().width === 0) top = node; return top; }))]
      .filter((el) => !L.closest(el, 'header, footer, nav, aside, [role=navigation], [role=banner]') && !linked(el) && !reworded(el) && arrow(el) !== 'scrolls').slice(0, 5).map((el) => ({ ...L.about(el), drags: arrow(el) === 'drags', teaser: !el.matches('a') && teaser(el), text: (el.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60), control: el.matches('a[href], button, input, select, textarea') || el.querySelector('a[href], button, input, select, textarea') !== null }));
  }, [ids, fresh, after.controls.map((c) => c.href).filter(Boolean)]);
  return hidden.map((h) => finding(rule, wcag, h, `${h.control ? 'and what it does' : `(${JSON.stringify(h.text)})`} disappears ${when} with nothing in its place${h.drags ? ', unless the row beside it can be dragged' : h.teaser ? ', unless the page its title leads to says it too' : ''}; keep it, or put it behind a visible control`, after.opener || h.drags || h.teaser ? 'review' : 'fail'));
}

async function resizeTo(page, width, height) {
  await page.setViewportSize({ width, height });
  await sleep(350);
  await inPage(page, (L) => L.painted());
}

const resizeText = async (page, stop) => {
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  await freeze(page);
  const before = await inPage(page, layoutState), out = [];
  const add = (list) => { for (const f of list) if (!out.some((o) => o.selector === f.selector)) out.push(f); };
  try {
    // Zoom to 500%: the window is a fifth as wide, so text sized by the window alone stays as small as it was.
    const zoomed = new Map();
    const sized = before.texts.filter((t) => t.visible && !t.pinned && !t.decor);
    for (const factor of [2, 5]) {
      if (stop()) return out;
      await resizeTo(page, Math.round(size.width / factor), Math.max(256, Math.round(size.height / factor)));
      const now = await inPage(page, layoutState);
      if (factor === 2) add(await layoutBroken(page, before, now, { rule: 'resize-text', wcag: '1.4.4', when: 'at 200% zoom', fix: 'let its box grow with the text' }));
      if (factor === 5) for (const t of now.texts) zoomed.set(t.id, t.size * factor);
    }
    const stuck = sized.filter((t) => zoomed.has(t.id) && zoomed.get(t.id) < t.size * 1.5).slice(0, 12);
    const names = await abouts(page, stuck.map((t) => t.id));
    add(await moments(page, stuck.flatMap((t, n) => (names[n] ? [finding('resize-text', '1.4.4', names[n], `does not grow when the page is zoomed (${t.size.toFixed(0)} px stays ${zoomed.get(t.id).toFixed(0)} px at 500%): its font size follows the window; use rem, or clamp() with a rem part`, 'fail')] : []))));
    await page.setViewportSize(size);
    if (stop()) return out;
    await sleep(250);
    // Text alone at 200%, as Firefox's text zoom does. Browser zoom is another way to get there, so this is a review.
    await inPage(page, (L) => {
      const sizes = L.all().filter((el) => el instanceof HTMLElement).slice(0, 6000).map((el) => { const s = getComputedStyle(el); return [el, parseFloat(s.fontSize), parseFloat(s.lineHeight)]; });
      for (const [el, font, line] of sizes) { el.style.setProperty('font-size', `${font * 2}px`, 'important'); if (line) el.style.setProperty('line-height', `${line * 2}px`, 'important'); }
      return L.painted();
    });
    add(await layoutBroken(page, before, await inPage(page, layoutState), { rule: 'resize-text', wcag: '1.4.4', when: 'with text alone enlarged to 200%', fix: 'size its box in em or let it grow', certain: false }));
  } finally {
    await page.setViewportSize(size);
  }
  return out;
};

const reflowLoss = async (page, stop) => {
  const size = page.viewportSize() ?? { width: 1280, height: 800 };
  await freeze(page);
  const before = await inPage(page, layoutState);
  if (stop()) return [];
  try {
    await resizeTo(page, 320, 640);
    const after = await inPage(page, layoutState), when = 'at 320 px (400% zoom)';
    const out = await layoutBroken(page, before, after, { rule: 'reflow-loss', wcag: '1.4.10', when, fix: 'let it wrap' });
    // Text pushed past the edge of a page that does not scroll sideways.
    const past = after.sideways ? [] : after.texts.filter((t) => t.visible && !t.scrolls && !t.pinned && !t.decor && t.left >= 0 && t.left < 300 && t.right > 334 && t.text.length > 1).slice(0, 8);
    const names = await abouts(page, past.map((t) => t.id));
    past.forEach((t, n) => { if (names[n] && !out.some((f) => f.selector === names[n].selector)) out.push(finding('reflow-loss', '1.4.10', names[n], `runs off the edge ${when} and the page does not scroll to it; let it wrap`, t.side || t.soft ? 'review' : 'fail')); });
    if (after.sideways && after.scrollWidth > 322) {
      // Whose fault: the outermost element past the edge that is not a table, picture or code, which may scroll both ways.
      const culprit = await inPage(page, (L) => {
        const pinned = (el) => L.chain(el).some((n) => getComputedStyle(n).position === 'fixed'); // never makes the page wider
        const wide = L.all().filter((el) => L.visible(el) && !pinned(el) && el.getBoundingClientRect().right + scrollX > 322 && el.getBoundingClientRect().width > 0 && !L.chain(el).slice(1).some((n) => n !== document.body && n !== document.documentElement && getComputedStyle(n).overflowX !== 'visible'));
        const exempt = 'table, table *, pre, pre *, img, picture, video, canvas, svg, svg *, iframe, object, [role=grid], [role=grid] *, math, math *';
        const plain = wide.filter((el) => !el.matches(exempt) && !el.querySelector('table, pre, img, video, canvas, svg, iframe'));
        // The deepest one that is wide of itself, not because of what it holds.
        const own = plain.find((el) => el.getBoundingClientRect().width > 320) ?? plain[0];
        // Only an empty margin or a border sticks out: no line, picture, or control is past the edge, so nobody scrolls to read.
        const past = wide.some((el) => { const r = el.getBoundingClientRect(); return el.matches('input:not([type=hidden]), select, textarea') ? r.right > 330 : el.matches('img, picture, video, canvas, svg, iframe, button, a[href], table') && r.left + r.width / 2 > 320; })
          || L.leaves().some((el) => !L.decor(el) && !pinned(el) && !L.chain(el).some((n) => n !== document.body && n !== document.documentElement && getComputedStyle(n).overflowX !== 'visible') && L.lines(el).some((r) => r.right + scrollX > 322));
        if (!past) return 'empty';
        return own ? { about: L.about(own), sure: true } : wide[0] ? { about: L.about(wide.at(-1)), sure: false } : null;
      });
      if (culprit !== 'empty') out.push(finding('reflow-loss', '1.4.10', culprit?.about ?? { selector: 'html', element: '<html>' }, `makes the page ${after.scrollWidth} px wide ${when}, so every line is read by scrolling sideways; let it shrink or wrap`, culprit?.sure ? 'fail' : 'review'));
    }
    await moments(page, out.filter((f) => !f.shot));
    out.push(...await layoutLost(page, before, after, { rule: 'reflow-loss', wcag: '1.4.10', when })); // gone from this window, so its picture is the one at rest
    return out;
  } finally {
    await page.setViewportSize(size);
  }
};

const textOverlap = async (page) => {
  await freeze(page);
  try {
    const before = await inPage(page, layoutState);
    const names = await abouts(page, before.overlaps.flatMap((o) => [o.under, o.top]));
    const out = [];
    before.overlaps.forEach((o, n) => { if (!o.hides && out.length < 12) out.push(finding('text-overlap', '1.4.3', names[2 * n], `is printed over by ${names[2 * n + 1].element}, so neither can be read; move them apart`, 'review')); });
    await setStyle(page, 'spacing', '* { line-height: 1.5 !important; letter-spacing: 0.12em !important; word-spacing: 0.16em !important; } p { margin-bottom: 2em !important; }');
    const after = await inPage(page, layoutState);
    out.push(...await layoutBroken(page, before, after, { rule: 'text-overlap', wcag: '1.4.12', when: 'once text spacing is widened', fix: 'let its box grow', skipOwnClip: true }));
    return out;
  } finally {
    await setStyle(page, 'spacing').catch(() => undefined);
    await thaw(page).catch(() => undefined);
  }
};

// ---------------------------------------------------------------- 1.3.2, 2.4.3 order

/** Compares the order of the document, which a screen reader and Tab follow, with the order on screen. */
function orderProblems(L) {
  const out = [];
  const add = (el, wcag, detail, certainty) => out.push({ about: L.about(el), wcag, detail, certainty });
  const box = (el) => el.getBoundingClientRect();
  const over = (a, b, axis) => { const [p, q, s] = axis === 'x' ? ['left', 'right', 'width'] : ['top', 'bottom', 'height']; return Math.min(a[q], b[q]) - Math.max(a[p], b[p]) >= Math.min(a[s], b[s]) * 0.5; };
  const above = (a, b) => a.bottom <= b.top + 2 && over(a, b, 'x');
  const rtl = (el) => getComputedStyle(el).direction === 'rtl';
  const before = (a, b, right) => over(a, b, 'y') && (right ? a.left >= b.right - 2 : a.right <= b.left + 2);
  const HEADING = 'h1, h2, h3, h4, h5, h6, [role=heading]';
  const placed = (el) => /fixed|sticky/.test(getComputedStyle(el).position);
  for (const parent of [document.body, ...L.all()]) {
    if (parent.children.length < 2 || parent.children.length > 60 || L.closest(parent, 'svg')) continue;
    const kids = [...parent.children].filter((el) => L.visible(el) && !placed(el) && L.says(el));
    if (kids.length < 2) continue;
    const boxes = kids.map(box);
    // Steps that carry their number: seen 1, 2, 3 but read out in another order.
    const numbers = kids.map((el) => Number(/^(?:step|krok|part|stage|etap|day|dzień|no\.?|#)?\s*(\d{1,2})(?!\d|[.,:]\d|\s?[%€$£])/i.exec(L.says(el))?.[1] ?? NaN));
    if (kids.length >= 3 && numbers.every((n) => !Number.isNaN(n))) {
      const right = rtl(parent);
      const seen = kids.map((_, n) => n).sort((a, b) => (over(boxes[a], boxes[b], 'y') ? (right ? boxes[b].left - boxes[a].left : boxes[a].left - boxes[b].left) : boxes[a].top - boxes[b].top));
      const rises = (list) => list.every((n, i) => i === 0 || n === list[i - 1] + 1);
      if (rises(seen.map((n) => numbers[n])) && !rises(numbers)) add(parent, '1.3.2', `shows its items as ${seen.map((n) => numbers[n]).join(', ')} but a screen reader reads ${numbers.join(', ')}; put them in the document in the order shown`, 'fail');
    }
    // Text seen under a heading, or after another paragraph, but read out before it.
    let found = 0;
    for (let i = 0; i < kids.length && found < 2; i += 1) {
      const body = kids[i];
      if (L.says(body).length < 40 || body.matches(HEADING) || body.querySelector(HEADING)) continue;
      for (let j = i + 1; j < kids.length; j += 1) {
        const next = kids[j], heading = next.matches(HEADING) ? next : next.children.length === 1 && next.firstElementChild.matches(HEADING) ? next : null;
        if (!above(boxes[j], boxes[i])) continue;
        // Nothing else between them on screen: this is the heading of that text.
        const between = kids.some((_, k) => k !== i && k !== j && boxes[k].top >= boxes[j].bottom - 2 && boxes[k].bottom <= boxes[i].top + 2 && over(boxes[k], boxes[i], 'x'));
        if (heading && !between) { add(body, '1.3.2', `is shown under the heading ${JSON.stringify(L.says(next).slice(0, 50))} but read out before it; put the heading first in the document`, 'fail'); found += 1; break; }
        if (body.localName === 'p' && next.localName === 'p' && L.says(next).length >= 40) { add(next, '1.3.2', `is shown above ${JSON.stringify(L.says(body).slice(0, 50))} but read out after it; put the paragraphs in the document in the order shown`, 'fail'); found += 1; break; }
      }
    }
  }
  // Tab follows the document too: a field reached before one shown above it.
  const FOCUS = 'a[href], button:not(:disabled), input:not([type=hidden]):not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex="0"]';
  for (const scope of L.all().filter((el) => el.matches('form, fieldset, [role=form]')).filter((el) => !el.querySelector('form'))) {
    const fields = [...scope.querySelectorAll('input:not([type=hidden], [type=radio], [type=checkbox], [type=submit], [type=button]), select, textarea')].filter((el) => !el.disabled && el.tabIndex === 0 && L.visible(el));
    for (let i = 0; i + 1 < fields.length; i += 1) {
      const a = box(fields[i]), late = fields.slice(i + 1).find((el) => above(box(el), a));
      if (late) { add(late, '2.4.3', `is shown above ${L.about(fields[i]).element} but Tab reaches it after; put the fields in the document in the order shown`, 'fail'); break; }
      const right = rtl(scope), next = fields[i + 1];
      if (before(box(next), a, right)) { add(next, '2.4.3', `is shown before ${L.about(fields[i]).element} in its row but Tab reaches it after`, 'review'); break; }
    }
  }
  // Boxes a stylesheet moved: Tab jumps about a list or a row of three or more.
  for (const parent of L.all()) {
    const s = getComputedStyle(parent);
    if (!/flex|grid/.test(s.display) || parent.children.length < 3 || out.length >= 20) continue;
    const kids = [...parent.children].filter((el) => L.visible(el) && !/absolute|fixed|sticky/.test(getComputedStyle(el).position) && (el.matches(FOCUS) || el.querySelector(FOCUS)));
    if (kids.length < 3) continue;
    const right = rtl(parent), boxes = kids.map(box);
    const wrong = kids.filter((_, i) => i > 0 && (above(boxes[i], boxes[i - 1]) || before(boxes[i], boxes[i - 1], right)));
    // A grid filled by columns goes back up at each new column, but never over the item before it.
    if (wrong.length >= 1 && !out.some((o) => o.about.selector === L.locate(parent))) add(parent, '2.4.3, 1.3.2', `shows its ${kids.length} items in another order than Tab and a screen reader take them (${s.flexDirection.includes('reverse') ? s.flexDirection : 'order or grid placement'}); check that the order does not matter, or match the document to the screen`, 'review');
  }
  return out;
}
const visualOrder = async (page) => (await inPage(page, orderProblems)).map((o) => finding('visual-order', o.wcag, o.about, o.detail, o.certainty));

// ---------------------------------------------------------------- 1.4.1 colour alone

function colourProblems(L) {
  const out = [];
  const add = (el, detail, certainty) => { if (out.length < 30) out.push({ about: L.about(el), detail, certainty }); };
  const drawn = (el, pseudo) => { const s = getComputedStyle(el, pseudo); return s.content !== 'none' && s.content !== 'normal' && s.content !== '""'; };
  // A link in a sentence with no underline, weight, border, box or icon to tell it from the words around it.
  for (const link of L.all().filter((el) => el.matches('a[href], [role=link]'))) {
    if (!L.visible(link) || L.closest(link, 'nav, [role=navigation], [role=menu], button') || !L.says(link)) continue;
    let block = L.up(link);
    while (block && getComputedStyle(block).display.startsWith('inline')) block = L.up(block);
    if (!block) continue;
    const walker = document.createTreeWalker(block, 4), words = [];
    for (let node = walker.nextNode(); node; node = walker.nextNode()) if (/\p{L}/u.test(node.data) && !L.closest(node.parentElement, 'a, button, script, style') && L.visible(node.parentElement)) words.push(node);
    if (words.map((n) => n.data).join('').replace(/[^\p{L}]/gu, '').length < 20) continue;
    const line = L.lines(L.textNodes(link).length ? link : link.querySelector('*') ?? link)[0];
    const near = words.find((n) => { const r = document.createRange(); r.selectNodeContents(n); return line && [...r.getClientRects()].some((q) => Math.min(q.bottom, line.bottom) - Math.max(q.top, line.top) > line.height * 0.5); });
    if (!near) continue; // on a line of its own
    const shell = [link, ...link.querySelectorAll('*')], text = getComputedStyle(near.parentElement);
    const inner = shell.find((el) => L.textNodes(el).length) ?? link, own = getComputedStyle(inner);
    const marked = shell.some((el) => { const s = getComputedStyle(el); return s.textDecorationLine.includes('underline') || ['Top', 'Bottom', 'Left', 'Right'].some((e) => parseFloat(s[`border${e}Width`]) > 0 && L.rgba(s[`border${e}Color`])[3] > 0) || L.rgba(s.backgroundColor)[3] > 0.05 || s.backgroundImage !== 'none' || s.boxShadow !== 'none' || drawn(el, '::before') || drawn(el, '::after') || el.matches('svg, img, i'); })
      || L.chain(link).slice(1, 4).some((el) => block.contains(el) && el !== block && getComputedStyle(el).textDecorationLine.includes('underline'))
      || own.fontWeight !== text.fontWeight || own.fontStyle !== text.fontStyle || Math.abs(parseFloat(own.fontSize) - parseFloat(text.fontSize)) > 1 || own.fontFamily !== text.fontFamily || own.textTransform !== text.textTransform || own.fontVariantCaps !== text.fontVariantCaps;
    if (marked) continue;
    const value = L.contrast(L.rgba(own.color), L.rgba(text.color));
    if (value >= 3) continue;
    if (own.color === text.color) add(link, 'looks exactly like the text around it, so nobody can tell it is a link; underline it', 'review');
    else add(link, `differs from the text around it by colour alone, and only by ${value.toFixed(2)}:1; underline it`, 'fail');
  }
  // Dots that carry a state by colour: cells of one column with nothing in them but a dot, the same dot in other colours.
  const dotIn = (cell) => {
    if (L.says(cell) || cell.querySelector('img, svg, input, button, a, canvas')) return null;
    const dots = [cell, ...cell.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return el !== cell && el.children.length === 0 && r.width >= 4 && r.width <= 40 && r.height >= 4 && r.height <= 40 && L.rgba(getComputedStyle(el).backgroundColor)[3] > 0.5 && !drawn(el, '::before') && !drawn(el, '::after'); });
    return dots.length === 1 ? dots[0] : null;
  };
  const shape = (el) => { const r = el.getBoundingClientRect(), s = getComputedStyle(el); return `${Math.round(r.width)}x${Math.round(r.height)} ${s.borderRadius} ${s.transform}`; };
  const judge = (dots, where, certain) => {
    if (dots.length < 2 || new Set(dots.map(shape)).size > 1 || new Set(dots.map((d) => getComputedStyle(d).backgroundColor)).size < 2) return;
    add(dots[0], `tells ${where} apart by colour alone (${dots.length} dots of one shape); add a word or another shape`, certain && !dots.some((d) => d.title || d.parentElement?.title) ? 'fail' : 'review');
  };
  for (const table of L.all().filter((el) => el.localName === 'table' && L.visible(el))) {
    const rows = [...table.rows].filter((row) => L.closest(row, 'thead') === null);
    for (let n = 0; n < Math.min(12, rows[0]?.cells.length ?? 0); n += 1) judge(rows.map((row) => row.cells[n] && dotIn(row.cells[n])).filter(Boolean), 'the rows of this column', true);
  }
  // The same in a list, where the words beside the dot may already say it.
  for (const list of L.all().filter((el) => el.children.length >= 3 && !L.closest(el, 'table') && L.visible(el))) {
    const rows = [...list.children].filter((row) => L.visible(row) && L.says(row));
    if (rows.length < 3) continue;
    const dots = rows.map((row) => [...row.querySelectorAll('*')].filter((el) => { const r = el.getBoundingClientRect(); return el.children.length === 0 && !L.says(el) && r.width >= 5 && r.width <= 20 && Math.abs(r.width - r.height) < 2 && L.rgba(getComputedStyle(el).backgroundColor)[3] > 0.5; }));
    if (dots.some((d) => d.length !== 1)) continue;
    const colours = dots.map((d) => getComputedStyle(d[0]).backgroundColor);
    // A colour of its own for each row is a legend, whose words sit beside it; a colour that repeats is a state.
    if (new Set(colours).size === colours.length) continue;
    judge(dots.map((d) => d[0]), 'these entries', false);
  }
  // Rows, cells or entries of one kind where a few have another colour, and no word, sign, weight, line or icon says why.
  const NAMES = { red: 'red|crimson|czerwon\\p{L}*|rot(e[nrms]?)?|rouges?|roj[oa]s?|ross[oaei]', green: 'green|zielon\\p{L}*|grün(e[nrms]?)?|verte?s?|verdes?|verd[ei]', orange: 'orange|amber|pomarańczow\\p{L}*|naranjas?|arancion[ei]', yellow: 'yellow|żółt\\p{L}*|gelb(e[nrms]?)?|jaunes?|amarill[oa]s?|giall[oaei]', blue: 'blue|niebiesk\\p{L}*|blau(e[nrms]?)?|bleue?s?|azul(es)?|blu', purple: 'purple|violet|fioletow\\p{L}*|lila', pink: 'pink|różow\\p{L}*|rosa', grey: 'gr[ea]y|szar\\p{L}*|grau(e[nrms]?)?|gris(es)?|grigi[oaei]?' };
  const hue = (value) => {
    const [r, g, b, a] = L.rgba(value), max = Math.max(r, g, b), d = max - Math.min(r, g, b);
    if (a < 0.05) return '';
    if (d < 12 || (max < 120 && d < 40)) return max > 90 && max < 215 ? 'grey' : 'plain';
    const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
    return h < 16 || h > 335 ? 'red' : h < 42 ? 'orange' : h < 70 ? 'yellow' : h < 170 ? 'green' : h < 262 ? 'blue' : h < 300 ? 'purple' : 'pink';
  };
  const solid = (el) => [el, ...el.querySelectorAll('*')].filter((n) => L.textNodes(n).length && L.visible(n) && !L.closest(n, 'script, style'));
  const STATUS = /cancel|delay|late\b|sold|full\b|closed|open\b|overdue|fail|error|unavail|available|paid|due\b|\bnew\b|\blow\b|high|\bout\b|expired|missing|warning|urgent|busy|free\b|taken|done|total|sum\b|today|current|odwołan|opóźnion|błąd|zamknięt|brak|nowe|razem|suma|dziś|ausgebucht|verspätet|fällt aus|fehler|geschlossen|heute|neu\b|annulé|retard|complet|fermé|cancelad|retrasad|agotad/i;
  const byColour = (items, kind) => {
    if (items.length < 4 || items.length > 200) return;
    const seen = items.map((el) => {
      const texts = solid(el), all = [el, ...el.querySelectorAll('*')], first = getComputedStyle(el);
      return {
        el, count: texts.length,
        ink: texts.map((n) => getComputedStyle(n).color),
        fill: [first.backgroundColor, ...[...el.children].filter((c) => /^t[dh]$/.test(c.localName)).map((c) => getComputedStyle(c).backgroundColor)].filter((c) => L.rgba(c)[3] > 0.05),
        other: [...texts.map((n) => { const s = getComputedStyle(n); return [s.fontWeight, s.fontStyle, s.textDecorationLine, s.fontSize, s.textTransform, s.opacity].join(); }), ...['Top', 'Bottom', 'Left', 'Right'].map((e) => first[`border${e}Style`] + first[`border${e}Width`]), first.outlineStyle, first.backgroundImage,
          all.filter((n) => n.matches('svg, img, i, canvas, input, select, sup')).length, all.filter((n) => n.matches(':checked')).length, all.filter((n) => drawn(n, '::before') || drawn(n, '::after')).length],
        said: [el.textContent, ...all.flatMap((n) => [n.getAttribute('title'), n.getAttribute('aria-label'), n.getAttribute('alt'), n.getAttribute('aria-selected'), n.getAttribute('aria-current')])].join(' ').toLowerCase(),
        cells: texts.map((n) => L.says(n).toLowerCase()),
      };
    });
    // The look most of them share, and those that differ from it.
    const most = (of) => { const n = {}; for (const s of seen) n[of(s)] = (n[of(s)] ?? 0) + 1; return Object.entries(n).sort((a, b) => b[1] - a[1])[0]; };
    const [size] = most((s) => s.count);
    if (size === '0' || seen.filter((s) => String(s.count) === size).length < seen.length * 0.8) return; // not one kind of thing
    const look = (s) => s.ink.join() + '/' + s.fill.join(), [usual, times] = most(look);
    const rest = seen.filter((s) => look(s) === usual), unlike = Map.groupBy(seen.filter((s) => look(s) !== usual), look);
    if (times <= seen.length / 2 || unlike.size > 3) return; // a colour of its own for each is decoration
    for (const few of unlike.values()) unlikeOthers(few, rest, { ...kind, seen, size });
  };
  const unlikeOthers = (few, rest, { seen, size, ...kind }) => {
    const places = few.map((s) => seen.indexOf(s));
    if ((few.length > 2 || places[1] - places[0] === 2) && places.every((p, i) => !i || p - places[i - 1] === places[1] - places[0]) && places.at(-1) + places[1] - places[0] >= seen.length && places[0] < places[1] - places[0]) return; // stripes
    if (few.some((s) => String(s.count) !== size || s.other.join('|') !== rest[0].other.join('|')) || new Set(rest.map((s) => s.other.join('|'))).size > 1) return;
    // A word or sign that these have and the others do not.
    const parts = (text) => new Set(text.match(/\p{L}{2,}|[*†‡✓✔✗✘×▲▼△▽↑↓+\-−–!?()%]/gu) ?? []);
    const others = new Set(rest.flatMap((s) => [...parts(s.said)]));
    if (few.some((s) => STATUS.test(s.said))) return;
    if ([...parts(few[0].said)].some((w) => !others.has(w) && few.every((s) => parts(s.said).has(w)) && (few.length > 1 || !/\p{L}/u.test(w)))) return;
    // A column whose words, or whose size of number, already sets them apart.
    const number = (t) => (/^[^\p{L}:/]*\d[^\p{L}:/]*$/u.test(t) ? Number(t.replace(/[^\d.-]/g, '')) : NaN);
    for (let c = 0; c < Number(size); c += 1) {
      const mine = few.map((s) => s.cells[c]), theirs = rest.filter((s) => s.cells[c] !== undefined).map((s) => s.cells[c]);
      const [a, b] = [mine.map(number), theirs.map(number)];
      if (few.length > 1 && ![...a, ...b].some(Number.isNaN) && (Math.min(...a) > Math.max(...b) || Math.max(...a) < Math.min(...b))) return;
      if (new Set(theirs).size <= theirs.length / 2 && a.every(Number.isNaN) && !mine.some((t) => theirs.includes(t)) && new Set(mine).size <= Math.ceil(mine.length / 2)) return;
    }
    const at = few[0].ink.findIndex((c, i) => c !== rest[0].ink[i]);
    const [mine, usualOne] = at >= 0 ? [few[0].ink[at], rest[0].ink[at]] : [few[0].fill.at(-1) ?? 'transparent', rest[0].fill.at(-1) ?? 'transparent'];
    const tone = hue(mine);
    if (tone === hue(usualOne) && tone !== 'red') return;
    // Told in words ("shown in red"), or by a small swatch of the same colour outside the list.
    const word = NAMES[tone];
    const legend = word && L.leaves().find((n) => !seen.some((s) => s.el.contains(n)) && L.says(n).length < 400 && new RegExp(`(?<!\\p{L})(in|marked|shown|highlighted|colou?red|na|kolor\\p{L}*|en|mit|markiert|surlign\\p{L}*|marcad\\p{L}*)\\s+(in\\s+)?(${word})(?!\\p{L})(?!\\s+(with|and|z|mit|und|et|y)\\b)|(?<!\\p{L})(${word})\\s*(=|:|–|means|indicates|shows|marks|oznacza|bedeutet|signifie|significa|rows?|dates?|days?|text|entries)`, 'iu').test(L.says(n)));
    const swatch = !legend && tone !== 'plain' && L.all().find((n) => !seen.some((s) => s.el.contains(n)) && !n.children.length && !L.says(n) && getComputedStyle(n).backgroundColor === mine && L.visible(n) && n.getBoundingClientRect().width <= 40 && n.getBoundingClientRect().height <= 40 && L.says(L.up(n)));
    const whole = few.every((s) => s.fill.join() !== rest[0].fill.join() || s.ink.every((c, i) => c !== rest[0].ink[i])), pressed = few.some((s) => s.el.matches('a, button, [role=button], [tabindex]') || s.el.querySelector('a, button, input, [role=button]'));
    const neutral = /^(plain|grey|)$/.test(hue(usualOne)), alert = /^(red|green)$/.test(tone) && neutral;
    const near = at >= 0 && L.contrast(L.rgba(mine), L.rgba(usualOne)) < 3; // three times lighter or darker is seen without telling colours apart
    const sure = !pressed && (legend || swatch || (kind.rows && alert && whole && near && few.length > 1 && Number(size) > 1));
    add(few[0].el, `differs from the other ${kind.what} by colour alone (${few.length} of ${seen.length} ${tone === 'plain' ? 'are drawn in another colour' : `are ${tone}`}${legend ? `, which the page explains only as a colour: ${JSON.stringify(L.says(legend).slice(0, 80))}` : ''}), so people who do not see that colour miss what it says; add a word or an icon to each`, sure ? 'fail' : 'review');
  };
  const skip = 'nav, [role=navigation], [role=menu], [role=tablist], header, footer, pre, code';

  for (const table of L.all().filter((el) => el.matches('table, [role=table], [role=grid]') && L.visible(el) && !el.querySelector('table') && !L.closest(el, skip)).slice(0, 10)) {
    const rows = [...table.querySelectorAll('tr, [role=row]')].filter((r) => L.visible(r) && !L.closest(r, 'thead, tfoot') && r.querySelector('td, [role=cell], [role=gridcell]'));
    const days = rows.flatMap((r) => [...r.children]).filter((c) => /^\d{1,2}$/.test(L.says(c)));
    // A calendar: its days are the things of one kind.
    if (days.length >= 14) byColour(days, { what: 'days', rows: false }); else byColour(rows, { what: 'rows', rows: true });

  }
  for (const list of L.all().filter((el) => el.children.length >= 4 && !L.closest(el, 'table, [role=table], [role=grid], svg') && !L.closest(el, skip) && !el.matches('body, main, form, p, tr') && L.visible(el)).slice(0, 60)) {
    const entries = [...list.children].filter((c) => L.visible(c) && L.says(c));
    if (new Set(entries.map((c) => c.localName)).size === 1 && !entries[0].matches('p, h1, h2, h3, h4, section, br')) byColour(entries, { what: 'entries of this list', rows: false });
  }
  // "Fields in red are required", and nothing but the red marks them.
  const COLOUR = '(red|green|orange|yellow|blue|bold red|colou?r|czerwon\\w+|zielon\\w+|kolor\\w*)';
  const says = new RegExp(`\\b(in|marked|highlighted|shown|na|zaznaczon\\w+)\\s+(in\\s+|na\\s+)?${COLOUR}\\b`, 'i');
  for (const note of L.leaves()) {
    const text = L.says(note);
    if (text.length > 200 || !says.test(text) || !/requir|mandator|must|invalid|error|wymagan|obowiązkow|błęd/i.test(text) || /\*|asterisk|gwiazdk/i.test(text)) continue;
    const scope = L.closest(note, 'form') ?? note.parentElement;
    const labels = [...scope.querySelectorAll('label, legend')].filter((l) => L.visible(l));
    const kinds = new Set(labels.map((l) => getComputedStyle(l).color));
    if (labels.length < 2 || kinds.size < 2) continue;
    if (labels.some((l) => /\*|requir|wymagan|optional|opcjon/i.test(L.says(l)))) continue;
    add(note, 'tells people to look for a colour, and the labels differ by nothing else; write "required" or add a mark', 'fail');
  }
  return out;
}
const colourAlone = async (page) => (await inPage(page, colourProblems)).map((o) => finding('colour-alone', '1.4.1', o.about, o.detail, o.certainty));

// ---------------------------------------------------------------- 2.3.1 flashing

/** The area, in CSS px, WCAG calls small enough to be safe: a quarter of a 341 x 256 block. */
const SAFE_AREA = 21_824;

/** How often a large area turns brighter and darker as one in any second, and where. Stripes that slide by do both at once. */
function flashes(frames) {
  const { width, height } = frames[0], cells = width * height, cell = frames[0].cssWidth / width, need = SAFE_AREA / cell / cell;
  const last = new Float64Array(cells), swings = [];
  frames.forEach((frame, n) => {
    const brighter = [], darker = [];
    for (let c = 0; c < cells; c += 1) {
      const now = luminance(frame.data, c * frame.size);
      // A tenth of full brightness, with the darker end under 0.8.
      if (n > 0 && Math.abs(now - last[c]) >= 0.1 && Math.min(now, last[c]) < 0.8) (now > last[c] ? brighter : darker).push(c);
      last[c] = now;
    }
    const [more, less, way] = brighter.length > darker.length ? [brighter, darker, 1] : [darker, brighter, -1];
    if (more.length >= need && less.length < more.length * 0.3 && way !== swings.at(-1)?.way) swings.push({ way, time: frame.time, cells: more });
  });
  let best = 0;
  for (let a = 0, b = 0; b < swings.length; b += 1) { while (swings[b].time - swings[a].time > 1) a += 1; best = Math.max(best, b - a + 1); }
  if (best < 8) return undefined; // four pairs: more than three flashes
  const middle = (of) => (quantile(swings.at(-1).cells.map(of).sort((a, b) => a - b), 0.5) + 0.5) * cell;
  return { perSecond: Math.floor(best / 2), x: middle((i) => i % width), y: middle((i) => Math.floor(i / width)) };
}

const flashing = (page, stop) => withCdp(page, async (cdp) => {
  const out = [];
  // The first screen, then the first screens with something that could flash: a fast endless animation or a moving picture.
  const { spots, start, width } = await inPage(page, (L) => {
    const fast = document.getAnimations().filter((a) => a.playState === 'running' && a.effect?.getComputedTiming().iterations > 2 && a.effect.getComputedTiming().duration <= 1000).map((a) => a.effect.target);
    const moving = L.all().filter((el) => el.matches('video, canvas, img[src*=".gif" i]'));
    const tops = [...fast, ...moving].filter((el) => el && L.visible(el)).map((el) => el.getBoundingClientRect()).filter((r) => r.width * r.height >= 21_824).map((r) => Math.max(0, r.top + scrollY - 40)).filter((y) => y > innerHeight * 0.6);
    return { spots: [0, ...new Set(tops)].slice(0, 3), start: scrollY, width: innerWidth };
  });
  try {
    for (const top of spots) {
      if (stop()) break;
      await scrollTo(page, top);
      const raw = [];
      const take = ({ data, metadata, sessionId }) => { raw.push({ data, time: metadata.timestamp }); cdp.send('Page.screencastFrameAck', { sessionId }).catch(() => undefined); };
      cdp.on('Page.screencastFrame', take);
      await cdp.send('Page.startScreencast', { format: 'png', maxWidth: 160, maxHeight: 160 });
      await sleep(450);
      if (raw.length > 1) await sleep(1_050); // a still page sends one frame; four flashes a second would have sent three by now
      await cdp.send('Page.stopScreencast');
      cdp.off('Page.screencastFrame', take);
      if (raw.length < 8) continue; // a still page sends no frames
      const frames = raw.map(({ data, time }) => ({ ...decodePng(Buffer.from(data, 'base64')), time, cssWidth: width }));
      const same = frames.filter((f) => f.width === frames[0].width && f.height === frames[0].height);
      const hit = flashes(same);
      if (!hit) continue;
      const about = await inPage(page, (L, p) => { const el = L.stack(p.x, p.y)[0] ?? document.body; return L.about(el); }, hit);
      out.push(finding('flashing', '2.3.1', about, `flashes about ${hit.perSecond} times a second over a large area, which can cause a seizure; keep it to three flashes a second or fewer, or do not flash`, 'fail'));
    }
  } finally {
    await scrollTo(page, start).catch(() => undefined);
  }
  return out;
});

export const rules = [
  { id: 'flashing', wcag: '2.3.1', mutates: false, run: within(9_000, flashing) },
  { id: 'contrast-painted', wcag: '1.4.3', mutates: false, run: within(9_000, contrastPainted) },
  { id: 'non-text-contrast', wcag: '1.4.11', mutates: false, run: within(9_000, nonTextContrast) },
  { id: 'visual-order', wcag: '1.3.2', mutates: false, run: visualOrder },
  { id: 'colour-alone', wcag: '1.4.1', mutates: false, run: colourAlone },
  { id: 'text-overlap', wcag: '1.4.12', mutates: false, run: textOverlap },
  { id: 'contrast-states', wcag: '1.4.3', mutates: false, run: within(9_000, contrastStates) }, // the browser pretends; nothing is hovered, and it is put back
  { id: 'focus-contrast', wcag: '1.4.11, 2.4.7', mutates: true, run: within(9_000, focusContrast) }, // and focus-stand-in
  { id: 'other-screens', wcag: '1.4.3, 1.4.10, 1.4.4', mutates: true, run: inTurn(within(9_000, contrastDark), within(9_000, reflowLoss), within(9_000, resizeText)) }, // contrast-dark, reflow-loss, resize-text
];
