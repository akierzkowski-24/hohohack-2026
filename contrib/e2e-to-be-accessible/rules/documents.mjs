// Zero-AI rules for two complaints nothing else here covers: linked PDFs a screen reader cannot use, and motion on scroll.
//
// 'fail' only for what the file itself proves; motion is advice, so always 'review'.
import { inflateSync } from 'node:zlib';
import { inPage } from './content.mjs';

// ---------------------------------------------------------------- reading a PDF

const SPACE = '\\0\\t\\n\\f\\r ';
const TOKEN = new RegExp(`(?:[${SPACE}]|%[^\\r\\n]*)*(<<|>>|\\[|\\]|\\(|<[0-9A-Fa-f${SPACE}]*>|\\/[^${SPACE}/<>\\[\\]()%{}]*|[^${SPACE}/<>\\[\\]()%{}]+|[{}])`, 'y');
const END = Symbol('end');

/** One value at `at.p`: dict → object, name → '/x', string → {s}, reference → {r}, operator → {op}. */
function value(text, at, depth = 0) {
  TOKEN.lastIndex = at.p;
  const token = TOKEN.exec(text)?.[1];
  if (token === undefined || depth > 60) throw new Error('unreadable');
  at.p = TOKEN.lastIndex;
  if (token === '<<' || token === '[') {
    const list = [];
    for (let v; (v = value(text, at, depth + 1)) !== END;) {
      if (v?.op === 'R') { const [r] = list.splice(-2); list.push({ r }); } else list.push(v);
    }
    if (token === '[') return list;
    const dict = {};
    for (let i = 0; i + 1 < list.length; i += 2) dict[String(list[i]).slice(1).replace(/#(\w\w)/g, (_, h) => String.fromCharCode(`0x${h}`))] = list[i + 1];
    return dict;
  }
  if (token === '>>' || token === ']') return END;
  if (token === '(') {
    const from = at.p;
    for (let open = 1; open; at.p++) {
      if (at.p >= text.length) throw new Error('unreadable');
      if (text[at.p] === '\\') at.p++; else if (text[at.p] === '(') open++; else if (text[at.p] === ')') open--;
    }
    return { s: text.slice(from, at.p - 1) };
  }
  if (token[0] === '<') return { s: Buffer.from(token.replace(/[^0-9A-Fa-f]/g, ''), 'hex').toString('latin1') };
  if (token[0] === '/') return token;
  if (/^[+-]?(\d+\.?\d*|\.\d+)$/.test(token)) return Number(token);
  return token === 'true' ? true : token === 'false' ? false : token === 'null' ? null : { op: token };
}

/** The objects of a file as the newest cross-reference chain has them; throws when that cannot be told for certain. */
function open(buffer) {
  const text = buffer.toString('latin1');
  const last = text.lastIndexOf('startxref'), tail = /^startxref\s+(\d+)\s+%%EOF/.exec(text.slice(last, last + 64));
  // Objects after the last %%EOF mean a cut-off update: the catalog found would not be the one in force.
  if (!text.startsWith('%PDF-') || !tail || text.length - last > 1024 || /\d obj\b/.test(text.slice(last))) throw new Error('damaged');
  const xref = new Map(), cache = new Map(), packs = new Map();
  let trailer;

  const object = (offset) => {
    const head = /\s*(\d+)\s+\d+\s+obj/y; head.lastIndex = offset;
    const found = head.exec(text);
    if (!found) throw new Error('damaged');
    const at = { p: head.lastIndex }, body = value(text, at);
    const stream = /\s*stream(\r\n|\n|\r)/y; stream.lastIndex = at.p;
    return { num: Number(found[1]), body, start: stream.exec(text) ? stream.lastIndex : undefined };
  };
  const get = (num) => {
    if (!cache.has(num)) {
      cache.set(num, { body: null }); // a reference to itself ends here
      const entry = xref.get(num);
      if (entry?.at !== undefined) {
        const read = object(entry.at);
        if (read.num !== num) throw new Error('damaged');
        cache.set(num, read);
      } else if (entry) {
        if (!packs.has(entry.in)) {
          const pack = get(entry.in), data = decode(pack).toString('latin1'), at = { p: 0 }, where = new Map();
          for (let i = 0; i < pack.body.N; i++) where.set(value(data, at), value(data, at) + pack.body.First);
          packs.set(entry.in, { data, where });
        }
        const { data, where } = packs.get(entry.in);
        if (!where.has(num)) throw new Error('damaged');
        cache.set(num, { body: value(data, { p: where.get(num) }) });
      }
    }
    return cache.get(num);
  };
  const resolve = (v) => (v?.r !== undefined ? get(v.r).body : v);

  function decode({ body, start }) {
    const length = resolve(body.Length);
    if (start === undefined || !(length >= 0)) throw new Error('damaged');
    let data = buffer.subarray(start, start + length);
    const filters = [resolve(body.Filter) ?? []].flat();
    if (filters.length > 1 || (filters.length && filters[0] !== '/FlateDecode')) throw new Error('unreadable');
    if (filters.length) data = inflateSync(data, { maxOutputLength: 5e7 });
    const parms = [resolve(body.DecodeParms) ?? {}].flat()[0];
    if (!(parms.Predictor > 1)) return data;
    if (parms.Predictor < 10) throw new Error('unreadable');
    const row = parms.Columns ?? 1, out = Buffer.alloc(Math.floor(data.length / (row + 1)) * row);
    for (let y = 0, i = 0; y * row < out.length; y++) {
      const type = data[i++];
      for (let x = 0; x < row; x++) {
        const o = y * row + x, a = x ? out[o - 1] : 0, b = y ? out[o - row] : 0, c = x && y ? out[o - row - 1] : 0;
        const p = a + b - c, near = [a, b, c].reduce((best, n) => (Math.abs(p - n) < Math.abs(p - best) ? n : best));
        out[o] = data[i++] + [0, a, b, (a + b) >> 1, near][type];
      }
    }
    return out;
  }

  const put = (num, entry) => { if (!xref.has(num)) xref.set(num, entry); };
  const section = (offset, seen) => {
    if (seen.has(offset) || seen.size > 50) throw new Error('damaged');
    seen.add(offset);
    const table = /\s*xref/y; table.lastIndex = offset;
    if (!table.test(text)) { // a cross-reference stream
      const read = object(offset), { body } = read;
      if (body?.Type !== '/XRef') throw new Error('damaged');
      const data = decode(read), [w0, w1, w2] = body.W, index = body.Index ?? [0, body.Size];
      let i = 0;
      const field = (width) => { let n = 0; for (let j = 0; j < width; j++) n = n * 256 + data[i++]; return n; };
      for (let s = 0; s < index.length; s += 2) {
        for (let num = index[s]; num < index[s] + index[s + 1]; num++) {
          const type = w0 ? field(w0) : 1, two = field(w1), three = field(w2);
          if (i > data.length) throw new Error('damaged');
          put(num, type === 1 ? { at: two } : type === 2 ? { in: two, index: three } : null);
        }
      }
      return body;
    }
    const head = /\s*(\d+)[ ]+(\d+)/y, line = /\s*(\d{10})\s+\d{5}\s+([nf])/y, free = [];
    let p = table.lastIndex;
    for (let found; (head.lastIndex = p, found = head.exec(text));) {
      p = head.lastIndex;
      for (let i = 0; i < Number(found[2]); i++) {
        line.lastIndex = p;
        const entry = line.exec(text);
        if (!entry) throw new Error('damaged');
        p = line.lastIndex;
        const num = Number(found[1]) + i;
        if (entry[2] === 'n') put(num, { at: Number(entry[1]) }); else free.push(num);
      }
    }
    const word = /\s*trailer/y; word.lastIndex = p;
    if (!word.test(text)) throw new Error('damaged');
    const dict = value(text, { p: word.lastIndex });
    // A hybrid file lists its packed objects as free in the table, so its stream is read before those.
    if (dict.XRefStm !== undefined) section(dict.XRefStm, seen);
    for (const num of free) put(num, null);
    return dict;
  };
  const seen = new Set();
  for (let offset = Number(tail[1]); offset !== undefined;) {
    const dict = section(offset, seen);
    trailer ??= dict;
    offset = dict.Prev;
  }
  return { trailer, resolve, decode, get, numbers: () => [...xref.keys()] };
}

/** Do the pages hold nothing but pictures? False at the first sign of text or of much drawing. */
function onlyPictures({ resolve, decode, get }, first, late) {
  let pictures = 0, paint = 0, pages = 0;
  const text = (content, resources, depth) => {
    const at = { p: 0 }, operands = [];
    while (/\S/.test(content.slice(at.p, at.p + 4096))) {
      let v;
      try { v = value(content, at); } catch { return true; } // unreadable content proves nothing
      if (v?.op === undefined) { operands.push(v); continue; }
      if (['Tj', 'TJ', "'", '"'].includes(v.op) && operands.flat().some((o) => o?.s?.length)) return true;
      if (['S', 's', 'f', 'F', 'f*', 'B', 'B*', 'b', 'b*', 'sh'].includes(v.op) && ++paint > 50) return true; // text drawn as outlines is not a picture
      if (v.op === 'BI') {
        const end = /[\0\t\n\f\r ]EI(?![^\0\t\n\f\r ])/g; end.lastIndex = at.p;
        if (!end.exec(content)) return true;
        at.p = end.lastIndex; pictures++;
      }
      if (v.op === 'Do') {
        const ref = resolve(resources?.XObject)?.[String(operands.at(-1)).slice(1)];
        if (ref?.r === undefined) return true;
        const body = resolve(ref);
        if (body?.Subtype === '/Image') pictures++;
        else if (depth > 5 || body?.Subtype !== '/Form') return true;
        else if (text(decode(get(ref.r)).toString('latin1'), resolve(body.Resources) ?? resources, depth + 1)) return true;
      }
      operands.length = 0;
    }
    return false;
  };
  const walk = (ref, inherited, depth) => {
    const node = resolve(ref);
    if (!node || depth > 40 || late()) return false;
    const resources = resolve(node.Resources) ?? inherited;
    if (node.Kids) return resolve(node.Kids).every((kid) => walk(kid, resources, depth + 1));
    pages++;
    if ((resolve(node.Annots) ?? []).some((a) => ['/FreeText', '/Widget'].includes(resolve(a)?.Subtype))) return false;
    const parts = [node.Contents ?? []].flatMap((c) => (Array.isArray(resolve(c)) ? resolve(c) : [c]));
    const before = pictures, drawn = paint;
    if (text(parts.map((c) => decode(get(c.r)).toString('latin1')).join('\n'), resources, 0)) return false;
    return pictures > before || paint === drawn; // a page of drawings with no picture is something else
  };
  return walk(first, undefined, 0) && pages > 0 && pictures > 0;
}

/** What a screen reader gets from a file: 'untagged', 'scan', 'scan?' (tagged, with descriptions), 'unnamed', or nothing. */
export function inspect(buffer, late = () => false) {
  try {
    const file = open(buffer), { trailer, resolve } = file;
    if (trailer.Encrypt !== undefined) return;
    const catalog = resolve(trailer.Root);
    if (catalog?.Type !== '/Catalog') return;
    const tree = catalog.StructTreeRoot, tagged = tree !== undefined && tree !== null;
    if (tagged && !resolve(tree)) return;
    let pictures = false;
    try { pictures = onlyPictures(file, catalog.Pages, late); } catch { /* the pages cannot be read; the tags still can */ }
    if (pictures) {
      const described = tagged && file.numbers().some((n) => { const b = file.get(n).body; return b?.Alt?.s?.length > 2 || b?.ActualText?.s?.length > 2; });
      return { fault: described ? 'scan?' : 'scan' };
    }
    if (!tagged) return { fault: 'untagged' };
    const words = (s) => /[^\0\s\xfe\xff]/.test(s ?? '');
    let title = words(resolve(resolve(trailer.Info)?.Title)?.s);
    if (!title && catalog.Metadata) title = /<dc:title>[\s\S]*?<rdf:li[^>]*>\s*[^<\s]/.test(file.decode(file.get(catalog.Metadata.r)).toString('latin1'));
    const lacks = [!words(resolve(catalog.Lang)?.s) && 'language', !title && 'title'].filter(Boolean);
    return { fault: lacks.length ? 'unnamed' : undefined, lacks };
  } catch { /* damaged, or beyond this reader: nothing is proven */ }
}

// ---------------------------------------------------------------- pdf-tags

/** Links that look like a PDF of this site, the ones a visitor is most likely to use first. Runs in the page. */
function pdfLinks(k) {
  const base = (host) => {
    const parts = host.replace(/^www\./, '').split('.');
    if (/^[\d.]+$/.test(host) || parts.length < 3) return parts.join('.');
    // shortcut: a guess at the public suffix (co.uk, gov.pl), a suffix list when a site is misjudged
    return parts.slice(parts.at(-1).length === 2 && /^(co|com|org|net|gov|ac|edu)$/.test(parts.at(-2)) ? -3 : -2).join('.');
  };
  const site = base(location.hostname);
  const found = new Map();
  for (const a of k.$$('a[href]')) {
    let url;
    try { url = new URL(a.getAttribute('href'), document.baseURI); } catch { continue; }
    url.hash = '';
    if (!/^https?:$/.test(url.protocol) || (url.hostname !== site && !url.hostname.endsWith(`.${site}`))) continue;
    const named = /\.pdf$/i.test(url.pathname) || a.type === 'application/pdf';
    if (!named && !/\bPDF\b/.test(`${a.textContent} ${a.getAttribute('aria-label') ?? ''}`)) continue;
    // Links in closed accordions count too, after the ones on screen.
    const seen = a.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && a.getClientRects().length;
    const rank = (seen ? 16 : 0) + (named ? 4 : 0) + (a.closest('main, [role=main]') ? 2 : 0) - (a.closest('footer, nav, aside, header') ? 3 : 0);
    if (!found.has(url.href)) found.set(url.href, { url: url.href, rank, a });
  }
  return [...found.values()].sort((x, y) => y.rank - x.rank).slice(0, 3).map(({ url, a }) => {
    k.findings.length = 0;
    k.add('1.3.1', a, url);
    const { selector, element } = k.findings[0];
    return { url, selector, element, site };
  });
}

const FAULTS = {
  untagged: ['fail', 'has no tags, so a screen reader gets no headings, lists or tables and may read the text in the wrong order; export it again as a tagged PDF (PDF/UA), or publish the same content as a web page'],
  scan: ['fail', 'is only pictures of pages with no text, so a screen reader reads nothing at all; publish the original as a tagged PDF or a web page, or run text recognition on the scan, then tag and check it'],
  'scan?': ['review', 'is only pictures of pages with no real text; its tags hold some descriptions, so check by ear that they say everything the pictures do, or publish the text itself'],
  unnamed: ['review'],
};

const unnamed = (lacks) => `does not set its document ${lacks.join(' or ')}, so a screen reader may ${lacks.map((l) => (l === 'language' ? 'read it with the wrong voice' : 'announce a file name')).join(' or ')}; set ${lacks.length > 1 ? 'them' : 'it'} in the document properties`;

async function pdfTags(page, { signal } = {}) {
  const findings = [], started = Date.now(), late = () => signal?.aborted || Date.now() - started > 22_000;
  const links = await inPage(page, `(k) => (${pdfLinks})(k)`);
  const files = [];
  const fetched = await Promise.all(links.map(async (link) => {
    if (late()) return {};
    try {
      const response = await page.context().request.get(link.url, { timeout: 12_000 });
      const host = new URL(response.url()).hostname;
      if (!response.ok() || (host !== link.site && !host.endsWith(`.${link.site}`)) || Number(response.headers()['content-length']) > 10_485_760) return {};
      const body = await response.body();
      return body.length <= 10_485_760 && body.subarray(0, 5).toString() === '%PDF-' ? { ...link, body } : {};
    } catch (error) {
      if (/Timeout/i.test(error.message)) findings.incomplete = true;
      return {};
    }
  }));
  for (const file of fetched.filter((f) => f.body)) {
    if (late()) { findings.incomplete = true; break; }
    files.push({ ...file, ...inspect(file.body, late) });
  }
  for (const [fault, [certainty, what]] of Object.entries(FAULTS)) {
    const bad = files.filter((f) => f.fault === fault);
    if (!bad.length) continue;
    const name = decodeURI(new URL(bad[0].url).pathname.split('/').pop()).slice(0, 60);
    const said = fault === 'unnamed' ? unnamed([...new Set(bad.flatMap((f) => f.lacks))]) : what;
    findings.push({ rule: 'pdf-tags', wcag: '1.3.1', selector: bad[0].selector, element: bad[0].element, certainty, detail: `the PDF ${JSON.stringify(name)}${bad.length > 1 ? ` (and ${bad.length - 1} more of the ${files.length} checked)` : ''} ${said}` });
  }
  return findings;
}

// ---------------------------------------------------------------- scroll-motion

/** Keeps the large elements and says where each one is, apart from where layout puts it. Runs in the page. */
function watchBoxes() {
  const least = 0.04 * innerWidth * innerHeight;
  const up = (el, test) => { for (let n = el; n && n !== document.body; n = n.parentElement) if (test(n)) return true; return false; };
  // Carousels move by the clock or by their own buttons.
  const sideways = (n) => n.matches('[aria-roledescription=carousel], [class*=carousel i], [class*=swiper i], [class*=slick-], [class*=slider i], marquee') || (n.scrollWidth > n.clientWidth * 1.3 && getComputedStyle(n).overflowX !== 'visible');
  const paints = (el) => el.textContent.trim() || el.matches('img, svg, video, canvas, picture') || el.querySelector('img, svg, video, canvas') || getComputedStyle(el).backgroundImage !== 'none';
  const els = [...document.body.querySelectorAll('*')].filter((el) => {
    const b = el.getBoundingClientRect(), w = el.offsetWidth ?? b.width, h = el.offsetHeight ?? b.height;
    return w * h >= least && w >= 150 && h >= 60 && h < innerHeight * 3 && !el.parentElement.closest('svg') && paints(el) && !up(el, sideways);
  }).slice(0, 400);
  const pinned = (el) => { let how = ''; up(el, (n) => { const p = getComputedStyle(n).position; if (p === 'sticky') how = p; else if (p === 'fixed') how ||= p; return how === 'sticky'; }); return how; };
  const sample = () => els.map((el) => {
    const b = el.getBoundingClientRect(), s = getComputedStyle(el);
    let x = 0, y = 0;
    for (let n = el; n instanceof HTMLElement; n = n.offsetParent) { x += n.offsetLeft; y += n.offsetTop; }
    const html = el instanceof HTMLElement;
    const m = new DOMMatrix(s.transform === 'none' ? undefined : s.transform);
    const placed = /relative|absolute/.test(s.position);
    // What is fixed is measured on the screen: parallax layers are often fixed and moved by script.
    const how = pinned(el), fixed = how === 'fixed';
    return {
      v: [fixed ? b.left + b.width / 2 : html ? b.left + b.width / 2 + scrollX - x - el.offsetWidth / 2 : 0, fixed ? b.top + b.height / 2 : html ? b.top + b.height / 2 + scrollY - y - el.offsetHeight / 2 : 0,
        html ? b.width - el.offsetWidth : 0, html ? b.height - el.offsetHeight : 0,
        Math.atan2(m.b, m.a) * 180 / Math.PI + (parseFloat(s.rotate) || 0), placed && !fixed ? parseFloat(s.top) || 0 : 0, placed && !fixed ? parseFloat(s.left) || 0 : 0,
        s.backgroundImage.includes('url(') ? parseFloat(s.backgroundPositionY) || 0 : 0],
      top: b.top, on: b.width > 0 && b.bottom > 0 && b.top < innerHeight && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }),
      how, text: el.textContent.length,
    };
  });
  // Scrolls and watches every frame: a part that travels is seen half way, one that only jumps into place is not.
  const box = (el) => { const b = el.getBoundingClientRect(); return [b.left + b.width / 2 + scrollX, b.top + b.height / 2 + scrollY, b.width, b.height]; };
  const glide = async (top) => {
    const frames = [els.map(box)], from = performance.now();
    scrollTo({ top, behavior: 'instant' });
    do { await new Promise(requestAnimationFrame); frames.push(els.map(box)); } while (performance.now() - from < 600);
    return els.map((el, i) => frames.some((f) => f[i].some((n, k) => Math.abs(n - frames[0][i][k]) > 3 && Math.abs(n - frames.at(-1)[i][k]) > 3)));
  };
  window.__moving = { els, sample, glide };
  return els.map((el) => {
    const s = getComputedStyle(el);
    return s.backgroundAttachment.includes('fixed') && s.backgroundImage.includes('url(') && el.offsetHeight < innerHeight * 1.5 && document.documentElement.scrollHeight > innerHeight * 1.5;
  });
}

/** The biggest change between two places of one element: pixels, or degrees for the turn. */
const moved = (a, b) => Math.max(...a.v.map((n, i) => Math.abs(n - b.v[i])));

const MOTION = {
  linked: 'move at a different speed than the page while it scrolls (parallax, zoom or spin tied to scrolling)',
  window: 'are a window onto a picture that stays still while the page scrolls over it (parallax)',
  entry: 'slide, zoom or turn into place when scrolled into view',
};

async function scrollMotion(page, { signal } = {}) {
  const findings = [], started = Date.now(), late = (ms = 22_000) => signal?.aborted || Date.now() - started > ms;
  const stop = () => Object.assign(findings, { incomplete: true });
  if (signal?.aborted) return stop();
  const hold = (route) => (route.request().method() === 'GET' ? route.fallback() : route.abort());
  await page.route('**/*', hold);
  try {
    // Many pages ask for the preference only as they load.
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.reload({ waitUntil: 'load', timeout: 8_000 }).catch(() => { findings.incomplete = true; });
    await page.waitForTimeout(1_000);
    const [height, view] = await page.evaluate(() => [document.documentElement.scrollHeight, innerHeight]);
    if (height < view + 200) return findings;
    const windows = await page.evaluate(watchBoxes);
    const sample = () => page.evaluate(() => window.__moving.sample());
    const to = async (y, wait) => { await page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y); await page.waitForTimeout(wait); return sample(); };
    const first = await sample();
    await page.waitForTimeout(1_200);
    const again = await sample();
    const clock = first.map((s, i) => moved(s, again[i]) > 2 || s.how === 'sticky'); // moves with nobody scrolling, or sticks on purpose
    const kinds = windows.map((w) => (w ? 'window' : undefined));

    // Entry: once down the page, before anything else has revealed it.
    const entry = new Set(), glided = new Set();
    for (let y = view * 0.6, i = 0; y < height && i < 12; y += view * 0.6, i++) {
      if (late(12_000)) { findings.incomplete = true; break; }
      (await page.evaluate((top) => window.__moving.glide(top), y)).forEach((g, j) => { if (g) glided.add(j); });
      const now = await sample();
      if (i === 0 && (await page.evaluate(() => scrollY)) === 0) return stop(); // the page holds its scroll
      now.forEach((s, j) => {
        clock[j] ||= s.how === 'sticky';
        if (!clock[j] && !s.how && !first[j].how && s.on && first[j].text === s.text && moved(first[j], s) >= 20) entry.add(j);
      });
    }

    // shortcut: the first 6000-7000 px only, to stay inside the time limit.
    // Linked: over 150 px, half way and back. Only what follows the scroll is half done half way and repeats itself; a switch is not.
    for (let y = 0, i = 0; y < height - view && i < 10; y += view * 0.9, i++) {
      if (late()) { findings.incomplete = true; break; }
      const a = await to(y, 180), half = await to(y + 75, 180), b = await to(y + 150, 180), back = await to(y, 180);
      a.forEach((s, j) => {
        clock[j] ||= s.how !== b[j].how || s.how === 'sticky'; // stuck by a script once it gets there
        const change = moved(s, b[j]), same = Math.max(4, change * 0.3);
        if (clock[j] || !(s.on || b[j].on) || change < 10 || s.text !== b[j].text || moved(s, back[j]) > same) return;
        if (moved(half[j], { v: s.v.map((n, i) => (n + b[j].v[i]) / 2) }) > same) return;
        // A part that keeps its place, or a fixed one that goes exactly with the page, is not parallax.
        if (s.how ? Math.abs(b[j].top - s.top + 150) < 4 : Math.abs(s.top - b[j].top) < 4) clock[j] = !s.how;
        else kinds[j] = 'linked';
      });
    }
    for (const j of entry) if (glided.has(j)) kinds[j] ??= 'entry';
    clock.forEach((c, j) => { if (c && kinds[j] !== 'window') kinds[j] = undefined; });

    const found = await inPage(page, `(k, kinds) => {
      const { els } = window.__moving;
      const flagged = els.filter((el, i) => kinds[i]);
      return els.flatMap((el, i) => {
        if (!kinds[i] || flagged.some((other) => other !== el && other.contains(el))) return [];
        k.findings.length = 0;
        k.add('2.3.3', el, kinds[i], 'review');
        return [{ kind: kinds[i], selector: k.findings[0].selector, element: k.findings[0].element }];
      });
    }`, kinds);
    for (const [kind, what] of Object.entries(MOTION)) {
      const list = found.filter((f) => f.kind === kind);
      if (list.length) findings.push({ rule: 'scroll-motion', wcag: '2.3.3', selector: list[0].selector, element: list[0].element, certainty: 'review', detail: `${list.length > 1 ? `this and ${list.length - 1} more large parts` : 'a large part of the page'} still ${what}, although the visitor asked for less motion, which can cause dizziness and nausea; turn the effect off inside @media (prefers-reduced-motion: reduce) and in any script that runs it` });
    }
    return findings;
  } finally {
    await page.unroute('**/*', hold).catch(() => {});
    await page.emulateMedia({ reducedMotion: null }).catch(() => {});
  }
}

export const rules = [{ id: 'pdf-tags', wcag: '1.3.1', mutates: false, run: pdfTags }];
/** Level AAA, so strict.mjs lists it as advice. */
export const strictRules = [{ id: 'scroll-motion', wcag: '2.3.3', mutates: true, run: scrollMotion }];
