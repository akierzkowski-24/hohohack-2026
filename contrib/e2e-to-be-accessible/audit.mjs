// Accessibility audit of any URL, zero AI unless --ai: one report of what blocks people, grouped by WCAG criterion.
//
//   node contrib/e2e-to-be-accessible/audit.mjs <url> [more urls]   (npm run audit -- <url>)
//   --deep        also use each page and the iframes in it (keyboard, dialogs, forms, zoom, pixels; rules/*.mjs): 1-2 minutes more, longer
//                 with iframes that hold controls; adds a list to check by hand, and compares the pages when several are of one site
//   --ai          --deep, then Claude Haiku reads an outline of the page: do labels, pictures and links say what they are, and what else is
//                 wrong? It adds to the list to check by hand. Needs ANTHROPIC_API_KEY and costs money, well under a cent a page at the list price
//   --strict      also what the law does not ask: WCAG AAA, and the system's setting for less motion (rules/strict.mjs). Listed apart, not counted
//   --benchmark   also show which engine found what, on screen and in the JSON
//   --self-test   check the audit on a small page with known defects
//   PHONE=1 for a 390x844 portrait viewport, JSON=out.json to save every finding, HTML=report.html for a web page with pictures to pass on.
//
// Underneath: axe-core, and on top the 25 toBeAccessible() rules (keyboard, focus, layout) taken straight from the patch,
// so this runs exactly the code the PR ships with no e2e fork to build. An element both flag for the same criterion is
// reported once. Iframes people can see are audited too.
// A bot check, an error page or an empty shell is reported as not audited rather than clean, and a rule that did not finish is named.
//
// shortcut: loads the patch's accessibility.ts against the installed @e2e-dev/web build (its reader is bundled there);
// once the matcher ships in e2e, call expect(context).toBeAccessible() instead.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { spawnSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { address } from './journey.mjs';
import { pictures, webpage } from './webpage.mjs';
import { nothingAhead } from './rules/ahead.mjs';
import { keepPictures } from './rules/moments.mjs';
import { changed } from './rules/pixels.mjs';

const args = process.argv.slice(2);
if (args.includes('--help')) { console.log(readFileSync(new URL(import.meta.url), 'utf8').split('\n//\n// Underneath')[0].replace(/^\/\/ ?/gm, '')); process.exit(0); }
// A typo must not pass for a shorter audit that found nothing.
const unknown = args.filter((arg) => arg.startsWith('-') && !['--deep', '--ai', '--strict', '--benchmark', '--self-test'].includes(arg));
if (unknown.length) { console.error(`unknown option ${unknown.join(', ')}; --help lists them`); process.exit(2); }
const selfTest = args.includes('--self-test'), benchmark = args.includes('--benchmark'), strictly = args.includes('--strict'), ai = args.includes('--ai'), deep = args.includes('--deep') || ai || selfTest;
const root = new URL('../../', import.meta.url);
const require = createRequire(new URL('package.json', root));
const patch = readFileSync(new URL('0001-feat-web-add-expect-context-.toBeAccessible.patch', import.meta.url), 'utf8');
const file = patch.split(/^diff --git /m).find((part) => part.includes('+++ b/packages/web/src/accessibility.ts'));
if (!file) throw new Error('accessibility.ts not found in the patch');
const web = pathToFileURL(require.resolve('@e2e-dev/web/engine')); // its dist/ bundles @e2e-dev/dom's reader
const source = file.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1)).join('\n')
  .replace("import { readSemanticsFunction, SECURE_FIELD_SELECTOR } from '@e2e-dev/dom';",
    `import { readSemanticsFunction } from '${new URL('in-page/read-semantics.js', web)}';\nimport { SECURE_FIELD_SELECTOR } from '${new URL('read-node.js', web)}';`)
  .replace("from '@e2e-dev/core/engine'", `from '${pathToFileURL(require.resolve('@e2e-dev/core/engine'))}'`);
const out = new URL('.contrib-demo/', root);
mkdirSync(out, { recursive: true });
writeFileSync(new URL('accessibility.ts', out), `${source}\nexport { locateElement, flatTree };\n`);
const { auditAccessibility, accessibilityRules, locateElement, flatTree, ACCESSIBILITY_HISTORY_INIT_SCRIPT } = await import(new URL('accessibility.ts', out));
const { readSemanticsFunction } = await import(new URL('in-page/read-semantics.js', web));
const { SECURE_FIELD_SELECTOR } = await import(new URL('read-node.js', web));
const { chromium } = require('playwright-core');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js', { paths: [fileURLToPath(new URL('app/', root))] }), 'utf8');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Runs in the page: axe's violations, one per element, with the element named as our rules name it so the two lists can be matched.
// Names, labels, icons, and addresses are judged by the patch's own helpers (`flatTree`), so an element our rules pass does not come back through axe.
async function readAxe(read, locate, tree, { tags, secureFieldSelector, framed }) {
  const dom = tree();
  const node = (element) => read(element, { testIdAttribute: '', secureFieldSelector, mode: { kind: 'node' } });
  const nameOf = (element) => node(element)?.name ?? '';
  const targets = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=tab], [role=checkbox], [role=radio], [role=switch], [role=menuitem], [role=option]')]
    .filter((element) => element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) && element.getBoundingClientRect().width > 1).map((element) => ({ element, box: element.getBoundingClientRect() }));
  const middle = (box) => [box.x + box.width / 2, box.y + box.height / 2];
  // WCAG 2.5.8: 24x24 px, or a 24 px circle on its middle that meets no other target and no such circle of another small one.
  const roomy = (element) => {
    const box = element.getBoundingClientRect();
    if (box.width >= 24 && box.height >= 24) return true;
    const [x, y] = middle(box);
    return targets.every(({ element: other, box: near }) => {
      if (other.contains(element) || element.contains(other)) return true;
      const [otherX, otherY] = middle(near);
      return Math.hypot(Math.max(near.left - x, 0, x - near.right), Math.max(near.top - y, 0, y - near.bottom)) >= 12
        && (near.width >= 24 && near.height >= 24 || Math.hypot(otherX - x, otherY - y) >= 24);
    });
  };
  // Whether a target that axe saw half covered is free once it is scrolled to the middle, as from under a sticky bar.
  const freeInMiddle = (element) => {
    const places = [];
    for (let box = element.parentElement; box !== null; box = box.parentElement) places.push([box, box.scrollLeft, box.scrollTop]);
    element.scrollIntoView({ block: 'center', behavior: 'instant' });
    const [x, y] = middle(element.getBoundingClientRect());
    const free = [[0, 0], [-11, 0], [11, 0], [0, -11], [0, 11]].every(([right, down]) => element.contains(document.elementFromPoint(x + right, y + down)));
    for (const [box, left, top] of places) box.scrollTo({ left, top, behavior: 'instant' });
    return free;
  };
  // What a person can use or hear all the same.
  const harmless = {
    // axe compares label and name with punctuation, so "Rower Sprawdź" named "Rower. Sprawdź" fails; a speech user says words, not dots.
    'label-content-name-mismatch': (element) => dom.unsaidLabel(element, nameOf(element)) === undefined,
    'svg-img-alt': (element) => dom.drawnInNamed(element, nameOf),
    'role-img-alt': (element) => dom.drawnInNamed(element, nameOf),
    // Unlike a button, a summary keeps the links in it: each takes focus and has its name.
    'nested-interactive': (element) => element.localName === 'summary',
    'html-has-lang': () => framed && document.body?.innerText.trim() === '' && document.body.querySelector('img, svg, canvas, video, a[href], button, input, select, textarea, iframe') === null,
    // Text faded for a moment is left to our contrast rule, which looks again once it is scrolled to.
    'color-contrast': (element) => { let node = element; while (node !== null && Number(getComputedStyle(node).opacity) === 1) node = dom.parentOf(node); return node !== null; },
    // A keyboard-only button (pointer-events: none, as in Apple's menu) is no pointer target. A small link is excepted when a second one to the same address is easy to hit.
    'target-size': (element, message) => getComputedStyle(element).pointerEvents === 'none' || (/obscured/.test(message) ? freeInMiddle(element) && roomy(element) : roomy(element))
      || (dom.address(element) !== undefined && targets.some(({ element: other }) => other !== element && dom.address(other) === dom.address(element) && roomy(other)))
      || dom.inCarousel(element, nameOf, (arrows, dots, _, tabs) => dots.includes(element) && (arrows.some(roomy) || (tabs.length > 0 && tabs.every(roomy)))),
  };
  const plain = (element) => element.matches('li, div, span') && !element.hasAttribute('role') && element.tabIndex < 0;
  // Whether every way down from `element` leads through plain boxes to `wanted`, as from a tab list through its li to each tab.
  const leadsTo = (element, wanted) => element.children.length > 0 && [...element.children].every((child) => child.matches(wanted) || (plain(child) && leadsTo(child, wanted)));
  const PARTS = { tablist: '[role=tab]', table: '[role=row], [role=rowgroup]', rowgroup: '[role=row]' };
  const partsArrive = (element) => {
    const parts = PARTS[element.getAttribute('role')];
    return parts !== undefined && [...element.children].every((child) => child.matches(`${parts}, [role=presentation], [role=none]`) || (plain(child) && leadsTo(child, parts))) && [...element.querySelectorAll('[role=rowgroup]')].every(partsArrive);
  };
  // Chromium makes this one a plain list item again.
  const backToItem = (element) => element.matches('ul:not([role]) > li:is([role=treeitem], [role=option]), ol:not([role]) > li:is([role=treeitem], [role=option])') && element.tabIndex < 0;
  const alone = (element, like) => ![...element.parentElement?.children ?? []].some((other) => other !== element && other.matches(like));
  // Broken ARIA that Chromium's accessibility tree shows mended: the role, name, state, and structure a person needs still arrive. Where one is lost, the finding counts.
  const mended = {
    'aria-required-parent': (element) => {
      if (element.matches('[role=tab]')) return element.closest('[role=tablist]') !== null && partsArrive(element.closest('[role=tablist]'));
      return backToItem(element) || (element.matches('[role=listitem]') && element.tabIndex < 0 && alone(element, '[role=listitem]'));
    },
    'aria-required-children': partsArrive,
    list: (element) => !element.hasAttribute('role') && [...element.children].every((child) => child.matches('li:not([role]), script, template') || backToItem(child)),
    listitem: (element) => {
      const parent = element.parentElement;
      if (parent?.matches('ul, ol')) return parent.matches('[role=navigation], [role=region], [role=group]') || (parent.matches('[role=tablist]') && partsArrive(parent));
      return alone(element, 'li');
    },
    // A state on a plain box is dropped; the control in it tells its own.
    'aria-allowed-attr': (element, message) => plain(element) && (message.match(/aria-\w+="[^"]*"/g) ?? ['']).every((attribute) => attribute === 'aria-multiselectable="false"'
      || (/^aria-(checked|selected|pressed|expanded)=/.test(attribute) && [...element.querySelectorAll(attribute.startsWith('aria-expanded') ? '[aria-expanded]' : 'input[type=checkbox], input[type=radio], [aria-checked], [aria-selected], [aria-pressed], [aria-expanded]')].some((control) => control.tabIndex >= 0))),
    // No browser tells a person what aria-controls names. A tab whose neighbours name a panel that is there has the wrong id, though.
    'aria-valid-attr-value': (element, message) => /^[^"]*aria-controls="[^"]*"$/.test(message.trim())
      && !(element.matches('[role=tab]') && [...element.closest('[role=tablist]')?.querySelectorAll('[role=tab][aria-controls]') ?? []].some((tab) => dom.named(tab, tab.getAttribute('aria-controls')).length > 0)),
    'aria-required-attr': (element, message) => /not present: aria-controls$/.test(message.trim()),
  };
  // What is left without layout until it nears the window would be judged on the background of whatever lies there now.
  for (const element of dom.queryAll(document.body, '*')) if (getComputedStyle(element).contentVisibility === 'auto') element.style.setProperty('content-visibility', 'visible', 'important');
  const { violations } = await window.axe.run(document, {
    runOnly: tags, resultTypes: ['violations'], elementRef: true, iframes: false, // each frame is audited on its own
    rules: framed ? Object.fromEntries(['document-title', 'bypass', 'meta-viewport'].map((id) => [id, { enabled: false }])) : {},
  });
  return violations.flatMap((v) => v.nodes.map((n) => ({ n, message: [...n.any, ...n.all, ...n.none][0]?.message ?? '' })).filter(({ n, message }) => !harmless[v.id]?.(n.element, message)
    && !(/-name$|^label$/.test(v.id) && dom.namedOtherwise(n.element))).map(({ n, message }) => {
    const review = mended[v.id]?.(n.element, message);
    return {
      rule: v.id,
      wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')).join(', '),
      element: dom.describe(n.element, node(n.element)),
      detail: v.id === 'label-content-name-mismatch' ? `shows ${JSON.stringify(dom.unsaidLabel(n.element, nameOf(n.element)).slice(0, 80))}, which its spoken name does not contain; start the name with the words shown`
        : `${v.help}: ${message}${review ? '; breaks the ARIA specification, but Chromium still tells the right role, name, and state; check it in the other browsers you support' : ''}`.replace(/\s+/g, ' '),
      selector: locate(n.element),
      ...(review && { certainty: 'review' }),
    };
  }));
}

// One list from both tools. Each axe finding pairs with at most one of ours: same WCAG criterion, same element (by place,
// or by name when the page moved in between, as a carousel does), or both about the page itself: <html>, <title>, <meta>.
const PAGE = /^<(html|body|title|meta)\b/;
function merge(ours, axe) {
  const left = axe.filter((a) => a.certainty !== 'review');
  const merged = ours.map((f) => {
    const criteria = f.wcag.split(', ');
    const find = (same) => left.findIndex((a) => a.wcag.split(', ').some((c) => criteria.includes(c)) && same(a));
    let i = find((a) => a.selector === f.selector);
    if (i < 0) i = find((a) => a.element === f.element || (PAGE.test(a.element) && PAGE.test(f.element)));
    return i < 0 ? { ...f, by: 'ours' } : { ...f, by: 'both', axeRule: left.splice(i, 1)[0].rule };
  });
  return [...merged, ...left.map((a) => ({ ...a, by: 'axe' }))];
}

const CRITERIA = {
  '1.1.1': 'Text alternatives', '1.2.1': 'Audio-only and video-only', '1.2.2': 'Captions', '1.3.1': 'Info and relationships', '1.3.4': 'Orientation',
  '1.3.2': 'Meaningful sequence', '1.3.3': 'Sensory characteristics', '1.3.5': 'Input purpose', '1.4.1': 'Use of colour', '1.4.2': 'Audio control', '1.4.3': 'Contrast', '1.4.4': 'Resize text', '1.4.5': 'Images of text',
  '1.4.10': 'Reflow', '1.4.11': 'Non-text contrast', '1.4.12': 'Text spacing', '1.4.13': 'Content on hover or focus', '2.1.1': 'Keyboard', '2.1.2': 'No keyboard trap', '2.1.4': 'Character key shortcuts',
  '2.2.1': 'Timing adjustable', '2.2.2': 'Pause, stop, hide', '2.3.1': 'Three flashes', '2.4.1': 'Bypass blocks', '2.4.2': 'Page titled', '2.4.3': 'Focus order', '2.4.4': 'Link purpose',
  '2.4.6': 'Headings and labels', '2.4.7': 'Focus visible', '2.4.11': 'Focus not obscured', '2.5.2': 'Pointer cancellation', '2.5.3': 'Label in name', '2.5.7': 'Dragging movements', '2.5.8': 'Target size',
  '3.1.1': 'Language of page', '3.1.2': 'Language of parts', '3.2.1': 'On focus', '3.2.2': 'On input', '3.3.1': 'Error identification', '3.3.2': 'Labels or instructions', '3.3.3': 'Error suggestion',
  '3.3.7': 'Redundant entry', '3.3.8': 'Accessible authentication', '4.1.2': 'Name, role, value', '4.1.3': 'Status messages',
  '1.4.6': 'Contrast, enhanced', '2.3.3': 'Motion from interactions', '1.4.8': 'Easy reading', '2.4.9': 'Link purpose from the link alone', '2.4.12': 'Focus not covered at all', '2.4.13': 'Focus appearance', '2.5.5': 'Target size, enhanced', // AAA
};
const criterion = (f) => f.wcag.split(', ')[0];

// What differs only in the words it quotes is one kind; the most frequent first.
const kindsOf = (list) => Object.values(Object.groupBy(list, (f) => `${f.rule} ${f.detail.replace(/"(?:[^"\\]|\\.)*"/g, '')}`)).sort((a, b) => b.length - a.length);
// The report: findings by WCAG criterion, most frequent first, five kinds of each.
function report(findings, unfinished) {
  const lines = [`${findings.length} finding${findings.length === 1 ? '' : 's'}${unfinished.length ? ` so far\nnot finished, so not clean: ${unfinished.join(', ')}` : ''}`];
  for (const [id, list] of Object.entries(Object.groupBy(findings, criterion)).sort(([, a], [, b]) => b.length - a.length)) {
    lines.push(`\n  ${id} ${CRITERIA[id] ?? ''} (${list.length})`);
    const kinds = kindsOf(list);
    for (const [f, ...same] of kinds.slice(0, 5)) lines.push(`    ${f.element} ${f.detail}`, `      at ${f.selector}${f.url ? `  on ${f.url}` : ''}${f.frame ? `  in iframe ${f.frame} (${f.frameUrl})` : ''}`, ...(same.length ? [`      and ${same.length} more like it`] : []));
    if (kinds.length > 5) lines.push(`    ... ${kinds.slice(5).flat().length} more of other kinds`);
  }
  return lines.join('\n');
}

// Rules about the page as a whole, or that press Tab through it, do not apply to a frame on its own. Nor does character-keys:
// a key that works only while the frame has focus, as in a video player, is what 2.1.4 allows.
const FRAME_RULES = accessibilityRules('audit', undefined).filter((rule) => !['document', 'landmarks', 'reflow', 'orientation', 'character-keys', 'focus-visible', 'focus-obscured'].includes(rule));

// The iframes a person can see: not trackers, not hidden widgets. `at` is the selector of the iframe; one inside another is `outer >>> inner`.
async function shownFrames(page) {
  const frames = [];
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    const element = await frame.frameElement().catch(() => null); // gone since
    // Hidden from everyone, or cut off by a host of no size, as a script's own iframe that measures fonts is.
    // An empty host alone says nothing: a chat widget often hangs its fixed iframe in one.
    const unseen = element && await element.evaluate((node) => {
      const host = node.parentElement ?? node.getRootNode().host;
      return node.closest('[aria-hidden=true]') !== null || (host.clientWidth === 0 && host.clientHeight === 0 && /hidden|clip/.test(getComputedStyle(host).overflow) && !/absolute|fixed/.test(getComputedStyle(node).position));
    }).catch(() => true);
    const box = element && !unseen && await element.isVisible() ? await element.boundingBox() : null;
    const outer = frames.find((other) => other.frame === frame.parentFrame());
    if (box && box.width >= 24 && box.height >= 24 && (outer || frame.parentFrame() === page.mainFrame())) frames.push({ frame, at: `${outer ? `${outer.at} >>> ` : ''}${await element.evaluate(locateElement)}` });
  }
  return frames;
}

// What a person should look at, kept out of the count.
const toReview = (axe) => axe.filter((a) => a.certainty === 'review').map((a) => ({ ...a, by: 'axe' }));

async function auditPage(page) {
  const call = (timeoutMs) => ({ timeoutMs, signal: new AbortController().signal });
  const axeIn = async (frame, framed) => {
    await frame.evaluate(AXE);
    return frame.evaluate(`(${readAxe})(${readSemanticsFunction}, ${locateElement}, ${flatTree}, ${JSON.stringify({ tags: AXE_TAGS, secureFieldSelector: SECURE_FIELD_SELECTOR, framed })})`);
  };
  // axe and the frames first: the page audit's probes may leave a dialog open
  const axe = await axeIn(page, false);
  const findings = [];
  const review = toReview(axe), unfinished = [];
  const frames = await shownFrames(page);
  for (const shown of frames) {
    const { frame, at } = shown;
    try {
      // A consent notice is only read: what is in it gives consent.
      const notice = /cookie|consent|gdpr|cmp/i.test(await (await frame.frameElement()).evaluate((node) => [node.id, node.name, node.title, node.className, node.src].join(' ')));
      shown.used = !notice && await frame.evaluate(() => [...document.querySelectorAll('*')].some((node) => node.shadowRoot || node.matches('a[href], button, input, select, textarea, summary, [tabindex], [role], [onclick]')));
      const inFrame = await axeIn(frame, true);
      const own = await auditAccessibility(frame, FRAME_RULES, call(10_000)); // these rules only evaluate, which a Frame does too
      const place = (f) => ({ ...f, frame: at, frameUrl: frame.url().split(/[?#]/)[0].slice(0, 100) });
      findings.push(...merge(own.findings, inFrame).map(place));
      review.push(...toReview(inFrame).map(place));
      if (!own.complete) unfinished.push(...['keyboard', 'on-input'].map((rule) => `${rule} in iframe ${at}`));
    } catch (err) {
      if (frame.isDetached()) { shown.gone = true; continue; } // closed or reloaded meanwhile
      console.log(`iframe not audited: ${frame.url().slice(0, 100)}: ${err.message.split('\n')[0]}`);
      unfinished.push(`iframe ${at}`);
    }
  }
  const own = await auditAccessibility(page, accessibilityRules('audit', undefined), call(60_000));
  // The matcher tells that it ran out of time, not where: only the steps that wait, press Tab, and type can.
  if (!own.complete) unfinished.push('keyboard', 'focus-visible', 'focus-obscured', 'on-input', 'character-keys');
  own.findings = await unseenFocus(page, own.findings);
  return { findings: [...merge(own.findings, axe), ...findings], review, unfinished, frames: frames.filter((shown) => !shown.gone) };
}

/** The findings without those of a control whose focus is shown beside it, such as a ring on the button of its card: the matcher looks at the control itself. */
async function unseenFocus(page, findings) {
  const kept = [];
  for (const f of findings) {
    if (f.rule === 'focus-visible') try {
      const at = page.locator(f.selector), box = await at.evaluate((node) => { node.scrollIntoView({ block: 'center', behavior: 'instant' }); const { x, y, width, height } = node.getBoundingClientRect(); return { x, y, width, height }; }, undefined, { timeout: 2_000 });
      const x = Math.max(0, box.x - 150), y = Math.max(0, box.y - 150);
      const clip = { x, y, width: Math.min(viewport.width, box.x + box.width + 150) - x, height: Math.min(viewport.height, box.y + box.height + 150) - y };
      const shoot = async (act) => { await at.evaluate((node, name) => node[name]({ preventScroll: true }), act); await page.waitForTimeout(300); return page.screenshot({ clip }); };
      const [before, focused, after] = [await shoot('blur'), await shoot('focus'), await shoot('blur')];
      if (changed(before, focused).any >= 20 && changed(before, after).any < 5) continue; // what moves by itself proves nothing
    } catch { /* gone or not to be pictured: the finding stands */ }
    kept.push(f);
  }
  return kept;
}

// The rules in rules/*.mjs, which use the page: press keys, open dialogs, fill forms, zoom. Each rule that changes the page gets a fresh one.
// `frames` are used the same way, one at a time. Findings marked `review` need a person and never fail the audit. `info` is what siteRules compare.
const DEEP = deep ? await Promise.all(['behaviour', 'visual', 'content', 'frame', 'walk', 'opened', 'looks', 'texts', 'documents'].map((name) => import(new URL(`rules/${name}.mjs`, import.meta.url)))) : [];
const PAGE_ONLY = new Set(DEEP.slice(4).flatMap((m) => m.rules.map((rule) => rule.id))); // shortcut: these rules look at the page, not at its iframes; drop a rule here once it is tested in one
const TURNED_AWAY = 'the rules left when the site stopped letting us in (HTTP 429, too many visits; try again later)';
const MAX_FRAMES = 3; // shortcut: only so many iframes with controls are used, as each rule loads the page again for each; raise it for a page made of iframes
async function deepAudit(url, known, frames = [], { rules = DEEP.flatMap((m) => m.rules ?? []), limitMs = 60_000 } = {}) {
  const { framePage, PIXELS } = DEEP[3];
  const inFrames = (list) => DEEP[3].inFrames(list).filter((rule) => !PAGE_ONLY.has(rule.id));
  const reading = rules.filter((rule) => !rule.mutates), using = rules.filter((rule) => rule.mutates);
  const used = frames.filter((shown) => shown.used), unfinished = [];
  const queue = [{ group: reading, frames }, ...using.map((rule) => ({ group: [rule] })), ...used.slice(0, MAX_FRAMES).flatMap(({ at }) => inFrames(using).map((rule) => ({ group: [rule], at })))];
  if (inFrames(using).length) unfinished.push(...used.slice(MAX_FRAMES).map(({ at }) => `using iframe ${at}`));
  const found = [];
  let info;
  const run = async (group, page, at, crashed) => {
    for (const rule of group) {
      const name = `${rule.id}${at ? ` in iframe ${at}` : ''}`, stop = new AbortController();
      let timer;
      try {
        if (at && PIXELS.includes(rule.id) && !await page.clear()) { unfinished.push(`${name}, which something lies on`); continue; }
        const list = await Promise.race([crashed, rule.run(page, { signal: stop.signal }), new Promise((_, late) => { timer = setTimeout(() => late(new Error('out of time')), limitMs); })]);
        if (list.incomplete) unfinished.push(name);
        found.push(...list.map((f) => ({ ...f, rule: f.rule ?? rule.id, wcag: String(f.wcag ?? rule.wcag), ...(at && { frame: at, frameUrl: page.url().split(/[?#]/)[0].slice(0, 100) }), by: 'ours' })));
      } catch { unfinished.push(name); } finally { clearTimeout(timer); stop.abort(); }
    }
  };
  // A page is loaded once for each rule that changes it, about 22 times: some sites then answer 429. Wait as asked, and if that does not help, stop visiting.
  let refused = false;
  const visit = async (page) => {
    for (let tries = 0; ; tries += 1) {
      const response = refused ? null : await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      if (response && response.status() !== 429) return response;
      const seconds = Number(response?.headers()['retry-after'] ?? 15); // NaN for a date
      if (refused || tries === 2 || !(seconds <= 30)) { refused = true; throw new Error('HTTP 429'); }
      await page.waitForTimeout(seconds * 1000);
    }
  };
  const worker = async () => {
    for (let task = queue.shift(); task; task = queue.shift()) {
      const { group, at, frames: inside = [] } = task;
      const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true, serviceWorkers: 'block' }); // a service worker could send what the rules hold back
      try {
        // The rules hold back every request that is not a GET; this does the same for a chat that talks over a WebSocket, in every frame.
        if (group.some((rule) => rule.mutates)) await context.addInitScript(() => { WebSocket.prototype.send = () => {}; });
        const page = await context.newPage();
        if (group.some((rule) => rule.mutates)) await nothingAhead(page);
        if (process.env.HTML) keepPictures(page);
        const crashed = new Promise((_, fail) => { page.once('crash', () => fail(new Error('the tab crashed'))); }); // Playwright would wait for it for ever
        crashed.catch(() => {});
        const response = await visit(page);
        if (response?.status() >= 400) throw new Error(`HTTP ${response.status()}`);
        await page.waitForTimeout(2_000);
        if (group === reading) info = await DEEP[2].collectPageInfo(page).catch(() => undefined);
        await run(group, at ? await Promise.race([crashed, framePage(page, at, { use: true })]) : page, at, crashed);
        for (const shown of inside) {
          const framed = await Promise.race([crashed, framePage(page, shown.at)]).catch(() => null);
          if (framed) { await run(inFrames(group), framed, shown.at, crashed); await framed.leave(); } else unfinished.push(`reading iframe ${shown.at}`);
        }
      } catch { unfinished.push(...group.map((rule) => refused ? TURNED_AWAY : `${rule.id}${at ? ` in iframe ${at}` : ''}`)); } finally { await context.close(); }
    }
  };
  await Promise.all([worker(), worker(), worker()]);
  const same = (a, b) => a.frame === b.frame && a.selector === b.selector && a.wcag.split(', ').some((c) => b.wcag.split(', ').includes(c));
  const fresh = found.filter((f, i) => !known.some((k) => same(k, f)) && !found.slice(0, i).some((k) => k.certainty === f.certainty && same(k, f)));
  return { fails: fresh.filter((f) => f.certainty === 'fail'), review: fresh.filter((f) => f.certainty === 'review'), unfinished: [...new Set(unfinished)], info };
}

// What the law does not ask for: the rules in rules/strict.mjs and axe's own for level AAA. Advice, so it is kept apart from the findings.
const AXE_AAA = ['color-contrast-enhanced', 'identical-links-same-purpose'];
const WEAKER = { '1.4.6': '1.4.3', '2.4.12': '2.4.11', '2.4.13': '2.4.7', '2.5.5': '2.5.8' }; // the same question at level AA
async function strictAudit(url, known) {
  const { rules } = await import(new URL('rules/strict.mjs', import.meta.url));
  const stronger = (f) => known.some((k) => !k.frame && k.selector === f.selector && k.wcag.split(', ').includes(WEAKER[f.wcag]));
  const found = [];
  let complete = true;
  await Promise.all([rules.filter((rule) => !rule.mutates), ...rules.filter((rule) => rule.mutates).map((rule) => [rule])].map(async (group, i) => {
    const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true });
    try {
      const page = await context.newPage();
      const response = await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      if (response?.status() >= 400) throw new Error(`HTTP ${response.status()}`);
      await page.waitForTimeout(2_000);
      for (const rule of group) {
        const list = await rule.run(page, { signal: AbortSignal.timeout(60_000) });
        if (list.incomplete) complete = false;
        found.push(...list);
      }
      if (i > 0) return;
      await page.evaluate(AXE);
      const axe = await page.evaluate(`(${readAxe})(${readSemanticsFunction}, ${locateElement}, ${flatTree}, ${JSON.stringify({ tags: AXE_AAA, secureFieldSelector: SECURE_FIELD_SELECTOR, framed: false })})`);
      // One pair of colours is one decision, however many texts are printed in it. What fails level AA already is left out first.
      const pairs = Map.groupBy(axe.filter((f) => !stronger(f)), (f) => (f.rule === 'color-contrast-enhanced' ? /foreground color: \S+ background color: [^,]+/.exec(f.detail)?.[0] : f.selector) ?? f.selector);
      for (const [first, ...more] of pairs.values()) {
        const [, has, front, back, asks] = /contrast of ([\d.]+) \(foreground color: (\S+), background color: ([^,]+).*ratio of ([\d.]+)/.exec(first.detail) ?? [];
        found.push({ ...first, detail: `${has ? `has a contrast of ${has}:1 (${front} on ${back}); ${asks}:1 is easier to read` : first.detail}${more.length ? ` (and ${more.length} more in the same colours)` : ''}` });
      }
    } catch { complete = false; } finally { await context.close(); }
  }));
  return { strict: found.filter((f) => !stronger(f)), complete };
}
// The pages of one site against each other. Only pages that were audited are there, and only those of the same host are compared.
async function auditSites(results, rules = DEEP[2]?.siteRules ?? []) {
  const sites = [];
  const host = (r) => new URL(r.info?.url ?? r.url).host.replace(/^www\./, '');
  for (const [site, list] of Object.entries(Object.groupBy(results.filter((r) => !r.error && host(r) !== ''), host))) {
    const pages = list.map((r) => r.info).filter((info, i, all) => info && all.findIndex((other) => other?.here === info.here) === i);
    if (list.length < 2 || (pages.length < 2 && list.every((r) => r.info))) continue; // one page, or the same one twice
    const found = [], unfinished = list.filter((r) => !r.info).map((r) => `comparing ${r.url}`);
    for (const rule of rules) try { found.push(...await rule.run(pages)); } catch { unfinished.push(rule.id); }
    sites.push({ site, pages: pages.map((page) => page.url), complete: unfinished.length === 0, unfinished, findings: found.filter((f) => f.certainty === 'fail'), review: found.filter((f) => f.certainty === 'review') });
  }
  return sites;
}
const byHand = (review) => {
  const kinds = kindsOf(review);
  return `\n  To check by hand (${review.length}), not counted above:\n${kinds.slice(0, 10).map(([f, ...same]) => `    ${f.wcag} ${f.element} ${f.detail}\n      at ${f.selector}${f.url ? `  on ${f.url}` : ''}${f.frame ? `  in iframe ${f.frame} (${f.frameUrl})` : ''}${same.length ? `\n      and ${same.length} more like it` : ''}`).join('\n')}${kinds.length > 10 ? `\n    ... ${kinds.slice(10).flat().length} more of other kinds` : ''}`;
};

const SELF_TEST = `<!doctype html><html lang=en><title>Self-test</title><style>button{padding:20px;margin:20px}</style><main><h1>A page with one defect of each kind</h1>
<p>Some text so the page is not taken for an empty shell.</p><button></button><button></button><div onclick="0" style="cursor:pointer">Open</div><button aria-label="Submit order">Buy now</button><button aria-label="Gifts. See all">Gifts<br>See all</button><button aria-label="Help and contact">Help &amp; contact</button>
<div><button aria-label="Mac menu" style="margin:0;padding:0;width:20px;height:20px;pointer-events:none"></button><button aria-label="iPad menu" style="margin:0;padding:0;width:20px;height:20px;pointer-events:none"></button></div>
<x-cart style="display:block;margin:40px"><template shadowrootmode=open><button></button></template></x-cart>
<iframe title="Cookies" srcdoc="<!doctype html><html lang=en><body onkeydown='if (event.key === String.fromCharCode(100)) document.body.append(1)'><button style='padding:20px'></button>"></iframe>
<div style="width:0;height:0;overflow:hidden"><iframe title="Font" srcdoc="<button></button>"></iframe></div><div aria-hidden=true><iframe title="Meter" srcdoc="<button></button>"></iframe></div></main>`;
// A button for the mouse only: it takes focus, so only pressing its keys shows the defect.
const DEEP_TEST = `<!doctype html><html lang=en><title>Opening hours</title><main><h1>Opening hours of the shop</h1><p>We are open on every working day of the week.</p>
<div role=button tabindex=0 style="padding:20px;width:200px" onclick="document.querySelector('#more').hidden=false">Show holidays</div><p id=more hidden>Closed on 25 and 26 December.</p></main>`;
// Fine for the law, not for level AAA: grey text at 5.7:1 and a 30 px button.
const STRICT_TEST = `<!doctype html><html lang=en><title>Lamps</title><main><h1>Lamps for the desk</h1><p style="color:#666;background:#fff">Every lamp comes with a bulb and a two year warranty.</p><button aria-label="Add a lamp" style="width:30px;height:30px;margin:20px">+</button></main>`;
// The same button in a shadow root, in an iframe, in one of another origin, and in one inside that; and a page where all of them answer the keyboard.
const holiday = (good) => `<p id=more hidden>Closed on 25 and 26 December.</p>${good ? '<button' : '<div role=button tabindex=0'} style="padding:20px;width:200px" onclick="this.previousElementSibling.hidden=false">Show holidays</${good ? 'button' : 'div'}>`;
const framed = (body) => `<!doctype html><html lang=en><title>Hours</title><style>iframe { max-width: 100% }</style><main><h1>Hours</h1><p>We are open on every working day of the week, and longer in December.</p>${body}</main>`;
const FRAMED = (good) => framed(`<x-hours style="display:block"><template shadowrootmode=open><div>${holiday(good)}</div></template></x-hours>
<iframe title="Shop" width=600 height=260 srcdoc='${framed(holiday(good))}'></iframe><iframe title="Partner" width=600 height=560 src="http://partner.localhost:PORT/${good ? 'good' : 'bad'}-outer"></iframe><iframe title="Cookie consent" width=600 height=260 srcdoc='${framed(holiday(good))}'></iframe>`);
// Two pages of a site: the menu in one order, or in two. The titles are the same on both sites, so comparing them with each other would show.
const sitePage = (req) => {
  const menu = ['Trees', 'Ferns', 'Palms', 'Roses'], second = req.url === '/site2', differ = req.headers.host.startsWith('differ');
  if (second && differ) menu.reverse();
  const heading = `${differ ? 'Garden' : 'Orchard'} ${second ? 'prices' : 'plants'}`;
  return `<!doctype html><html lang=en><title>${second ? 'Prices' : 'Plants'}</title><nav aria-label=Main><ul>${menu.map((name) => `<li><a href="/${name.toLowerCase()}" style="display:block;padding:12px">${name}</a></li>`).join('')}</ul></nav><main><h1>${heading}</h1><p>All of our ${heading.toLowerCase()} are on this page, with the season of each.</p></main>`;
};
// axe's part, by rule: markup that is fine ('') or for a person to check ('review'), and the like of it that must be counted.
const icon = '<svg role="img" width="24" height="24"></svg>', small = 'style="display:block;font:14px/16px sans-serif;width:90px;height:16px"';
const tabs = (inner) => `<ul role="tablist"><li>${inner}</li></ul>`;
const rows = (inner) => `<div role="table" aria-label="Plans"><div role="rowgroup"><div role="row"><div role="cell">Plan</div></div><div aria-hidden="false">${inner}</div></div></div>`;
const unlaid = (color) => `<div style="content-visibility:auto;position:relative"><p style="color:${color};height:60px">Not laid out until it nears the window</p></div><div style="background:#081336;color:#fff;height:120px">Below it</div>`;
const AXE_TEST = [
  ['label-content-name-mismatch', '', '<a href="/v" aria-label="Vauxhall"><div>Vauxhall</div><div>13 Hostels</div></a>', '<a href="/v" aria-label="Vauxhall"><div>Vauxhall Bridge</div><div>13 Hostels</div></a>'],
  ['svg-img-alt', '', `<a href="/pl">Poland ${icon}</a>`, `<div>${icon}</div>`],
  ['role-img-alt', '', '<a href="/f" aria-label="Facebook"><span role="img" style="display:block;width:30px;height:30px"></span></a>', '<div role="img" style="width:30px;height:30px"></div>'],
  ['link-name', '', '<a href="/t" aria-owns="owned" style="display:block;width:30px;height:30px"></a><span id="owned">Technology</span>', '<a href="/t" aria-owns="gone" style="display:block;width:30px;height:30px"></a>'],
  ['nested-interactive', '', '<details><summary><a href="/p">Properties</a></summary></details>', '<div role="button" tabindex="0">Menu <a href="/p">Properties</a></div>'],
  ['target-size', '', ...['Slide', 'Page'].map((word) => `<section style="margin:40px 0"><button aria-label="Next" style="width:40px;height:40px"></button><div style="height:40px"></div>${[1, 2].map((n) => `<button aria-label="${word} ${n}" ${small}></button>`).join('')}</section>`)],
  // One tab for each dot; one tab short.
  ['target-size', '', ...[3, 2].map((n) => `<section style="margin:40px 0"><div>${['Inbox', 'Boards', 'Planner'].slice(0, n).map((word) => `<button style="display:block;width:200px;height:40px">${word} ${n === 3 ? '' : 'too'}</button>`).join('')}</div><div style="height:40px"></div><div>${[1, 2, 3].map((dot) => `<button aria-label="${n === 3 ? 'Dot' : 'Point'} ${dot}" ${small}></button>`).join('')}</div></section>`)],
  ['target-size', '', `<a href="/kielce" style="display:block;height:37px">Kielce</a><div style="height:40px"></div><a href="/kielce#top" ${small}>Kielce</a><button style="display:block;margin:0;height:30px">Next</button>`, `<a href="/lublin" ${small}>Lublin</a><button style="display:block;margin:0;height:30px">Next</button>`],
  ['target-size', '', '<nav style="font:11px/13px sans-serif;margin:40px 0"><a href="/1" style="display:inline-block;width:66px">Tribunas</a><a href="/2" style="display:inline-block;width:72px">Columnas</a></nav>', '<nav style="font:11px/13px sans-serif;margin:40px 0"><a href="/3" style="display:block;width:66px">46081</a><a href="/4" style="display:block;width:66px">46082</a></nav>'],
  // Half under a sticky button until it is scrolled to; half under a button wherever it is.
  ['target-size', '', '<div style="height:200px;overflow:auto"><button style="position:sticky;top:0;display:block;margin:0;height:40px;width:200px;z-index:1">Filter</button><div style="height:140px"></div><a href="/box" style="display:block;width:200px;height:32px">Box model</a><div style="height:600px"></div><script>document.currentScript.parentElement.scrollTop = 160</script></div>', '<div style="position:relative;width:200px;height:32px"><a href="/box2" style="display:block;height:32px">Box</a><button style="position:absolute;top:0;left:0;margin:0;padding:0;width:200px;height:22px">Filter</button></div>'],
  ['aria-required-parent', 'review', '<ul><li role="treeitem"><a href="/q">Quotes</a></li></ul>', '<div role="treeitem" tabindex="0">Quotes</div>'],
  ['aria-required-parent', 'review', '<div><div role="listitem">1 <a href="/1">One</a></div></div>', '<div><div role="listitem">One</div><div role="listitem">Two</div></div>'],
  ['aria-required-parent', 'review', tabs('<a href="#t" role="tab">Account</a>'), tabs('<h3><a href="#t" role="tab">Account</a></h3>')],
  ['aria-required-children', 'review', tabs('<a href="#t" role="tab">Account</a>'), '<ul role="tree"><li><a href="/a">About</a></li></ul>'],
  ['aria-required-children', 'review', rows('<div role="row"><div role="cell">Free</div></div>'), rows('<button>More</button>')],
  ['list', 'review', '<ul><li role="treeitem"><a href="/q">Quotes</a></li></ul>', '<ul><div>Quotes</div></ul>'],
  ['listitem', 'review', '<ul role="navigation" aria-label="Player"><li><button>Play</button></li><li><button>Live</button></li></ul>', '<ul role="tree"><li><a href="/a">About</a></li></ul>'],
  ['listitem', 'review', '<div><li>Arrives today</li></div>', '<div><li>Arrives today</li><li>No fees</li></div>'],
  ['aria-allowed-attr', 'review', '<div aria-checked="false"><label><input type="checkbox"> Acana</label></div>', '<div aria-expanded="false"><h3 role="button" tabindex="0">Stop</h3></div>'],
  ['aria-allowed-attr', 'review', '<div aria-multiselectable="false">Offers</div>', '<div aria-multiselectable="true">Offers</div>'],
  ['aria-valid-attr-value', 'review', '<button aria-controls="gone">Next slide</button>', '<div role="tablist"><button role="tab" aria-controls="gone">Women</button><button role="tab" aria-controls="owned">Men</button></div>'],
  ['color-contrast', '', unlaid('#123'), unlaid('#999')],
  ['aria-required-attr', 'review', '<input role="combobox" aria-label="From" aria-expanded="true">', '<div role="slider" tabindex="0" aria-label="Volume"></div>'],
];
const AXE_PAGE = `<!doctype html><html lang=en><title>Pairs</title><main><h1>Harmless markup and the like of it that is not</h1><p>Some text so the page is not taken for an empty shell.</p>
${AXE_TEST.map(([, , good, bad], i) => `<section id="good${i}" style="margin:60px">${good}</section><section id="bad${i}" style="margin:60px">${bad}</section>`).join('\n')}
<p id="faded" style="opacity:.3;transition:opacity .2s">Shown once scrolled to</p><p id="faint" style="color:#999">Never easy to read</p><script>new IntersectionObserver(([one]) => { faded.style.opacity = one.isIntersecting ? 1 : .3; }).observe(faded);</script>
<iframe title="Empty" srcdoc="<html><body></body></html>"></iframe><iframe title="Bar" srcdoc="<html><body>Translate this page</body></html>"></iframe></main>`;
// A long error page, and one that turns the browser away once before it lets it in, as a bot check does.
const visits = {};
const errors = selfTest && createServer((req, res) => {
  // Reloads by itself as soon as the audit starts to read it (axe sets window.axe): once, or for ever.
  if (req.url === '/moves' || req.url === '/restless') {
    const settled = req.url === '/moves' && req.headers.cookie;
    return res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'moved=1' }).end(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1><p>${'Fresh bread every morning. '.repeat(10)}</p>${settled ? '<button></button>' : '<script>Object.defineProperty(window, "axe", { set() { location.reload(); } })</script>'}</main>`);
  }
  // A block page that answers 200 with no title, as lot.com's does.
  if (req.url === '/denied') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><title></title><body><h2>Access to the website has been denied due to security policy.</h2><p>Event ID: 1234567890. Your IP address: 192.0.2.1</p><button></button></body>');
  // A bot check by DataDome or Cloudflare, with enough text to pass for a page. The type keeps the self-test off the network.
  const checker = { '/datadome': 'ct.captcha-delivery.com/c.js', '/turnstile': 'challenges.cloudflare.com/turnstile/v0/api.js' }[req.url];
  if (checker) return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang=en><title>Tickets</title><p>${'Please wait while we look at your request. '.repeat(2)}</p><script type="text/plain" src="https://${checker}"></script>`);
  // Focus on the first link is shown on the button of its card, on the second nowhere.
  if (req.url === '/ring') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang=en><title>Courses</title><style>a:focus { outline: none } #card:has(a:focus-visible) span { outline: 3px solid #000 }</style><main><h1>Courses</h1><p>${'Learn something new. '.repeat(5)}</p><div id=card><h2><a id=shown href="#a">Baking bread at home</a></h2><p><span>Learn more</span></p></div><h2><a id=unseen href="#b">Growing roses</a></h2></main>`);
  if (req.url === '/strict') return res.writeHead(200, { 'content-type': 'text/html' }).end(STRICT_TEST);
  if (req.url === '/axe') return res.writeHead(200, { 'content-type': 'text/html' }).end(AXE_PAGE);
  const html = (body) => res.writeHead(200, { 'content-type': 'text/html' }).end(body.replaceAll('PORT', errors.address().port));
  if (req.url === '/framed' || req.url === '/harmless') return html(FRAMED(req.url === '/harmless'));
  const inner = /^\/(good|bad)-(outer|inner)$/.exec(req.url);
  if (inner) return html(framed(holiday(inner[1] === 'good') + (inner[2] === 'outer' ? `<iframe title="Holidays" width=500 height=260 src="/${inner[1]}-inner"></iframe>` : '')));
  if (/^\/site\d$/.test(req.url)) return html(sitePage(req));
  // Lets the browser in twice, then says there were too many visits: twice, or for ever.
  if (req.url === '/busy' || req.url === '/shut') {
    visits[req.url] = (visits[req.url] ?? 0) + 1;
    if (visits[req.url] > 2 && (req.url === '/shut' || visits[req.url] < 5)) return res.writeHead(429, { 'retry-after': '0' }).end('Too many requests');
  }
  if (['/deep', '/busy', '/shut'].includes(req.url)) return res.writeHead(200, { 'content-type': 'text/html' }).end(DEEP_TEST);
  const letIn = req.url === '/check' && req.headers.cookie;
  res.writeHead(letIn ? 200 : 403, { 'content-type': 'text/html', 'set-cookie': 'ok=1' });
  res.end(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1><p>${'The request could not be satisfied. '.repeat(40)}</p></main>${req.url === '/check' && !letIn ? '<script>location.reload()</script>' : ''}`);
}).listen(0, '127.0.0.1');
if (errors) await new Promise((done) => { errors.on('listening', done); });
const local = errors && `http://127.0.0.1:${errors.address().port}`;
const urls = selfTest ? [`data:text/html,${encodeURIComponent(SELF_TEST)}`, `${local}/error`, `${local}/check`, `${local}/deep`, `${local}/moves`, `${local}/restless`, `${local}/denied`, `${local}/datadome`, `${local}/axe`, `${local}/framed`, `${local}/harmless`, ...['agree', 'differ'].flatMap((site) => [1, 2].map((n) => `http://${site}.localhost:${errors.address().port}/site${n}`)), `${local}/strict`, `${local}/ring`, `${local}/turnstile`] : args.filter((arg) => !arg.startsWith('-')).map(address);
if (!urls.length) { console.error('usage: node audit.mjs <url> [more urls] [--deep] [--ai] [--strict] [--benchmark] | --self-test | --help'); process.exit(2); }
if (ai && !process.env.ANTHROPIC_API_KEY) { console.error('--ai needs ANTHROPIC_API_KEY'); process.exit(2); }
const viewport = process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const browser = await chromium.launch();
const results = [];
const shots = new Map(); // for the web page: a picture of the first finding of each kind
/** What is typed, and what is printed. */
function wording() {
  assert.deepEqual(['example.com/a', 'localhost:3000', 'http://x.y', 'file:///a.html'].map(address), ['https://example.com/a', 'http://localhost:3000', 'http://x.y', 'file:///a.html']);
  assert.equal(spawnSync(process.execPath, [fileURLToPath(import.meta.url), '--depe', 'https://example.com']).status, 2, 'a mistyped option is no shorter audit');
  const f = (n, detail) => ({ rule: 'contrast', wcag: '1.4.3', element: `<p> ${n}`, detail, selector: `#p${n}` });
  const told = report([f(1, 'shows "a"'), f(2, 'grey'), f(3, 'shows "b"')], []);
  assert.match(told, /^3 findings\n[^]*#p1\n +and 1 more like it\n[^]*#p2$/, 'findings of one kind are one entry, and all are counted');
}
/** Rules that hang, fail and stop short are named; the like of them that finish are not. */
async function hangs() {
  const rule = (id, run) => ({ id, wcag: '2.1.1', mutates: id !== 'reads', run });
  const slow = [rule('hangs', () => new Promise(() => {})), rule('throws', async () => { throw new Error('no'); }), rule('stops', async () => Object.assign([], { incomplete: true })), rule('reads', () => new Promise(() => {}))];
  const bad = await deepAudit(`${local}/deep`, [], [], { rules: slow, limitMs: 300 });
  assert.deepEqual([bad.fails, bad.unfinished.toSorted()], [[], ['hangs', 'reads', 'stops', 'throws']], 'a rule that did not finish is named');
  assert.match(report(bad.fails, bad.unfinished), /^0 findings so far\nnot finished, so not clean: .*hangs/, 'no findings is not clean while a rule did not finish');
  // The real send throws on something that is no WebSocket, so a rule that comes back shows that nothing can be sent.
  const good = await deepAudit(`${local}/deep`, [], [], { rules: slow.map(({ id }) => rule(id, async (page) => { if (id !== 'reads') await page.evaluate(() => WebSocket.prototype.send.call({})); return []; })), limitMs: 2_000 });
  assert.deepEqual(good.unfinished, [], 'rules that finish are not named');
  assert.equal(report(good.fails, good.unfinished), '0 findings');
  assert.deepEqual((await deepAudit(`${local}/error`, [], [], { rules: slow, limitMs: 300 })).unfinished.toSorted(), ['hangs', 'reads', 'stops', 'throws'], 'nor is a page that did not load again');
  const quick = [1, 2, 3, 4, 5, 6].map((n) => rule(`quick${n}`, async () => []));
  assert.deepEqual((await deepAudit(`${local}/busy`, [], [], { rules: quick })).unfinished, [], 'a site that is busy for a moment is audited whole');
  assert.deepEqual((await deepAudit(`${local}/shut`, [], [], { rules: quick })).unfinished, [TURNED_AWAY], 'a site that stops letting us in is said to');
  assert.ok(visits['/shut'] <= 11, `and is left alone: ${visits['/shut']} visits`);
}
try {
  for (const url of urls) {
    const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true });
    await context.addInitScript(ACCESSIBILITY_HISTORY_INIT_SCRIPT);
    const page = await context.newPage();
    try {
      let loads = 0; // documents the page has shown
      page.on('domcontentloaded', () => { loads += 1; });
      let status = 0; // of the last page load: a bot check may answer 403 first and then let the browser in
      page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status(); });
      await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      let findings, unfinished, title, review, frames, info;
      // A page may redirect or reload by itself while it is read. Two pages in one report would be wrong: start again on the new one.
      for (let tries = 0; findings === undefined; tries += 1) {
        if (tries === 3) throw new Error('the page keeps navigating by itself, so no audit of it could finish');
        await page.waitForLoadState('load', { timeout: 45_000 });
        const seen = loads;
        try {
          await page.waitForTimeout(2_000); // late scripts, banners, carousels
          // A bot check or an error page is not the site: say so rather than report it clean.
          const text = await page.evaluate(() => document.body?.innerText.trim() ?? '');
          const blocked = text.length < 1000 && /security check|just a moment|captcha|robot|access denied|access to (?:the|this) (?:web)?(?:site|page) (?:has been|is|was) (?:denied|blocked)|can.t be reached|unusual traffic|verify you are/i.test(`${await page.title()} ${text}`);
          // Some answer 200 with next to no text, and the check of DataDome or Cloudflare in an iframe or script.
          const checked = text.length < 200 && await page.evaluate(() => [...document.querySelectorAll('iframe[src], script[src]')].some((node) => /^https?:\/\/(([\w-]+\.)*captcha-delivery\.com|challenges\.cloudflare\.com)\//.test(node.src)));
          if (status >= 400 || text.length < 50 || blocked || checked) throw new Error(`the page is a bot check, an error page or empty (HTTP ${status}, ${text.length} characters: ${JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 60))})`);
          title = await page.title();
          const audited = await auditPage(page);
          // Our own probe moved the page: that is a finding, and the next load would only repeat it.
          const probed = audited.findings.some((f) => f.rule === 'on-input' || f.rule === 'character-keys');
          if (loads === seen || probed) ({ findings, review, unfinished, frames } = audited);
        } catch (err) {
          if (loads === seen && !/context was destroyed|because of a navigation/i.test(err.message)) throw err;
        }
      }
      if (deep && (!selfTest || /\/(deep|framed|harmless|site\d)$/.test(url))) {
        if (!selfTest) console.error(`${url}: now using the page, which takes a minute or two`); // or it looks stuck
        const more = await deepAudit(url, findings, frames, selfTest && /site\d$/.test(url) ? { rules: [] } : {}); // of those only the comparison is tested
        findings = [...findings, ...more.fails];
        review = [...review, ...more.review];
        unfinished = [...new Set([...unfinished, ...more.unfinished])];
        info = more.info;
      }
      if (ai) {
        const { judge } = await import(new URL('rules/meaning.mjs', import.meta.url));
        try {
          const { findings: said, left, skipped, tokens } = await judge(page, await context.newPage(), review);
          review = [...said.map((f) => ({ ...f, certainty: 'review', by: 'ours' })), ...left];
          console.log(`\n${url}: the model read ${tokens.in} tokens and wrote ${tokens.out}${skipped ? `; ${skipped} labels were not judged` : ''}`);
        } catch (err) { // what the rules found stands without it
          unfinished = [...unfinished, "the model's part"];
          console.log(`\n${url}: the model did not answer, so its part is missing: ${err.message.split('\n')[0]}`);
        }
      }
      console.log(`\n== ${selfTest ? 'self-test' : url} (${title})\n${report(findings, unfinished)}`);
      if (review?.length) console.log(byHand(review));
      const advice = strictly || (selfTest && url.endsWith('/strict')) ? await strictAudit(url, findings) : undefined;
      if (advice) console.log(`\n  Stricter than the law asks (${advice.strict.length}${advice.complete ? '' : ' so far'}), not counted above:${report(advice.strict, []).split('\n').slice(1).join('\n')}`);
      if (process.env.HTML) {
        const firsts = [findings, review ?? [], advice?.strict ?? []].flatMap((list) => kindsOf(list).map(([first]) => first));
        for (const f of firsts) if (f.shot) shots.set(f, f.shot); // from the moment itself
        for (const [f, shot] of await pictures(page, firsts.filter((f) => !f.shot))) shots.set(f, shot);
        for (const f of [...findings, ...review ?? []]) delete f.shot; // the JSON is for words
      }
      results.push({ url, title, viewport, complete: unfinished.length === 0, unfinished, findings, ...((deep || review.length > 0) && { review }), ...(advice && { strict: advice.strict }), info });
      if (selfTest) for (const f of findings) assert.equal(await (f.frame?.split(' >>> ') ?? []).reduce((scope, part) => scope.frameLocator(part), page).locator(f.selector).count(), 1, `${f.selector} finds one element`);
    } catch (err) {
      if (selfTest && url.startsWith('data:')) throw err;
      console.log(`\n== ${url}\nnot audited: ${err.message.split('\n')[0]}`);
      results.push({ url, viewport, error: err.message.split('\n')[0] });
    } finally { await context.close(); }
  }
  if (selfTest) { wording(); await hangs(); }
} finally { await browser.close(); }
const sites = deep ? await auditSites(results) : [];
for (const { site, pages, findings, review, unfinished } of sites) {
  console.log(`\n== the ${pages.length} pages of ${site} compared\n${report(findings, unfinished)}`);
  if (review.length) console.log(byHand(review));
}
for (const r of results) delete r.info;

if (selfTest) {
  const got = (results[0].findings ?? []).map((f) => `${f.by} ${f.rule}${f.frame ? ' in iframe' : ''}`).sort().join(', ');
  assert.equal(results[0].error, undefined);
  assert.equal(got, 'both label-in-name, both name, both name, both name, both name in iframe, ours keyboard');
  assert.ok(results[0].findings.some((f) => f.selector === 'body > main > x-cart >> button'), 'a finding in a shadow root is reported once, by a selector that enters it');
  assert.match(results[1].error ?? 'audited', /HTTP 403/, 'an error page is not audited');
  assert.equal(results[2].error, undefined, 'a page behind a passed bot check is audited');
  assert.ok(results[3].findings?.some((f) => f.wcag.includes('2.1.1')), 'the deep audit finds a button that ignores the keyboard');
  assert.deepEqual(results[4].findings?.map((f) => f.rule), ['name'], `a page that reloads once is audited after it: ${results[4].error}`);
  assert.match(results[5].error ?? 'audited', /keeps navigating/, 'a page that never settles is not audited');
  assert.match(results[6].error ?? 'audited', /bot check/, 'a block page that answers 200 is not audited');
  for (const at of [7, -1]) assert.match(results.at(at).error ?? 'audited', /bot check/, 'a page with next to no text and the script of a bot check is not audited');
  const { findings: counted, review } = results[8];
  const at = (list, rule, id) => list.filter((f) => (f.axeRule ?? f.rule) === rule && new RegExp(`^#${id}(?!\\d)`).test(f.selector)).length;
  for (const [i, [rule, outcome]] of AXE_TEST.entries()) {
    assert.deepEqual([at(counted, rule, `good${i}`), at(review, rule, `good${i}`) > 0], [0, outcome === 'review'], `${rule}, harmless markup ${i}`);
    assert.ok(at(counted, rule, `bad${i}`) > 0 && at(review, rule, `bad${i}`) === 0, `${rule}, a defect ${i}`);
  }
  assert.deepEqual(counted.filter((f) => (f.rule === 'contrast' || f.rule === 'color-contrast') && !/^#(good|bad)/.test(f.selector)).map((f) => f.selector), ['#faint'], 'text faded until it is scrolled to is no contrast failure');
  assert.deepEqual(counted.filter((f) => f.rule === 'html-has-lang').map((f) => f.frame), ['body > main > iframe:nth-of-type(2)'], 'an empty frame needs no language');
  const inside = (r) => r.findings?.filter((f) => f.wcag.includes('2.1.1')).map((f) => [f.frame?.replace('body > main > ', '') ?? 'page', f.selector.includes(' >> ')]).sort();
  assert.deepEqual(inside(results[9]), [['iframe:nth-of-type(1)', false], ['iframe:nth-of-type(2) >>> body > main > iframe', false], ['iframe:nth-of-type(2)', false], ['page', true]], `each button in an iframe or a shadow root is reported once, and none of a consent notice is pressed: ${results[9].error ?? JSON.stringify(results[9].findings)}`);
  assert.ok(results[9].findings.every((f) => !f.frame || f.frameUrl), 'a finding in an iframe has the address of it');
  assert.deepEqual([results[10].findings, results[10].unfinished], [[], []], 'the harmless twin has no findings');
  const [agree, differ] = ['agree', 'differ'].map((name) => sites.find(({ site }) => site.startsWith(name)));
  assert.deepEqual([agree.pages.length, agree.findings, agree.unfinished], [2, [], []], 'two pages that agree');
  assert.deepEqual(differ.findings.map((f) => [f.wcag, f.url]), [['3.2.3', results[14].url]], 'two pages with the menu in another order');
  assert.ok(sites.every(({ site, pages }) => pages.every((page) => new URL(page).host === site)), 'only pages of one site are compared');
  assert.deepEqual([results[15].findings?.length, results[15].strict?.map((f) => f.rule).sort().join()], [0, 'color-contrast-enhanced,target-44'], 'stricter checks are listed, not counted');
  assert.deepEqual(results[16].findings?.filter((f) => f.rule === 'focus-visible').map((f) => f.selector), ['#unseen'], 'focus shown beside the link counts');
  console.log('\nself-test OK');
  process.exit(0);
}

if (process.env.HTML) writeFileSync(process.env.HTML, webpage({ results, sites, kindsOf, criteria: CRITERIA, shots }));

const table = (columns) => {
  console.log(`\n${'site'.padEnd(34)}${columns.map(([name]) => name.padStart(7)).join('')}`);
  for (const r of results) {
    const site = r.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 33).padEnd(34);
    console.log(site + (r.error ? `  not audited: ${r.error}` : columns.map(([, value]) => String(value(r)).padStart(7)).join('')));
  }
};
const count = (by) => (r) => r.findings.filter((f) => f.by === by).length;
const total = ['total', (r) => `${r.findings.length}${r.unfinished.length ? '+' : ''}`]; // + for a rule that did not finish
if (benchmark) table([total, ['ours', count('ours')], ['both', count('both')], ['axe', count('axe')]]);
else {
  if (results.length > 1) table([total]);
  for (const r of results) for (const list of ['findings', 'review']) if (r[list]) r[list] = r[list].map(({ by, axeRule, ...finding }) => finding);
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ date: new Date().toISOString(), results, ...(deep && { sites }) }, null, 2) + '\n');
process.exitCode = [...results, ...sites].some((r) => r.error || r.findings.length || r.unfinished.length) ? 1 : 0; // a rule that did not finish is no pass
