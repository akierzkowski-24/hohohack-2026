// Zero-AI rules about forms, ARIA wiring, words, language, time and several pages, on top of axe-core and the patch's 24.
//
//   rules      one page:       run(page, { signal }) => findings
//   siteRules  several pages:  run([await collectPageInfo(page), ...]) => findings, each with the url it is on
//
// 'fail' is kept for what the page itself proves; everything that rests on a guess is 'review'.
import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { moments } from './moments.mjs';

const require = createRequire(new URL('../../../package.json', import.meta.url));
const web = pathToFileURL(require.resolve('@e2e-dev/web/engine')); // the reader the 24 rules use, so names agree
const { readSemanticsFunction } = await import(new URL('in-page/read-semantics.js', web));
const { SECURE_FIELD_SELECTOR } = await import(new URL('read-node.js', web));

// locateElement() of the patch's accessibility.ts without its types, so both name an element with the same selector.
export function locateElement(element) {
  const MADE_UP = /[:«»]|^_r_|[a-z]\d+[a-z]|\d[a-z]+\d/i;
  const root = element.getRootNode();
  const steps = [];
  for (let node = element; node !== null; node = node.parentElement) {
    const own = node.getAttribute('id') ?? '';
    const id = `#${CSS.escape(own)}`;
    if (own !== '' && !MADE_UP.test(own) && root.querySelectorAll(id).length === 1) { steps.unshift(id); break; }
    const twins = [...(node.parentNode?.children ?? [])].filter((other) => other.localName === node.localName);
    steps.unshift(CSS.escape(node.localName) + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(node) + 1})` : ''));
    if (node === document.body) break;
  }
  const path = steps.join(' > ');
  return root instanceof ShadowRoot ? `${locateElement(root.host)} >> ${path}` : path;
}

// What every in-page rule below shares. Runs in the page.
function kit(read, locate, secureFieldSelector) {
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  // The way up, and the nearest ancestor of a kind, out of an open shadow root to its host too.
  const parentOf = (el) => (el ? el.assignedSlot ?? el.parentElement ?? el.getRootNode().host ?? null : null);
  const closestTo = (el, selector) => { for (let n = el; n; n = n.getRootNode().host) { const found = n.closest(selector); if (found) return found; } return null; };
  // Open shadow roots, and the place of each element as the page is read. Empty on a page that has none.
  const roots = [], places = new Map();
  const visit = (el) => { places.set(el, places.size); if (el.shadowRoot) { roots.push(el.shadowRoot); for (const child of el.shadowRoot.children) visit(child); } for (const child of el.children) visit(child); };
  if ([...document.querySelectorAll('*')].some((el) => el.shadowRoot)) visit(document.documentElement);
  const holds = (outer, el) => { for (let n = el; n; n = parentOf(n)) if (n === outer) return true; return false; };
  const active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el; };
  const nodes = new Map();
  const node = (el) => {
    if (!nodes.has(el)) nodes.set(el, read(el, { testIdAttribute: '', secureFieldSelector, mode: { kind: 'node' } }));
    return nodes.get(el);
  };
  const name = (el) => clean(node(el)?.name);
  const role = (el) => node(el)?.role ?? null;
  const shown = (el) => node(el)?.states.hidden === false;
  const painted = (el) => {
    const style = getComputedStyle(el), box = el.getBoundingClientRect();
    return box.width > 1 && box.height > 1 && style.visibility !== 'hidden' && Number(style.opacity) > 0;
  };
  const ownText = (el) => clean([...el.childNodes].filter((n) => n.nodeType === 3).map((n) => n.textContent).join(' '));
  const describe = (el) => {
    if (el === document.documentElement) return '<html>';
    if (role(el) && name(el)) return `${role(el)} ${JSON.stringify(name(el).slice(0, 60))}`;
    const src = el.getAttribute('src') ?? '';
    const file = src.startsWith('data:') ? '' : src.split(/[?#]/)[0].split('/').pop().slice(0, 60);
    const text = clean(el.textContent).slice(0, 60);
    return `<${el.localName}${role(el) ? ` role=${role(el)}` : ''}${file ? ` src=${file}` : ''}>${text ? ` ${JSON.stringify(text)}` : ''}`;
  };
  const findings = [];
  const add = (wcag, el, detail, certainty = 'fail') => {
    const selector = el === document.documentElement ? 'html' : locate(el);
    if (!findings.some((f) => f.selector === selector && f.detail === detail)) findings.push({ wcag, selector, element: describe(el), detail, certainty });
  };
  const $$ = (selector, from = document.body) => {
    const light = [...(from?.querySelectorAll(selector) ?? [])];
    const deep = from ? roots.filter((root) => holds(from, root.host)).flatMap((root) => [...root.querySelectorAll(selector)]) : [];
    return deep.length ? [...light, ...deep].sort((a, b) => places.get(a) - places.get(b)) : light;
  };
  const FIELD = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]), select, textarea, [contenteditable=true], [role=textbox], [role=combobox], [role=spinbutton]';
  const TYPED = 'input:not([type=hidden]):not([type=submit]):not([type=button]):not([type=reset]):not([type=image]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=color]):not([type=file]), textarea';
  const ids = (el, attribute) => (el.getAttribute(attribute) ?? '').split(/\s+/).filter(Boolean);
  const targets = (el, attribute) => ids(el, attribute).map((id) => el.getRootNode().getElementById(id)).filter(Boolean);
  const says = (el) => clean(el.textContent) !== '' || el.matches('[aria-label], [alt], [title], input, select') || el.querySelector('[aria-label], [alt]:not([alt=""]), [title], input, select') !== null;
  const words = (text) => clean(text).toLowerCase().match(/[\p{L}\p{N}]+/gu) ?? [];
  /** The largest box around a field that holds no other field, at most four levels up: the field with its label, hint and error. */
  const wrapper = (field) => {
    const mates = field.type === 'radio' && field.name ? $$(`input[type=radio][name="${CSS.escape(field.name)}"]`) : [field];
    let box = field;
    for (let up = parentOf(field), i = 0; up && up !== document.body && up.localName !== 'form' && i < (mates.length > 1 ? 6 : 4); up = parentOf(up), i++) {
      if ($$(FIELD, up).some((other) => !mates.includes(other)) || $$('button[type=submit], input[type=submit]', up).length) break;
      box = up;
    }
    return box;
  };
  /** Text in a field's own box that is not its label, a control or an option. */
  const beside = (field) => $$('*', wrapper(field)).filter((el) => ownText(el) !== '' && painted(el) && !closestTo(el, 'label, legend, button, a, select, option, script, style, [role=button], [role=listbox]'));
  const canvas = document.createElement('canvas').getContext('2d', { willReadFrequently: true });
  const colours = new Map();
  /** A colour's everyday name, or '' for see-through. */
  const hue = (value) => {
    if (colours.has(value)) return colours.get(value);
    canvas.clearRect(0, 0, 1, 1); canvas.fillStyle = '#000'; canvas.fillStyle = value; canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min;
    let out = '';
    if (a > 100) {
      if (d < 40) out = max < 60 ? 'black' : min > 225 ? 'white' : 'grey';
      else {
        const h = (max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4) * 60;
        out = max < 50 ? 'black' : h < 14 || h > 338 ? 'red' : h < 42 ? 'orange' : h < 70 ? 'yellow' : h < 170 ? 'green' : h < 262 ? 'blue' : h < 300 ? 'purple' : 'pink';
        if (out === 'red' && min > 200) out = 'pink';
      }
    }
    colours.set(value, out);
    return out;
  };
  /** Where a link goes, without what does not change that: capitals, http or https, www., a slash at the end, tracking. */
  const place = (el) => {
    const url = new URL(el.href, document.baseURI);
    for (const key of [...url.searchParams.keys()]) if (/^(utm_.+|.*clid|igshid?|mc_[ce]id|_g[al]|cmp(id)?|icid|cref)$/i.test(key)) url.searchParams.delete(key);
    return `${url.host.replace(/^www\./, '')}${url.pathname.replace(/\/$/, '')}${url.hash.length > 1 && url.pathname === location.pathname ? url.hash : ''}`.toLowerCase() + url.search;
  };
  return { place, roots, parentOf, closestTo, active, clean, locate, node, name, role, shown, painted, ownText, describe, add, findings, $$, FIELD, TYPED, ids, targets, says, words, wrapper, beside, hue };
}

export const inPage = (page, fn, arg = null) => page.evaluate(`(${fn})((${kit})(${readSemanticsFunction}, ${locateElement}, ${JSON.stringify(SECURE_FIELD_SELECTOR)}), ${JSON.stringify(arg)})`);

/** A rule that only reads the page: `read` runs there and leaves its findings in the kit. */
const reading = (id, wcag, read, arg) => ({
  id, wcag, mutates: false,
  run: async (page, { signal } = {}) => signal?.aborted ? Object.assign([], { incomplete: true }) : (await inPage(page, `(k, arg) => { (${read})(k, arg); return k.findings; }`, arg)).map((f) => ({ rule: id, ...f })),
});

// ---------------------------------------------------------------- ARIA wiring

function ariaWiring(k) {
  const { $$, add, shown, name, role, ids, targets, says, FIELD, TYPED, clean, words, beside } = k;
  const WIDGET = /^(button|link|checkbox|radio|switch|textbox|searchbox|combobox|listbox|slider|spinbutton|tab|menuitem.*|option|treeitem|image|img)$/; // the patch's `name` rule reports these when nameless
  const NEEDS_NAME = /^(dialog|alertdialog|radiogroup|group|table|grid)$/;
  for (const el of $$('[aria-labelledby], [aria-describedby], [aria-errormessage]')) {
    if (!shown(el)) continue;
    const broken = (attribute) => ids(el, attribute).length > 0 && !targets(el, attribute).some(says);
    const list = (attribute) => ids(el, attribute).map((id) => `#${id}`).join(' ');
    if (broken('aria-labelledby')) {
      const lost = `takes its name from ${list('aria-labelledby')}, which ${targets(el, 'aria-labelledby').length ? 'is empty' : 'does not exist'}`;
      if (name(el) === '' && !WIDGET.test(role(el))) add('1.3.1, 4.1.2', el, `${lost}, so a screen reader announces it without a name; point aria-labelledby at its visible title`, NEEDS_NAME.test(role(el)) ? 'fail' : 'review');
      else if (name(el) !== '' && el.matches(FIELD)) add('1.3.1, 4.1.2', el, `${lost}; it falls back to ${JSON.stringify(name(el).slice(0, 60))}`, 'review');
    }
    const message = targets(el, 'aria-errormessage').some(says) || targets(el, 'aria-describedby').some(says);
    if (el.getAttribute('aria-invalid') === 'true' && !message && (ids(el, 'aria-errormessage').length || ids(el, 'aria-describedby').length)) {
      add('3.3.1', el, `is marked invalid, but its message (${list('aria-errormessage') || list('aria-describedby')}) is missing or empty, so nobody hears what is wrong; give the message that id`);
    } else if (ids(el, 'aria-describedby').length && !targets(el, 'aria-describedby').length) {
      const hint = el.matches(TYPED) && beside(el).filter((t) => shown(t) && words(t.textContent).length >= 2).find((t) => !name(el).includes(clean(t.textContent)));
      if (hint) add('1.3.1', el, `is described by ${list('aria-describedby')}, which does not exist, while its hint ${JSON.stringify(clean(hint.textContent).slice(0, 60))} is tied to nothing; give the hint that id`);
      else if (el.matches(FIELD)) add('1.3.1', el, `is described by ${list('aria-describedby')}, which does not exist; fine only if it is added together with its text`, 'review');
    }
  }

  // The same id twice: a label or a reference only ever reaches the first.
  const byId = Map.groupBy($$('[id]'), (el) => el.id);
  for (const [id, els] of byId) {
    if (id === '' || els.length < 2) continue;
    const labels = $$(`label[for="${CSS.escape(id)}"]`).filter(shown);
    const fields = els.filter((el) => el.matches(FIELD) && shown(el));
    if (labels.length && fields.length > 1 && fields[0] === els[0]) {
      for (const field of fields.slice(1)) {
        if (labels.length > 1 || name(field) === '') add('1.3.1, 4.1.2', field, `shares id="${id}" with an earlier field, so its label names (and clicks) that one instead; give each field its own id`);
      }
    }
    for (const el of $$(`[aria-labelledby~="${CSS.escape(id)}"], [aria-describedby~="${CSS.escape(id)}"]`)) {
      if (!shown(el)) continue;
      let near = el;
      while (near && !els.some((target) => near.contains(target))) near = k.parentOf(near);
      const own = els.filter((target) => near?.contains(target));
      if (own.length === 1 && own[0] !== els[0] && clean(own[0].textContent) !== clean(els[0].textContent)) {
        add('1.3.1, 4.1.2', el, `refers to id="${id}", used ${els.length} times, so it reads ${JSON.stringify(clean(els[0].textContent).slice(0, 40))} instead of ${JSON.stringify(clean(own[0].textContent).slice(0, 40))}; make the ids unique`);
      }
    }
  }

  for (const label of $$('label[for]')) {
    if (!shown(label) || clean(label.textContent) === '' || label.querySelector(FIELD)) continue;
    const control = label.control, box = k.parentOf(label);
    const inBox = $$(FIELD, box).filter(shown);
    if (!label.getRootNode().getElementById(label.htmlFor)) {
      add('1.3.1', label, `is a label for id="${label.htmlFor}", which does not exist, so it names nothing; point it at its field`, 'review');
    } else if (control?.matches(TYPED) && shown(control) && inBox.length === 1 && inBox[0].matches(TYPED) && inBox[0] !== control && box.localName !== 'form') {
      add('1.3.1', label, `stands beside ${k.describe(inBox[0])} but is tied to another field (#${label.htmlFor}); point its for at the field beside it`);
    }
  }
}

// ---------------------------------------------------------------- Groups of options

function groupName(k) {
  const { $$, add, shown, name, clean, ownText, painted, targets, words, FIELD } = k;
  const ALONE = /^(yes|no|maybe|tak|nie|ja|nein|oui|non|s[ií]|sì|так|ні|on|off|other|none|inne|\d+([-–]\d+)?\+?|x{0,3}[sml])$/i; // says nothing without its question
  const sets = Object.values(Object.groupBy($$('input[type=radio], input[type=checkbox]').filter((el) => shown(el) && el.name), (el) => `${el.type} ${el.name} ${$$('form').indexOf(el.form)}`));
  for (const set of sets) {
    if (set.length < 2) continue;
    let common = k.parentOf(set[0]);
    while (common && !set.every((el) => common.contains(el))) common = k.parentOf(common);
    if (k.closestTo(common, 'table, [role=grid]')) continue; // a table's headers name its cells
    let named = false;
    for (let up = common; up && !named; up = k.parentOf(up)) named = up.matches('fieldset, [role=group], [role=radiogroup]') && name(up) !== '' && !$$(FIELD, up).some((el) => !set.includes(el) && shown(el) && el.type === set[0].type && el.name !== set[0].name);
    if (named) continue;
    // The question: the last text before the first option, with no other field between.
    const first = [set[0], ...(set[0].labels ?? [])].reduce((a, b) => (a.compareDocumentPosition(b) & 2 ? b : a));
    const before = (el) => el.compareDocumentPosition(first) & 4 && !el.contains(first);
    let question;
    for (let up = common, i = 0; up && !question && i < 3; up = k.parentOf(up), i++) {
      const texts = $$('*', up).filter((el) => before(el) && ((ownText(el) !== '' && painted(el)) || el.matches(FIELD)));
      question = texts.findLast((el) => /\p{L}{2}/u.test(ownText(el)) || el.matches(FIELD));
      if (question?.matches(FIELD)) { question = undefined; break; }
    }
    if (!question || k.closestTo(question, 'button, a, nav')) continue;
    const text = clean(question.textContent);
    if (text.length > 150) continue;
    const said = set.every((el) => [name(el), ...targets(el, 'aria-describedby').map((t) => t.textContent)].some((t) => words(t).join(' ').includes(words(text).join(' '))));
    if (said) continue;
    const alone = set.every((el) => ALONE.test(name(el)));
    const heading = k.closestTo(question, 'h1, h2, h3, h4, h5, h6, [role=heading]');
    const asks = /[?:]\s*\*?$/.test(text) || k.closestTo(question, 'label, legend') || (set[0].type === 'radio' && Number(getComputedStyle(question).fontWeight) >= 600);
    add('1.3.1, 3.3.2', common, `asks ${JSON.stringify(text.slice(0, 80))}, but the ${set.length} options are not grouped under it, so a screen reader says only ${JSON.stringify(name(set[0]).slice(0, 40))}; wrap them in <fieldset> with that text as <legend>`,
      !heading && (alone || asks) ? 'fail' : 'review');
  }
}

// ---------------------------------------------------------------- Lists, tables and headings that only look like it

function fakeStructure(k) {
  const { $$, add, shown, painted, clean, ownText, name, words } = k;
  const BULLET = /^[•●▪◦‣∙■○➤►✓✔]\s*(?=.*\p{L}{3})/u, DASH = /^[-–—*]\s+(?=.*\p{L}{3})/u;
  const mark = (el) => {
    const drawn = getComputedStyle(el, '::before').content.replace(/^"|"$/g, '');
    return clean((/^[^\p{L}\p{N}]{1,2}$/u.test(drawn) ? drawn : '') + ' ' + clean(el.textContent));
  };
  for (const parent of [document.body, ...$$('*')]) {
    if (k.closestTo(parent, 'ul, ol, dl, [role=list], [role=listbox], [role=menu], pre, code, table, svg, select, script, style, noscript, template, [role=table], [role=grid]')) continue;
    const kids = [...parent.children].filter((el) => el.localName !== 'br');
    let run = [];
    for (const el of [...kids, null]) {
      if (el && /^(p|div|span|a)$/.test(el.localName) && !getComputedStyle(el).display.startsWith('inline') && (BULLET.test(mark(el)) || DASH.test(mark(el))) && painted(el) && shown(el)) { run.push(el); continue; }
      if (run.length >= 3) add('1.3.1', run[0], `starts ${run.length} lines drawn as a bulleted list with typed bullets, so a screen reader does not say it is a list or how long; use <ul><li>`, run.every((r) => BULLET.test(mark(r))) ? 'fail' : 'review');
      run = [];
    }
    if (parent.querySelector(':scope > br') && painted(parent) && shown(parent)) {
      const lines = parent.innerText.split('\n').map(clean).filter(Boolean);
      const marked = lines.filter((line) => BULLET.test(line)).length;
      const dashed = lines.filter((line) => DASH.test(line)).length, numbered = lines.filter((line) => /^\d+[.)]\s/.test(line)).length;
      if (marked >= 3 || dashed >= 3 || numbered >= 3) add('1.3.1', parent, `draws a list with ${numbered >= 3 ? 'typed numbers' : 'typed bullets'} and <br>, so a screen reader reads it as one run of text; use ${numbered >= 3 ? '<ol>' : '<ul>'}<li>`, marked >= 3 ? 'fail' : 'review');
    }
    // A data table made of boxes: aligned columns, a header row that looks different and holds no digit, a column of figures.
    if (kids.length < 3 || kids.length > 400 || !painted(parent)) continue;
    const style = getComputedStyle(parent);
    const columns = style.display.endsWith('grid') ? style.gridTemplateColumns.split(' ').length : 0;
    const rows = columns >= 3 && kids.length % columns === 0 && kids.every((el) => el.children.length < 3)
      ? Array.from({ length: kids.length / columns }, (_, i) => kids.slice(i * columns, (i + 1) * columns))
      : kids.map((el) => [...el.children]);
    const width = rows[0].length;
    if (rows.length < 3 || width < 3 || rows.some((row) => row.length !== width) || parent.querySelector('table, [role=row], [role=cell], [role=columnheader], input, select, h1, h2, h3, h4, img')) continue;
    const texts = rows.map((row) => row.map((cell) => clean(cell.textContent)));
    if (texts.flat().some((t) => t.length > 60) || texts[0].slice(1).some((t) => t === '') || texts[0].some((t) => /\d/.test(t))) continue;
    if (!texts[0].some((_, c) => texts.slice(1).every((row) => /\d/.test(row[c]))) || texts.slice(1).some((row) => row.some((t, c) => texts[0][c] && t.includes(texts[0][c])))) continue;
    const boxes = rows.map((row) => row.map((cell) => cell.getBoundingClientRect()));
    if (!boxes[0].every((box, c) => boxes.every((row) => row[c].width > 0 && (Math.abs(row[c].left - box.left) < 3 || Math.abs(row[c].right - box.right) < 3)) && (c === 0 || box.left > boxes[0][c - 1].left))) continue;
    const look = (row) => { const s = getComputedStyle(row[1]), r = getComputedStyle(k.parentOf(row[1])); return `${s.fontWeight} ${s.color} ${s.backgroundColor} ${s.textTransform} ${s.fontSize} ${r.backgroundColor}`; };
    if (look(rows[0]) !== look(rows[1])) add('1.3.1', parent, `is a ${rows.length - 1}-row table drawn with boxes (${texts[0].filter(Boolean).join(' | ').slice(0, 60)}), so a screen reader cannot tell which column a value is in; use <table> with <th>, or the table roles`);
  }

  for (const heading of $$('h1, h2, h3, h4, h5, h6, [role=heading]')) {
    // The reader calls a box with no size hidden; a screen reader still stops at an empty heading.
    if (!k.closestTo(heading, '[aria-hidden=true]') && heading.checkVisibility({ visibilityProperty: true }) && clean(heading.textContent) === '' && name(heading) === '' && !heading.querySelector('svg, img:not([alt=""]), [aria-label]') && ![...heading.querySelectorAll('*')].some((n) => name(n) !== '')) add('1.3.1, 2.4.6', heading, 'is an empty heading, a stop in the heading list that says nothing; remove it or give it text');
  }

  // Text that heads what follows but is not a heading. The patch's `landmarks` reports large bold text; this is what it leaves.
  const HEADED = 'h1, h2, h3, h4, h5, h6, [role], li, table, header, footer, nav, aside, figure, blockquote, label, a, button, summary, legend, dt, dd';
  const base = Number.parseFloat(getComputedStyle(document.body).fontSize) || 16;
  const bold = [];
  for (const el of $$('p, div')) {
    const text = clean(el.textContent);
    if (text.length < 3 || text.length > 80 || !/^\p{L}/u.test(text) || /[.!,;:]$/.test(text) || !painted(el) || !shown(el) || k.closestTo(el, HEADED) || el.querySelector('h1, h2, h3, h4, h5, h6, img, svg, input, button, a, div, p')) continue;
    let next = el.nextElementSibling;
    while (next && !painted(next)) next = next.nextElementSibling;
    if (!next || words(next.textContent).length < 10 || next.matches('h1, h2, h3, h4, h5, h6')) continue;
    const style = getComputedStyle(el), size = Number.parseFloat(style.fontSize);
    const only = el.childElementCount === 1 && ownText(el) === '' && el.firstElementChild.matches('b, strong');
    const body = getComputedStyle(next);
    if (el.localName === 'p' && only && Number(body.fontWeight) < 600 && size < 22) bold.push(el);
    else if (size >= 22 && size >= base * 1.35 && size > Number.parseFloat(body.fontSize) * 1.3 && !(Number(style.fontWeight) >= 600 && el.childElementCount === 0)) {
      add('1.3.1', el, `is ${Math.round(size)}px text heading the text below it but not a heading, so heading navigation skips it; use <h2> to <h6>`, /(^|[-_\s])(title|heading|headline)/i.test(el.className) ? 'fail' : 'review');
    }
  }
  for (const el of bold) add('1.3.1', el, 'is a paragraph all in bold that heads the text below it, so heading navigation skips it; use a heading element', bold.length > 1 ? 'fail' : 'review');
}

// ---------------------------------------------------------------- Pictures

function altQuality(k) {
  const { $$, add, shown, painted, name, clean, words } = k;
  const FILE = /(^|[\s/])[\w%-]+\.(jpe?g|png|gif|webp|svg|avif|bmp|tiff?|heic)$/i;
  const CAMERA = /^((img|dsc[nf]?|pxl|image|photo|screenshot|screen shot|zrzut ekranu)[-_ ]?\d{2,}[\w-]*|[0-9a-f]{12,}|[0-9a-f-]{32,}|\d{4,}([-_x]\d+)*)$/i;
  const EMPTY_WORD = /^(an? |the )?(image|images|img|photo|photograph|picture|pic|graphic|icon|thumbnail|thumb|placeholder|spacer|alt|alt text|alternative text|image description|description|untitled|null|undefined|image here|obraz|obrazek|zdj[eę]cie|grafika|ikona|bild|foto|grafik|abbildung|imagen|immagine|зображення|фото)( of| here)?$/i;
  const STOCK = /^(product|item|article|hero|banner|gallery|slide|card|news|post|user|team|produkt\w*|artyku\w*)?[ -]?(image|photo|picture|thumbnail|img|zdj[eę]cie|obraz|bild|foto|imagen)?( \d+)?$/i;
  const CONTENT = /(^|[-_/.])(chart|graph|diagram|infographic|schema|flowchart|map|floor-?plan|timetable|schedule|menu|price-?list|size-?(chart|guide)|wykres|mapa|cennik|rozmiarow\w*|diagramm|karte)([-_.\d]|$)/i;
  const LETTERED = /(^|[-_/.])(banner|promo|sale|offer|quote|headline|heading|slogan|poster|flyer|leaflet|button|btn|cta|text|napis|baner|promocja|angebot)([-_.\d]|$)/i;
  const source = (el) => (el.currentSrc || el.getAttribute('src') || '');
  const file = (el) => source(el).startsWith('data:') ? '' : decodeURIComponent((source(el).split(/[?#]/)[0].split('/').pop() || '').replace(/%(?![0-9a-f]{2})/gi, ''));
  // One picture in two sizes keeps its file name in another folder; a name that says nothing ("image-1") proves nothing.
  const motif = (el) => { const stem = file(el).toLowerCase().replace(/(\.[a-z]{3,4})+$/, ''); return stem.length >= 8 && !STOCK.test(stem.replace(/[-_]/g, ' ')) ? stem : source(el).split(/[?#]/)[0]; };
  const same = new Map();
  let repeats = 0, lettered = 0; // both are often one template's doing: five examples are enough
  for (const el of $$('img, [role=img], input[type=image], area[alt]')) {
    if (k.closestTo(el, '[aria-hidden=true]') || !painted(el) && el.localName !== 'area') continue;
    const alt = name(el), box = el.getBoundingClientRect();
    if (alt !== '' && shown(el)) {
      if (FILE.test(alt) || CAMERA.test(alt)) { add('1.1.1', el, `has a file name for its text alternative (${JSON.stringify(alt.slice(0, 60))}); say what the picture shows, or alt="" if it only decorates`); continue; }
      // "Bild" is the German word for picture, and on a page in another language as likely a name, such as the newspaper's.
      const foreign = /^bild$/i.test(alt) && !/^de/i.test(k.closestTo(el, '[lang]')?.lang ?? '');
      if (EMPTY_WORD.test(alt)) { add('1.1.1', el, `has the text alternative ${JSON.stringify(alt)}, which says nothing of the picture${foreign ? ' unless it is a name' : ''}; say what it shows, or alt="" if it only decorates`, foreign ? 'review' : 'fail'); continue; }
      if (alt.length > 250) add('1.1.1', el, `has a ${alt.length}-character text alternative a listener cannot skip through; shorten it and put the rest on the page`, 'review');
      if (lettered < 5 && words(alt).length >= 3 && el.localName === 'img' && box.width >= 120 && (LETTERED.test(file(el)) || /\d+\s?%|\b(only|save|from|tylko|od|ab|nur)\b.*\d|[!]$/i.test(alt)) && ++lettered) add('1.4.5', el, 'may be a picture of words, which cannot be restyled or read when enlarged; use real text over the picture', 'review');
      // Its own words again right beside it: a listener hears them twice.
      const around = k.closestTo(el, 'a, button, figure, li') ?? k.parentOf(el);
      const beside = clean(around?.innerText);
      if (repeats < 5 && words(alt).length >= 2 && beside.length < 300 && ` ${words(beside).join(' ')} `.includes(` ${words(alt).join(' ')} `) && ++repeats) add('1.1.1', el, `repeats the text beside it (${JSON.stringify(alt.slice(0, 60))}), so it is read twice; use alt=""`, 'review');
      if (el.localName === 'img' && box.width >= 48 && box.height >= 48 && source(el)) same.set(alt, [...(same.get(alt) ?? []), el]);
    } else if (alt === '' && el.localName === 'img' && box.width >= 80 && box.height >= 60) {
      const caption = clean(k.closestTo(el, 'figure')?.querySelector('figcaption')?.textContent);
      const link = k.closestTo(el, 'a[href], button');
      if (CONTENT.test(file(el))) add('1.1.1', el, `is marked decorative, but its file name (${file(el).slice(0, 60)}) says it carries information; describe it if it does`, 'review');
      else if (caption !== '') add('1.1.1', el, `is marked decorative but has the caption ${JSON.stringify(caption.slice(0, 60))}; a picture worth a caption usually needs a text alternative`, 'review');
      else if (link && clean(link.innerText) === '' && name(link) !== '' && EMPTY_WORD.test(name(link))) add('1.1.1', el, 'is the whole of a link and marked decorative; its text alternative should say where the link goes', 'review');
    }
  }
  for (const [alt, els] of same) {
    const pictures = Map.groupBy(els, motif);
    if (pictures.size < 2 || new Set(els.map((el) => { const link = k.closestTo(el, 'a[href]'); return link ? k.place(link) : el; })).size < 2) continue;
    const second = [...pictures.values()][1][0];
    // "social-avatar" for five logos: a name from the code. A word such as "t-shirt" has a short part, "coca-cola" stands in the text too.
    const slug = /^[a-z]{3,}([-_][a-z]{3,})+$/.test(alt) && !document.body.innerText.toLowerCase().includes(alt), stock = STOCK.test(alt);
    add('1.1.1', second, `has the same text alternative (${JSON.stringify(alt.slice(0, 60))}) as ${pictures.size - 1} other picture${pictures.size > 2 ? 's' : ''}; ${slug ? 'that is a name from the code, so say what each one shows' : 'say what sets each one apart'}`, slug || (stock && pictures.size >= 3) ? 'fail' : 'review');
  }
  for (const el of $$('div, span, section, figure')) {
    if (clean(el.textContent) !== '' || el.childElementCount || el.hasAttribute('aria-label') || k.closestTo(el, '[aria-hidden=true], a, button')) continue;
    const url = /url\("?([^")]+)/.exec(getComputedStyle(el).backgroundImage)?.[1] ?? '';
    const box = el.getBoundingClientRect();
    if (url && !url.startsWith('data:') && box.width >= 120 && box.height >= 80 && CONTENT.test(url.split(/[?#]/)[0].split('/').pop())) add('1.1.1', el, `shows ${url.split(/[?#]/)[0].split('/').pop().slice(0, 60)} as a CSS background, which a screen reader never mentions; add role="img" and aria-label if it carries information`, 'review');
  }
}

// ---------------------------------------------------------------- Language

// Everyday words of each language. The ones past `uk` are not reported on their own strength alone but keep a neighbour from being mistaken.
const STOPWORDS = Object.fromEntries(Object.entries({
  en: 'the of and to in is that for it with as was on are be this by have from or had not but what all were when we there can an your which their if will each about how up out them then she many some so these would other into has more her two him see now my than been who its our you they his at no do any only',
  pl: 'i w na z do nie się jest to że o jak po co ale dla od przez przy był była było są tym tego jego jej ich oraz lub czy który która które być może można tylko już także ten ta te za ze pod nad przed bardzo więcej swoje swój nas was nasz twoje aby gdy jeśli bez we tej tych ma został będzie u',
  de: 'der die und in den von zu das mit sich des auf für ist im dem nicht ein eine als auch es an werden aus er hat dass sie nach wird bei einer um am sind noch wie einem über einen so zum war haben nur oder aber vor zur bis mehr durch man sein wurde ihre ihr wir ich kann wenn uns unsere alle diese',
  fr: 'le la les de des et en un une du est que qui dans pour par sur au aux avec ce il elle ne pas plus son sa ses se ou mais nous vous ils sont cette ces être été a ont leur leurs comme tout tous fait votre vos notre si même sans peut aussi où très d l qu',
  es: 'el la los las de que y en un una es por con para del se no lo su al como más pero sus le ya o este sí porque esta entre cuando muy sin sobre también me hasta hay donde quien desde todo nos durante todos uno ni contra otros ese eso ante ellos fue son está tu tus puede nuestro nuestra ha',
  it: 'il la le di che e un una in per è con non si da del della dei delle nel nella al alla lo gli i sono come più ma anche ha o se su questo questa ci dal dalla sul suo sua loro essere ogni tutti tutto molto quando dove cui tra fino senza nostro nostra vostro puoi tuo tua degli ai',
  uk: 'і в на з до не що це та як за його її але для від про був була було є ми ви вони він вона або якщо ще так який яка які щоб після при також може тільки бути має під їх у й із ж ваш ваші наш нас вас цей ця',
  ru: 'и в на с не что это как по его её но для от о был была было есть мы вы они он она или если ещё так который которая которые чтобы после при также может только быть под их у из же ваш наш нас вас этот эта к все',
  nl: 'de het een en van in is dat op te voor met zijn niet aan er om ook als bij door naar uit wordt worden maar nog wel je jij wij deze dit heeft hebben kan meer over tot onze uw we hij of zich geen',
  pt: 'o a os as de que e do da em um uma para com não por mais dos das se na no como mas ao ele seu sua ou ser quando muito há nos já está eu também só pelo pela até isso ela entre era depois sem mesmo aos ter seus são você',
  cs: 'a v na se je že s z do o to ve za by pro po si jako ale jsou být nebo který která které od při aby jen až už podle jeho jejich této tento také může více než co své k i není bude vás váš náš',
  sk: 'a v na sa je že s z do o to vo za by pre po si ako ale sú byť alebo ktorý ktorá ktoré od pri aby len až už podľa jeho ich tento tiež môže viac než čo svoje k aj nie bude vás váš náš',
  sv: 'och i att det som en på är av för med den till inte har de ett om var jag men sig så vi från du kan när nu vid eller ska efter upp även här min din vår alla under denna detta mer',
  da: 'og i at det som en på er af for med den til ikke har de et om var jeg men sig så vi fra du kan når nu ved eller skal efter op også her min din vores alle under denne dette mere',
  ro: 'și în la de cu pe nu este că un o din care mai pentru sau dar se au prin ca fi sunt fost această acest dacă toate noi voi lor lui ei',
  hu: 'a az és hogy nem is egy ez meg van de csak el már ha még mint vagy lesz volt azt minden ki kell itt nagyon amely ami több után ön',
  tr: 've bir bu da de için ile çok daha en gibi ne kadar olan olarak var ama sonra her ya mi veya değil ise siz biz tüm',
}).map(([code, list]) => [code, list.split(' ')]));

function language(k, stopwords) {
  const { $$, add, shown, painted, clean, ownText, name } = k;
  const sets = Object.entries(stopwords).map(([code, list]) => [code, new Set(list)]);
  const NAMES = { en: 'English', pl: 'Polish', de: 'German', fr: 'French', es: 'Spanish', it: 'Italian', uk: 'Ukrainian', ru: 'Russian', nl: 'Dutch', pt: 'Portuguese', cs: 'Czech', sk: 'Slovak', sv: 'Swedish', da: 'Danish', ro: 'Romanian', hu: 'Hungarian', tr: 'Turkish' };
  const KIN = [['cs', 'sk'], ['da', 'no', 'nb', 'nn', 'sv'], ['es', 'ca', 'gl', 'pt', 'an'], ['uk', 'ru', 'be', 'bg', 'mk', 'sr'], ['nl', 'af', 'fy'], ['de', 'lb', 'gsw', 'nds'], ['it', 'co', 'sc'], ['fr', 'oc'], ['ro', 'mo'], ['en', 'sco']];
  const kin = (a, b) => a === b || KIN.some((group) => group.includes(a) && group.includes(b));
  const SCRIPTS = [['Cyrillic', /\p{Script=Cyrillic}/gu, /^(ru|uk|be|bg|mk|sr|kk|ky|mn|tg)$/], ['Greek', /\p{Script=Greek}/gu, /^el$/], ['Arabic', /\p{Script=Arabic}/gu, /^(ar|fa|ur|ps|ku|ug|sd)$/], ['Hebrew', /\p{Script=Hebrew}/gu, /^(he|yi|iw)$/],
    ['Thai', /\p{Script=Thai}/gu, /^th$/], ['Devanagari', /\p{Script=Devanagari}/gu, /^(hi|mr|ne|sa)$/], ['Korean', /\p{Script=Hangul}/gu, /^ko$/], ['Chinese or Japanese', /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu, /^(zh|ja|yue|ko)$/]];
  const langOf = (el) => (k.closestTo(el, '[lang]')?.getAttribute('lang') ?? '').trim().toLowerCase().split('-')[0];
  const tokens = (text) => text.toLowerCase().replace(/https?:\S+|\S+@\S+/g, ' ').match(/\p{L}+/gu) ?? [];
  /** The language of a text and how sure: share of everyday words, those of `declared`, and the runner-up. */
  const detect = (text, declared) => {
    const list = tokens(text);
    const score = sets.map(([code, set]) => [code, list.filter((word) => set.has(word)).length, new Set(list.filter((word) => set.has(word))).size]).sort((a, b) => b[1] - a[1]);
    let [[code, hits, distinct]] = score;
    const cyrillic = text.match(/\p{Script=Cyrillic}/gu)?.length ?? 0;
    if (cyrillic > 10) code = /[іїєґ]/i.test(text) ? 'uk' : /[ыэъё]/i.test(text) ? 'ru' : code;
    return { code, count: list.length, distinct, share: hits / (list.length || 1), margin: hits - (score.find(([other]) => !kin(other, code))?.[1] ?? 0), own: score.find(([other]) => other === declared)?.[1] ?? 0, hits };
  };
  const clear = (d, declared, share) => !kin(d.code, declared) && d.share >= share && d.own * 3 <= d.hits && d.margin >= Math.max(2, d.hits * 0.4) && d.distinct >= Math.min(5, d.count / 4);

  const SKIP = 'script, style, noscript, template, code, pre, kbd, samp, svg, textarea, [translate=no], .notranslate, iframe, option';
  const units = new Map(); // block -> its text
  for (const el of $$('*')) {
    if (ownText(el) === '' || k.closestTo(el, SKIP) || !painted(el) || !shown(el)) continue;
    let block = el;
    while (block !== document.body && getComputedStyle(block).display.startsWith('inline')) block = k.parentOf(block);
    for (const unit of new Set([block, el])) if (!units.has(unit)) units.set(unit, clean(unit === block && block.querySelector('p, div, ul, table, [lang]') ? ownText(block) : unit.innerText));
  }
  const root = document.documentElement, declared = langOf(root);
  let wrong; // the language the page as a whole is really in, when its lang says another
  if (declared) {
    const blocks = [...units].filter(([el]) => langOf(el) === declared && !k.closestTo(k.parentOf(el), '[lang]:not(html)'));
    const seen = new Set();
    const text = blocks.filter(([, t]) => tokens(t).length >= 4 && !seen.has(t) && seen.add(t)).map(([, t]) => t).join(' \n');
    const d = detect(text, declared);
    if (d.count >= 25 && clear(d, declared, 0.2)) {
      wrong = d.code;
      add('3.1.1', root, `says lang="${root.getAttribute('lang')}", but the page is written in ${NAMES[d.code]}, so a screen reader reads it with the wrong voice; set lang="${d.code}"`, d.count >= 50 ? 'fail' : 'review');
    }
  }
  const reported = [];
  for (const [el, text] of [...units].reverse()) { // innermost first
    if (reported.length >= 10) break;
    if (reported.some((other) => el.contains(other) || other.contains(el))) continue;
    const own = langOf(el);
    if (own === '') continue;
    const letters = text.match(/\p{L}/gu)?.length ?? 0;
    const script = SCRIPTS.find(([, letter, langs]) => !langs.test(own) && (text.match(letter)?.length ?? 0) > letters * 0.6);
    if (script && letters >= 20) {
      reported.push(el);
      add('3.1.2', el, `is written in ${script[0]} letters inside lang="${own}", so a screen reader skips or garbles it; add its own lang`, letters >= 40 ? 'fail' : 'review');
      continue;
    }
    for (const part of new Set([text, ...text.split(/(?<=[.!?:»”"])\s+/)])) {
      const d = detect(part, own);
      if (d.count < 6 || d.code === wrong && own === declared) continue;
      const sure = d.count >= 12 && clear(d, own, 0.28);
      if (!sure && !(d.own === 0 && d.hits >= 3 && clear(d, own, 0.36))) continue;
      reported.push(el);
      add('3.1.2', el, `has ${NAMES[d.code]} text (${JSON.stringify(part.slice(0, 50))}) inside lang="${own}", so a screen reader reads it with the wrong voice; put lang="${d.code}" on it`, sure ? 'fail' : 'review');
      break;
    }
  }

  const ENGLISH_UI = /^(close|close (menu|dialog|modal)|search|next|previous|prev|next slide|previous slide|open|open menu|toggle (menu|navigation)|main (menu|navigation)|skip to (main )?content|skip to main|loading|back to top|go to slide \d+|slide \d+ of \d+|show more|show password|shopping cart|play video|pagination|breadcrumb|carousel|remove|dismiss|scroll to top)$/i;
  if (/^(pl|de|fr|es|it|uk|cs|sk|pt|ro|hu)$/.test(declared) && wrong !== 'en') {
    const english = $$('[aria-label], img[alt], [title]').filter((el) => langOf(el) === declared && shown(el) && ENGLISH_UI.test(clean(el.getAttribute('aria-label') ?? el.getAttribute('alt') ?? el.getAttribute('title'))));
    if (english.length) add('3.1.2', english[0], `is named in English (${JSON.stringify(name(english[0]).slice(0, 40))})${english.length > 1 ? `, as are ${english.length - 1} more` : ''} on a ${NAMES[declared]} page; only screen reader users meet this untranslated text`, 'review');
  }
  const NATIVE = { english: 'en', deutsch: 'de', français: 'fr', español: 'es', italiano: 'it', polski: 'pl', українська: 'uk', русский: 'ru', nederlands: 'nl', português: 'pt', čeština: 'cs', slovenčina: 'sk', svenska: 'sv', dansk: 'da', română: 'ro', magyar: 'hu', türkçe: 'tr', 日本語: 'ja', 中文: 'zh', 한국어: 'ko', العربية: 'ar', עברית: 'he', ελληνικά: 'el' };
  const choices = $$('a, button, option').filter((el) => { const code = NATIVE[clean(el.textContent).toLowerCase()]; return code && code !== langOf(el.querySelector('[lang]') ?? el) && shown(el); });
  if (choices.length >= 2) add('3.1.2', choices[0], `and ${choices.length - 1} more language names carry no lang, so each is read with the page's voice; add lang to each`, 'review');
}

// ---------------------------------------------------------------- Page title

function pageTitle(k) {
  const { $$, add, shown, clean, words, name } = k;
  const title = clean(document.title);
  if (title === '') return; // the patch's `document` rule
  const el = document.querySelector('title') ?? document.documentElement;
  const SCAFFOLD = /^(untitled( document| page)?|document|new page|page ?\d*|page title|title|index|index\.\w+|react app|vite app|vite \+ \w+( \+ ts)?|create next app|next\.js app|nuxt( app)?|vue app|angular app|my app|app|test|website|web page|enter the title of your .*|bez tytułu|dokument|unbenanntes dokument|[\w-]+\.(html?|php|aspx?|jsp))$/i;
  if (SCAFFOLD.test(title)) { add('2.4.2', el, `is ${JSON.stringify(title)}, a placeholder that names neither the page nor the site; write "<page> - <site>"`); return; }
  const headings = $$('h1, [role=heading][aria-level="1"]').filter(shown).map(name);
  const inner = /^https?:$/.test(location.protocol) && location.pathname.split('/').filter((part) => part && !/^(index\.\w+|home|[a-z]{2}(-[a-z]{2})?)$/i.test(part)).length > 0;
  if (/^(home|home ?page|main|welcome|start|strona główna|startseite|accueil|inicio)$/i.test(title)) { add('2.4.2', el, `is only ${JSON.stringify(title)}, which does not say whose page it is${inner ? ' and is not the home page' : ''}; write "<page> - <site>"`, inner && headings.length ? 'fail' : 'review'); return; }
  // Same word in another form (order, orders; zamówienie, zamówienia) counts: the first five letters decide.
  const stems = (text) => new Set(words(text).filter((word) => word.length > 2).map((word) => word.slice(0, 5)));
  const own = [...stems(title)];
  const meta = $$('meta[property="og:site_name"], meta[property="og:title"], meta[name="application-name"]', document.head).map((m) => m.content).join(' ');
  if (!headings.length || !own.length) return;
  const heading = headings.join(' ');
  if (own.some((stem) => stems(`${heading} ${meta}`).has(stem)) || own.some((stem) => location.hostname.includes(stem))) return;
  const everywhere = stems(`${document.body.textContent} ${$$('[alt], [aria-label]').map((e) => `${e.getAttribute('alt') ?? ''} ${e.getAttribute('aria-label') ?? ''}`).join(' ')} ${decodeURIComponent(location.pathname).replace(/[-_/.]/g, ' ')}`);
  const nowhere = own.length >= 2 && !own.some((stem) => everywhere.has(stem)) && words(document.body.innerText).length >= 40;
  add('2.4.2', el, `is ${JSON.stringify(title.slice(0, 80))}, which shares no word with the page's heading ${JSON.stringify(headings[0].slice(0, 60))}${nowhere ? ' or anything else on it' : ''}; name this page in it`, nowhere ? 'fail' : 'review');
}

// ---------------------------------------------------------------- Links, headings and labels that do not tell things apart

function namesApart(k) {
  const { $$, add, shown, clean, name, role, words, targets, FIELD, TYPED, painted } = k;
  const plain = (text) => words(text).join(' ');
  /** The text a screen reader can ask for around a link: its list item, paragraph, cell. */
  const context = (el) => {
    const around = k.closestTo(el, 'li, p, td, dd, [role=listitem]');
    const more = [...targets(el, 'aria-describedby').map((t) => t.textContent), el.title, around?.textContent].join(' ');
    return words(more).length > words(name(el)).length + 1;
  };
  /** The heading of the block a link is in (W3C technique H80), or the words of its slide or group: only where the block has one of each. */
  const headed = (el) => {
    const alone = (box) => new Set($$('a[href]', box).filter((a) => shown(a) && VAGUE.test(plain(name(a)))).map((a) => a.href)).size === 1;
    const group = k.closestTo(el, '[role=group]');
    if (group && alone(group) && words(group.innerText).length > words(el.innerText).length) return true;
    let box = k.parentOf(el);
    while (box && !box.querySelector('h2, h3, h4, h5, h6, [role=heading]')) box = k.parentOf(box);
    if (!box || box.matches('main, [role=main], body') || box.querySelector('h1')) return false;
    const own = $$('h2, h3, h4, h5, h6, [role=heading]', box).filter((h) => shown(h) && name(h) !== '');
    return own.length === 1 && (own[0].compareDocumentPosition(el) & 4) !== 0 && alone(box);
  };
  // The patch reports "click here" and "read more"; these are the other words and languages it does not know.
  const VAGUE = /^(open|view|show|info|info here|download|pdf|start|continue|visit|website|see details|view details|view more|find out more|discover|zobacz|zobacz więcej|sprawdź|dowiedz się więcej|przejdź|pobierz|otwórz|pokaż|hier|hier klicken|mehr|mehr erfahren|weiterlesen|weiter|zum artikel|ansehen|ici|cliquez ici|en savoir plus|lire la suite|voir plus|aquí|haga clic aquí|leer más|ver más|más información|qui|clicca qui|leggi tutto|scopri di più|тут|детальніше|читати далі|більше)$/;
  /** One of a menu or a plain list of links, where a word is enough: the others, and the menu's name, say what it belongs to. */
  const inMenu = (el) => {
    if (k.closestTo(el, 'nav, [role=navigation], [role=menu], [role=menubar], footer, [role=contentinfo], [class*=breadcrumb i]')) return true;
    const item = k.closestTo(el, 'li, [role=listitem]') ?? el, own = plain(name(el));
    const peers = [...(k.parentOf(item)?.children ?? [])].filter((other) => other.localName === item.localName && shown(other));
    const texts = peers.map((other) => { const link = other.matches('a[href]') ? other : other.querySelector('a[href]'); return link && plain(other.textContent) === plain(link.textContent) ? plain(name(link)) : null; });
    return texts.length >= 3 && !texts.includes(null) && texts.filter((text) => text === own).length === 1;
  };
  const links = $$('a[href]').filter((el) => role(el) === 'link' && shown(el) && name(el) !== '');
  const loose = [];
  for (const el of links) {
    if (VAGUE.test(plain(name(el))) && !context(el) && !headed(el) && !inMenu(el)) { loose.push(el); add('2.4.4', el, `says only ${JSON.stringify(name(el))}, and nothing around it says of what; name the destination in the link`, k.closestTo(el, 'article, section, [class*=card i], tr') ? 'review' : 'fail'); }
    else if (/^https?:\/\/\S{40,}$/.test(name(el))) add('2.4.4', el, 'is a long web address read out character by character; use words for where it goes', 'review');
  }
  for (const [text, els] of Map.groupBy(links, (el) => plain(name(el)))) {
    const bare = els.filter((el) => !context(el) && !loose.includes(el) && !k.closestTo(el, 'nav'));
    const places = Map.groupBy(bare, k.place);
    if (text && places.size > 1) add('2.4.4', [...places.values()][1][0], `has the same text (${JSON.stringify(text.slice(0, 40))}) as ${places.size - 1} other link${places.size > 2 ? 's' : ''} going elsewhere, so a list of links cannot tell them apart; name each destination`, 'review');
  }
  const near = (el) => { let up = k.parentOf(el); for (let i = 0; up && i < 4 && words(up.textContent).length <= words(el.textContent).length + 1; i++) up = k.parentOf(up); return plain(up?.textContent.slice(0, 200)); };
  for (const [text, els] of Map.groupBy($$('button, [role=button], input[type=button], input[type=submit]').filter((el) => shown(el) && painted(el) && name(el) !== ''), (el) => plain(name(el)))) {
    const plainOnes = els.filter((el) => !targets(el, 'aria-describedby').length && !k.closestTo(el, 'dialog, [role=dialog], [role=group][aria-label], [role=group][aria-labelledby], fieldset'));
    if (text && plainOnes.length >= 3 && new Set(plainOnes.map(near)).size === plainOnes.length) add('2.4.6', plainOnes[1], `is one of ${plainOnes.length} buttons called ${JSON.stringify(name(plainOnes[1]).slice(0, 40))}, each for something else; add what it acts on, for example with aria-label or aria-describedby`, 'review');
  }

  const SAYS_NOTHING = /^(heading|heading \d|title|subtitle|headline|section|section \d+|section title|text|untitled|lorem ipsum.*|your (title|heading|headline)( here)?|add (a )?(title|heading).*|new section|nagłówek( \d)?|tytuł|tytuł sekcji|überschrift|titel|titre|título|titolo|заголовок)$/;
  const headings = $$('h1, h2, h3, h4, h5, h6, [role=heading]').filter((el) => shown(el) && name(el) !== '');
  const level = (el) => Number(el.getAttribute('aria-level') ?? el.localName[1] ?? 2);
  const parents = headings.map((el, i) => headings.slice(0, i).findLast((other) => level(other) < level(el)));
  const groups = Map.groupBy(headings.keys(), (i) => `${level(headings[i])} ${plain(name(headings[i]))} ${headings.indexOf(parents[i])}`);
  for (const el of headings) if (SAYS_NOTHING.test(plain(name(el)))) add('2.4.6', el, `is a placeholder (${JSON.stringify(name(el).slice(0, 40))}) that does not say what follows; name the section`, /^(text|section|title|headline|titel|heading|tytuł)$/.test(plain(name(el))) && plain(name(el)) !== 'heading' ? 'review' : 'fail');
  for (const indexes of groups.values()) {
    const el = headings[indexes[1]];
    if (el && plain(name(el)) && !SAYS_NOTHING.test(plain(name(el)))) add('2.4.6', el, `is one of ${indexes.length} headings ${JSON.stringify(name(el).slice(0, 40))} under the same heading, so the heading list cannot tell the sections apart`, 'review');
  }

  const FIELD_WORD = /^(field|input|input field|text ?field|text ?box|label|form field|textfield|your input|enter text|text input|pole|pole tekstowe|etykieta|eingabefeld|textfeld|feld|champ|campo)( ?\d+)?$/;
  const ICON = /(^|\s)((arrow|chevron|expand|keyboard|shopping|account|play|navigate|check|more|add|remove|favorite|star|local|location|calendar|file|cloud|visibility)_[a-z]+(_[a-z]+)*)(\s|$)/;
  const fields = $$(FIELD).filter((el) => shown(el) && name(el) !== '');
  for (const el of fields) {
    const own = name(el);
    if (FIELD_WORD.test(plain(own))) add('2.4.6, 3.3.2', el, `is labelled only ${JSON.stringify(own)}, which does not say what to enter; name what it asks for`);
    else if (/^[a-z]+([_-][a-z0-9]+)+$|^[a-z]+([A-Z][a-z0-9]+)+$/.test(own) && [el.id, el.getAttribute('name')].includes(own)) add('2.4.6, 3.3.2', el, `is labelled with its name in the code (${JSON.stringify(own)}); use words a person would`);
  }
  for (const el of $$('button, a[href], [role=button]').filter(shown)) {
    // "SVG" or "ICON" in plain sight is a subject or a title, not what a tool wrote for a picture.
    if (/^(icon|svg|ikona)$/.test(plain(name(el))) && plain(el.innerText) === plain(name(el))) continue;
    if (/^(button|btn|icon|link|knopf|przycisk|ikona|schaltfläche|svg|icon button)( ?\d+)?$/.test(plain(name(el)))) add('4.1.2, 2.4.6', el, `is named only ${JSON.stringify(name(el))}, which does not say what it does`);
    else if (ICON.test(name(el)) && !el.hasAttribute('aria-label')) add('4.1.2', el, `is read out with the code name of its icon (${JSON.stringify(ICON.exec(name(el))[2])}); put aria-hidden="true" on the icon and name the control in words`);
  }
  // Two fields of one group that sound the same.
  const typed = fields.filter((el) => el.matches(TYPED) && !el.readOnly && !el.disabled && !(el.maxLength > 0 && el.maxLength <= 2) && k.closestTo(el, 'form'));
  const scope = (el) => k.closestTo(el, 'fieldset, [role=group], tr, li, section, article, form');
  for (const els of Map.groupBy(typed, (el) => plain(name(el))).values()) {
    const twin = els.slice(1).find((el) => els[0] !== el && el.form === els[0].form && scope(el) === scope(els[0]) && !targets(el, 'aria-describedby').length);
    if (!twin) continue;
    const between = headings.some((h) => els[0].compareDocumentPosition(h) & 4 && h.compareDocumentPosition(twin) & 4);
    add('2.4.6, 3.3.2', twin, `has the same label (${JSON.stringify(name(twin).slice(0, 40))}) as an earlier field of this form, so a listener cannot tell which one this is; say whose or which in the label, or group each set in a <fieldset> with a <legend>`, between ? 'review' : 'fail');
  }
}

// ---------------------------------------------------------------- Instructions that need eyes

function instructions(k) {
  const { $$, add, shown, painted, clean, ownText, name, words, hue, FIELD } = k;
  const L = '(?<![\\p{L}])', R = '(?![\\p{L}])';
  const COLOURS = { red: 'red|czerwon\\p{L}*|rote?[nrsm]?', green: 'green|zielon\\p{L}*|grüne?[nrsm]?', blue: 'blue|niebiesk\\p{L}*|blaue?[nrsm]?', yellow: 'yellow|żółt\\p{L}*|gelbe?[nrsm]?', orange: 'orange[nrsm]?|pomarańczow\\p{L}*', purple: 'purple|fioletow\\p{L}*|lila', grey: 'gr[ea]y|szar\\p{L}*|graue?[nrsm]?', pink: 'pink|różow\\p{L}*' };
  const COLOUR = Object.values(COLOURS).join('|');
  const SHAPE = 'round|square|circular|triangular|okrągł\\p{L}*|kwadratow\\p{L}*|trójkątn\\p{L}*|runde?[nrsm]?|eckige?[nrsm]?|dreieckige?[nrsm]?';
  const VERB = 'click|press|tap|select|use|choose|hit|push|see|kliknij|naciśnij|wciśnij|wybierz|użyj|klikając|klicken|drücken|tippen|wählen|benutzen|klicke|drücke|tippe|wähle';
  const THING = 'button|icon|link|box|arrow|tab|menu|form|panel|sidebar|column|przycisk\\p{L}*|ikon\\p{L}*|strzałk\\p{L}*|pol[ea]|menu|link\\p{L}*|schaltfläche|knopf|taste|symbol|pfeil|spalte';
  const SIDE = 'on (the|your) (right|left)|(on|to|at) the (right|left|top|bottom|right-hand|left-hand)( side| corner| of)?|in the (top|bottom|upper|lower)[ -](right|left)|po (prawej|lewej)( stronie)?|z (prawej|lewej)( strony)?|w (prawym|lewym) (górnym|dolnym) rogu|rechts|links oben|links unten|auf der (rechten|linken) seite|oben rechts|unten rechts';
  const re = (source) => new RegExp(source, 'iu');
  const look = re(`${L}(${VERB})${R}[^.!?]{0,40}?${L}(${COLOUR}|${SHAPE})${R}(\\s+\\p{L}+)?\\s+(${THING})${R}|${L}(${VERB})${R}[^.!?]{0,20}?${L}(${THING})${R}\\s+(${COLOUR}|${SHAPE})${R}`);
  const side = re(`${L}(${VERB})${R}[^.!?]{0,50}?${L}(${THING})${R}[^.!?]{0,25}?${L}(${SIDE})${R}`);
  const required = re(`${L}(fields?|items?|entries|questions|labels?|marked|shown|highlighted|p[oó]l[ae]?|pozycje|felder|pflichtfelder|angaben)${R}[^.!?]{0,40}?${L}(${COLOUR})${R}[^.!?]{0,40}?${L}(required|mandatory|must|obligatory|wymagan\\p{L}*|obowiązkow\\p{L}*|pflicht\\p{L}*|erforderlich)${R}|${L}(required|mandatory|wymagan\\p{L}*|obowiązkow\\p{L}*|pflichtfelder|erforderliche)${R}[^.!?]{0,40}?${L}(${COLOUR})${R}`);
  const state = re(`${L}(items?|dates?|days?|seats?|rows?|slots?|products?|results?|pozycje|dni|terminy|miejsca|wiersze|tage|termine|plätze)${R}\\s+(\\p{L}+\\s+)?(in|on|marked|shown|na|w kolorze|oznaczone|zaznaczone|in|markierte)\\s+(\\p{L}+\\s+)?(${COLOUR})${R}\\s+(are|is|have|mean|indicate|są|oznacza\\p{L}*|sind|bedeuten)${R}`);
  const controls = $$('button, a[href], [role=button], input[type=submit], input[type=button], summary').filter((el) => shown(el) && painted(el));
  for (const el of $$('p, li, div, span, label, legend, td, dd, small, em, strong, h2, h3, h4, figcaption')) {
    if (ownText(el) === '' || k.closestTo(el, 'a, button, nav, script, style') || !painted(el) || !shown(el)) continue;
    if (/^(em|strong|span|small)$/.test(el.localName) && k.closestTo(k.parentOf(el), 'p, li, label, legend, td, dd') && getComputedStyle(el).display === 'inline') continue; // read with its sentence
    if (el.localName === 'div' && el.querySelector('p, div, li')) continue;
    for (const sentence of clean(el.innerText).split(/(?<=[.!?])\s+/)) {
      if (sentence.length > 300) continue;
      if (required.test(sentence)) {
        // Fields whose label is drawn in that colour and says nothing else.
        const colour = Object.keys(COLOURS).find((key) => re(`${L}(${COLOURS[key]})${R}`).test(sentence));
        const star = /[*✱]|required|mandatory|wymagan|obowiązkow|pflicht|erforderlich/i;
        if (/\*|asterisk|gwiazdk|sternchen/i.test(sentence)) continue;
        const marked = $$(FIELD).filter((field) => shown(field) && [...(field.labels ?? [])].some((label) => [label, ...$$('*', label)].some((part) => ownText(part) && hue(getComputedStyle(part).color) === colour)) || hue(getComputedStyle(field).borderTopColor) === colour);
        const silent = marked.filter((field) => !star.test([...(field.labels ?? [])].map((label) => label.innerText).join(' ')));
        if (silent.length) add('1.4.1', el, `says required fields are ${colour}, and ${silent.length} field${silent.length > 1 ? 's are' : ' is'} marked by that colour alone, which a colour-blind or blind person cannot tell; write "required" or * in the label as well`);
        else if (!marked.length) add('1.4.1', el, 'explains a meaning by colour alone; say it in words or with a sign as well', 'review');
      } else if (state.test(sentence)) add('1.4.1', el, `explains a meaning by colour (${JSON.stringify(sentence.slice(0, 80))}); check the same is said in words or with a sign`, 'review');
      const match = look.exec(sentence) ?? side.exec(sentence);
      if (!match) continue;
      const said = ` ${words(sentence).join(' ')} `;
      // Named as well ("the green Continue button"): nobody needs to see it. Nor when the text quotes a name.
      const named = controls.some((control) => { const own = words(name(control)).join(' '); return own.length > 2 && !/^(button|link|menu|icon)$/.test(own) && said.includes(` ${own} `); }) || /["“„»'‘][^"”“«'’]{2,40}["”“«'’]/u.test(sentence);
      const box = el.getBoundingClientRect();
      const byLook = look.test(sentence);
      const colour = byLook && Object.keys(COLOURS).find((key) => re(`${L}(${COLOURS[key]})${R}`).test(match[0]));
      const right = /right|praw|recht/i.test(match[0]);
      const meant = controls.filter((control) => {
        const b = control.getBoundingClientRect(), style = getComputedStyle(control);
        if (colour) return hue(style.backgroundColor) === colour || (hue(style.backgroundColor) === '' && hue(style.color) === colour);
        if (byLook) return b.width - b.height < 4 && Number.parseFloat(style.borderRadius) * 2 >= b.height * 0.9;
        return Math.abs(b.top - box.top) < 600 && (right ? b.left >= box.left + box.width / 2 : b.right <= box.left + box.width / 2);
      });
      if (named) continue;
      add('1.3.3', el, `points to a control by ${byLook ? (colour ? 'colour' : 'shape') : 'position'} only (${JSON.stringify(match[0].slice(0, 80))}), which a blind person cannot follow; add its name`, byLook && meant.length ? 'fail' : 'review');
    }
  }
}

// ---------------------------------------------------------------- Fields: what they ask for

function fieldPurpose(k) {
  const { $$, add, shown, name, clean, ownText, painted, targets, words, beside, TYPED } = k;
  const PURPOSE = [
    ['email', /^(your |twój |ihre |deine |votre |tu |my )?(e-?mail|e-?mail address|adres e-?mail|e-?mail-?adresse|adresse e-?mail|correo electrónico|indirizzo e-?mail)$/, /^(email|username)$/],
    ['tel', /^(your |twój )?((mobile |cell |tele)?phone( number)?|mobile( number)?|telefon|numer telefonu|nr telefonu|telefonnummer|handynummer|téléphone|teléfono|telefono)$/, /^tel(-.*)?$/],
    ['given-name', /^(your )?(first name|given name|forename|imię|vorname|prénom)$/, /^(given-name|name)$/],
    ['family-name', /^(your )?(last name|surname|family name|nazwisko|nachname|familienname|apellidos?|cognome)$/, /^(family-name|name)$/],
    ['name', /^(your )?(full name|name and surname|imię i nazwisko|vor- und nachname|nom complet|nombre completo)$/, /^(name|cc-name)$/],
    ['postal-code', /^(post ?code|postal code|zip( code)?|kod pocztowy|plz|postleitzahl|code postal|código postal|cap)$/, /^postal-code$/],
    ['cc-number', /^(card number|credit card number|numer karty|kartennummer)$/, /^cc-number$/],
  ];
  const label = (el) => clean(name(el).toLowerCase().replace(/\((required|optional|wymagane|opcjonalne|optional|pflichtfeld)\)|[*:]/g, ''));
  const HANDLED = /^(e-?mail|tel|phone|mobile|full-?name|name|given-?name|first-?name|family-?name|last-?name|surname|bill-?name|zip|postal|postal-?code|postcode|bill-?zip|card|card-?number|cc-?number|ccnum)$/i; // the patch reads these names itself
  const fields = $$(TYPED).filter((el) => shown(el) && !el.disabled && !el.readOnly);
  const asks = new Map(fields.map((el) => [el, PURPOSE.find(([, pattern]) => pattern.test(label(el)))]));
  for (const [el, purpose] of asks) {
    if (purpose) {
      const [token, , fits] = purpose;
      const own = (el.getAttribute('autocomplete') ?? el.form?.getAttribute('autocomplete') ?? '').trim().toLowerCase();
      const last = own.split(/\s+/).pop();
      const mates = [...asks].filter(([other, p]) => p && other.form === el.form).length;
      if (last && !/^(on|off)$/.test(last)) {
        if (!fits.test(last) && /^[a-z-]+\d?$/.test(last) && /^(name|given-name|family-name|email|tel|postal-code|street-address|address-.*|cc-.*|country.*|organization|bday.*|username|nickname)$/.test(last)) add('1.3.5', el, `asks for ${JSON.stringify(name(el).slice(0, 40))} but its autocomplete says "${last}", so the browser fills in the wrong data; set autocomplete="${token}"`);
      } else if (mates >= 2 && !HANDLED.test(el.getAttribute('name') ?? el.id) && !/^(email|tel)$/.test(el.type) && el.form) add('1.3.5', el, `asks for the person's ${token} but does not say so; set autocomplete="${token}"`);
    }
    // A star only eyes can see, on a field that does not say it is required.
    const star = [...(el.labels ?? [])].flatMap((l) => $$('[aria-hidden=true]', l)).find((part) => /^[*✱]$/.test(clean(part.textContent)) && painted(part));
    if (star && !el.required && el.getAttribute('aria-required') !== 'true' && !/required|wymagan|pflicht/i.test(name(el))) add('3.3.2, 1.3.1', el, 'is marked required by a * hidden from screen readers and nothing else; add the required attribute or aria-required="true"');
    // A format the browser enforces but the page does not mention.
    const hints = clean([el.placeholder, el.title, name(el), ...targets(el, 'aria-describedby').map((t) => t.textContent), ...beside(el).map(ownText)].join(' '));
    if (el.pattern && !/^\.[*+]$/.test(el.pattern) && !/\d|format|letters|characters|digits|cyfr|znak|liter|zeichen|ziffern|@/i.test(hints) && words(hints).length < 12) add('3.3.2', el, `accepts only a certain format (pattern="${el.pattern.slice(0, 40)}") that nothing on the page tells; add an example beside it`, 'review');
  }
}

// ---------------------------------------------------------------- Sound and video

function media(k) {
  const { $$, add, painted, name, shown } = k;
  const PAUSE = /pause|stop|mute|wstrzymaj|zatrzymaj|wycisz|pausieren|anhalten|stumm|arrêter|pausar|detener|ferma|зупинити/i;
  const pausable = $$('button, [role=button], [role=switch], input[type=checkbox]').some((el) => shown(el) && PAUSE.test(name(el) || el.textContent));
  const PLAY = /play|odtwórz|odtwarz|abspielen|wiedergabe|lire|lecture|reproducir|riproduci|відтвор/i;
  // A button that lies on this very video: named for pausing, or for playing while the video stands still, as it does out of view.
  const switchOn = (el) => {
    const b = el.getBoundingClientRect();
    let box = k.parentOf(el);
    for (let i = 0; box && i < 5; box = k.parentOf(box), i++) if ($$('button, [role=button], [role=switch]', box).some((button) => {
      const r = button.getBoundingClientRect(), x = r.x + r.width / 2, y = r.y + r.height / 2;
      return shown(button) && x > b.left && x < b.right && y > b.top && y < b.bottom && (PAUSE.test(name(button)) || (el.paused && PLAY.test(name(button))));
    })) return true;
    return false;
  };
  for (const el of $$('video, audio')) {
    const visible = el.localName === 'video' && painted(el);
    if (el.localName === 'video' && !visible) continue;
    const long = el.loop || !(el.duration <= 5);
    const known = el.loop || Number.isFinite(el.duration);
    if (visible && el.autoplay && el.muted && !el.controls && long && !pausable && !switchOn(el)) add('2.2.2', el, 'plays by itself and has no way to stop it, which distracts people from reading; add controls or a pause button', el.loop && !k.closestTo(el, 'a') ? 'fail' : 'review');
    if (el.autoplay && !el.muted && !el.controls && !pausable && (el.loop || !(el.duration <= 3))) add('1.4.2', el, 'starts sound by itself with no way to stop it, over which a screen reader cannot be heard; do not autoplay, or add controls', known && !(el.localName === 'video' && el.mozHasAudio === false) && el.localName === 'audio' ? 'fail' : 'review');
    if (visible && !el.muted && !el.querySelector('track[kind=captions], track[kind=subtitles]') && ![...el.textTracks].some((t) => /captions|subtitles/.test(t.kind))) add('1.2.2', el, 'has no captions track; add one unless the captions are in the picture or there is no speech', 'review');
    const near = `${k.closestTo(el, 'figure, article, section, div, main')?.innerText ?? ''} ${el.getRootNode() === document ? '' : el.getRootNode().textContent}`;
    if (el.localName === 'audio' && el.controls && !/transcri|transkry|zapis rozmowy|abschrift/i.test(near)) add('1.2.1', el, 'has no transcript beside it; add one or link to it', 'review');
  }
  for (const el of $$('iframe[src*="youtube"], iframe[src*="vimeo"]')) {
    if (painted(el) && /[?&]autoplay=1/.test(el.src) && !/[?&](mute|muted|background)=1/.test(el.src)) add('1.4.2', el, 'embeds a video that starts with sound by itself; drop autoplay=1', 'review');
  }
}

// ---------------------------------------------------------------- Errors, by making some

const PROBE = "Symbol.for('content.form-probe')";

// Finds the forms, and keeps the page from sending anything a page script could still send.
function findForms(k, key) {
  const { $$, shown, FIELD, name, painted } = k;
  const state = window[key] = { forms: [], before: null, native: false };
  for (const root of [window, ...k.roots]) root.addEventListener('submit', (event) => event.preventDefault()); // last to run, so the page's own handler goes first
  HTMLFormElement.prototype.submit = () => {};
  WebSocket.prototype.send = () => {};
  navigator.sendBeacon = () => true;
  window.open = () => null;
  for (const proto of [HTMLFormElement, HTMLInputElement, HTMLSelectElement, HTMLTextAreaElement]) {
    const native = proto.prototype.reportValidity;
    proto.prototype.reportValidity = function () { const ok = native.call(this); if (!ok) state.native = true; return ok; };
  }
  // The browser shows its own bubble unless the page stops it.
  document.addEventListener('invalid', (event) => { const form = event.target.form; setTimeout(() => { if (!event.defaultPrevented && form && !form.noValidate && state.button?.type === 'submit' && !state.button.formNoValidate) state.native = true; }); }, true);
  const SUBMIT = /submit|send|save|continue|next|sign|log ?in|register|join|pay|order|book|create|subscribe|apply|confirm|check ?out|update|add|wyślij|zapisz|dalej|zaloguj|zarejestruj|zapłać|zamów|kup|potwierdź|załóż|senden|speichern|weiter|anmelden|registrieren|bestellen|kaufen|envoyer|enviar|invia|надіслати/i;
  const scopes = new Set();
  for (const field of $$(FIELD)) {
    if (!shown(field) || field.disabled || field.readOnly) continue;
    let scope = field.form;
    if (!scope) for (scope = k.parentOf(field); scope && !$$('button, input[type=submit], [role=button]', scope).some((b) => SUBMIT.test(name(b)) && shown(b)); scope = k.parentOf(scope));
    if (scope && scope !== document.body) scopes.add(scope);
  }
  for (const scope of scopes) {
    const fields = $$(FIELD, scope).filter((f) => shown(f) && !f.disabled && !f.readOnly);
    const search = k.closestTo(scope, '[role=search], search') || fields.every((f) => f.type === 'search' || /^(q|query|search|s|szukaj)$/i.test(f.name) || /search|szukaj|suche/i.test(name(f)));
    const buttons = $$('button, input[type=submit], input[type=image], [role=button]', scope).filter((b) => shown(b) && painted(b) && !b.disabled && b.type !== 'reset');
    const button = buttons.find((b) => b.type === 'submit' && b.form && !/^(show|hide|pokaż)/i.test(name(b))) ?? buttons.findLast((b) => SUBMIT.test(name(b)));
    if (search || !button || [...scopes].some((other) => other !== scope && other.contains(scope))) continue;
    state.forms.push({ scope, button, fields });
  }
  return state.forms.length;
}

// Remembers how the form looks, and says what to type to get it wrong.
function beforeSubmit(k, [key, index, round]) {
  const wrong = round !== 'empty';
  const { $$, ownText, painted, name } = k;
  const state = window[key], { scope, button, fields } = state.forms[index];
  if (!scope.isConnected || !button.isConnected) return null;
  const look = (el) => { const s = getComputedStyle(el); return [s.borderTopColor, s.borderBottomColor, s.outlineStyle === 'none' ? '' : s.outlineColor, /rgba?\([^)]+\)/.exec(s.boxShadow)?.[0] ?? '', s.backgroundColor].map((c) => k.hue(c || 'transparent')); };
  k.active()?.blur?.();
  state.native = false; state.button = button;
  state.look = look;
  state.texts = new Map($$('*').filter((el) => ownText(el) && painted(el)).map((el) => [el, ownText(el)]));
  state.looks = new Map(fields.map((f) => [f, [look(f).join(), f.getAttribute('aria-invalid')]]));
  const WRONG = [[/mail/, 'not-an-email'], [/phone|telefon|tel\b/, 'abc'], [/post ?code|zip|kod pocztowy|plz/, '?'], [/card|karty/, '1'], [/date|data|datum|birth|urodz/, '99.99.9999'], [/web|url/, 'x']];
  // A real day, written as the page asks, that a shop or an office may still refuse: a coming Saturday or Sunday with the
  // same number for day and month, so that it does not matter which comes first.
  const soon = new Date(); soon.setDate(soon.getDate() + 7);
  const day = Array.from({ length: 60 }, (_, i) => new Date(soon.getFullYear() + Math.floor(i / 12), i % 12, i % 12 + 1)).find((d) => d > soon && d.getDay() % 6 === 0);
  const two = (n) => String(n).padStart(2, '0');
  const dated = (f) => {
    if (f.type === 'date') return [day.getFullYear(), two(day.getMonth() + 1), two(day.getDate())].join('-');
    if (!/^(text|tel|)$/.test(f.type) || !/date|\bday\b|data\b|dzień|datum|tag\b|fecha|jour/i.test([name(f), f.name, f.id].join(' '))) return null;
    const told = [f.placeholder, f.title, name(f), ...$$('*', k.wrapper(f)).map(ownText)].join(' ');
    const form = /(?<![\p{L}\d])(y{2,4}|r{4}|j{4}|a{4}|\d{4})([-./ ])([md]{1,2}|\d{1,2})\2([md]{1,2}|\d{1,2})(?![\p{L}\d])|(?<![\p{L}\d])([dmtj]{1,2}|\d{1,2})([-./ ])([dm]{1,2}|\d{1,2})\6(y{2,4}|r{4}|j{4}|a{4}|\d{4})(?![\p{L}\d])/iu.exec(told);
    if (!form) return null;
    const short = two(day.getDate()), year = String(day.getFullYear());
    return form[1] ? [year.slice(-form[1].length), short, short].join(form[2]) : [short, short, year.slice(-form[8].length)].join(form[6]);
  };
  if (round === 'refused') {
    state.dated = new Map(fields.filter((f) => f.localName === 'input').map((f) => [f, dated(f)]).filter(([, value]) => value));
    if (!state.dated.size) return null;
  }
  const RIGHT = [[/mail/, 'test@example.com'], [/phone|telefon|tel\b/, '600100200'], [/post ?code|zip|kod pocztowy|plz/, '00-001']];
  const fill = fields.filter((f) => /^(input|textarea|select)$/.test(f.localName) && !/^(file|range|color)$/.test(f.type)).slice(0, 25).map((f) => {
    if (/^(radio|checkbox)$/.test(f.type)) return [f, 'check'];
    if (f.localName === 'select') return [f, 'option', [...f.options].find((o) => o.value && !o.disabled)?.value];
    if (round === 'refused' && state.dated.has(f)) return [f, 'fill', state.dated.get(f)];
    if (/^(date|time|month|week|datetime-local)$/.test(f.type)) return [f, 'fill', { date: '2001-01-01', time: '10:00', month: '2001-01', week: '2001-W01', 'datetime-local': '2001-01-01T10:00' }[f.type]];
    if (round === 'refused') return [f, 'fill', f.type === 'number' ? f.min || '1' : f.type === 'password' ? 'Test-1234567' : RIGHT.find(([p]) => p.test(`${name(f)} ${f.name} ${f.type}`.toLowerCase()))?.[1] ?? 'Test'];
    if (f.type === 'number') return [f, 'fill', f.max ? String(Number(f.max) + 1) : f.min ? String(Number(f.min) - 1) : '-1'];
    if (f.type === 'password') return [f, 'fill', '1'];
    return [f, 'fill', f.type === 'email' ? 'not-an-email' : WRONG.find(([p]) => p.test(`${name(f)} ${f.name} ${f.type}`.toLowerCase()))?.[1] ?? 'Test'];
  });
  fill.forEach(([f], i) => f.setAttribute('data-content-probe', `${index}-${i}`));
  button.setAttribute('data-content-probe', `${index}-button`);
  return wrong ? fill.map(([, how, value]) => [how, value]) : [];
}

function afterSubmit(k, [key, index, aborted, dialogs, round]) {
  const { $$, add, ownText, painted, clean, name, targets, words, wrapper, hue, describe } = k;
  const state = window[key], { scope, button, fields } = state.forms[index];
  if (!scope.isConnected) return;
  const LIVE = '[aria-live]:not([aria-live=off]), [role=alert], [role=status], [role=log], output';
  const ERROR = /required|invalid|incorrect|please|must|error|wrong|not valid|enter |missing|too (short|long)|can.t be (blank|empty)|cannot be (blank|empty)|wymagan|nieprawidłow|niepoprawn|błąd|błęd|podaj|wpisz|uzupełnij|proszę|wybierz|pflicht|bitte|ungültig|fehler|erforderlich|obligatoire|invalide|obligatorio|no válido|non valido|обов.язков|невірн/i;
  const VAGUE = /^(this |the |your )?(field |value |input |entry )?(is |has |has an? )?(an? )?(invalid|error|errors|wrong|incorrect|not valid|bad)( (value|input|format|field|entry|data))?$|^(please )?(check|correct|fix) (this|the|your)?( field| value| input| entry| errors?)?$|^(błąd|błędn[aey]( wartość| format| dane)?|nieprawidłow[aey]( wartość| format| dane)?|niepoprawn[aey]( wartość| format| dane)?|ungültig(e eingabe|er wert)?|fehler|invalide|inválido|non valido|невірно)$/i;
  // A whole sentence that still says no more than no: "The day you chose cannot be used".
  const REFUSED = /^(sorry |oops |error )?((we )?(can t|cannot|can not|could not|couldn t) (use|accept|process|take) )?(this|the|that|your)( \p{L}+){1,12}$|^((podan|wybran|wpisan)\p{L}* |ta |ten |to )*(data|dzień|termin|wartość)( \p{L}+){1,6}$|^(das|dieses|der|dieser)( \p{L}+){2,8}$/iu;
  const SAYS_NO = /\b(cannot|can not|can t|could not|couldn t|is not|isn t|not) (be )?(use|used|accept|accepted|process|processed|take|taken|valid|allowed|possible|available|supported|correct)\b|\b(is|was) (invalid|unavailable|wrong|incorrect)\b|nieprawidłow|niepoprawn|niedostępn|nie (jest|może|został)|nicht|ungültig/i;
  // What would explain it: a day, a limit, a number, a reason.
  const REASON = /\d|(mon|tues|wednes|thurs|fri|satur|sun)day|week ?(day|end)|holiday|between|before|after|at least|at most|earliest|latest|within|\bonly\b|until|\bpast\b|future|closed|full|taken|booked|because|already|must|format|poniedział|wtor|środ|czwart|piąt|sobot|niedziel|tylko|najwcześniej|(mon|diens|donners|frei|sams|sonn)tag|mittwoch|\bnur\b|frühestens/i;
  const refused = (text) => { const said = words(text).join(' '); return VAGUE.test(said) || (REFUSED.test(said) && SAYS_NO.test(said) && !REASON.test(text)); };
  const active = k.active();
  const moved = active && active !== document.body && active !== button && !button.contains(active) ? active : null;
  if (moved?.matches(k.FIELD)) moved.blur(); // a focus ring is not an error look
  const nowRed = (f) => { const [was] = state.looks.get(f) ?? ['']; const now = state.look(f); return now.some((c, i) => c === 'red' && was.split(',')[i] !== 'red'); };
  const fresh = $$('*').filter((el) => ownText(el) && painted(el) && !k.closestTo(el, 'option, select, script, style, button, textarea') && state.texts.get(el) !== ownText(el));
  const errors = fresh.filter((el) => ERROR.test(clean(el.textContent)) || VAGUE.test(words(el.textContent).join(' ')) || hue(getComputedStyle(el).color) === 'red' || k.closestTo(el, '[role=alert]') || /error|invalid|danger/i.test(`${el.className} ${k.parentOf(el).className}`));
  if (round === 'refused') { // the value had the form asked for, so the form is no answer: only the 3.3.3 question is new here
    for (const f of state.dated.keys()) {
      const box = wrapper(f), texts = f.isConnected ? fresh.filter((el) => box.contains(el)).map((el) => clean(el.textContent)) : [];
      if (!texts.length || !texts.every(refused)) continue;
      const known = [f.title, name(f), ...$$('*', box).filter((el) => state.texts.get(el) === ownText(el) && ownText(el)).map(ownText)].join(' ').replace(/\d{1,4}[-./ ]\d{1,2}[-./ ]\d{1,4}|format/giu, '');
      add('3.3.3', f, 'refuses a date written as it asks with only ' + JSON.stringify(texts[0].slice(0, 60)) + ', so nobody can tell which dates would do; say which ones it takes, with an example', REASON.test(known) ? 'review' : 'fail');
    }
    return;
  }
  const live = (el) => k.closestTo(el, LIVE) !== null;
  const heard = (el) => live(el) || (moved !== null && !moved.matches('form') && (moved.contains(el) || [...targets(moved, 'aria-describedby'), ...targets(moved, 'aria-errormessage'), ...(moved.labels ?? [])].some((t) => t.contains(el))));
  const labelled = (text, f) => { const own = words(`${name(f)} ${f.placeholder ?? ''} ${f.title}`).filter((w) => w.length > 2); return own.length > 0 && own.some((w) => words(text).some((x) => x.slice(0, 5) === w.slice(0, 5))); };
  const told = state.native || dialogs.length > 0;
  // In a form with one field to type in, an error is about that field wherever it stands.
  const single = fields.filter((f) => f.matches(k.TYPED)).length === 1 && errors.some((el) => !VAGUE.test(words(el.textContent).join(' ')));
  const placed = new Set();
  const seenGroups = new Set();
  for (const f of fields) {
    const group = f.type === 'radio' ? `radio ${f.name}` : f;
    if (seenGroups.has(group) || !f.isConnected) continue;
    seenGroups.add(group);
    const box = wrapper(f);
    const own = errors.filter((el) => box.contains(el));
    own.forEach((el) => placed.add(el));
    const marks = k.closestTo(f, 'fieldset, [role=radiogroup], [role=group]');
    const tied = (el) => [f, ...(f.type === 'radio' && marks ? [marks] : [])].flatMap((x) => [...targets(x, 'aria-describedby'), ...targets(x, 'aria-errormessage'), ...targets(x, 'aria-labelledby'), ...(x.labels ?? []), ...(x.localName === 'fieldset' ? $$('legend', x) : [])]).some((t) => t.contains(el));
    const invalid = f.getAttribute('aria-invalid') === 'true' && state.looks.get(f)?.[1] !== 'true';
    if (!own.length && (nowRed(f) || invalid) && !told && !(single && f.matches(k.TYPED)) && !errors.some((el) => labelled(el.textContent, f))) {
      add('3.3.1', f, `is marked wrong ${invalid ? 'with aria-invalid' : 'by turning red'} after the form is submitted, but no text says so or why; add a message naming the problem and tie it with aria-describedby`);
    }
    if (own.length && !own.some(tied)) {
      const message = JSON.stringify(clean(own[0].textContent).slice(0, 60));
      if (!own.some(heard)) add('3.3.1, 1.3.1', f, `gets the error ${message}, which is not tied to it, so a screen reader on the field does not read it; give the message an id and point aria-describedby at it`);
      else add('1.3.1', f, `gets the error ${message}, announced once but not tied to the field, so coming back to it reads no error; point aria-describedby at the message`, 'review');
    }
    const bubble = f.validity?.customError && state.native ? f.validationMessage : '';
    const texts = own.length ? own.map((el) => clean(el.textContent)) : bubble ? [bubble] : [];
    const format = /^(email|url|number|date|tel|time|month|password)$/.test(f.type) || f.pattern || f.min || f.max || f.minLength > 0 || /mail|phone|telefon|date|data |datum|post ?code|zip|kod pocztowy/i.test(name(f));
    const hint = [f.placeholder, f.title, name(f), ...$$('*', box).filter((el) => state.texts.has(el) && !own.includes(el)).map(ownText)].join(' ');
    if (texts.length && format && texts.every(refused) && !/\d|@|format|character|digit|znak|cyfr|zeichen|ziffern/i.test(hint)) {
      add('3.3.3', f, `answers a wrong value with only ${JSON.stringify(texts[0].slice(0, 40))}, though the page knows what it accepts (${f.pattern ? `pattern ${f.pattern.slice(0, 30)}` : f.min || f.max ? `${f.min || '…'} to ${f.max || '…'}` : f.type}); say how to put it right, with an example`, texts.every((t) => VAGUE.test(words(t).join(' '))) ? 'fail' : 'review');
    }
  }
  const inScope = errors.filter((el) => placed.has(el) || scope.contains(el));
  const general = errors.filter((el) => !placed.has(el));
  if (inScope.length && !errors.some(heard) && !told && !aborted) {
    const first = inScope[0];
    if (!(moved?.matches(k.FIELD) && fields.includes(moved) && targets(moved, 'aria-describedby').some((t) => errors.some((e) => t.contains(e))))) add('4.1.3', first, 'appears after the form is submitted, but nothing announces it: focus stays put and it is in no live region; move focus to the first wrong field or give the message role="alert"');
  }
  if (general.length && !placed.size && !told && !aborted && !fields.some((f) => nowRed(f) || f.getAttribute('aria-invalid') === 'true') && fields.filter((f) => !(f.localName === 'select' && f.value)).length > 1 && !general.some((el) => fields.some((f) => labelled(el.textContent, f))) && general.some((el) => ERROR.test(el.textContent))) {
    add('3.3.1', general[0], `is all that a rejected form says (${JSON.stringify(clean(general[0].textContent).slice(0, 60))}); it does not say which field is wrong. Name the field and mark it aria-invalid`);
  }
  return describe(scope);
}

async function formErrors(page, { signal } = {}) {
  const ends = Date.now() + 5_000;
  const findings = [];
  let aborted = false;
  const dialogs = [];
  const guard = (route) => {
    const request = route.request();
    if (request.method() === 'GET' && ['script', 'stylesheet', 'font', 'image'].includes(request.resourceType())) return route.fallback();
    if (/^(xhr|fetch|document)$/.test(request.resourceType())) aborted = true;
    return route.abort('aborted');
  };
  const onDialog = (dialog) => { dialogs.push(dialog.message()); dialog.dismiss().catch(() => {}); };
  await page.route('**/*', guard);
  page.on('dialog', onDialog);
  const probe = (fn, ...arg) => page.evaluate(`((k) => { const out = (${fn})(k, [${[PROBE, ...arg.map((a) => JSON.stringify(a))].join(', ')}]); return { out, findings: k.findings }; })((${kit})(${readSemanticsFunction}, ${locateElement}, ${JSON.stringify(SECURE_FIELD_SELECTOR)}))`);
  try {
    const { out: count } = await probe(`(k, [key]) => (${findForms})(k, key)`);
    for (let index = 0; index < Math.min(count, 5); index++) {
      let held = false; // a form still waiting for the answer we held back does not send again, so what it leaves out later says nothing about it
      for (const round of ['empty', 'wrong', 'refused']) { // as it is, then with every value wrong, then with a well-formed date the page may still refuse
        if (signal?.aborted || Date.now() > ends) return Object.assign(findings, { incomplete: true });
        aborted = false; dialogs.length = 0;
        const { out: fill } = await probe(beforeSubmit, index, round);
        if (!fill) break;
        for (const [i, [how, value]] of fill.entries()) {
          const field = page.locator(`[data-content-probe="${index}-${i}"]`), limit = { timeout: 300 };
          await (how === 'check' ? field.check({ ...limit, force: true }) : how === 'option' ? value && field.selectOption(value, limit) : field.fill(value, limit))?.catch?.(() => {}); // covered, masked or gone: the rest still counts
        }
        await page.locator(`[data-content-probe="${index}-button"]`).click({ timeout: 800 }).catch(() => page.locator(`[data-content-probe="${index}-button"]`).evaluate((button) => button.click(), undefined, { timeout: 300 }).catch(() => {}));
        await page.waitForTimeout(450);
        const { findings: found } = await probe(afterSubmit, index, held ||= aborted, dialogs, round);
        for (const f of found) if (!findings.some((g) => g.selector === f.selector && g.wcag === f.wcag)) findings.push(...await moments(page, [{ rule: 'form-errors', ...f }]));
      }
    }
  } finally {
    page.off('dialog', onDialog);
    await page.locator('[data-content-probe]').evaluateAll((marked) => marked.forEach((el) => el.removeAttribute('data-content-probe'))).catch(() => {});
    await page.unroute('**/*', guard).catch(() => {});
  }
  return findings;
}

// ---------------------------------------------------------------- Time

function watchPage() { // before the page's own scripts
  window[Symbol.for('content.played')] = [];
  const play = HTMLMediaElement.prototype.play;
  HTMLMediaElement.prototype.play = function (...args) {
    if (!navigator.userActivation?.hasBeenActive) window[Symbol.for('content.played')].push({ attached: this.isConnected, muted: this.muted || this.volume === 0, loop: this.loop, controls: this.controls, src: (this.currentSrc || this.src).split(/[?#]/)[0].slice(-60) });
    return play.apply(this, args);
  };
}

function sampleTime(k, start) {
  const { $$, painted, ownText, clean, name, shown, TYPED } = k;
  const key = Symbol.for('content.time');
  const state = window[key] ??= { fields: [], moving: new Map(), tick: 0 };
  const SESSION = /(session|sesj\p{L}*|sitzung|сесі\p{L}*)[^.!?]{0,60}(expir|end|time|clos|wygas|zakończ|koniec|abgelaufen|läuft|beendet|заверш)|timed? ?out|(expired|wygasł\p{L}*|abgelaufen)[^.!?]{0,40}(session|again|sesj|ponownie|erneut)|logged (you )?out|(signed|sign) (you )?out (soon|in|due|because)|inactiv|nieaktywnoś|wylogowan\p{L}* (z powodu|automatycznie)|inaktivität|(time|czas|zeit) (is up|has run out|ran out|minął|upłynął|ist abgelaufen)|no longer (held|reserved)/iu;
  const EXTEND = /extend|stay|keep|continue|more time|remain|still here|i.m here|przedłuż|kontynuuj|pozostań|zostań|więcej czasu|verlängern|bleiben|weiter|prolonger|rester|continuar|продовжити/i;
  if (start) {
    state.fields = $$(TYPED).filter((el) => shown(el) && !el.disabled && !el.readOnly);
    const draft = state.fields.find((el) => /^(text|)$/.test(el.type ?? '') || el.localName === 'textarea');
    if (draft) { draft.value = draft.value || 'draft'; draft.dispatchEvent(new Event('input', { bubbles: true })); state.draft = draft; state.typed = draft.value; }
    state.texts = new Set($$('*').filter((el) => ownText(el) && painted(el)).map(ownText));
    state.length = document.body.innerText.length;
    new MutationObserver((records) => {
      if (state.tick > 6) return;
      for (const r of records) {
        const el = r.target.nodeType === 1 ? r.target : k.parentOf(r.target);
        if (!el || el === document.body || el === document.documentElement) continue;
        const text = r.type !== 'attributes' && clean(r.target.textContent) !== '';
        const seen = state.moving.get(el) ?? { ticks: new Set(), text: false };
        seen.ticks.add(state.tick); seen.text ||= text; state.moving.set(el, seen);
      }
    }).observe(document.body, { subtree: true, childList: true, characterData: true, attributes: true, attributeFilter: ['class', 'style', 'hidden', 'aria-hidden'] });
  } else state.tick += 1;
  const fresh = $$('*').filter((el) => ownText(el) && painted(el) && !state.texts.has(ownText(el)) && SESSION.test(clean(el.textContent)) && clean(el.textContent).length < 400);
  const extend = $$('button, a[href], [role=button], input[type=button], input[type=submit]').some((el) => painted(el) && EXTEND.test(name(el)) && (k.closestTo(el, 'dialog, [role=dialog], [role=alertdialog], [role=alert]') || fresh.some((f) => k.parentOf(f)?.parentElement?.contains(el))));
  const lost = state.fields.filter((el) => !el.isConnected || !painted(el) || el.disabled).length;
  let moving = null;
  if (state.tick === 6) {
    const PAUSE = /pause|stop|wstrzymaj|zatrzymaj|pausieren|anhalten|arrêter|pausar|detener|ferma|зупинити/i;
    const steady = [...state.moving].filter(([el, seen]) => seen.ticks.size >= 4 && el.isConnected && !k.closestTo(el, '[role=timer], [role=progressbar], [role=status], [aria-live], [aria-busy=true], [aria-hidden=true], time, video, svg, canvas') && !/load|spin|skeleton|progress/i.test(el.getAttribute('class') ?? ''));
    if (steady.length && !$$('button, [role=button], [role=switch], input[type=checkbox]').some((el) => PAUSE.test(name(el) || el.textContent))) {
      const slides = Map.groupBy(steady, ([el]) => k.parentOf(el));
      const carousel = [...slides].find(([parent, kids]) => kids.length >= 2 && parent.getBoundingClientRect().width >= 200 && parent.getBoundingClientRect().height >= 60 && kids.some(([el]) => clean(el.textContent) || el.querySelector('img') || el.localName === 'img'));
      const text = steady.find(([el, seen]) => seen.text && painted(el) && /\p{L}{3}/u.test(el.textContent) && el.getBoundingClientRect().width >= 48);
      const el = carousel?.[0] ?? text?.[0];
      if (el) k.add('2.2.2', el, 'keeps changing by itself and the page has no control to pause it, so slow readers lose their place; add a pause button');
      moving = k.findings;
    }
  }
  const at = fresh[0] ?? null;
  const box = k.closestTo(at, 'dialog, [role=dialog], [role=alertdialog]') ?? at;
  if (at) k.add('2.2.1', box, 'session');
  return { message: at && clean(at.textContent).slice(0, 100), finding: at && k.findings.at(-1), extend, fields: state.fields.length, lost, wiped: Boolean(state.draft?.isConnected && state.draft.value === '' && state.typed), wipedAt: state.draft?.isConnected && k.describe(state.draft), shrunk: document.body.innerText.length < state.length * 0.4, path: location.pathname, moving, played: window[Symbol.for('content.played')] };
}

// Loads the page a second time in a context of its own, because a fake clock must be there before the page and stays for good.
// Once loaded it is cut off from the network, so twenty minutes of polling reach no server.
async function timing(page, { signal } = {}) {
  const browser = page.context().browser();
  const url = page.url();
  if (!browser || !/^(https?|file|data):/.test(url) || signal?.aborted) return []; // about:blank with setContent cannot be loaded again
  const findings = [];
  const add = (wcag, detail, certainty = 'fail', at = { selector: 'html', element: '<html>' }) => findings.push({ rule: 'timing', wcag, selector: at.selector, element: at.element, detail, certainty });
  const [locale, userAgent] = await page.evaluate(() => [navigator.language, navigator.userAgent]);
  const context = await browser.newContext({ viewport: page.viewportSize(), locale, userAgent, bypassCSP: true, serviceWorkers: 'block', storageState: await page.context().storageState() });
  try {
    await context.addInitScript(watchPage);
    const copy = await context.newPage();
    copy.setDefaultTimeout(5_000);
    copy.on('dialog', (dialog) => dialog.dismiss().catch(() => {}));
    let armed = false, minute = 0;
    const moves = [];
    await copy.route('**/*', (route) => {
      const request = route.request();
      if (!armed) return request.method() === 'GET' ? route.fallback() : route.abort();
      if (request.isNavigationRequest() && request.frame() === copy.mainFrame()) moves.push({ url: request.url(), minute });
      return route.abort('aborted');
    });
    copy.on('framenavigated', (frame) => { if (armed && frame === copy.mainFrame() && frame.url() !== url && !moves.length) moves.push({ url: frame.url(), minute }); });
    await copy.clock.install();
    await copy.goto(url, { waitUntil: 'load', timeout: 6_000 });
    await copy.waitForTimeout(500);
    armed = true;
    const ends = Date.now() + 4_000;
    const first = await inPage(copy, sampleTime, true);
    const sound = first.played.find((p) => !p.attached && !p.muted);
    if (sound) add('1.4.2', `starts sound from a script (${sound.src || 'no file name'}) with no player on the page to stop it; let people start it themselves`, sound.loop ? 'fail' : 'review');
    let offered = false, told = null;
    const leaves = () => moves.find((m) => m.url.split('#')[0] !== url.split('#')[0]);
    for (let step = 0; step < 26; step++) { // 6 x 5 s, then 20 x 1 min
      if (Date.now() > ends || signal?.aborted) { findings.incomplete = true; break; }
      const ms = step < 6 ? 5_000 : 60_000;
      const ran = await Promise.race([copy.clock.runFor(ms).then(() => true, () => false), new Promise((resolve) => setTimeout(resolve, Math.min(1_000, Math.max(0, ends - Date.now())), false))]);
      if (!ran) { findings.incomplete = true; break; } // shortcut: a page that animates on every frame is too slow to run ahead, so its time limits are missed
      minute = step < 6 ? 1 : step - 5;
      if (moves.length) break;
      const now = await inPage(copy, sampleTime, false).catch(() => null); // the page went away
      if (!now) break;
      for (const f of now.moving ?? []) findings.push({ rule: 'timing', ...f });
      offered ||= now.extend;
      if (offered) break; // it warns and lets people stay
      if (now.message) told ??= now;
      const gone = now.fields > 0 && now.lost === now.fields;
      if (now.path !== first.path) { moves.push({ url: now.path, minute }); break; }
      if (now.wiped) { add('2.2.1', `is emptied after about ${minute} minute${minute > 1 ? 's' : ''} without a warning, so slow typists lose what they wrote; keep it, or warn and let people extend the time`, told || now.message ? 'fail' : 'review', { selector: 'html', element: now.wipedAt }); break; }
      if (told && (gone || now.shrunk || minute - 1 >= 2 && now.message)) {
        add('2.2.1', `shows ${JSON.stringify(told.message)} after about ${minute} minutes${gone ? ' and takes the form away' : ''}, with no way to ask for more time; warn first and offer to extend with one key press`, 'fail', told.finding);
        break;
      }
      if (gone && now.shrunk) { add('2.2.1', `loses its form after about ${minute} minutes on its own, with no warning; keep it, or warn and let people extend the time`, 'review'); break; }
    }
    if (moves.length && !offered) {
      const to = leaves();
      const where = (to ?? moves[0]).url.split(/[?#]/)[0].slice(0, 80), when = (to ?? moves[0]).minute;
      const about = when <= 1 ? 'a minute' : `${when} minutes`;
      if (to) add('2.2.1', `moves to ${where} by itself after about ${about}, with no way to stop or extend it; warn first and let people stay`, first.fields || /log|sign|session|timeout|expired|sesj/i.test(to.url) ? 'fail' : 'review');
      else add('2.2.1', `reloads by itself after about ${about}, which throws a screen reader back to the top${first.fields ? ' and may lose what was typed' : ''}; offer a refresh button instead`, 'review');
    }
  } catch (error) {
    if (!/closed|Timeout|ERR_/.test(error.message)) throw error;
    findings.incomplete = true; // a second load that fails says nothing of the page
  } finally { await context.close(); }
  return findings;
}

// ---------------------------------------------------------------- What people in forums say locks them out

/** Says it is open, and what it opens does not show. */
function stateLies(k) {
  const { $$, add, shown, painted, ids, targets, role } = k;
  const visible = (el) => [el, ...el.querySelectorAll('*')].some(painted);
  for (const el of $$('[aria-expanded=true]').filter(shown)) {
    const named = [...ids(el, 'aria-controls'), ...ids(el, 'aria-owns')], there = [...targets(el, 'aria-controls'), ...targets(el, 'aria-owns')];
    const lie = 'tells screen readers it is open (aria-expanded="true")';
    if (there.length && !there.some(visible)) add('4.1.2', el, `${lie}, but what it opens (#${there[0].id}) does not show; set it to "false" until it does`);
    else if (!there.length && role(el) === 'combobox' && !$$('[role=listbox], [role=grid], [role=tree]').some((n) => shown(n) && visible(n))) add('4.1.2', el, `${lie}, but no list shows${named.length ? ` and #${named[0]} does not exist` : ''}; set it to "false" until one does`, 'review');
  }
}

/** Login fields that refuse a paste, so a password manager or a copied code is no help. */
function noPaste(k) {
  for (const el of k.$$('input[type=password], input[autocomplete*=password], input[autocomplete=one-time-code], input[autocomplete=username]')) {
    if (!k.shown(el) || el.disabled || el.readOnly) continue;
    const fields = [...(el.form ?? document).querySelectorAll('input')], before = fields.map((n) => n.value), data = new DataTransfer();
    data.setData('text/plain', '271828');
    const event = new ClipboardEvent('paste', { bubbles: true, cancelable: true, composed: true, clipboardData: data });
    el.dispatchEvent(event);
    const filled = fields.some((n, i) => n.value !== before[i]); // some take the text and spread it over their boxes themselves
    fields.forEach((n, i) => { if (n.value !== before[i]) n.value = before[i]; });
    if (event.defaultPrevented && !filled) k.add('3.3.8', el, 'refuses pasted text, so people who cannot remember or retype a password or code are locked out; let it be pasted', el.type === 'password' ? 'fail' : 'review');
  }
}

/** A test that asks for eyes, ears or a steady hand: the most named barrier of all in WebAIM's surveys of screen reader users. */
function captcha(k) {
  const KIND = [[/recaptcha\/(api2|enterprise)\/(anchor|bframe)(?!.*size=invisible)/, 'reCAPTCHA'], [/hcaptcha\.com\/captcha/, 'hCaptcha'], [/challenges\.cloudflare\.com/, 'Cloudflare Turnstile'], [/arkoselabs|funcaptcha/, 'Arkose'], [/geetest/, 'GeeTest'], [/captcha-delivery\.com/, 'DataDome']];
  const tell = (el, what) => k.add('1.1.1, 3.3.8', el, `is ${what}, a test that blind people, and people who cannot use a mouse or solve puzzles, often cannot pass; check that there is a way in without it, such as a link or code by email`, 'review');
  for (const el of k.$$('iframe[src]').filter(k.painted)) { const kind = KIND.find(([re]) => re.test(el.src)); if (kind) tell(el, kind[1]); }
  for (const el of k.$$('img, canvas').filter(k.painted)) if (/captcha/i.test(`${el.getAttribute('src')} ${el.id} ${el.className} ${el.getAttribute('alt')}`)) tell(el, 'a picture to read');
}

export const rules = [
  reading('aria-wiring', '1.3.1, 4.1.2, 3.3.1', ariaWiring),
  reading('group-name', '1.3.1, 3.3.2', groupName),
  reading('fake-structure', '1.3.1, 2.4.6', fakeStructure),
  reading('alt-quality', '1.1.1, 1.4.5', altQuality),
  reading('language', '3.1.1, 3.1.2', language, STOPWORDS),
  reading('page-title', '2.4.2', pageTitle),
  reading('names-apart', '2.4.4, 2.4.6, 3.3.2, 4.1.2', namesApart),
  reading('instructions', '1.3.3, 1.4.1', instructions),
  reading('field-purpose', '1.3.5, 3.3.2', fieldPurpose),
  reading('media', '1.2.1, 1.2.2, 1.4.2, 2.2.2', media),
  reading('state-lies', '4.1.2', stateLies),
  reading('no-paste', '3.3.8', noPaste),
  reading('captcha', '1.1.1, 3.3.8', captcha),
  { id: 'form-errors', wcag: '3.3.1, 3.3.3, 4.1.3, 1.3.1', mutates: true, run: formErrors },
  { id: 'timing', wcag: '2.2.1, 2.2.2, 1.4.2', mutates: false, run: timing },
];

// ---------------------------------------------------------------- Several pages

const HELP = /(?<!\p{L})(help|support|contact|faqs?|live chat|chat with us|customer service|pomoc|kontakt|wsparcie|obsługa klienta|czat|hilfe|kundenservice|aide|contactez|ayuda|contacto|aiuto|contatti|assistenza|допомога|контакти)(?!\p{L})/iu;

/** The light summary of one loaded page that `siteRules` compare. */
export async function collectPageInfo(page) {
  const info = await inPage(page, `(k, help) => {
    const { $$, name, role, shown, clean } = k;
    const HELP = new RegExp(help, 'iu');
    const region = (el) => k.closestTo(el, '[role=dialog], dialog') ? 'dialog' : k.closestTo(el, 'main, [role=main], article') ? 'main' : k.closestTo(el, 'footer, [role=contentinfo]') ? 'footer' : k.closestTo(el, 'nav, [role=navigation]') && !k.closestTo(el, 'header, [role=banner]') ? 'nav' : k.closestTo(el, 'header, [role=banner]') ? 'header' : 'other';
    const place = (el) => { const url = new URL(el.href, document.baseURI); return url.protocol.startsWith('http') || url.protocol === 'file:' ? (url.origin + url.pathname).replace(/\\/(index\\.html?)?$/, '') : url.href; };
    const entry = (el) => ({ name: name(el), href: el.href ? place(el) : '', region: region(el), selector: ${locateElement}(el), element: k.describe(el) });
    const links = $$('a[href]').filter((el) => shown(el) && name(el) !== '');
    return {
      url: location.href, title: clean(document.title), h1: $$('h1').filter(shown).map(name)[0] ?? '', here: (location.origin + location.pathname).replace(/\\/(index\\.html?)?$/, ''),
      navs: $$('nav, [role=navigation], header, [role=banner], footer, [role=contentinfo]').filter(shown).map((el) => ({ kind: role(el) ?? el.localName, name: name(el), selector: ${locateElement}(el), element: k.describe(el), items: $$('a[href]', el).filter((a) => shown(a) && name(a) && !k.closestTo(a, 'main, article')).map((a) => ({ name: name(a), href: place(a) })) })).filter((nav) => nav.items.length > 1).slice(0, 12),
      links: links.filter((el) => region(el) !== 'main').slice(0, 300).map(entry),
      help: $$('a[href], button, [role=button]').filter((el) => shown(el) && (HELP.test(name(el)) && name(el).length < 40 || /^(tel|mailto):/.test(el.getAttribute('href') ?? ''))).slice(0, 40).map(entry),
      search: $$('input[type=search], [role=search] input, [role=searchbox], input[name=q], input[name=s], input[name=query]').filter(shown).slice(0, 1).map((el) => { const form = k.closestTo(el, 'form, [role=search]'); const button = form && $$('button, input[type=submit]', form).find((b) => shown(b) && name(b)); return { action: form?.getAttribute('action') ?? '', button: button ? name(button) : '', selector: ${locateElement}(button ?? el), element: k.describe(button ?? el) }; })[0] ?? null,
      findable: $$('a[href], button').some((el) => /site ?map|mapa (strony|serwisu|witryny)|a-z index|all pages|search|szukaj|suche|recherche|buscar|cerca|пошук/i.test(name(el))),
    };
  }`, HELP.source);
  return info;
}

const plainWords = (text) => (text ?? '').toLowerCase().match(/\p{L}{2,}/gu) ?? [];
/** Each pair of the first page with something, and a later one with the same thing. */
const pairs = (pages) => pages.flatMap((a, i) => pages.slice(i + 1).map((b) => [a, b])).filter(([a, b]) => a.here !== b.here);
const site = (id, wcag, find) => ({
  id, wcag,
  run: async (pages) => {
    const out = [];
    find(pages, (page, at, detail, certainty = 'fail') => { if (!out.some((f) => f.url === page.url && f.selector === at.selector)) out.push({ rule: id, wcag, selector: at.selector, element: at.element, detail, certainty, url: page.url }); });
    return out;
  },
});

export const siteRules = [
  site('nav-order', '3.2.3', (pages, add) => {
    for (const [a, b] of pairs(pages)) for (const nav of b.navs) {
      const key = (item) => `${plainWords(item.name).join(' ')} ${item.href}`;
      const once = (items) => items.map(key).filter((k, i, all) => all.indexOf(k) === i && all.lastIndexOf(k) === i);
      const own = once(nav.items);
      const twin = a.navs.filter((n) => n.kind === nav.kind && n.name === nav.name).map((n) => [n, once(n.items).filter((k) => own.includes(k))]).sort((x, y) => y[1].length - x[1].length)[0];
      if (!twin || twin[1].length < 3 || twin[1].length < Math.min(twin[0].items.length, nav.items.length) * 0.6) continue;
      const before = twin[1], after = own.filter((k) => before.includes(k));
      const at = before.findIndex((k, i) => k !== after[i]);
      if (at >= 0) add(b, nav, `has the same links as on ${a.url} in another order (${JSON.stringify(nav.items.find((i) => key(i) === after[at]).name)} comes where ${JSON.stringify(nav.items.find((i) => key(i) === before[at]).name)} was), so people who learned the menu get lost; keep one order`);
    }
  }),
  site('same-name', '3.2.4', (pages, add) => {
    const ACCOUNT = /log|sign|account|konto|profile|cart|basket|koszyk|lang|user|session/i; // what these say depends on the person
    for (const [a, b] of pairs(pages)) {
      if (a.search && b.search && a.search.action === b.search.action && a.search.button && b.search.button && plainWords(a.search.button).length && !plainWords(a.search.button).some((w) => plainWords(b.search.button).includes(w))) {
        add(b, b.search, `searches the site as ${JSON.stringify(b.search.button)}, but on ${a.url} the same button is ${JSON.stringify(a.search.button)}; use one name for one function`);
      }
      const names = (page, link) => page.links.filter((l) => l.href === link.href);
      for (const link of b.links) {
        if (!link.href || !/^(https?|file):/.test(link.href) || [a.here, b.here].includes(link.href) || ACCOUNT.test(link.href + link.name)) continue;
        const there = names(a, link), here = names(b, link);
        if (!there.length || !there.some((l) => l.region === link.region)) continue;
        const said = there.flatMap((l) => plainWords(l.name)), says = here.flatMap((l) => plainWords(l.name));
        if (!said.length || !says.length || says.some((w) => said.some((x) => x.slice(0, 5) === w.slice(0, 5)))) continue;
        const sole = there.length === 1 && here.length === 1;
        add(b, link, `goes to the same place as ${JSON.stringify(there[0].name.slice(0, 40))} on ${a.url}, but is called ${JSON.stringify(link.name.slice(0, 40))} here; use one name for one function`, sole ? 'fail' : 'review');
      }
    }
  }),
  site('help-place', '3.2.6', (pages, add) => {
    const same = (x, y) => x.href ? x.href === y.href : !y.href && plainWords(x.name).join() === plainWords(y.name).join();
    for (const [a, b] of pairs(pages)) for (const help of b.help) {
      const there = a.help.filter((h) => same(h, help)), here = b.help.filter((h) => same(h, help));
      const regions = (list) => new Set(list.map((h) => (h.region === 'nav' ? 'header' : h.region)));
      if (!there.length || [...regions(there)].some((r) => regions(here).has(r))) continue;
      if ([a.here, b.here].includes(help.href)) continue;
      const known = [...there, ...here].every((h) => /^(header|footer|nav)$/.test(h.region));
      add(b, help, `is help that sits in the ${help.region} here and in the ${there[0].region} on ${a.url}; keep it in one place on every page`, known ? 'fail' : 'review');
    }
  }),
  site('same-title', '2.4.2', (pages, add) => {
    for (const [a, b] of pairs(pages)) {
      if (!b.title || a.title !== b.title || !a.h1 || !b.h1) continue;
      if (plainWords(a.h1).join() !== plainWords(b.h1).join()) add(b, { selector: 'title', element: '<title>' }, `is ${JSON.stringify(b.title.slice(0, 80))} here and on ${a.url}, though the pages are ${JSON.stringify(b.h1.slice(0, 40))} and ${JSON.stringify(a.h1.slice(0, 40))}; name each page in its title`);
    }
  }),
  site('ways-to-find', '2.4.5', (pages, add) => {
    if (new Set(pages.map((p) => p.here)).size >= 3 && !pages.some((p) => p.search || p.findable)) add(pages[0], { selector: 'html', element: '<html>' }, `and ${pages.length - 1} more pages offer no search and no site map, so menus are the only way to a page; add a second way unless every page links to all the others`, 'review');
  }),
];
