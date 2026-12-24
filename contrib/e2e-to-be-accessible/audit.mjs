// Accessibility audit of any URL, zero AI: one report of what blocks people, grouped by WCAG criterion.
//
//   node contrib/e2e-to-be-accessible/audit.mjs <url> [more urls]   (npm run audit -- <url>)
//   --deep        also use each page (keyboard, dialogs, forms, zoom, pixels; rules/*.mjs): 10-60 s more, and a list to check by hand
//   --strict      also what the law does not ask: WCAG AAA, and the system's setting for less motion (rules/strict.mjs). Listed apart, not counted
//   --benchmark   also show which engine found what, on screen and in the JSON
//   --self-test   check the audit on a small page with known defects
//   PHONE=1 for a 390x844 portrait viewport, JSON=out.json to save every finding.
//
// Underneath: axe-core, and on top the 25 toBeAccessible() rules (keyboard, focus, layout) taken straight from the patch,
// so this runs exactly the code the PR ships with no e2e fork to build. An element both flag for the same criterion is
// reported once. Iframes people can see are audited too.
// A bot check, an error page or an empty shell is reported as not audited rather than clean.
//
// shortcut: loads the patch's accessibility.ts against the installed @e2e-dev/web build (its reader is bundled there);
// once the matcher ships in e2e, call expect(context).toBeAccessible() instead.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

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
writeFileSync(new URL('accessibility.ts', out), `${source}\nexport { locateElement };\n`);
const { auditAccessibility, accessibilityRules, locateElement, ACCESSIBILITY_HISTORY_INIT_SCRIPT } = await import(new URL('accessibility.ts', out));
const { readSemanticsFunction } = await import(new URL('in-page/read-semantics.js', web));
const { SECURE_FIELD_SELECTOR } = await import(new URL('read-node.js', web));
const { chromium } = require('playwright-core');
const AXE = readFileSync(require.resolve('axe-core/axe.min.js', { paths: [fileURLToPath(new URL('app/', root))] }), 'utf8');
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Runs in the page: axe's violations, one per element, with the element named as our rules name it so the two lists can be matched.
async function readAxe(read, locate, { tags, secureFieldSelector, framed }) {
  const describe = (element) => { // same text as describe() in the patch's accessibility.ts
    const node = read(element, { testIdAttribute: '', secureFieldSelector, mode: { kind: 'node' } });
    if (node?.role && node.name) return `${node.role} ${JSON.stringify(node.name.slice(0, 60))}`;
    const text = (element.textContent ?? '').replace(/\s+/g, ' ').trim().slice(0, 60);
    const src = element.getAttribute('src') ?? '';
    const source = src.startsWith('data:') ? '' : src.split(/[?#]/)[0].split('/').pop();
    const tag = `<${element.localName}${node?.role ? ` role=${node.role}` : ''}${source ? ` src=${source.slice(0, 60)}` : ''}>`;
    return text === '' ? tag : `${tag} ${JSON.stringify(text)}`;
  };
  // axe compares label and name with punctuation, so "Rower Sprawdź" named "Rower. Sprawdź" fails; a speech user says words, not dots.
  // The same words() as in the patch: "&" and "+" between words are said "and".
  const words = (text) => (text ?? '').toLowerCase().replace(/(?<=[\p{L}\p{N}])(\s*&\s*|\s+\+\s+)(?=\p{L})|(?<![\p{L}\p{N}])(and|und|oraz|i)(?![\p{L}\p{N}])/gu, ' and ').replace(/[^\p{L}\p{N}]+/gu, '');
  const saysItsLabel = ({ element }) => words(read(element, { testIdAttribute: '', secureFieldSelector, mode: { kind: 'node' } })?.name).includes(words(element.innerText));
  const { violations } = await window.axe.run(document, {
    runOnly: tags, resultTypes: ['violations'], elementRef: true, iframes: false, // each frame is audited on its own
    rules: framed ? Object.fromEntries(['document-title', 'bypass', 'meta-viewport'].map((id) => [id, { enabled: false }])) : {},
  });
  return violations.flatMap((v) => v.nodes.filter((n) => (v.id !== 'label-content-name-mismatch' || !saysItsLabel(n))
    // A keyboard-only button (pointer-events: none, as in Apple's menu) is no pointer target.
    && (v.id !== 'target-size' || getComputedStyle(n.element).pointerEvents !== 'none')).map((n) => ({
    rule: v.id,
    wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')).join(', '),
    element: describe(n.element),
    detail: v.id === 'label-content-name-mismatch' ? `shows ${JSON.stringify(n.element.innerText.replace(/\s+/g, ' ').trim().slice(0, 80))}, which its spoken name does not contain; start the name with the words shown` : `${v.help}: ${[...n.any, ...n.all, ...n.none][0]?.message ?? ''}`.replace(/\s+/g, ' '),
    selector: locate(n.element),
  })));
}

// One list from both tools. Each axe finding pairs with at most one of ours: same WCAG criterion, same element (by place,
// or by name when the page moved in between, as a carousel does), or both about the page itself: <html>, <title>, <meta>.
const PAGE = /^<(html|body|title|meta)\b/;
function merge(ours, axe) {
  const left = [...axe];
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
  '1.4.6': 'Contrast, enhanced', '1.4.8': 'Easy reading', '2.4.9': 'Link purpose from the link alone', '2.4.12': 'Focus not covered at all', '2.4.13': 'Focus appearance', '2.5.5': 'Target size, enhanced', // AAA
};
const criterion = (f) => f.wcag.split(', ')[0];

// The report: findings by WCAG criterion, most frequent first, five examples of each.
function report(findings, complete) {
  const lines = [`${findings.length} finding${findings.length === 1 ? '' : 's'}${complete ? '' : ' so far: the audit ran out of time, so there may be more'}`];
  for (const [id, list] of Object.entries(Object.groupBy(findings, criterion)).sort(([, a], [, b]) => b.length - a.length)) {
    lines.push(`\n  ${id} ${CRITERIA[id] ?? ''} (${list.length})`);
    for (const f of list.slice(0, 5)) lines.push(`    ${f.element} ${f.detail}`, `      at ${f.selector}${f.frame ? `  in iframe ${f.frame} (${f.frameUrl})` : ''}`);
    if (list.length > 5) lines.push(`    ... ${list.length - 5} more`);
  }
  return lines.join('\n');
}

// Rules about the page as a whole, or that press Tab through it, do not apply to a frame on its own. Nor does character-keys:
// a key that works only while the frame has focus, as in a video player, is what 2.1.4 allows.
const FRAME_RULES = accessibilityRules('audit', undefined).filter((rule) => !['document', 'landmarks', 'reflow', 'orientation', 'character-keys', 'focus-visible', 'focus-obscured'].includes(rule));

// The iframes a person can see: not trackers, not hidden widgets.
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
    if (box && box.width >= 24 && box.height >= 24) frames.push({ frame, at: await element.evaluate(locateElement) });
  }
  return frames;
}

async function auditPage(page) {
  const call = (timeoutMs) => ({ timeoutMs, signal: new AbortController().signal });
  const axeIn = async (frame, framed) => {
    await frame.evaluate(AXE);
    return frame.evaluate(`(${readAxe})(${readSemanticsFunction}, ${locateElement}, ${JSON.stringify({ tags: AXE_TAGS, secureFieldSelector: SECURE_FIELD_SELECTOR, framed })})`);
  };
  // axe and the frames first: the page audit's probes may leave a dialog open
  const axe = await axeIn(page, false);
  const findings = [];
  let complete = true;
  for (const { frame, at } of await shownFrames(page)) {
    try {
      const inFrame = await axeIn(frame, true);
      const own = await auditAccessibility(frame, FRAME_RULES, call(10_000)); // these rules only evaluate, which a Frame does too
      findings.push(...merge(own.findings, inFrame).map((f) => ({ ...f, frame: at, frameUrl: frame.url().split(/[?#]/)[0].slice(0, 100) })));
      complete &&= own.complete;
    } catch (err) {
      if (frame.isDetached()) continue; // closed or reloaded meanwhile
      console.log(`iframe not audited: ${frame.url().slice(0, 100)}: ${err.message.split('\n')[0]}`);
      complete = false;
    }
  }
  const own = await auditAccessibility(page, accessibilityRules('audit', undefined), call(60_000));
  return { findings: [...merge(own.findings, axe), ...findings], complete: complete && own.complete };
}

// The rules in rules/*.mjs, which use the page: press keys, open dialogs, fill forms, zoom. Each rule that changes the page gets a fresh one.
// Findings marked `review` need a person and never fail the audit.
async function deepAudit(url, known) {
  const rules = (await Promise.all(['behaviour', 'visual', 'content'].map((name) => import(new URL(`rules/${name}.mjs`, import.meta.url))))).flatMap((m) => m.rules);
  const queue = [rules.filter((rule) => !rule.mutates), ...rules.filter((rule) => rule.mutates).map((rule) => [rule])];
  const found = [];
  let complete = true;
  const worker = async () => {
    for (let group = queue.shift(); group; group = queue.shift()) {
      const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true, serviceWorkers: 'block' }); // a service worker could send what the rules hold back
      try {
        const page = await context.newPage();
        const response = await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
        if (response?.status() >= 400) throw new Error(`HTTP ${response.status()}`);
        await page.waitForTimeout(2_000);
        for (const rule of group) {
          const stop = new AbortController();
          let timer;
          try {
            const list = await Promise.race([rule.run(page, { signal: stop.signal }), new Promise((_, late) => { timer = setTimeout(() => late(new Error('out of time')), 60_000); })]);
            if (list.incomplete) complete = false;
            found.push(...list.map((f) => ({ ...f, rule: f.rule ?? rule.id, wcag: String(f.wcag ?? rule.wcag), by: 'ours' })));
          } catch { complete = false; } finally { clearTimeout(timer); stop.abort(); }
        }
      } catch { complete = false; } finally { await context.close(); }
    }
  };
  await Promise.all([worker(), worker()]);
  const same = (a, b) => a.selector === b.selector && a.wcag.split(', ').some((c) => b.wcag.split(', ').includes(c));
  const fresh = found.filter((f, i) => !known.some((k) => same(k, f)) && !found.slice(0, i).some((k) => k.certainty === f.certainty && same(k, f)));
  return { fails: fresh.filter((f) => f.certainty === 'fail'), review: fresh.filter((f) => f.certainty === 'review'), complete };
}

// What the law does not ask for: the rules in rules/strict.mjs and axe's own for level AAA. Advice, so it is kept apart from the findings.
const AXE_AAA = ['color-contrast-enhanced', 'identical-links-same-purpose'];
const WEAKER = { '1.4.6': '1.4.3', '2.4.12': '2.4.11', '2.4.13': '2.4.7', '2.5.5': '2.5.8' }; // the same question at level AA
async function strictAudit(url, known) {
  const { rules } = await import(new URL('rules/strict.mjs', import.meta.url));
  const stronger = (f) => known.some((k) => k.selector === f.selector && k.wcag.split(', ').includes(WEAKER[f.wcag]));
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
      const axe = await page.evaluate(`(${readAxe})(${readSemanticsFunction}, ${locateElement}, ${JSON.stringify({ tags: AXE_AAA, secureFieldSelector: SECURE_FIELD_SELECTOR, framed: false })})`);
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
const args = process.argv.slice(2);
const selfTest = args.includes('--self-test'), benchmark = args.includes('--benchmark'), strictly = args.includes('--strict'), deep = args.includes('--deep') || selfTest;
// A long error page, and one that turns the browser away once before it lets it in, as a bot check does.
const errors = selfTest && createServer((req, res) => {
  // Reloads by itself as soon as the audit starts to read it (axe sets window.axe): once, or for ever.
  if (req.url === '/moves' || req.url === '/restless') {
    const settled = req.url === '/moves' && req.headers.cookie;
    return res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': 'moved=1' }).end(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1><p>${'Fresh bread every morning. '.repeat(10)}</p>${settled ? '<button></button>' : '<script>Object.defineProperty(window, "axe", { set() { location.reload(); } })</script>'}</main>`);
  }
  // A block page that answers 200 with no title, as lot.com's does.
  if (req.url === '/denied') return res.writeHead(200, { 'content-type': 'text/html' }).end('<!doctype html><html><title></title><body><h2>Access to the website has been denied due to security policy.</h2><p>Event ID: 1234567890. Your IP address: 192.0.2.1</p><button></button></body>');
  // DataDome's bot check, with enough text to pass for a page. The type keeps the self-test off the network.
  if (req.url === '/datadome') return res.writeHead(200, { 'content-type': 'text/html' }).end(`<!doctype html><html lang=en><title>Tickets</title><p>${'Please wait while we look at your request. '.repeat(2)}</p><script type="text/plain" src="https://ct.captcha-delivery.com/c.js"></script>`);
  if (req.url === '/strict') return res.writeHead(200, { 'content-type': 'text/html' }).end(STRICT_TEST);
  if (req.url === '/deep') return res.writeHead(200, { 'content-type': 'text/html' }).end(DEEP_TEST);
  const letIn = req.url === '/check' && req.headers.cookie;
  res.writeHead(letIn ? 200 : 403, { 'content-type': 'text/html', 'set-cookie': 'ok=1' });
  res.end(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1><p>${'The request could not be satisfied. '.repeat(40)}</p></main>${req.url === '/check' && !letIn ? '<script>location.reload()</script>' : ''}`);
}).listen(0, '127.0.0.1');
if (errors) await new Promise((done) => { errors.on('listening', done); });
const local = errors && `http://127.0.0.1:${errors.address().port}`;
const urls = selfTest ? [`data:text/html,${encodeURIComponent(SELF_TEST)}`, `${local}/error`, `${local}/check`, `${local}/deep`, `${local}/moves`, `${local}/restless`, `${local}/denied`, `${local}/datadome`, `${local}/strict`] : args.filter((arg) => !arg.startsWith('--'));
if (!urls.length) { console.error('usage: node audit.mjs <url> [more urls] [--deep] [--strict] [--benchmark] | --self-test'); process.exit(2); }
const viewport = process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const browser = await chromium.launch();
const results = [];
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
      let findings, complete, title, review;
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
          // DataDome answers 200 with next to no text, and its check in an iframe or script of its own.
          const checked = text.length < 200 && await page.evaluate(() => [...document.querySelectorAll('iframe[src], script[src]')].some((node) => /^https?:\/\/([\w-]+\.)*captcha-delivery\.com\//.test(node.src)));
          if (status >= 400 || text.length < 50 || blocked || checked) throw new Error(`the page is a bot check, an error page or empty (HTTP ${status}, ${text.length} characters: ${JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 60))})`);
          title = await page.title();
          const audited = await auditPage(page);
          // Our own probe moved the page: that is a finding, and the next load would only repeat it.
          const probed = audited.findings.some((f) => f.rule === 'on-input' || f.rule === 'character-keys');
          if (loads === seen || probed) ({ findings, complete } = audited);
        } catch (err) {
          if (loads === seen && !/context was destroyed|because of a navigation/i.test(err.message)) throw err;
        }
      }
      if (deep && (!selfTest || url.endsWith('/deep'))) {
        const more = await deepAudit(url, findings);
        findings = [...findings, ...more.fails];
        review = more.review;
        complete &&= more.complete;
      }
      console.log(`\n== ${selfTest ? 'self-test' : url} (${title})\n${report(findings, complete)}`);
      if (review?.length) console.log(`\n  To check by hand (${review.length}), not counted above:\n${review.slice(0, 10).map((f) => `    ${f.wcag} ${f.element} ${f.detail}\n      at ${f.selector}`).join('\n')}${review.length > 10 ? `\n    ... ${review.length - 10} more` : ''}`);
      const advice = strictly || (selfTest && url.endsWith('/strict')) ? await strictAudit(url, findings) : undefined;
      if (advice) console.log(`\n  Stricter than the law asks (${advice.strict.length}${advice.complete ? '' : ' so far'}), not counted above:${report(advice.strict, true).split('\n').slice(1).join('\n')}`);
      results.push({ url, title, viewport, complete, findings, ...(review && { review }), ...(advice && { strict: advice.strict }) });
      if (selfTest) for (const f of findings) assert.equal(await (f.frame ? page.frameLocator(f.frame) : page).locator(f.selector).count(), 1, `${f.selector} finds one element`);
    } catch (err) {
      if (selfTest && url.startsWith('data:')) throw err;
      console.log(`\n== ${url}\nnot audited: ${err.message.split('\n')[0]}`);
      results.push({ url, viewport, error: err.message.split('\n')[0] });
    } finally { await context.close(); }
  }
} finally { await browser.close(); }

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
  assert.match(results[7].error ?? 'audited', /bot check/, 'a page with next to no text and a DataDome script is not audited');
  assert.deepEqual([results[8].findings?.length, results[8].strict?.map((f) => f.rule).sort().join()], [0, 'color-contrast-enhanced,target-44'], 'stricter checks are listed, not counted');
  console.log('\nself-test OK');
  process.exit(0);
}

const table = (columns) => {
  console.log(`\n${'site'.padEnd(34)}${columns.map(([name]) => name.padStart(7)).join('')}`);
  for (const r of results) {
    const site = r.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 33).padEnd(34);
    console.log(site + (r.error ? `  not audited: ${r.error}` : columns.map(([, value]) => String(value(r)).padStart(7)).join('')));
  }
};
const count = (by) => (r) => r.findings.filter((f) => f.by === by).length;
const total = ['total', (r) => r.findings.length];
if (benchmark) table([total, ['ours', count('ours')], ['both', count('both')], ['axe', count('axe')]]);
else {
  if (results.length > 1) table([total]);
  for (const r of results) for (const list of ['findings', 'review']) if (r[list]) r[list] = r[list].map(({ by, axeRule, ...finding }) => finding);
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ date: new Date().toISOString(), results }, null, 2) + '\n');
process.exitCode = results.some((r) => r.error || r.findings?.length) ? 1 : 0;
