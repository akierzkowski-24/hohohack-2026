// Zero-AI rules on what a screen reader or voice control user is told against what is shown: headings that only look the part,
// pictures that say nothing, names out of the code, words in another language.
//
// 'fail' is kept for what the page itself proves; everything that rests on a guess is 'review'.
import { inPage, rules as contentRules } from './content.mjs';
import { pastBanner } from './looks.mjs';
import { moment } from './moments.mjs';

// What the rules below share on top of the kit of content.mjs. Runs in the page.
function more(k) {
  const { clean, add, $$, locate, targets, words, findings } = k;
  const started = performance.now();
  /** True when the rule must stop with what it has. */
  const late = () => { if (performance.now() - started < 12_000) return false; findings.incomplete = true; return true; };
  const styles = new Map();
  const css = (el) => { if (!styles.has(el)) styles.set(el, getComputedStyle(el)); return styles.get(el); };
  const seen = (el) => { const b = el.getBoundingClientRect(); return b.width > 1 && b.height > 1 && el.checkVisibility({ visibilityProperty: true, opacityProperty: true }); };
  /** The text CSS adds, as the accessibility tree has it: nothing for a picture or an empty alternative (`content: "x" / ""`). */
  const drawn = (el, which) => { const c = getComputedStyle(el, which).content; return /^"/.test(c) ? (/ \/ "(.*)"$/.exec(c)?.[1] ?? c.slice(1, -1)) : ''; };
  /** Everything a screen reader is told inside an element. `closed` also reads what is hidden, for menus not opened yet. */
  const said = (el, closed = false) => {
    if (el.nodeType === 3) return el.textContent;
    if (el.nodeType !== 1 || /^(script|style|template|noscript)$/.test(el.localName) || el.getAttribute('aria-hidden') === 'true') return '';
    if (!closed && css(el).display !== 'contents' && !el.checkVisibility({ visibilityProperty: true })) return '';
    const label = clean(targets(el, 'aria-labelledby').map((t) => t.textContent).join(' ')) || clean(el.getAttribute('aria-label'));
    if (label) return ` ${label} `;
    if (el.localName === 'img') return ` ${el.getAttribute('alt') ?? el.getAttribute('title') ?? ''} `;
    if (el.localName === 'svg') return ` ${[...el.querySelectorAll('title, text')].map((t) => t.textContent).join(' ')} `;
    if (/^(input|select|textarea)$/.test(el.localName)) return ` ${el.value ?? ''} `;
    const gap = css(el).display.startsWith('inline') ? '' : ' ';
    return gap + drawn(el, '::before') + [...(el.shadowRoot ?? el).childNodes].map((n) => said(n, closed)).join('') + drawn(el, '::after') + gap;
  };
  const told = (el, closed) => clean(said(el, closed));
  /** What a picture shows, so two can be told apart; '' when the element draws none. */
  const picture = (el) => {
    if (el.localName === 'img') return (el.currentSrc || el.getAttribute('src') || el.dataset.src || el.dataset.lazyloadSrc || '').slice(-200);
    if (el.localName === 'svg') return el.innerHTML.replace(/\s+| id="[^"]*"/g, '').slice(0, 600);
    if (el.childElementCount || clean(el.textContent)) return '';
    for (const which of [null, '::before', '::after']) {
      const s = which ? getComputedStyle(el, which) : css(el);
      const image = [s.backgroundImage, s.maskImage, which ? s.content : 'none'].find((v) => /url\(/.test(v ?? ''));
      if (image) return `${image.slice(-200)} ${s.backgroundPosition}`;
      if (which && /[^\s"]/.test(s.content) && !/^(none|normal)$/.test(s.content) && !/[\p{L}\p{N}]/u.test(s.content)) return s.content;
    }
    return '';
  };
  const pictures = (el) => [el, ...$$('img, svg, i, span, div', el)].filter((p) => !p.parentElement?.closest('svg') && picture(p) !== '');
  const component = (el) => [el, el.parentElement].map((e) => `${e?.localName}.${[...(e?.classList ?? [])].filter((c) => !/\d{2}/.test(c)).sort().join('.')}`).join('<');
  const piles = new Map();
  /** One finding for each cause: the first element stands for the others of its pile. 'repeat' fails when two or more texts share it. */
  const pile = (key, wcag, el, detail, certainty = 'fail') => { if (!piles.has(key)) piles.set(key, []); piles.get(key).push({ wcag, el, detail, certainty }); };
  const report = (max = 8) => {
    const all = [...piles.values()].map((list) => {
      const first = list.find((f) => f.certainty === 'fail') ?? list[0];
      const often = new Set(list.map((f) => clean(f.el.textContent))).size > 1;
      return { ...first, certainty: first.certainty === 'repeat' ? (often ? 'fail' : 'review') : first.certainty, count: new Set(list.map((f) => f.el)).size };
    });
    all.sort((a, b) => (a.certainty === 'fail' ? 0 : 1) - (b.certainty === 'fail' ? 0 : 1) || b.count - a.count);
    for (const f of all.slice(0, max)) add(f.wcag, f.el, f.detail + (f.count > 1 ? ` (and ${f.count - 1} more like it)` : ''), f.certainty);
  };
  const quote = (text, max = 60) => JSON.stringify(clean(text).slice(0, max));
  const plain = (text) => words(text).join(' ');
  return { ...k, late, css, seen, drawn, told, picture, pictures, component, pile, report, quote, plain, locate };
}

const scrolled = new WeakSet();
/** Down the page and back once, since much is loaded or faded in only when it comes into view. */
async function wake(page) {
  if (scrolled.has(page)) return;
  scrolled.add(page);
  const [from, height] = await page.evaluate(() => [scrollY, document.documentElement.scrollHeight]);
  const to = (y) => page.evaluate((top) => scrollTo({ top, behavior: 'instant' }), y);
  for (let y = 0, i = 0; y < height && i < 25; y += Math.max(600, height / 25), i++) { await to(y); await page.waitForTimeout(80); }
  await to(from);
  await page.waitForTimeout(300);
}

const run = (page, read, arg) => inPage(page, `(k, arg) => { const m = (${more})(k); (${read})(m, arg); return { list: k.findings, incomplete: k.findings.incomplete }; }`, arg);
const reading = (id, wcag, read, arg) => ({
  id, wcag, mutates: false,
  run: async (page, { signal } = {}) => {
    if (signal?.aborted) return Object.assign([], { incomplete: true });
    await wake(page);
    const { list, incomplete } = await run(page, read, arg);
    return Object.assign(list.map((f) => ({ rule: id, ...f })), incomplete ? { incomplete } : {});
  },
});

// ---------------------------------------------------------------- Text that looks and works like a heading

function headings(k) {
  const { $$, css, clean, words, shown, painted, seen, ownText, late, pile, report, quote, component, told, targets } = k;
  const HEADING = 'h1, h2, h3, h4, h5, h6, [role=heading]';
  const NOT = `${HEADING}, a, button, label, summary, legend, caption, table, dt, dd, figcaption, blockquote, header, [role=banner], [role=button], [role=link], [role=tab], [role=table], [role=grid], [role=menu], [role=listbox], [role=option], [aria-hidden=true], svg, select, script, style, noscript, code, pre, address, [class*=breadcrumb i]`;
  const PERSON = /(^|[-_\s])(reviews?|comments?|author|testimonials?|ratings?|opini\w*|user|price|badge|alert|byline)([-_\s]|$)/i;
  const LETTERS = /\p{L}/gu;
  const holder = (el) => { let e = el; while (e.childElementCount === 1 && ownText(e) === '') e = e.firstElementChild; return e; };
  const look = (el) => { const s = css(holder(el)); return { size: Number.parseFloat(s.fontSize), weight: Number(s.fontWeight), family: s.fontFamily, upper: s.textTransform === 'uppercase' || /^[^\p{Ll}]*\p{Lu}{4}[^\p{Ll}]*$/u.test(el.textContent) }; };
  const real = $$(HEADING).filter((el) => clean(el.textContent) && painted(el) && shown(el)).map((el) => ({ el, ...look(el) }));

  const texts = $$('p, div, span, strong, b, em, li').filter((el) => ownText(el) !== '');
  const sizes = new Map(); // size -> letters: the most used is the body text
  for (const el of texts) { const size = Number.parseFloat(css(el).fontSize); sizes.set(size, (sizes.get(size) ?? 0) + ownText(el).length); }
  const base = [...sizes].sort((a, b) => b[1] - a[1])[0]?.[0] ?? 16;

  const block = (el) => !css(el).display.startsWith('inline') && css(el).display !== 'contents';
  const beside = (node, way) => { let n = node[way]; while (n && (n.nodeType === 8 || (n.nodeType === 3 && clean(n.textContent) === '') || (n.nodeType === 1 && (!seen(n) && n.localName !== 'br')))) n = n[way]; return n; };
  const breaks = (n) => !n || (n.nodeType === 1 && (n.localName === 'br' || block(n)));
  const inRow = (el) => {
    for (let n = el, i = 0; n.parentElement && n !== document.body && i < 8; n = n.parentElement, i += 1) {
      const box = n.getBoundingClientRect();
      if (box.width < innerWidth * 0.4 && [...n.parentElement.children].filter((o) => o.localName === n.localName && seen(o) && Math.abs(o.getBoundingClientRect().top - box.top) < 4).length >= 3) return true;
    }
    return false;
  };
  for (const el of texts) {
    if (late()) break;
    const text = clean(el.textContent), count = words(text).length;
    if (text.length < 3 || text.length > 100 || count > 14 || (text.match(LETTERS)?.length ?? 0) < text.length * 0.5 || /[,;:]$|^["“„«(*]|[.…]$/.test(text) && !(text.endsWith('.') && count <= 6)) continue;
    if (el.closest(NOT) || [el, el.parentElement, el.parentElement.parentElement].some((e) => PERSON.test(`${e?.className} ${e?.getAttribute('itemprop')}`)) || !painted(el) || css(el).cursor === 'pointer') continue; // a hand over it: a control, not a title
    // Alone on its line, and the largest box that holds nothing else.
    let unit = el, alone = true;
    for (;;) {
      if (!block(unit) && !(breaks(beside(unit, 'previousSibling')) && breaks(beside(unit, 'nextSibling')))) { alone = false; break; }
      const up = unit.parentElement;
      if (!up || up === document.body || clean(up.innerText) !== clean(el.innerText) || up.querySelector('img, svg, input')) break;
      unit = up;
    }
    if (!alone) continue;
    let next = unit.nextElementSibling;
    while (next && (next.localName === 'br' || !seen(next))) next = next.nextElementSibling;
    const box = el.getBoundingClientRect();
    if (!next || next.matches(HEADING) || next.getBoundingClientRect().top < box.bottom - 4) continue;
    const under = clean(next.innerText), links = next.matches('a') ? $$(':scope > a', next.parentElement).length : $$('a[href], button', next).length;
    const heads = links >= 2 ? 'links' : words(under).length >= 8 ? 'text' : $$('li, img', next).length >= 2 ? 'items' : '';
    if (!heads || /^["“„«]/.test(under) || next.matches('input, select, textarea, form') || $$('input:not([type=checkbox]):not([type=radio]):not([type=hidden]), select, textarea', next).length) continue;
    // A line under a heading is its subtitle, and one over a larger heading its kicker.
    let last = unit.previousElementSibling;
    while (last && !seen(last)) last = last.previousElementSibling;
    const own = look(el);
    if (last && real.some((h) => h.el === last || (last.contains(h.el) && clean(last.innerText).endsWith(clean(h.el.innerText))))) continue;
    if (real.some((h) => next.contains(h.el) && h.size >= own.size && under.startsWith(clean(h.el.innerText)))) continue;
    if (!shown(el)) continue;
    // Its group already carries these words.
    const group = el.closest('nav, section, [role=group], [role=region], [role=navigation], [role=list]');
    if ([group, next].some((g) => g && (targets(g, 'aria-labelledby').some((t) => t === el || t.contains(el) || el.contains(t)) || clean(g.getAttribute('aria-label')).toLowerCase().includes(text.toLowerCase())))) continue;

    const body = look($$('*', next).find((e) => ownText(e) !== '' && seen(e)) ?? next);
    const stands = own.size >= body.size * 1.12 || (own.weight >= 600 && body.weight < 600) || (own.upper && !body.upper);
    const twin = real.find((h) => Math.abs(h.size - own.size) < 0.6 && h.weight === own.weight && h.family === own.family && h.upper === own.upper);
    const smallest = real.reduce((a, h) => (h.size < (a?.size ?? 1e9) ? h : a), null);
    const larger = smallest && own.size >= base * 1.3 && own.size >= smallest.size && own.weight >= 600;
    const px = `${Math.round(own.size)} px${own.weight >= 600 ? ' bold' : ''}`;
    const advice = 'so a screen reader user moving from heading to heading passes over it; use <h2> to <h6>';
    if (twin && stands && (own.size >= base * 1.15 || own.weight >= 600)) pile(component(el), '1.3.1', el, `is drawn like the heading ${quote(twin.el.innerText, 40)} (${px}) and heads what is under it, but is a <${el.localName}>, ${advice}`, el.closest('li') ? 'repeat' : 'fail');
    else if (larger && stands) pile(component(el), '1.3.1', el, `is larger than real headings of this page (${px}; ${quote(smallest.el.innerText, 40)} is ${Math.round(smallest.size)} px) and heads what is under it, but is a <${el.localName}>, ${advice}`, el.closest('li') ? 'review' : 'fail');
    // A bold first line no larger than the text under it, in one of a row of small cards, may be just the start of that text.
    else if (stands && heads === 'text' && own.size < body.size * 1.12 && inRow(unit)) pile(`${component(el)} card`, '1.3.1', el, `is the ${px} first line of a small card, no larger than the text under it; if it is the title of that text, make it a heading (<h2> to <h6>) instead of a <${el.localName}>`, 'review');
    else if (stands && !el.closest('li')) pile(`${component(el)} title`, '1.3.1', el, `is the ${px} title of the ${heads === 'text' ? 'text' : `${heads} below`} but is a <${el.localName}>, ${advice}`, 'repeat');
  }
  report();
}

// ---------------------------------------------------------------- Pictures that say something, and are not said

function silentPictures(k) {
  const { $$, css, clean, words, seen, told, picture, pictures, late, pile, report, quote, component, plain } = k;
  const small = (el, max = 48) => { const b = el.getBoundingClientRect(); return b.width >= 6 && b.height >= 6 && b.width <= max && b.height <= max; };
  const label = (el) => `${el.className?.baseVal ?? el.className} ${el.getAttribute('data-icon') ?? ''} ${el.localName === 'img' ? picture(el).split('/').pop() : ''} ${el.querySelector?.('use')?.getAttribute('href') ?? ''}`;

  // The page's own words for a picture, in an attribute no screen reader knows.
  const MISTYPED = ['arialabel', 'aria_label', 'aria-lable', 'aria-labe', 'aria-lebel', 'aria-text', 'aria-title', 'aria-alt'];
  const TOOLTIP = ['data-tooltip', 'data-original-title', 'data-bs-title', 'data-tippy-content', 'data-tooltip-content'];
  for (const el of $$([...MISTYPED, ...TOOLTIP].map((a) => `[${a}]`).join())) {
    const attribute = [...MISTYPED, ...TOOLTIP].find((a) => el.hasAttribute(a)), text = clean(el.getAttribute(attribute));
    if (!/\p{L}{2}/u.test(text) || /[<{_#]/.test(text) || !seen(el) || told(el) !== '' || !pictures(el).some((p) => small(p, 200) && seen(p)) || el.closest('[aria-hidden=true], a[aria-label], button[aria-label]')) continue;
    let around = el;
    for (let i = 0; i < 6 && around.parentElement && around.parentElement !== document.body && words(told(around)).length < 3; i++) around = around.parentElement;
    if (plain(told(around)).includes(plain(text)) || plain(told(around.parentElement ?? around)).includes(plain(text))) continue;
    const typo = MISTYPED.includes(attribute);
    pile(`${attribute} ${component(el)}`, '1.1.1', el, `shows an icon that means ${quote(text)}, but the words are only in ${typo ? `the mistyped attribute "${attribute}"` : `"${attribute}"`}, which no screen reader reads; ${typo ? 'write aria-label with role="img"' : 'add them as hidden text or as role="img" with aria-label'}`, typo ? 'fail' : 'review');
  }

  // Table cells that hold only a mark.
  const ROW = 'tr, [role=row]', CELL = 'td, th, [role=cell], [role=gridcell], [role=rowheader], [role=columnheader]';
  const SIGN = /(^|[-_\s/#])(check(mark|ed)?|tick|yes|no|true|false|included|excluded|cross|times|xmark|x|close|remove|minus|dash|success|available|full|half|empty|haken|ptaszek)([-_\s.\d]|$)/i;
  const tables = Map.groupBy($$(ROW).filter((row) => seen(row) && !(row.localName === 'tr' && row.closest('table').matches('[role=presentation], [role=none]'))), (row) => row.closest('table, [role=table], [role=grid], [role=treegrid]') ?? row.parentElement);
  for (const [table, rows] of tables) {
    if (late()) break;
    const grid = rows.slice(0, 200).map((row) => $$(CELL, row).filter((cell) => cell.closest(ROW) === row));
    const read = new Map(grid.flat().map((cell) => [cell, told(cell)]));
    for (let c = 0; c < Math.max(0, ...grid.map((r) => r.length)); c++) {
      const column = grid.map((row) => row[c]).filter(Boolean), header = column.find((cell) => cell.matches('th:not([scope=row]), [role=columnheader]'));
      const cells = column.filter((cell) => cell !== header && !cell.matches('[role=rowheader], th'));
      const marks = cells.filter((cell) => read.get(cell) === '' && !cell.querySelector('a, button, input, select, [role=button]')).map((cell) => [cell, pictures(cell).filter((p) => small(p) && seen(p))[0]]).filter(([cell, p]) => p && grid.find((row) => row.includes(cell)).some((other) => /\p{L}{2}/u.test(read.get(other))));
      if (!marks.length) continue;
      const kinds = Map.groupBy(marks, ([, p]) => picture(p));
      const repeated = [...kinds.values()].some((list) => list.length > 1), sign = marks.some(([, p]) => SIGN.test(label(p)) || SIGN.test(label(p.parentElement)));
      const others = cells.some((cell) => /[\p{L}\p{N}]/u.test(read.get(cell))), blank = cells.some((cell) => read.get(cell) === '' && !pictures(cell).length);
      if (!repeated && !sign && !others) continue; // a picture for each row is that row's flag, face or product
      const differs = others || kinds.size > 1 || blank;
      if (!differs && !(header && read.get(header) !== '') && !sign) continue; // the same arrow at the end of every row
      const row = grid.find((r) => r.includes(marks[0][0])).map((cell) => read.get(cell)).find((t) => t !== '');
      for (const [cell] of marks) pile(`cell ${component(table)}`, '1.1.1', cell, `is empty for a screen reader: in the row ${quote(row, 40)} it shows only a mark that is hidden or has no text, so nobody hears what it says; add hidden text such as "Included" or "Not included"`, differs && (sign || others) ? 'fail' : 'review');
    }
  }
  // The same in a list: ticks and crosses.
  for (const list of $$('ul, ol')) {
    if (late()) break;
    const items = [...list.children].filter((li) => li.localName === 'li' && seen(li)).map((li) => [li, pictures(li).find((p) => small(p) && seen(p) && told(p) === '')]).filter(([, p]) => p);
    const kind = ([, p]) => (/(^|[-_\s/#])(check(mark)?|tick|yes|included|haken)([-_\s.\d]|$)/i.test(`${label(p)} ${label(p.parentElement)}`) ? 'yes' : /(^|[-_\s/#])(cross|times|xmark|x|no|excluded|minus|close)([-_\s.\d]|$)/i.test(`${label(p)} ${label(p.parentElement)}`) ? 'no' : '');
    const off = items.find((item) => kind(item) === 'no');
    if (off && items.some((item) => kind(item) === 'yes')) pile(`ticks ${component(list)}`, '1.1.1', off[0], `is marked with a cross while other items of the list have a tick, and neither has text, so a screen reader reads all of them alike; add hidden text such as "Not included:"`);
  }

  // Text that ends in the middle, where a picture takes over.
  const GOES_ON = /(^|\s)(go to|by|with|from|visit|on|to|at|via|and|or|of|the|our|our partner|przejdź do|do|od|przez|z|ze|we współpracy z|na|w|oraz|von|vom|bei|mit|zu|zum|zur|auf|und|der|die|das|par|avec|sur|chez|de|du|le|la|et|con|por|en|el|y|di|da|su|il|e|met|van|op|naar|door|com|em|af|av|med|och)$/i;
  // A title names a link or a button that holds nothing to read.
  const titled = (p) => { const own = p.closest('a[title], button[title]'); return !!own && clean(own.textContent) === '' && clean(own.title) !== ''; };
  const nameless = (p) => told(p) === '' && !(p.localName === 'svg' && p.querySelector('title'));
  for (const p of $$('img, svg')) {
    if (late()) break;
    if (p.parentElement.closest('svg') || !seen(p) || !nameless(p)) continue;
    const box = p.getBoundingClientRect();
    if (box.width < 16 || box.height < 8) continue;
    let up = p.parentElement;
    for (let i = 0; i < 3 && told(up) === '' && up.parentElement; i++) up = up.parentElement;
    const text = told(up);
    if (/^[®™©℠]$/.test(text)) { pile(`mark ${component(p)}`, '1.1.1', p, `is a logo without a text alternative: a screen reader is told only ${quote(text)}, the sign beside it; ${p.localName === 'img' ? 'put the name in alt' : 'add role="img" and aria-label with the name'}`); continue; }
    if (words(text).length > 12 || !GOES_ON.test(text) || up.closest('[aria-label], [aria-labelledby]') || titled(p)) continue;
    // The picture follows the text on the same line, and nothing readable comes after it.
    const range = document.createRange(), walker = document.createTreeWalker(up, NodeFilter.SHOW_TEXT);
    let tail = null;
    for (let n = walker.nextNode(); n; n = walker.nextNode()) if (clean(n.textContent) && seen(n.parentElement)) tail = n;
    if (!tail || !(tail.compareDocumentPosition(p) & 4)) continue;
    range.selectNodeContents(tail);
    const end = range.getBoundingClientRect();
    if (box.left < end.left || box.top > end.bottom + 40 || (box.width < 28 && box.width < box.height * 1.3)) continue; // a small square is an arrow or an icon
    pile(`end ${component(p)}`, '1.1.1', p, `finishes the sentence ${quote(text)} but has no text alternative, so a screen reader stops in the middle of it; ${p.localName === 'img' ? 'put the missing word in alt' : 'add role="img" and aria-label with the missing word'}`);
  }

  // A row of logos that is the content.
  const LOGO = /(^|[-_/.\s])(logos?|brands?|partners?|clients?|customers?|sponsors?|payments?|awards?|certificat\w*|trusted|marki|partnerzy|kunden|marken)([-_/.\s\d]|$)/i;
  for (const [box, list] of Map.groupBy($$('img, svg').filter((p) => !p.parentElement.closest('svg') && seen(p) && nameless(p) && !p.closest('nav, a[aria-label], button')), (p) => { let up = p.parentElement; while (up && pictures(up).length < 3 && up !== document.body) up = up.parentElement; return up; })) {
    if (late()) break;
    if (!box || list.length < 3 || list.length > 40 || told(box) !== '' || new Set(list.map(picture)).size < 3) continue;
    const sources = `${list.map((p) => `${label(p)} ${p.localName === 'img' ? picture(p) : ''}`).join(' ')} ${label(box)}`;
    if (!LOGO.test(sources)) continue;
    if (list.some((p) => p.localName === 'img' && $$('img[alt]:not([alt=""])').some((o) => picture(o) === picture(p)))) continue; // the second copy of a moving row
    let up = box.parentElement;
    while (up && up !== document.body && told(up) === '') up = up.parentElement;
    const intro = told(up);
    const named = list.filter((p) => p.localName === 'img' && words(decodeURIComponent(picture(p).split(/[?#]/)[0].split('/').pop().replace(/%(?![0-9a-f]{2})/gi, '')).replace(/\.\w+$/, '')).some((w) => w.length > 3 && !LOGO.test(w) && words(intro).includes(w)));
    if (named.length) continue;
    pile(`logos ${component(box)}`, '1.1.1', list[0], `is one of ${list.length} logos that are the only content under ${quote(intro)}, and none has a text alternative, so a screen reader user does not learn whose they are; put each name in alt`, words(intro).length <= 20 && list.every((p) => p.localName === 'img') ? 'fail' : 'review');
  }
  // A drawn word nobody named: no name, and not hidden either.
  for (const svg of $$('svg')) {
    const box = svg.getBoundingClientRect();
    if (svg.parentElement.closest('svg') || !seen(svg) || !nameless(svg) || svg.closest('[aria-hidden=true], a, button, [role=button], [role=img][aria-label], [role=presentation], [role=none]') || /^(presentation|none)$/.test(svg.getAttribute('role'))) continue;
    if (box.width >= box.height * 2.5 && box.height >= 12 && box.height <= 90 && $$('path, polygon, use', svg).length >= 4 && /(^|[-_\s])(logo|wordmark|brand)/i.test(`${label(svg)} ${label(svg.parentElement)} ${svg.id}`)) pile(`word ${component(svg)}`, '1.1.1', svg, 'is a logo without a name, so a screen reader says "image" or nothing; add role="img" and aria-label with the name');
  }
  report();
}

// Links that say the same and differ only in the picture inside, also in a menu that is not open yet.
function pictureTwins(k) {
  const { $$, css, told, seen, picture, pictures, pile, report, quote, component } = k;
  const links = $$('a[href]').filter((el) => /^https?:$/.test(el.protocol) && !(seen(el) && el.closest('[aria-hidden=true]'))); // a closed menu may be hidden this way
  const groups = Map.groupBy(links.map((el) => ({ el, text: told(el, true), shows: pictures(el).filter((p) => told(p, true) === '').map(picture)[0] })).filter((l) => l.text !== '' && l.shows), (l) => `${component(l.el)} ${l.text.toLowerCase()}`);
  const heading = $$('h1, h2, h3, h4, h5, h6, [role=heading]');
  // The closed menu a link is in, or null: of several menus one shows at a time, and the menu tells its links apart.
  const menu = (el) => { for (let n = el; n; n = n.parentElement) if (css(n).display === 'none' || (css(n).visibility !== 'visible' && css(n.parentElement ?? n).visibility === 'visible')) return n; return null; };
  for (const list of [...groups.values()].flatMap((g) => [...Map.groupBy(g, (l) => menu(l.el)).values()])) {
    const place = (l) => l.el.host + l.el.pathname.replace(/\/$/, '');
    if (new Set(list.map(place)).size < 2 || new Set(list.map((l) => l.shows)).size < 2 || new Set(list.map((l) => l.el.title)).size > 1) continue;
    // Its card, item or cell tells it apart, or the heading above it.
    const card = ({ el, text }) => { let up = el; while (up.parentElement && $$('a[href]', up.parentElement).length === 1) up = up.parentElement; return told(up, true) === text && !el.hasAttribute('aria-describedby'); };
    const bare = list.filter(card);
    const above = (l) => heading.findLast((h) => h.compareDocumentPosition(l.el) & 4);
    const same = [...Map.groupBy(bare, above).values()].find((g) => new Set(g.map(place)).size > 1 && new Set(g.map((l) => l.shows)).size > 1);
    if (!same) continue;
    const second = same.find((l) => l.shows !== same[0].shows && place(l) !== place(same[0]));
    if (second) pile(`twins ${component(second.el)}`, '1.1.1, 2.4.4', second.el, `says ${quote(second.text, 40)} like ${same.length - 1} other link${same.length > 2 ? 's' : ''} here to other addresses, and only the picture in it, which has no text, tells them apart; put what the picture means in its alt or in the link`);
  }
  report();
}

// ---------------------------------------------------------------- Names out of the code

function codeNames(k) {
  const { $$, name, role, shown, painted, clean, words, told, late, pile, report, quote, component, plain, picture, pictures } = k;
  const PRIVATE = /[\u{E000}-\u{F8FF}\u{F0000}-\u{10FFFD}]/gu;
  const ASSET = /^(logo|logotype|icon|ico|img|image|picture|pic|full|small|large|big|bg|background|banner|hero|thumb|thumbnail|final|copy|white|black|dark|light|colou?r|desktop|mobile|default|header|footer|sm|md|lg|xl|xs|\d+x?\d*(px)?|v\d+|x\d|svg|png|jpe?g|webp)$/i;
  const KEY = /^([a-z0-9]+(_[a-z0-9]+)+|[a-z][a-zA-Z0-9]*(\.[a-z][a-zA-Z0-9_-]*){2,}|[a-z]+[a-zA-Z]*\.[a-z]+([A-Z_][a-zA-Z]*)+|([A-Z][a-zA-Z0-9]+\.){2,}[A-Z][a-zA-Z0-9]+|[A-Z0-9]+(_[A-Z0-9]+)+|\{\{.*\}\}|\$\{.*\}|\[object \w+\]|undefined|null|NaN)$/;
  const PART = /^(select|selected|floating|primary|secondary|tertiary|default|custom|base|simple|round|small|large|my|your|this|a|the|ui|aria|html|text|icon|pill|button|btn|chip|badge|component|element|widget|wrapper|container|item|label|placeholder|name|title|value|field|input|checkbox|radio|switch|toggle|control|link|image|img|box|slot|content|string|example|sample|test|lorem|ipsum)$/;
  const THING = /^(pill|btn|chip|component|element|widget|wrapper|container|label|placeholder|slot|string|input|checkbox|button)$/;
  const fromCode = (el) => clean(el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? '');

  for (const el of $$('img[alt], [role=img][aria-label], svg[aria-label]')) {
    const alt = clean(el.getAttribute('aria-label') || el.getAttribute('alt'));
    if (alt === '' || !painted(el) || el.closest('[aria-hidden=true]')) continue;
    if (KEY.test(alt)) { pile(`key ${component(el)}`, '1.1.1', el, `is read out as ${quote(alt)}, a key from the code and not words; the translation or text is missing`); continue; }
    if (el.localName !== 'img' || picture(el).startsWith('data:')) continue;
    const file = picture(el).split(/[?#]/)[0].split('/').pop().replace(/(\.[a-z]\w{1,4})+$/i, '').replace(/[.-][0-9a-f]{8,}$/i, '');
    const parts = alt.split(/[-_]+/);
    if (file.toLowerCase() !== alt.toLowerCase() || parts.length < 2 || /\s/.test(alt)) continue;
    pile(`file ${parts.some((p) => ASSET.test(p)) || parts.length > 2}`, '1.1.1', el, `has the name of its file (${quote(alt)}) for a text alternative; say what the picture shows, or alt="" if it only decorates`, parts.some((p) => ASSET.test(p)) || parts.length > 2 ? 'fail' : 'review');
  }

  const controls = $$('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=switch], [role=radio], [role=tab], [role=combobox], [role=textbox], [role=menuitem]').filter((el) => painted(el) && !el.closest('[aria-hidden=true]'));
  const bare = new Map(); // component words used as a name -> the controls with it
  for (const el of controls) {
    if (late()) break;
    const label = fromCode(el), own = label || clean(el.labels?.[0]?.textContent);
    if (KEY.test(label)) { pile(`key ${component(el)}`, '4.1.2, 1.1.1', el, `is named ${quote(label)}, a key from the code and not words; the translation or text is missing`); continue; }
    // Only a symbol of an icon font: the browser takes it for the name, and the title is then a mere description.
    const text = told(el);
    if (!label && !el.getAttribute('aria-labelledby') && PRIVATE.test(text) && text.replace(PRIVATE, '').trim() === '') {
      const code = [...text][0].codePointAt(0).toString(16).toUpperCase();
      pile('glyph', '4.1.2, 1.1.1', el, `has only a symbol of an icon font for its name (U+${code}), which a screen reader skips or reads as nonsense${el.title ? `; its title ${quote(el.title, 30)} is only a description` : ''}; put aria-hidden="true" on the icon and the words in aria-label`);
    }
    const list = plain(own).split(' ');
    if (own === '' || !list.every((w) => PART.test(w))) continue;
    const field = /^(checkbox|radio|switch|textbox|combobox)$/.test(role(el) ?? '') || el.matches('input, textarea, select');
    const row = el.closest('label, li, tr') ?? el.parentElement?.parentElement;
    const beside = clean(row?.innerText);
    if (field ? own === own.toLowerCase() && /\p{L}{3}/u.test(beside) && !words(beside).includes(own) : list.some((w) => THING.test(w)) && !clean(el.innerText)) bare.set(own, [...(bare.get(own) ?? []), [el, field, beside]]);
  }
  for (const [own, list] of bare) {
    const [el, field, beside] = list.find(([e]) => fromCode(e)) ?? list[0];
    if (!fromCode(el) && !list.some(([e]) => plain(name(e)) === plain(own))) continue; // the label holds more than this
    const pictured = new Set(list.map(([e]) => pictures(e).map(picture)[0])).size;
    pile(`part ${own}`, field ? '4.1.2, 2.5.3' : '4.1.2, 2.4.6', el, field ? `is named ${quote(own)}, a word from the code, while the text beside it says ${quote(beside)}; name it with that text` : `shows only an icon and is named ${quote(own)}, which is what the component is called and not what it does${pictured > 1 ? `; ${list.length} controls with different icons share this name` : ''}; name the action`, field || list.length > 1 ? 'fail' : 'review');
  }

  // A widget role on something that cannot be focused, inside the thing that can.
  for (const el of $$('[role=button], [role=checkbox], [role=switch], [role=link]')) {
    if (late()) break;
    if (el.tabIndex >= 0 || el.hasAttribute('tabindex') || el.hasAttribute('aria-disabled') || !shown(el) || el.matches('a[href], button, input, summary') || el.isContentEditable) continue;
    const outer = el.parentElement.closest('a[href], button, label');
    const native = !outer || outer.localName === 'label' ? $$('input[type=checkbox], input[type=radio]', outer ?? el.parentElement).find((i) => shown(i)) : null;
    if (outer && outer.localName !== 'label') pile(`inner ${role(el)} ${outer.localName}`, '4.1.2', el, `says it is a ${role(el)} but is only a part of the ${outer.localName === 'a' ? 'link' : 'button'} ${quote(name(outer), 40)} and cannot be focused, so a screen reader announces a control that is not there; remove the role`);
    else if (native && /checkbox|switch/.test(role(el))) pile(`second ${role(el)}`, '4.1.2', el, `is a second ${role(el)} beside the real one, named ${quote(name(el), 30)}, that cannot be focused; hide the drawn box with aria-hidden="true" and drop its role`);
  }
  report();
}

// ---------------------------------------------------------------- Words in another language than the page says

// What controls say, in words that belong to one of these languages only.
const CONTROL_WORDS = {
  en: 'close open search next previous show hide toggle skip back select remove add expand collapse scroll dismiss clear submit loading settings share view',
  pl: 'zamknij otwórz szukaj wyszukaj następny następna następne poprzedni poprzednia poprzednie pokaż ukryj przejdź wróć wybierz usuń dodaj rozwiń zwiń wyczyść ustawienia udostępnij',
  de: 'schließen öffnen suche suchen nächste nächster nächstes vorherige vorheriger vorheriges anzeigen ausblenden zurück entfernen hinzufügen auswählen einstellungen teilen',
  fr: 'fermer ouvrir rechercher recherche suivant suivante précédent précédente afficher masquer retour supprimer ajouter choisir paramètres partager',
  es: 'cerrar abrir buscar siguiente mostrar ocultar volver eliminar añadir seleccionar ajustes compartir',
  it: 'chiudi apri successivo successiva precedente mostra nascondi indietro rimuovi aggiungi seleziona impostazioni condividi',
  nl: 'sluiten openen zoeken volgende vorige tonen verbergen terug verwijderen toevoegen selecteren instellingen delen',
  cs: 'zavřít otevřít hledat další předchozí zobrazit skrýt zpět vybrat odebrat přidat rozbalit sbalit nastavení sdílet',
  sv: 'stäng öppna sök nästa föregående visa dölj tillbaka välj lägg inställningar dela',
  uk: 'закрити відкрити пошук наступний попередній показати сховати назад вибрати видалити додати',
};
const ALONGSIDE = { // may stand next to them in such a name
  en: 'the a an to of and or in on for your menu main navigation content item items slide slides page image images picture gallery cart basket bag account language country more less all left right up down top bottom this dialog modal window popup panel sidebar filter filters list product products video form password button link details options option results result cookie cookies banner notification message carousel go site website',
  pl: 'do na w z i menu główne główna strona strony treści slajd slajdu slajdy okno koszyk koszyka więcej mniej wszystkie konto język filtry galeria zdjęcie produkt',
  de: 'zu zum zur das die der und menü inhalt seite folie bild warenkorb mehr weniger alle konto sprache dialog fenster navigation',
  fr: 'le la les au du de menu contenu page image diapositive panier plus moins tout compte langue fenêtre navigation',
  es: 'el la los al del de menú contenido página imagen diapositiva carrito más menos todo cuenta idioma ventana navegación',
  it: 'il la le al del di menu contenuto pagina immagine diapositiva carrello più meno tutto account lingua finestra navigazione',
  nl: 'de het naar van menu inhoud pagina afbeelding dia winkelwagen meer minder alle account taal venster navigatie',
  cs: 'do na menu obsah stránka obrázek snímek košík více méně vše účet jazyk okno', sv: 'till meny innehåll sida bild varukorg mer mindre alla konto språk fönster', uk: 'до меню вміст сторінка кошик більше',
};
const LANGUAGES = 'en de fr es it pt pl nl cs sk sv da nb no fi et lv lt hu ro bg el ru uk be sr hr bs sl mk sq tr ar he fa ur hi bn ta th vi id ms zh ja ko ca gl eu oc br cy ga gd is mt lb hy ka az kk ky uz mn sw af'.split(' ');
const LANGUAGE_ARGS = [CONTROL_WORDS, ALONGSIDE, LANGUAGES];

function otherLanguage(k, [core, along, codes]) {
  const { $$, clean, words, shown, seen, pile, report, quote, component } = k;
  const primary = (value) => (value ?? '').trim().toLowerCase().split(/[-_]/)[0];
  const langOf = (el) => primary(el?.closest('[lang]')?.getAttribute('lang'));
  const page = langOf(document.documentElement);
  const namer = (code) => { try { const names = new Intl.DisplayNames([code], { type: 'language', fallback: 'none' }); return { of: (other) => { try { return names.of(other); } catch { return undefined; } } }; } catch { return null; } }; // pages write codes that are none, like lang="polski"
  const inOwn = new Map(codes.map((code) => [namer(code)?.of(code)?.toLowerCase(), code]).filter(([text]) => text));
  const inPageWords = page ? namer(page) : null;
  const kin = [['no', 'nb', 'nn', 'da'], ['es', 'ca', 'gl', 'pt', 'it', 'oc'], ['sr', 'hr', 'bs', 'me'], ['cs', 'sk'], ['id', 'ms'], ['ru', 'uk', 'be', 'bg'], ['en', '']];
  const near = (a, b) => a === b || kin.some((set) => set.includes(a) && set.includes(b));

  // The names in a language menu, read also while it is closed.
  for (const el of $$('[lang]')) {
    const own = primary(el.getAttribute('lang')), text = clean(el.textContent);
    if (!text || text.length > 40 || !own || (seen(el) && el.closest('[aria-hidden=true]'))) continue;
    const shownAs = text.toLowerCase().replace(/\s*\(.*\)$/, '');
    const translated = own !== page && inPageWords?.of(own)?.toLowerCase();
    const really = inOwn.get(shownAs);
    if (translated && shownAs === translated && namer(own)?.of(own)?.toLowerCase() !== shownAs && really !== own) pile(`names ${component(el)}`, '3.1.2', el, `is the ${page} word ${quote(text)} but is marked lang="${el.getAttribute('lang')}", the language it leads to, so a screen reader says it with the wrong voice; write the language's own name (${quote(namer(own).of(own))}), or drop lang and keep hreflang`);
    else if (really && !near(really, own)) pile(`wrong ${component(el)}`, '3.1.2', el, `is the word ${quote(text)} (${really}) but is marked lang="${el.getAttribute('lang')}", so a screen reader says it with the wrong voice; use lang="${really}"`);
  }

  // Names only a screen reader hears that nobody translated.
  const sets = Object.keys(core).map((code) => [code, new Set(core[code].split(' ')), new Set(`${core[code]} ${along[code]}`.split(' '))]);
  const found = new Map();
  for (const el of $$('button, a[href], input, select, summary, [role=button], [role=link], [role=dialog], [role=combobox], nav')) {
    const label = clean(el.getAttribute('aria-label') ?? (clean(el.innerText) ? '' : el.querySelector('img[alt]:not([alt=""])')?.alt));
    const own = langOf(el);
    if (!label || !own || !core[own] || !shown(el)) continue;
    const list = words(label).filter((w) => !/^\d+$/.test(w));
    const [code] = sets.find(([, first, all]) => list.some((w) => first.has(w)) && list.every((w) => all.has(w))) ?? [];
    if (!code || near(code, own) || list.every((w) => sets.find(([c]) => c === own)[2].has(w))) continue;
    found.set(code, [...(found.get(code) ?? []), { el, own, label, long: list.length > 1 }]);
  }
  for (const [code, list] of found) {
    const first = list.find((f) => f.long) ?? list[0];
    const sure = list.some((f) => f.long) || new Set(list.map((f) => f.label.toLowerCase())).size > 1;
    for (const f of [first, ...list]) pile(`spoken ${code}`, '3.1.2', f.el, `is named ${quote(first.label)}, which is not in the language of the page (lang="${first.own}") but in "${code}", so a screen reader says it with the wrong voice and many will not understand it; translate the hidden names too`, sure ? 'fail' : 'review');
  }
  report();
}

// ---------------------------------------------------------------- The user's own data

function ownData(k) {
  const { $$, shown, name, clean, words, targets, TYPED, pile, report, quote } = k;
  const ASKS = [
    ['email', /(^|\s)(e ?mail\p{L}*|correo electrónico|courriel)(\s|$)/u, 7],
    ['tel', /(^|\s)((mobile|cell|tele)? ?phone( number)?|telefon\p{L}*|telefoon\p{L}*|téléphone|teléfono|telefono|handynummer|numer komórki|mobile number)(\s|$)/u, 6],
    ['given-name', /^(your |twoje |ihr )?(first name|given name|forename|imię|vorname|prénom|nombre|nome|voornaam)$/u, 4],
    ['family-name', /^(your |twoje |ihr )?(last name|surname|family name|nazwisko|nachname|nom de famille|apellidos?|cognome|achternaam)$/u, 4],
    ['name', /^(your |twoje |ihr )?(full name|name and surname|imię i nazwisko|vor und nachname|nom complet|nombre completo|nome e cognome)$/u, 5],
    ['postal-code', /^(your |twój )?(post ?code|postal code|zip( code)?|kod pocztowy|plz|postleitzahl|code postal|código postal)$/u, 4],
  ];
  const ANOTHER = /friend|recipient|colleague|gift|invit|refer|company|business|search|find|filter|track|order number|znajom|przyjaci|odbiorc|obdarow|firm|szuka|empfänger|freund|suche|destinataire|\bami\b|amig|destinatari|recherch|busca|cerca/iu;
  const both = /\b(or|lub|albo|oder|ou|o|of)\b|\/|username|user name|login|nazwa użytkownika|benutzername/iu;
  for (const el of $$(TYPED)) {
    if (!shown(el) || el.disabled || el.readOnly || el.closest('[role=search]') || el.type === 'search') continue;
    const said = clean(name(el) || el.placeholder), text = words(said.replace(/\([^)]*\)/g, '')).filter((w) => !/^(wpisz|podaj|enter|type|please|required|wymagane|twój|swój|adres|address|adresse|indirizzo|dirección)$/.test(w)).join(' ').replace(/\be mail/g, 'email');
    const [token] = ASKS.find(([, asks, max]) => asks.test(text) && words(said).length <= max) ?? [];
    const own = (el.getAttribute('autocomplete') ?? '').trim().toLowerCase() || (el.form?.getAttribute('autocomplete') ?? '').trim().toLowerCase();
    if (!token || (own && !/^(on|off|none|no|false|true|nope|new|disabled)$/.test(own))) continue;
    const around = `${said} ${targets(el, 'aria-describedby').map((t) => t.textContent).join(' ')} ${el.id} ${el.getAttribute('name')} ${el.form?.getAttribute('action') ?? ''} ${clean(el.closest('fieldset')?.querySelector('legend')?.textContent)}`;
    if (ANOTHER.test(around)) continue;
    pile(`${token} ${el.id || el.name}`, '1.3.5', el, `asks for the visitor's own ${{ tel: 'phone number', 'given-name': 'first name', 'family-name': 'last name', 'postal-code': 'postcode' }[token] ?? token} (${quote(said, 40)}), but autocomplete is ${own ? quote(own) : 'missing'}, so browsers and helper tools cannot fill it in or show its purpose; set autocomplete="${token}"`, both.test(said) ? 'review' : 'fail');
  }
  report();
}

// ---------------------------------------------------------------- Shown words the patch's label-in-name rule cannot see

function shownNames(k) {
  const { $$, shown, name, clean, words, painted, role, pile, report, quote, component, told, seen } = k;
  for (const el of $$('[role=switch], [role=checkbox], input[type=checkbox][aria-label], input[type=checkbox][aria-labelledby]')) {
    if (!shown(el) || el.labels?.length || clean(el.innerText) || el.closest('table, [role=grid], label')) continue;
    let row = el.parentElement;
    for (let i = 0; i < 3 && row.parentElement && !clean(row.innerText); i++) row = row.parentElement;
    const text = clean(row.innerText), own = words(name(el));
    if (!own.length || words(text).length > 8 || !/\p{L}{3}/u.test(text) || $$('input, button, a, select, [role=switch], [role=checkbox]', row).length > 1) continue;
    if (!words(text).some((w) => w.length > 2 && own.some((o) => o.startsWith(w.slice(0, 5)) || w.startsWith(o.slice(0, 5))))) pile(`switch ${component(el)}`, '2.5.3', el, `stands beside the words ${quote(text)} but is named ${quote(name(el))}, so a person who says what they see does not reach it; name it with the words shown, for example with aria-labelledby`, 'fail');
  }
  // A picture that names itself inside a control that overrules it.
  for (const el of $$('a[aria-label], button[aria-label], [role=button][aria-label]')) {
    if (!shown(el) || !painted(el) || clean(el.innerText) || new URL(el.href || 'x:/x', document.baseURI).pathname === '/') continue;
    const img = $$('img[alt]:not([alt=""])', el).find(seen), own = words(name(el));
    const lost = img && words(img.alt).filter((w) => w.length > 2 && !own.includes(w));
    if (lost?.length && lost.length === words(img.alt).filter((w) => w.length > 2).length && !own.some((w) => words(img.alt).join('').includes(w))) pile(`picture ${component(el)}`, '2.5.3', el, `shows a picture described as ${quote(img.alt)} but is named ${quote(name(el))}; if the picture is of those words, the name must contain them`, 'review');
  }
  report(5);
}

// ---------------------------------------------------------------- Vague links

function vagueLinks(k) {
  const { $$, shown, name, clean, words, role, pile, report, quote, plain, targets } = k;
  const HOME = /^(home|homepage|home page|start|startseite|inicio|início|accueil|strona główna|домашня)$/;
  const VAGUE = /^(infórmate|más información|saber más|consultar|consulta|acceder|entrar|ver|ver más|leer más|descubre|descubre más|descúbrelo|read more|learn more|more|more info|more information|find out more|discover|discover more|explore|explore now|see more|see all|view all|shop now|get started|details|open|go|here|click here|sprawdź|sprawdź szczegóły|zobacz|zobacz więcej|więcej|dowiedz się więcej|czytaj więcej|czytaj dalej|przejdź|poznaj szczegóły|szczegóły|mehr|mehr erfahren|mehr infos|jetzt entdecken|entdecken|details ansehen|en savoir plus|découvrir|voir|voir plus|je découvre|scopri|scopri di più|leggi di più|vai|serwis zewnętrzny|external (link|site|website)|link)$/;
  const stems = (text) => words(text.normalize('NFD').replace(/\p{M}/gu, '').replace(/ł/g, 'l')).filter((w) => w.length > 3 && !/\d/.test(w)).map((w) => w.slice(0, 4));
  for (const el of $$('a[href]')) {
    if (role(el) !== 'link' || !/^https?:$/.test(el.protocol) || !shown(el) || el.closest('nav, [role=navigation], [class*=breadcrumb i]')) continue;
    const text = plain(name(el)), home = HOME.test(text);
    if (!home && !VAGUE.test(text)) continue;
    const path = decodeURIComponent(el.pathname.replace(/%(?![0-9a-f]{2})/gi, '')).split('/').filter(Boolean), last = path.at(-1) ?? '';
    if (home ? /^([a-z]{2}([-_][a-z]{2})?|index.*|home.*|start.*|inicio.*)?$/i.test(last) : false) continue;
    const goes = stems(`${el.host === location.host ? '' : el.host.split('.').slice(-2)[0]} ${last.replace(/\.\w+$/, '')}`);
    if (!goes.length || goes.some((s) => stems(text).includes(s))) continue;
    const around = el.closest('li, p, td, dd, h1, h2, h3, h4, h5, h6, [role=listitem]');
    const context = [...targets(el, 'aria-describedby').map((t) => t.textContent), el.title, around?.textContent].join(' ');
    if (words(context).length > words(text).length + 1) continue;
    pile(home ? el.href : `vague ${text}`, '2.4.4', el, `says only ${quote(name(el))}, but goes to ${quote(el.host === location.host ? el.pathname : el.host + el.pathname, 90)}; name the destination in the link`, 'review');
  }
  report(6);
}

// ---------------------------------------------------------------- Pictures of words with an empty alt

function emptyPictures(k) {
  const { $$, clean, told, seen, picture, component, quote, words, describe, locate } = k;
  const all = $$('img').filter((el) => seen(el) && clean(el.getAttribute('alt')) === '' && !el.hasAttribute('aria-label') && !el.hasAttribute('aria-labelledby') && el.getBoundingClientRect().width >= 160 && el.getBoundingClientRect().height >= 50);
  const alike = Map.groupBy(all, component), taken = new Set(), out = [];
  for (const el of all) {
    const box = el.getBoundingClientRect(), source = picture(el);
    if (box.width * box.height < 14_000 || taken.has(source)) continue;
    taken.add(source);
    const link = el.closest('a[href], button'), says = link ? told(link) : '';
    let card = el.parentElement; // what is said right around it
    while (card.parentElement && card.parentElement !== document.body && words(told(card)).length < 2 && card.getBoundingClientRect().height < box.height * 2) card = card.parentElement;
    const rank = (words(link ? says : told(card)).length <= 2 ? 4 : 0) + (box.width >= innerWidth * 0.5 ? 2 : 0) + (box.width / box.height > 2 ? 1 : 0) + (/banner|promo|baner|sale|offer|kampan|campaign|hero|slide|kv|poster|aktion/i.test(source) ? 2 : 0) + (box.top + scrollY < 1600 ? 1 : 0) - (alike.get(component(el)).length >= 8 ? 3 : 0);
    out.push({ kind: component(el), selector: locate(el), element: describe(el), rank, link: link ? (says || 'nothing') : '', around: quote(told(card), 80) });
  }
  out.sort((a, b) => b.rank - a.rank);
  return out.filter((c, i) => out.slice(0, i).filter((o) => o.kind === c.kind).length < 7).slice(0, 14); // of a grid of products a few stand for all
}

// How many lines of letters a screenshot seems to hold: rows full of sharp, close pairs of edges in one contrast, between calmer rows.
async function letterLines(base64) {
  const bytes = Uint8Array.from(atob(base64), (c) => c.charCodeAt(0));
  const bitmap = await createImageBitmap(new Blob([bytes], { type: 'image/png' }));
  const { width, height } = bitmap, canvas = new OffscreenCanvas(width, height).getContext('2d', { willReadFrequently: true });
  canvas.drawImage(bitmap, 0, 0);
  const { data } = canvas.getImageData(0, 0, width, height);
  const light = (x, y) => { const i = (y * width + x) * 4; return data[i] * 0.3 + data[i + 1] * 0.59 + data[i + 2] * 0.11; };
  let lines = 0;
  const half = Math.max(80, Math.floor(width / 3)); // text may fill only a part of the picture
  for (let from = 0; from + half <= width; from += Math.floor(half / 2)) {
    const rows = [];
    for (let y = 0; y < height; y++) {
      const edges = [];
      for (let x = from + 2; x < from + half; x++) {
        const d = light(x, y) - light(x - 2, y);
        if (Math.abs(d) > 70 && (!edges.length || x - edges.at(-1)[0] > 1)) edges.push([x, Math.sign(d)]);
      }
      let strokes = 0; // in and out again within a stroke's width
      for (let i = 1; i < edges.length; i++) if (edges[i][1] !== edges[i - 1][1] && edges[i][0] - edges[i - 1][0] <= 14) strokes += 1;
      rows.push(strokes);
    }
    let own = 0;
    const calm = (some) => !some.length || Math.min(...some) <= 1; // above and below a line of letters is nothing; a photo of noodles never quite rests
    for (let y = 0, start = -1; y <= height; y++) {
      const busy = y < height && rows[y] >= 8;
      if (busy && start < 0) start = y;
      if (!busy && start >= 0) { if (y - start >= 5 && y - start <= 70 && calm(rows.slice(Math.max(0, start - 8), start)) && calm(rows.slice(y, y + 8))) own += 1; start = -1; }
    }
    lines = Math.max(lines, own);
  }
  return lines;
}

// Leaves the picture alone in the screenshot: bars fixed over it, and real text and icons laid on it, are not in the picture.
const COVER = '[data-texts-cover]:not(:has(img)), svg, input, select, video { visibility: hidden !important } * { color: transparent !important; -webkit-text-fill-color: transparent !important; text-shadow: none !important }';

async function pictureText(page, { signal } = {}) {
  const findings = [], started = Date.now(), late = () => signal?.aborted || Date.now() - started > 18_000;
  await wake(page);
  const candidates = await inPage(page, `(k) => { const m = (${more})(k); return (${emptyPictures})(m); }`);
  const from = await page.evaluate(() => [scrollX, scrollY]);
  // Bars and banners fixed over the page would be photographed instead of the picture under them.
  await page.evaluate(() => { for (const el of document.querySelectorAll('body *')) if (/fixed|sticky/.test(getComputedStyle(el).position)) el.setAttribute('data-texts-cover', ''); });
  for (const { selector, element, link, around, rank } of candidates) {
    if (late() || findings.length >= 6) { if (late()) findings.incomplete = true; break; }
    const picture = page.locator(selector);
    await picture.evaluate((el) => { el.scrollIntoView({ block: 'center', behavior: 'instant' }); return Promise.race([el.decode?.().catch(() => {}), new Promise((r) => { setTimeout(r, 1_200); })]); }, null, { timeout: 2_000 }).catch(() => {});
    const png = await picture.screenshot({ timeout: 2_500, animations: 'disabled', scale: 'css', style: COVER }).catch(() => null);
    const lines = png ? await page.evaluate(`(${letterLines})(${JSON.stringify(png.toString('base64'))})`).catch(() => 0) : 0;
    if (lines < (rank >= 4 ? 1 : 2)) continue;
    findings.push({ rule: 'picture-text', wcag: '1.1.1, 1.4.5', selector, element, rank: rank + Math.min(lines, 4), certainty: 'review', detail: `seems to hold ${lines} line${lines > 1 ? 's' : ''} of text, but its alt is empty; ${link ? `its link says ${link === 'nothing' ? link : `only ${JSON.stringify(link.slice(0, 60))}`}` : `the words around it are ${around}`}. If the picture says more than that, put its words in alt, or better on the page as real text` });
  }
  await page.evaluate(([x, y]) => { for (const el of document.querySelectorAll('[data-texts-cover]')) el.removeAttribute('data-texts-cover'); scrollTo({ left: x, top: y, behavior: 'instant' }); }, from);
  const { incomplete } = findings;
  return Object.assign(findings.sort((a, b) => b.rank - a.rank).map(({ rank, ...f }) => f), incomplete ? { incomplete } : {});
}

// ---------------------------------------------------------------- What only a press brings out



/** Presses the language or country picker, whose list may exist only then, and buttons whose words change while their name does not. */
async function pressed(page, { signal } = {}) {
  const findings = [], started = Date.now(), late = () => signal?.aborted || Date.now() - started > 18_000;
  const hold = (route) => (route.request().method() !== 'GET' || (route.request().isNavigationRequest() && route.request().frame() === page.mainFrame()) ? route.abort('aborted') : route.continue());
  await page.route('**/*', hold);
  try {
    const read = async () => [...(await run(page, pictureTwins)).list.map((f) => ({ rule: 'picture-twins', ...f })), ...(await run(page, otherLanguage, LANGUAGE_ARGS)).list.map((f) => ({ rule: 'other-language', ...f }))];
    const before = new Set((await read()).map((f) => f.selector));
    const pickers = await inPage(page, `(k) => {
      const PICKER = /language|country|region|locale|język|kraj|sprache|land\\b|langue|pays|idioma|país|lingua|paese|\\btaal\\b|мова/i;
      const own = new Set(${JSON.stringify(LANGUAGES)}.map((c) => new Intl.DisplayNames([c], { type: 'language' }).of(c)?.toLowerCase()));
      return k.$$('button, [role=button], [role=combobox], summary').filter((el) => k.shown(el) && !el.matches('select, input, [type=submit]')
        && (PICKER.test(k.name(el) + ' ' + el.className + ' ' + (el.dataset.testid ?? '')) || own.has(k.clean(el.innerText).toLowerCase()) || /^[A-Z]{2}$/.test(k.clean(el.innerText)) || el.querySelector('img[src*="flag" i], [class*="flag" i]'))).slice(0, 2).map(k.locate);
    }`);
    for (const selector of pickers) {
      if (late()) break;
      await page.locator(selector).evaluate((el) => el.click(), null, { timeout: 1_000 }).catch(() => {});
      await page.waitForTimeout(900);
      for (const f of await read()) if (!before.has(f.selector)) { before.add(f.selector); findings.push(f); }
      await page.keyboard.press('Escape');
    }
    // Pressing twice must bring the first words back: then it is a switch, not an answer such as "Added".
    const toggles = await inPage(page, `(k) => k.$$('button[aria-label], [role=button][aria-label]').filter((el) => {
      if (el.form && el.type === 'submit') return false;
      const text = k.words(el.innerText).join(' ');
      return k.shown(el) && /\\p{L}{3}/u.test(text) && !el.matches('a[href]') && k.words(k.name(el)).join(' ').includes(text) && !/buy|add|delete|remove|pay|order|send|accept|agree|allow|sign|log|kup|dodaj|usu|zapłać|wyślij|akcept|zgod|kauf|löschen|akzept|achet|accept|compr/i.test(k.name(el));
    }).slice(0, 5).map(k.locate)`);
    for (const selector of toggles) {
      if (late()) { findings.incomplete = true; break; }
      const state = () => page.locator(selector).evaluate((el) => ({ text: el.innerText.replace(/\s+/g, ' ').trim(), name: el.getAttribute('aria-label') }), null, { timeout: 800 }).catch(() => null);
      const press = async () => { await page.locator(selector).evaluate((el) => el.click(), null, { timeout: 800 }).catch(() => {}); await page.waitForTimeout(350); };
      const first = await state(); await press();
      const second = await state(), shot = first && second && second.text !== first.text ? await moment(page, selector, { near: true }) : undefined; await press();
      const third = await state();
      if (!first || !second || !third || second.text === first.text || third.text !== first.text || !/\p{L}{3}/u.test(second.text)) continue;
      if (second.name.toLowerCase().includes(second.text.toLowerCase()) || second.text.includes(first.text)) continue; // the second: a card that opens inside its button
      findings.push({ rule: 'stale-name', wcag: '2.5.3, 4.1.2', selector, element: `button ${JSON.stringify(first.name)}`, shot, certainty: 'fail', detail: `shows ${JSON.stringify(second.text)} once pressed, but its name stays ${JSON.stringify(second.name)}, so a screen reader says the old action and voice control does not know the new words; change aria-label together with the text, or drop it` });
    }
  } finally { await page.unroute('**/*', hold).catch(() => {}); }
  return findings;
}

const readers = [
  reading('looks-like-heading', '1.3.1', headings),
  reading('silent-picture', '1.1.1', silentPictures),
  reading('picture-twins', '1.1.1, 2.4.4', pictureTwins),
  reading('code-name', '4.1.2, 1.1.1, 2.4.6', codeNames),
  reading('other-language', '3.1.2', otherLanguage, LANGUAGE_ARGS),
  reading('own-data', '1.3.5', ownData),
  reading('shown-name', '2.5.3', shownNames),
  reading('vague-link', '2.4.4', vagueLinks),
  { id: 'picture-text', wcag: '1.1.1, 1.4.5', mutates: false, run: pictureText },
];

/** While a cookie window is open many sites hide the page from screen readers, and the rules above with it. So once more without it. */
async function behindBanner(page, { signal } = {}) {
  const hidden = () => page.evaluate(() => document.querySelectorAll('[aria-hidden=true] a[href], [inert] a[href], [aria-hidden=true] button, [inert] button').length + (document.querySelector('dialog:modal') ? 1000 : 0));
  const before = await hidden();
  if (before < 5) return [];
  await pastBanner(page);
  await page.waitForTimeout(500);
  const findings = [];
  if (await hidden() > before / 2) return Object.assign(findings, { incomplete: true }); // it would not go away
  for (const rule of [...contentRules, ...readers].filter((r) => !r.mutates && r.id !== 'timing')) {
    if (signal?.aborted) return Object.assign(findings, { incomplete: true });
    const list = await rule.run(page, { signal });
    if (list.incomplete) findings.incomplete = true;
    findings.push(...list.map((f) => ({ rule: rule.id, ...f })));
  }
  return findings;
}

export const rules = [
  ...readers,
  { id: 'behind-banner', wcag: '1.1.1, 1.3.1', mutates: true, run: behindBanner },
  { id: 'pressed-names', wcag: '2.5.3, 1.1.1, 3.1.2', mutates: true, run: pressed },
];
