// One adapter per accessibility engine, and the worker that runs them. Used by run.mjs (our cases) and act.mjs (W3C cases).
//
// Every finding: { engine, rule, wcag: ['1.4.3'], xpath, text, detail, certainty: 'fail' | 'review' }
//   wcag []   the tool ties this rule to no WCAG criterion: "best practice", never counted as a false alarm.
//   Findings a tool ties only to AAA or to the removed 4.1.1 are dropped.
//
// Every engine gets the same browser (the repo's Chromium), viewport and settling time. QualWeb, ASLint, Editoria11y and
// Testaro's own rules run through Testaro's adapters; SureA11y and Pour are the bundles Testaro ships, called directly
// because its adapters keep only the first criterion of each rule.
import { execFileSync, fork, spawn } from 'node:child_process';
import { createRequire } from 'node:module';
import { existsSync, mkdirSync, openSync, readdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { extname } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const root = new URL('../../', import.meta.url);
const contrib = new URL('contrib/e2e-to-be-accessible/', root);
export const OUT = new URL('out/', import.meta.url);
mkdirSync(OUT, { recursive: true });
const req = createRequire(import.meta.url);
const repo = createRequire(new URL('package.json', root));
export const { chromium } = repo('playwright-core');
// The cases are opened under this name, because a tool may behave differently on a local address.
export const LIVE_HOST = 'cases.example';
export const VIEWPORT = { width: 1280, height: 800 };
const read = (name) => readFileSync(req.resolve(name), 'utf8');

export const RIVALS = { axe: 'axe-core', ibm: 'IBM Equal Access', alfa: 'Siteimprove Alfa', htmlcs: 'HTML_CodeSniffer', qualWeb: 'QualWeb',
  surea11y: 'SureA11y', pour: 'Pour', aslint: 'ASLint', ed11y: 'Editoria11y', testaro: "Testaro's own rules" };
export const AA = new Set(('1.1.1 1.2.1 1.2.2 1.2.3 1.2.4 1.2.5 1.3.1 1.3.2 1.3.3 1.3.4 1.3.5 1.4.1 1.4.2 1.4.3 1.4.4 1.4.5 1.4.10 1.4.11 1.4.12 1.4.13 '
  + '2.1.1 2.1.2 2.1.4 2.2.1 2.2.2 2.3.1 2.4.1 2.4.2 2.4.3 2.4.4 2.4.5 2.4.6 2.4.7 2.4.11 2.5.1 2.5.2 2.5.3 2.5.4 2.5.7 2.5.8 '
  + '3.1.1 3.1.2 3.2.1 3.2.2 3.2.3 3.2.4 3.2.6 3.3.1 3.3.2 3.3.3 3.3.4 3.3.7 3.3.8 4.1.2 4.1.3').split(' '));

// ASLint cites pages, not numbers: the last part of each cited W3C address, and the criteria W3C lists for it.
const ASLINT_CITES = {
  'non-text-content': '1.1.1', keyboard: '2.1.1', 'identify-input-purpose': '1.3.5', 'headings-and-labels': '2.4.6', 'link-purpose-in-context': '2.4.4',
  'link-purpose-link-only': '2.4.9', orientation: '1.3.4', reflow: '1.4.10', 'motion-actuation': '2.5.4', 'visual-audio-contrast-dis-audio': '1.4.2',
  'time-limits-pause': '2.2.2', 'visual-audio-contrast-scale': '1.4.4', 'navigation-mechanisms-headings': '2.4.10', 'navigation-mechanisms-refs': '2.4.4',
  'navigation-mechanisms-descriptive': '2.4.6', 'visual-audio-contrast-visual-presentation': '1.4.8', meaning: '3.1.3',
  ARIA1: '1.3.1 3.3.2', ARIA7: '2.4.4', ARIA11: '1.3.1 2.4.1', ARIA17: '1.3.1 3.3.2', F3: '1.1.1', F13: '1.1.1 1.4.1', F16: '2.2.2', F25: '2.4.2', F30: '1.1.1',
  F41: '2.2.1', F42: '1.3.1 2.1.1', F47: '2.2.2', F55: '2.1.1 2.4.7 3.2.1', F65: '1.1.1', F73: '1.4.1', F77: '4.1.1', G14: '1.4.1', G17: '1.4.6', G18: '1.4.3',
  G19: '2.3.1', G53: '2.4.4', G57: '1.3.2', G91: '2.4.4', G130: '2.4.6', G141: '1.3.1', G142: '1.4.4', G144: '1.1.1', G158: '1.2.1', G201: '3.2.5', G213: '2.5.4',
  H2: '1.1.1 2.4.4', H4: '2.4.3', H24: '1.1.1 2.4.4', H28: '3.1.4', H30: '1.1.1 2.4.4', H32: '3.2.2', H35: '1.1.1', H36: '1.1.1', H37: '1.1.1', H39: '1.3.1',
  H42: '1.3.1', H44: '1.1.1 1.3.1 3.3.2 4.1.2', H51: '1.3.1', H56: '1.3.2', H57: '3.1.1', H64: '2.4.1 4.1.2', H67: '1.1.1', H71: '1.3.1 3.3.2', H73: '1.3.1',
  H91: '2.1.1 4.1.2', H93: '4.1.1', H95: '1.2.2', H96: '1.2.5', SCR35: '2.1.1',
};
const cited = (resource) => (ASLINT_CITES[String(resource.url ?? resource).split(/[/#]/).filter(Boolean).pop().replace('.html', '')] ?? '').split(' ').filter(Boolean);

const once = (make) => { let value; return () => (value ??= make()); };
const bundle = Object.fromEntries(Object.entries({
  axe: () => readFileSync(createRequire(new URL('app/package.json', root)).resolve('axe-core/axe.min.js'), 'utf8'),
  ibm: () => `${read('accessibility-checker-engine/ace.js')};window.ace=window.ace||ace;`,
  htmlcs: () => `${read('html_codesniffer/build/HTMLCS.js')};window.HTMLCS=window.HTMLCS||HTMLCS;`,
  surea11y: () => `${read('testaro/surea11y/surea11y.browser.js')};void 0;`,
  pour: () => `${read('testaro/pour/pour.min.js')};void 0;`,
}).map(([name, make]) => [name, once(make)]));
const alfa = once(async () => ({ ...await import('@siteimprove/alfa-playwright'), ...await import('@siteimprove/alfa-act'), Node: (await import('@siteimprove/alfa-dom')).Node, rules: (await import('@siteimprove/alfa-rules')).default }));

// Runs one of Testaro's adapters on our page and returns its report.
async function testaro(which, page, url) {
  const act = { type: 'test', which, launch: {}, ...(which === 'testaro' && { withItems: true, stopOnFail: false, rulesForcedOn: ['motion'] }) };
  const report = { id: which, what: which, browserID: 'chromium', standard: 'also', strict: false, stealth: false, sources: {}, creationTimeStamp: '261223T1200', executionTimeStamp: '261223T1200', target: { what: which, url }, acts: [act], catalog: {},
    device: { id: 'default', windowOptions: { reducedMotion: 'no-preference', viewport: VIEWPORT } }, navigation: { waitUntil: 'load', timeout: 20_000, rotateBrowsers: false }, jobData: { isolation: 'browser', preventions: {} } };
  const { data, result } = await req('testaro/tests/registry').toolLoaders[which]().reporter(page, report, 0, 65);
  if (data.prevented) throw new Error(data.error);
  const lost = Object.entries(data.rulePreventions ?? {}).map(([rule, why]) => `${rule}: ${why}`).join('; ');
  return { native: result.nativeResult, standard: result.standardResult, catalog: report.catalog, lost };
}
const verdict = (failed) => (failed ? 'fail' : 'review');

const ADAPTERS = {
  async alfa(page) {
    const { Playwright, Audit, Outcome, Node, rules } = await alfa();
    const doc = await Playwright.toPage(await page.evaluateHandle(() => window.document));
    return [...await Audit.of(doc, rules).evaluate()].filter((o) => Outcome.isFailed(o) || Outcome.isCantTell(o)).map((o) => {
      const node = typeof o.target?.path === 'function' ? o.target : [...o.target][0]; // some rules judge a group of elements
      const why = Outcome.isFailed(o) ? [...o.expectations].map(([, e]) => { try { return e.getErrUnsafe().message; } catch { return ''; } }).filter(Boolean).join(' ') : '';
      return { rule: o.rule.uri.split('/').pop(), wcag: [...o.rule.requirements].map((r) => r.toJSON()).filter((r) => r.type === 'criterion').map((r) => r.chapter),
        xpath: node.path(Node.Traversal.of('composed', 'nested')), detail: why, certainty: verdict(Outcome.isFailed(o)) };
    });
  },
  async axe(page) {
    for (const frame of page.frames()) await frame.evaluate(bundle.axe()).catch(() => {}); // a frame may be gone or blocked
    return page.evaluate(async (tags) => {
      const result = await window.axe.run(document, { runOnly: tags, resultTypes: ['violations', 'incomplete'] });
      const list = (rules, certainty) => rules.flatMap((v) => v.nodes.map((n) => ({ rule: v.id, wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')),
        chain: n.target.map((step) => [step].flat()), detail: `${v.help}: ${[...n.any, ...n.all, ...n.none][0]?.message ?? ''}`, certainty })));
      return [...list(result.violations, 'fail'), ...list(result.incomplete, 'review')];
    }, ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']);
  },
  async ibm(page) {
    await page.evaluate(bundle.ibm());
    return page.evaluate(async () => {
      const checker = new window.ace.Checker();
      const { results } = await checker.check(document, ['WCAG_2_2']);
      const criteria = {};
      for (const point of (checker.rulesets ?? checker.getGuidelines()).find((set) => set.id === 'WCAG_2_2').checkpoints) for (const rule of point.rules ?? []) (criteria[rule.id] ??= []).push(point.num);
      return results.filter(({ value: [kind, outcome] }) => kind === 'VIOLATION' && outcome !== 'PASS')
        .map((r) => ({ rule: r.ruleId, wcag: criteria[r.ruleId] ?? [], xpath: r.path.dom, detail: r.message, certainty: r.value[1] === 'FAIL' ? 'fail' : 'review' }));
    });
  },
  async htmlcs(page) {
    await page.evaluate(bundle.htmlcs());
    return page.evaluate(() => new Promise((done, fail) => {
      window.HTMLCS.process('WCAG2AA', document, () => done(window.HTMLCS.getMessages().filter((m) => m.type !== window.HTMLCS.NOTICE).map((m) => ({
        rule: m.code.replace('WCAG2AA.', ''), wcag: [m.code.match(/\.(\d_\d+_\d+)\./)?.[1].replaceAll('_', '.')].filter(Boolean),
        xpath: m.element.nodeType === 1 ? window.getXPath(m.element) : '/html', detail: m.msg, certainty: m.type === window.HTMLCS.ERROR ? 'fail' : 'review' }))), fail);
    }));
  },
  async surea11y(page) {
    await page.evaluate(bundle.surea11y());
    return page.evaluate(async () => (await window.a11ycore.runa11yCoreInPage(location.href, null, {}, null)).checksResults
      .filter((c) => c.type !== 'manual' && ['fail', 'cantTell'].includes(c.outcome))
      .flatMap((c) => (c.occurrences ?? []).filter((o) => o.occurrenceOutcome !== 'pass').map((o) => ({ rule: c.ruleId, chain: [[o.selector || 'html']], detail: o.summary || c.title,
        wcag: (c.meta?.normativeMappings ?? []).map((m) => String(m.requirement ?? '').replace(/^SC\s*/i, '')).filter((n) => /^\d\.\d+\.\d+$/.test(n)),
        certainty: (o.occurrenceOutcome ?? c.outcome) === 'fail' ? 'fail' : 'review' }))));
  },
  async pour(page) {
    await page.evaluate(bundle.pour());
    return page.evaluate(async () => {
      const result = await window.pourEngine.run(document, {});
      const list = (rules, certainty) => (rules ?? []).flatMap((r) => (r.nodes ?? []).map((n) => ({ rule: r.id, detail: r.help, chain: [[[n.target].flat()[0] ?? 'html']], certainty,
        wcag: (r.tags ?? []).filter((t) => /^wcag\d{3,4}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')) })));
      return [...list(result.violations, 'fail'), ...list(result.incomplete, 'review')];
    });
  },
  async ed11y(page, url) {
    const { native } = await testaro('ed11y', page, url);
    return native.results.map((r) => ({ rule: r.test, wcag: [], xpath: r.xPath, detail: r.content.replace(/<[^>]+>/g, ''), certainty: verdict(!r.dismissalKey) }));
  },
  async qualWeb(page, url) {
    const { native, lost } = await testaro('qualWeb', page, url);
    const findings = Object.values(native.modules).flatMap((m) => Object.entries(m.assertions)).flatMap(([rule, a]) => a.results.filter((r) => ['failed', 'warning'].includes(r.verdict)).flatMap((r) => (r.elements ?? []).map((e) => ({
      rule, wcag: (a.metadata['success-criteria'] ?? []).map((c) => c.name), xpath: e.htmlCode?.match(/ data-xpath="([^"]+)"/)?.[1] ?? '/html', detail: r.description, certainty: verdict(r.verdict === 'failed') }))));
    return Object.assign(findings, { lost });
  },
  async aslint(page, url) {
    const { native } = await testaro('aslint', page, url);
    return Object.entries(native.rules).flatMap(([rule, r]) => (r.results ?? []).filter((x) => !/^Element was excluded from scanning/.test(x.message?.actual?.description)) // skipped, not failed: Testaro drops ASLint's skip reason
      .map((x) => ({ rule, wcag: [...new Set((r.resources ?? []).flatMap(cited))], xpath: x.element.xpath,
      detail: (x.message?.actual?.description ?? '').replace(/<[^>]+>/g, ''), certainty: verdict(r.issueType === 'error') })));
  },
  async testaro(page, url) {
    const { standard, catalog, lost } = await testaro('testaro', null, url); // opens its own pages, in our browser
    return Object.assign(standard.instances.map((i) => ({ rule: i.ruleID, wcag: [], xpath: catalog[i.catalogIndex]?.pathID ?? '/html', detail: i.what, certainty: verdict(i.outcome !== 'cantTell') })), { lost });
  },
};
// Engines that only read the page share one; those that write to it (attributes, results, viewport) share another.
const READERS = ['alfa', 'axe', 'ibm', 'htmlcs', 'surea11y', 'pour'], WRITERS = ['ed11y', 'qualWeb', 'aslint'];

// contrib/e2e-to-be-accessible/rules/*.mjs, each written by someone else and maybe not there yet, or broken right now. strict.mjs is advice beyond level AA.
export const newRules = once(async () => {
  const dir = new URL('rules/', contrib), rules = [], broken = [];
  for (const file of existsSync(dir) ? readdirSync(dir).filter((f) => f.endsWith('.mjs') && !f.endsWith('.test.mjs') && f !== 'strict.mjs').sort() : []) {
    try { rules.push(...(await import(new URL(file, dir))).rules ?? []); } catch (err) { broken.push(`${file}: ${err.message.split('\n')[0]}`); }
  }
  return { rules, broken };
});

// The 24 rules straight from the patch, loaded as audit.mjs loads them. Only for act.mjs: audit.mjs itself refuses the nearly empty W3C pages.
const patchRules = once(async () => {
  const patch = readFileSync(new URL('0001-feat-web-add-expect-context-.toBeAccessible.patch', contrib), 'utf8');
  const file = patch.split(/^diff --git /m).find((part) => part.includes('+++ b/packages/web/src/accessibility.ts'));
  const web = pathToFileURL(repo.resolve('@e2e-dev/web/engine'));
  const source = file.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1)).join('\n')
    .replace("import { readSemanticsFunction, SECURE_FIELD_SELECTOR } from '@e2e-dev/dom';",
      `import { readSemanticsFunction } from '${new URL('in-page/read-semantics.js', web)}';\nimport { SECURE_FIELD_SELECTOR } from '${new URL('read-node.js', web)}';`)
    .replace("from '@e2e-dev/core/engine'", `from '${pathToFileURL(repo.resolve('@e2e-dev/core/engine'))}'`);
  const copy = new URL(`accessibility-${process.pid}.ts`, OUT);
  writeFileSync(copy, source);
  try { return await import(copy); } finally { rmSync(copy); }
});

async function within(ms, promise) {
  let timer;
  try { return await Promise.race([promise, new Promise((_, no) => { timer = setTimeout(() => no(new Error(`timeout ${ms / 1000}s`)), ms); })]); } finally { clearTimeout(timer); }
}
async function pool(size, list, fn) {
  const queue = [...list.entries()];
  await Promise.all(Array.from({ length: size }, async () => { for (let next; (next = queue.shift());) await fn(next[1], next[0]); }));
}

// In the page: turns every finding into one form of XPath and a short text of its element, and says where the target is.
function locateAll({ findings, target }) {
  const normal = (path) => (!path || path === '/' ? '/html' : path).replace(/^\.\/\//, '/').replaceAll('/document-node()', '').replace(/\/#document-fragment(\[\d+\])?|\/shadow-root\(\)/g, '/#shadow-root').replace(/\*\[name\(\)='([^']+)'\]/g, '$1')
    .replace(/(\/[\w:-]+)(?=\/|$)/g, '$1[1]').replace(/(\/iframe\[\d+\])\/(?=html)/gi, '$1/#document/')
    .replace(/(\/@[\w:-]+(\[\d+\])?|\/(text|comment|node)\(\)(\[\d+\])?|\/#shadow-root)+$/, '').replace(/\/(html|body|head)\[1\]/gi, '/$1').toLowerCase() || '/html';
  const pathOf = (element) => {
    let path = normal(window.getXPath(element));
    for (let frame = element.ownerDocument.defaultView?.frameElement; frame; frame = frame.ownerDocument.defaultView.frameElement) path = `${normal(window.getXPath(frame))}/#document${path}`;
    return path;
  };
  const elementAt = (path) => {
    let at = document;
    for (const step of path.split('/').slice(1)) {
      if (step === '#shadow-root') at = at?.shadowRoot;
      else if (step === '#document') at = at?.contentDocument;
      else { const [, name, index = 1] = step.match(/^(.+?)(?:\[(\d+)\])?$/); at = [...at?.children ?? []].filter((e) => e.localName.toLowerCase() === name)[index - 1]; }
    }
    return at?.nodeType === 1 ? at : null;
  };
  const bySelector = (chain) => { // frames, each a list of shadow hops
    let scope = document, element = null;
    for (const [i, hops] of chain.entries()) {
      if (i) scope = element?.contentDocument;
      for (const [j, hop] of hops.flatMap((h) => h.split(/\s*>>>?\s*/)).entries()) { if (j) scope = element?.shadowRoot; element = scope?.querySelector(hop) ?? null; }
    }
    // SureA11y gives a selector that only holds inside the shadow root, without saying which.
    return element ?? (chain.length === 1 && chain[0].length === 1 ? window.getComposedElements().map((e) => e.shadowRoot?.querySelector(chain[0][0])).find(Boolean) : null) ?? null;
  };
  const out = findings.map(({ chain, xpath, ...f }) => {
    let element = null, path = null;
    try { if (chain) { element = bySelector(chain); path = element && pathOf(element); } else { path = normal(xpath); element = elementAt(path); } } catch { /* not a valid selector or path: stays unplaced */ }
    const text = element && `${element.cloneNode(false).outerHTML.replace(/<\/[^<]*$/, '')}${(element.textContent ?? '').replace(/\s+/g, ' ').trim()}`.slice(0, 160);
    return { ...f, detail: String(f.detail ?? '').replace(/\s+/g, ' ').slice(0, 240), xpath: path ?? `unplaced ${JSON.stringify(chain ?? xpath)}`, text };
  });
  const element = target && document.querySelector(target);
  if (!element) return { findings: out, target: null };
  const near = new Set();
  for (let up = element.parentElement, i = 0; i < 2 && up && !/^(html|body|head)$/.test(up.localName); up = up.parentElement, i++) near.add(up);
  const named = (e) => ['aria-labelledby', 'aria-describedby'].flatMap((a) => (e.getAttribute(a) ?? '').split(/\s+/).filter(Boolean));
  for (const id of named(element)) near.add(document.getElementById(id));
  for (const label of element.labels ?? []) near.add(label);
  if (element.control) near.add(element.control);
  if (element.id) for (const user of document.querySelectorAll('[aria-labelledby],[aria-describedby]')) if (named(user).includes(element.id)) near.add(user);
  near.delete(null);
  return { findings: out, target: { xpath: pathOf(element), near: [...near].map(pathOf) } };
}

const TYPES = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.mjs': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.gif': 'image/gif', '.mp4': 'video/mp4', '.mp3': 'audio/mpeg', '.webm': 'video/webm', '.vtt': 'text/vtt', '.xml': 'application/xml', '.xhtml': 'application/xhtml+xml' };
// The file of act.mjs's clone that w3.org serves at this address; null for any other address.
export const fromSuite = (url) => { const path = new URL(url).pathname; return url.startsWith('https://www.w3.org/WAI/content-assets/wcag-act-rules/') && !path.includes('..') ? new URL(`act-suite${path.replace('/WAI', '')}`, OUT) : null; };

async function openBrowser(fromClone) {
  const browser = await chromium.launch({ args: [`--host-resolver-rules=MAP ${LIVE_HOST} 127.0.0.1`] });
  const newContext = browser.newContext.bind(browser);
  if (fromClone) browser.newContext = async (options) => { // every page of every engine; the original addresses, so relative links and iframes work, and nothing reaches the network
    const context = await newContext(options);
    await context.route(/^https?:/, (route) => {
      const file = fromSuite(route.request().url());
      return file && existsSync(file) && extname(file.pathname) ? route.fulfill({ path: fileURLToPath(file), contentType: TYPES[extname(file.pathname)] ?? 'application/octet-stream' }) : route.abort();
    });
    return context;
  };
  return browser;
}

async function openPage(browser, url, settle, initScript) {
  const context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-GB', bypassCSP: true });
  try {
    if (initScript) await context.addInitScript(initScript);
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 30_000 });
    await page.waitForTimeout(settle);
    return page;
  } catch (err) { await context.close(); throw err; }
}

const testaroLaunch = once(() => req('testaro/procs/launch'));

async function place(browser, { url, target }, settle, findings) {
  const page = await openPage(browser, url, settle);
  try {
    await testaroLaunch().preparePage(page, { xPathNeed: 'script' });
    return await page.evaluate(locateAll, { target, findings: findings.flatMap((f) => { // AAA only: dropped
      const wcag = [...new Set(f.wcag.filter((c) => AA.has(c)))];
      return f.wcag.length && !wcag.length ? [] : [{ ...f, wcag }];
    }) });
  } finally { await page.context().close(); }
}

// Runs the given engines on one page. An engine that throws or hangs is an error for that page, not a clean result.
async function auditPage(browser, job, engines, settle) {
  const raw = [], time = {}, errors = {};
  const { url } = job;
  const run = async (engine, fn, ms = 60_000) => {
    const start = Date.now();
    try {
      const found = await within(ms, fn());
      if (found.lost) errors[engine] = found.lost;
      raw.push(...found.map((f) => ({ ...f, engine })));
    } catch (err) { errors[engine] = String(err.message ?? err).split('\n')[0].slice(0, 200); }
    time[engine] = (Date.now() - start) / 1000;
  };
  const shared = async (names, xPathNeed) => {
    if (!(names = names.filter((name) => engines.includes(name))).length) return;
    let page;
    try { page = await openPage(browser, url, settle); await testaroLaunch().preparePage(page, { xPathNeed }); } catch (err) { for (const name of names) errors[name] = err.message.split('\n')[0]; await page?.context().close(); return; }
    // Testaro marks the elements of the page itself only; QualWeb looks inside iframes too, so mark those as well.
    if (xPathNeed === 'attribute') await page.evaluate(() => { for (const frame of document.querySelectorAll('iframe')) for (const e of frame.contentDocument?.querySelectorAll('*') ?? []) e.setAttribute('data-xpath', `${frame.dataset.xpath}/#document${window.getXPath(e)}`); }).catch(() => {});
    for (const name of names) await run(name, () => ADAPTERS[name](page, url));
    await page.context().close();
  };
  const patch = async () => {
    const { auditAccessibility, accessibilityRules, ACCESSIBILITY_HISTORY_INIT_SCRIPT } = await patchRules();
    const page = await openPage(browser, url, settle, ACCESSIBILITY_HISTORY_INIT_SCRIPT);
    try {
      const { findings, complete } = await auditAccessibility(page, accessibilityRules('audit', undefined), { timeoutMs: 40_000, signal: new AbortController().signal });
      return Object.assign(findings.map((f) => ({ rule: f.rule, wcag: f.wcag.split(', '), chain: [[f.selector]], detail: f.detail, certainty: f.certainty ?? 'fail' })), complete ? {} : { lost: 'ran out of time' });
    } finally { await page.context().close(); }
  };
  const modules = async (address) => {
    const { rules, broken } = await newRules();
    const found = [], lost = [...broken];
    const runRule = async (rule, page) => {
      const stop = new AbortController();
      try {
        const list = await within(30_000, rule.run(page, { signal: stop.signal }));
        found.push(...list.map((f) => ({ rule: f.rule ?? rule.id, wcag: String(f.wcag ?? rule.wcag).split(/,\s*/), chain: [[f.selector]], detail: f.detail, certainty: f.certainty })));
      } catch (err) { lost.push(`${rule.id}: ${err.message.split('\n')[0]}`); } finally { stop.abort(); }
    };
    // Fresh page for each rule that changes it; these wait less for late content, which can only cost us findings.
    const groups = [rules.filter((r) => !r.mutates), ...rules.filter((r) => r.mutates).map((r) => [r])].filter((g) => g.length);
    await pool(2, groups, async (group) => {
      let page;
      try { page = await openPage(browser, address, group[0].mutates ? Math.min(settle, 500) : settle); for (const rule of group) await runRule(rule, page); } catch (err) { lost.push(err.message.split('\n')[0]); } finally { await page?.context().close(); }
    });
    return Object.assign(found, lost.length ? { lost: lost.join('; ').slice(0, 600) } : {});
  };
  // One group after another, so that at most two pages of this lane are open at a time.
  await shared(READERS, 'script');
  await shared(WRITERS, 'attribute');
  if (engines.includes('testaro')) await run('testaro', () => ADAPTERS.testaro(null, url), 180_000);
  if (engines.includes('patch')) await run('patch', patch);
  if (engines.includes('modules')) await run('modules', () => modules(url), 300_000);
  if (engines.includes('modulesOwnSite')) await run('modulesOwnSite', () => modules(job.local), 300_000);
  return { ...await place(browser, job, settle, raw), time, errors };
}

// contrib/e2e-to-be-accessible/audit.mjs as it is in the repo, as its own process on all of a worker's pages.
function runAudit(jobs) {
  const file = fileURLToPath(new URL(`audit-${process.pid}.json`, OUT));
  return new Promise((done) => {
    const child = spawn(process.execPath, [fileURLToPath(new URL('audit.mjs', contrib)), ...jobs.map((job) => job.local)], { env: { ...process.env, JSON: file, PHONE: '' }, stdio: ['ignore', 'pipe', 'pipe'] });
    const seconds = [];
    let last = Date.now(), log = '';
    child.stderr.on('data', (data) => { log += data; });
    child.stdout.on('data', (data) => { for (const _ of String(data).matchAll(/^== http/gm)) { seconds.push((Date.now() - last) / 1000); last = Date.now(); } });
    child.on('close', () => {
      let results = [];
      try { results = JSON.parse(readFileSync(file, 'utf8')).results; rmSync(file); } catch { /* it crashed: every page is an error below */ }
      done(jobs.map((job, i) => {
        const r = results.find((x) => x.url === job.local);
        const error = !r ? `audit.mjs crashed: ${log.trim().split('\n').find((line) => /Error/.test(line)) ?? log.slice(0, 200)}` : r.error ?? (r.complete ? null : 'ran out of time');
        return { job, seconds: seconds[i], error, findings: (r?.findings ?? []).map((f) => ({ engine: 'ours', rule: f.rule, wcag: f.wcag.split(', '), detail: f.detail, chain: f.frame ? [[f.frame], [f.selector]] : [[f.selector]], certainty: f.certainty ?? 'fail' })) };
      }));
    });
  });
}

async function work({ jobs, engines, settle, fromClone, delay }) {
  const browser = await openBrowser(fromClone);
  // Testaro launches a browser for itself: give it ours, so that it needs no download and tests in the same version.
  if (engines.includes('testaro')) { testaroLaunch().setSharedBrowser(browser, 'chromium'); req('playwright').chromium.launch = async () => browser; }
  const send = (id, result) => new Promise((sent) => process.send({ id, ...result }, sent));
  // Testaro's own rules mostly wait (14 s a page), so they get a lane of their own, three pages wide.
  const lane = (size, names) => names.length && pool(size, jobs, async (job) => {
    try { await send(job.id, await auditPage(browser, job, names, settle)); } catch (err) { await send(job.id, { findings: [], time: {}, errors: Object.fromEntries(names.map((e) => [e, `page: ${err.message.split('\n')[0]}`])) }); }
  });
  await Promise.all([
    lane(1, engines.filter((e) => e !== 'ours' && e !== 'testaro')), lane(3, engines.filter((e) => e === 'testaro')),
    engines.includes('ours') && (async () => {
      await new Promise((go) => setTimeout(go, delay)); // each audit.mjs rewrites the same .contrib-demo file as it starts
      await pool(1, await runAudit(jobs), async ({ job, seconds, error, findings }) => {
        const errors = error ? { ours: error } : {};
        try { await send(job.id, { ...await place(browser, job, settle, findings), time: { ours: seconds }, errors }); } catch (err) { await send(job.id, { findings: [], time: {}, errors: { ours: err.message.split('\n')[0] } }); }
      });
    })(),
  ]);
  await browser.close();
  process.exit(0);
}

// Splits the pages over two worker processes, each with one browser. Resolves to a Map of page id -> { findings, target, time, errors }.
export async function runAll(jobs, { engines, settle = 2_000, fromClone = false }) {
  const results = new Map(jobs.map((job) => [job.id, { findings: [], target: null, time: {}, errors: {} }]));
  const lanes = new Set(engines.map((e) => (e === 'ours' || e === 'testaro' ? e : 'rest')));
  const steps = jobs.length * lanes.size;
  let count = 0;
  const start = Date.now();
  await Promise.all([0, 1].map((w) => {
    const mine = jobs.filter((_, i) => i % 2 === w);
    if (!mine.length) return null;
    const log = openSync(new URL(`worker-${w}.log`, OUT), 'w'); // the engines are chatty
    const child = fork(fileURLToPath(import.meta.url), ['--worker'], { stdio: ['ignore', log, log, 'ipc'] });
    child.send({ jobs: mine, engines, settle, fromClone, delay: w * 1_500 });
    child.on('message', ({ id, findings, target, time, errors }) => {
      const result = results.get(id);
      result.findings.push(...findings);
      result.target ??= target ?? null;
      Object.assign(result.time, time);
      Object.assign(result.errors, errors);
      if (++count % 25 === 0 || count === steps) console.log(`${count}/${steps} page runs, ${Math.round((Date.now() - start) / 1000)}s`);
    });
    return new Promise((done, fail) => child.on('exit', (code) => (code ? fail(new Error(`worker ${w} exited with ${code}, see out/worker-${w}.log`)) : done())));
  }));
  return results;
}

// Which version of our code a score belongs to: the commit, and what was changed on top of it.
export function version() {
  const git = (...args) => execFileSync('git', ['-C', fileURLToPath(root), ...args], { encoding: 'utf8' });
  return { commit: git('rev-parse', 'HEAD').trim(), uncommitted: git('status', '--porcelain', '--untracked-files=all', '--', ...['audit.mjs', '*.patch', 'rules'].map((path) => `contrib/e2e-to-be-accessible/${path}`)).split('\n').filter(Boolean) };
}

export const median = (list) => { const s = list.filter(Number.isFinite).sort((a, b) => a - b); return s.length ? s[Math.floor(s.length / 2)] : NaN; };
export function table(head, rows) {
  const width = head.map((h, i) => Math.max(...[h, ...rows.map((r) => r[i])].map((cell) => String(cell).length)));
  for (const row of [head, ...rows]) console.log(row.map((cell, i) => (i ? String(cell).padStart(width[i]) : String(cell).padEnd(width[i]))).join('  '));
}

if (process.argv[2] === '--worker') process.once('message', work);
