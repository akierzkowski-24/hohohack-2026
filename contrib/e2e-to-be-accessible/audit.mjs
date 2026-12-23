// Accessibility audit of any URL, zero AI: one report of what blocks people, grouped by WCAG criterion.
//
//   node contrib/e2e-to-be-accessible/audit.mjs <url> [more urls]   (npm run audit -- <url>)
//   --benchmark   also show which engine found what, on screen and in the JSON
//   --self-test   check the audit on a small page with known defects
//   PHONE=1 for a 390x844 portrait viewport, JSON=out.json to save every finding.
//
// Underneath: axe-core, and on top the 24 toBeAccessible() rules (keyboard, focus, layout) taken straight from the patch,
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
  const words = (text) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, '');
  const saysItsLabel = ({ element }) => words(read(element, { testIdAttribute: '', secureFieldSelector, mode: { kind: 'node' } })?.name).includes(words(element.innerText));
  const { violations } = await window.axe.run(document, {
    runOnly: tags, resultTypes: ['violations'], elementRef: true, iframes: false, // each frame is audited on its own
    rules: framed ? Object.fromEntries(['document-title', 'bypass', 'meta-viewport'].map((id) => [id, { enabled: false }])) : {},
  });
  return violations.flatMap((v) => v.nodes.filter((n) => v.id !== 'label-content-name-mismatch' || !saysItsLabel(n)).map((n) => ({
    rule: v.id,
    wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')).join(', '),
    element: describe(n.element),
    detail: v.id === 'label-content-name-mismatch' ? `shows ${JSON.stringify(n.element.innerText.replace(/\s+/g, ' ').trim().slice(0, 80))}, which its spoken name does not contain` : `${v.help}: ${[...n.any, ...n.all, ...n.none][0]?.message ?? ''}`.replace(/\s+/g, ' '),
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
  '1.3.5': 'Input purpose', '1.4.1': 'Use of colour', '1.4.2': 'Audio control', '1.4.3': 'Contrast', '1.4.4': 'Resize text', '1.4.5': 'Images of text',
  '1.4.10': 'Reflow', '1.4.12': 'Text spacing', '1.4.13': 'Content on hover or focus', '2.1.1': 'Keyboard', '2.1.4': 'Character key shortcuts',
  '2.2.1': 'Timing adjustable', '2.2.2': 'Pause, stop, hide', '2.4.1': 'Bypass blocks', '2.4.2': 'Page titled', '2.4.3': 'Focus order', '2.4.4': 'Link purpose',
  '2.4.6': 'Headings and labels', '2.4.7': 'Focus visible', '2.4.11': 'Focus not obscured', '2.5.3': 'Label in name', '2.5.8': 'Target size',
  '3.1.1': 'Language of page', '3.1.2': 'Language of parts', '3.2.2': 'On input', '3.3.1': 'Error identification', '3.3.2': 'Labels or instructions',
  '3.3.7': 'Redundant entry', '3.3.8': 'Accessible authentication', '4.1.2': 'Name, role, value', '4.1.3': 'Status messages',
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

// Rules about the page as a whole, or that press Tab through it, do not apply to a frame on its own.
const FRAME_RULES = accessibilityRules('audit', undefined).filter((rule) => !['document', 'landmarks', 'reflow', 'orientation', 'focus-visible', 'focus-obscured'].includes(rule));

// The iframes a person can see: not trackers, not hidden widgets.
async function shownFrames(page) {
  const frames = [];
  for (const frame of page.frames()) {
    if (frame === page.mainFrame()) continue;
    const element = await frame.frameElement().catch(() => null); // gone since
    const box = element && await element.isVisible() ? await element.boundingBox() : null;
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

const SELF_TEST = `<!doctype html><html lang=en><title>Self-test</title><style>button{padding:20px;margin:20px}</style><main><h1>A page with one defect of each kind</h1>
<p>Some text so the page is not taken for an empty shell.</p><button></button><button></button><div onclick="0" style="cursor:pointer">Open</div><button aria-label="Submit order">Buy now</button><button aria-label="Gifts. See all">Gifts<br>See all</button>
<iframe title="Cookies" srcdoc="<!doctype html><html lang=en><button style='padding:20px'></button>"></iframe></main>`;
const args = process.argv.slice(2);
const selfTest = args.includes('--self-test'), benchmark = args.includes('--benchmark');
// A long error page, and one that turns the browser away once before it lets it in, as a bot check does.
const errors = selfTest && createServer((req, res) => {
  const letIn = req.url === '/check' && req.headers.cookie;
  res.writeHead(letIn ? 200 : 403, { 'content-type': 'text/html', 'set-cookie': 'ok=1' });
  res.end(`<!doctype html><html lang=en><title>Shop</title><main><h1>Shop</h1><p>${'The request could not be satisfied. '.repeat(40)}</p></main>${req.url === '/check' && !letIn ? '<script>location.reload()</script>' : ''}`);
}).listen(0, '127.0.0.1');
if (errors) await new Promise((done) => { errors.on('listening', done); });
const local = errors && `http://127.0.0.1:${errors.address().port}`;
const urls = selfTest ? [`data:text/html,${encodeURIComponent(SELF_TEST)}`, `${local}/error`, `${local}/check`] : args.filter((arg) => !arg.startsWith('--'));
if (!urls.length) { console.error('usage: node audit.mjs <url> [more urls] [--benchmark] | --self-test'); process.exit(2); }
const viewport = process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const browser = await chromium.launch();
const results = [];
try {
  for (const url of urls) {
    const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true });
    await context.addInitScript(ACCESSIBILITY_HISTORY_INIT_SCRIPT);
    const page = await context.newPage();
    try {
      let status = 0; // of the last page load: a bot check may answer 403 first and then let the browser in
      page.on('response', (r) => { if (r.request().isNavigationRequest() && r.frame() === page.mainFrame()) status = r.status(); });
      await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      await page.waitForTimeout(2_000); // late scripts, banners, carousels
      // A bot check or an error page is not the site: say so rather than report it clean.
      const text = await page.evaluate(() => document.body?.innerText.trim() ?? '');
      const blocked = text.length < 1000 && /security check|just a moment|captcha|robot|access denied|can.t be reached|unusual traffic|verify you are/i.test(`${await page.title()} ${text}`);
      if (status >= 400 || text.length < 50 || blocked) throw new Error(`the page is a bot check, an error page or empty (HTTP ${status}, ${text.length} characters: ${JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 60))})`);
      const { findings, complete } = await auditPage(page);
      console.log(`\n== ${selfTest ? 'self-test' : url} (${await page.title()})\n${report(findings, complete)}`);
      results.push({ url, title: await page.title(), viewport, complete, findings });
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
  assert.equal(got, 'axe label-content-name-mismatch, both name, both name, both name in iframe, ours keyboard', results[0].error);
  assert.match(results[1].error ?? 'audited', /HTTP 403/, 'an error page is not audited');
  assert.equal(results[2].error, undefined, 'a page behind a passed bot check is audited');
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
  for (const r of results) r.findings = r.findings?.map(({ by, axeRule, ...finding }) => finding);
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ date: new Date().toISOString(), results }, null, 2) + '\n');
process.exitCode = results.some((r) => r.error || r.findings?.length) ? 1 : 0;
