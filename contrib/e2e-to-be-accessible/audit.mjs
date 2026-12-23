// Accessibility audit of any URL, zero AI: axe-core as the base, and the 24 toBeAccessible() rules on top (keyboard, focus,
// layout), merged into one list. An element both tools flag for the same WCAG criterion is reported once.
// Our rules are taken straight from the patch, so this runs exactly the code the PR ships, with no e2e fork to build.
//
//   node contrib/e2e-to-be-accessible/audit.mjs <url> [more urls]   (npm run audit -- <url>)
//   node contrib/e2e-to-be-accessible/audit.mjs --self-test         check the merge on a small page with known defects
//   PHONE=1 for a 390x844 portrait viewport, JSON=out.json to save every finding.
// A bot check, an error page or an empty shell is reported as not audited rather than clean.
//
// shortcut: loads the patch's accessibility.ts against the installed @e2e-dev/web build (its reader is bundled there);
// once the matcher ships in e2e, call expect(context).toBeAccessible() instead.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync, mkdirSync } from 'node:fs';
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
writeFileSync(new URL('accessibility.ts', out), source);
const { auditAccessibility, accessibilityRules, describeAudit, ACCESSIBILITY_HISTORY_INIT_SCRIPT } = await import(new URL('accessibility.ts', out));
const { readSemanticsFunction } = await import(new URL('in-page/read-semantics.js', web));
const { SECURE_FIELD_SELECTOR } = await import(new URL('read-node.js', web));
const { chromium } = require('playwright-core');
const AXE = require.resolve('axe-core/axe.min.js', { paths: [fileURLToPath(new URL('app/', root))] });
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

// Runs in the page: axe's violations, one per element, with the element named as our rules name it so the two lists can be matched.
async function readAxe(read, { tags, secureFieldSelector }) {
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
  const { violations } = await window.axe.run(document, { runOnly: tags, resultTypes: ['violations'], elementRef: true });
  return violations.flatMap((v) => v.nodes.filter((n) => v.id !== 'label-content-name-mismatch' || !saysItsLabel(n)).map((n) => ({
    rule: v.id,
    wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)).map((t) => t.replace(/^wcag(\d)(\d)(\d+)$/, '$1.$2.$3')).join(', '),
    element: describe(n.element),
    detail: [...n.any, ...n.all, ...n.none].map((c) => c.message).join('; ').replace(/\s+/g, ' '),
    target: n.target.flat().join(' '),
  })));
}

// One list from both tools. Each axe finding pairs with at most one of ours: same WCAG criterion, same element
// (or both about the page itself: <html>, <title>, <meta>).
const PAGE = /^<(html|body|title|meta)\b/;
function merge(ours, axe) {
  const left = [...axe];
  const merged = ours.map((f) => {
    const criteria = f.wcag.split(', ');
    const i = left.findIndex((a) => a.wcag.split(', ').some((c) => criteria.includes(c)) && (a.element === f.element || (PAGE.test(a.element) && PAGE.test(f.element))));
    return i < 0 ? { ...f, by: 'ours' } : { ...f, by: 'both', axeRule: left.splice(i, 1)[0].rule };
  });
  return [...merged, ...left.map((a) => ({ ...a, by: 'axe' }))];
}

function describeAxeOnly(findings) {
  const lines = [];
  for (const [rule, list] of Object.entries(Object.groupBy(findings, (f) => f.rule))) {
    for (const f of list.slice(0, 5)) lines.push(`  ${f.wcag} ${rule}: ${f.element} ${f.detail}`);
    if (list.length > 5) lines.push(`  ... ${list.length - 5} more ${rule}`);
  }
  return `${findings.length} more from axe-core${lines.length ? `\n${lines.join('\n')}` : ''}`;
}

const SELF_TEST = `<!doctype html><html lang=en><title>Self-test</title><style>button{padding:20px;margin:20px}</style><main><h1>A page with one defect of each kind</h1>
<p>Some text so the page is not taken for an empty shell.</p><button></button><button></button><div onclick="0" style="cursor:pointer">Open</div><button aria-label="Submit order">Buy now</button><button aria-label="Gifts. See all">Gifts<br>See all</button></main>`;
const selfTest = process.argv[2] === '--self-test';
const urls = selfTest ? [`data:text/html,${encodeURIComponent(SELF_TEST)}`] : process.argv.slice(2);
if (!urls.length) { console.error('usage: node audit.mjs <url> [more urls] | --self-test'); process.exit(2); }
const viewport = process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 };
const browser = await chromium.launch();
const results = [];
try {
  for (const url of urls) {
    const context = await browser.newContext({ viewport, locale: 'en-GB', bypassCSP: true }); // bypassCSP: axe is injected
    await context.addInitScript(ACCESSIBILITY_HISTORY_INIT_SCRIPT);
    const page = await context.newPage();
    try {
      await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
      await page.waitForTimeout(2_000); // late scripts, banners, carousels
      // A bot check or an error page is not the site: say so rather than report it clean.
      const text = await page.evaluate(() => document.body?.innerText.trim() ?? '');
      const blocked = text.length < 1000 && /security check|just a moment|captcha|robot|access denied|can.t be reached|unusual traffic|verify you are/i.test(`${await page.title()} ${text}`);
      if (text.length < 50 || blocked) throw new Error(`the page is a bot check, an error page or empty (${text.length} characters: ${JSON.stringify(text.replace(/\s+/g, ' ').slice(0, 60))})`);
      // axe first: the audit's probes may leave a dialog open
      await page.addScriptTag({ path: AXE });
      const axe = await page.evaluate(`(${readAxe})(${readSemanticsFunction}, ${JSON.stringify({ tags: AXE_TAGS, secureFieldSelector: SECURE_FIELD_SELECTOR })})`);
      const audit = await auditAccessibility(page, accessibilityRules('audit', undefined), { timeoutMs: 60_000, signal: new AbortController().signal });
      const findings = merge(audit.findings, axe);
      console.log(`\n== ${url.slice(0, 200)} (${await page.title()})\n${describeAudit(audit)}\n${describeAxeOnly(findings.filter((f) => f.by === 'axe'))}`);
      results.push({ url, title: await page.title(), viewport, complete: audit.complete, findings });
    } catch (err) {
      console.log(`\n== ${url}\nnot audited: ${err.message.split('\n')[0]}`);
      results.push({ url, viewport, error: err.message.split('\n')[0] });
    } finally { await context.close(); }
  }
} finally { await browser.close(); }

// Per site: how many findings only we have, both tools have, and only axe-core has.
const count = (r, by) => r.findings.filter((f) => f.by === by).length;
const rules = (r, by) => [...new Set(r.findings.filter((f) => f.by === by).map((f) => f.rule))].join(', ') || '-';
console.log(`\n${'site'.padEnd(34)}${'total'.padStart(6)}${'ours'.padStart(6)}${'both'.padStart(6)}${'axe'.padStart(6)}  only ours | only axe`);
for (const r of results) {
  const site = r.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 33).padEnd(34);
  if (r.error) { console.log(`${site}  not audited: ${r.error}`); continue; }
  console.log(`${site}${String(r.findings.length).padStart(6)}${['ours', 'both', 'axe'].map((by) => String(count(r, by)).padStart(6)).join('')}  ${rules(r, 'ours')} | ${rules(r, 'axe')}`);
}
if (selfTest) {
  const got = (results[0].findings ?? []).map((f) => `${f.by} ${f.rule}`).sort().join(', ');
  assert.equal(got, 'axe label-content-name-mismatch, both name, both name, ours keyboard', results[0].error);
  console.log('\nself-test OK');
  process.exit(0);
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ date: new Date().toISOString(), results }, null, 2) + '\n');
process.exitCode = results.some((r) => r.error || r.findings?.length) ? 1 : 0;
