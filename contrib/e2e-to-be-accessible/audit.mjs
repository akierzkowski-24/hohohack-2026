// Run the toBeAccessible() audit (24 WCAG 2.2 rules, zero AI) on any URL, with no e2e fork to build, next to axe-core.
// The rules are taken straight from the patch, so this runs exactly the code the PR ships.
//
//   node contrib/e2e-to-be-accessible/audit.mjs <url> [more urls]   (npm run audit -- <url>)
//   PHONE=1 for a 390x844 portrait viewport, JSON=out.json to save every finding.
// A bot check, an error page or an empty shell is reported as not audited rather than clean.
//
// shortcut: loads the patch's accessibility.ts against the installed @e2e-dev/web build (its reader is bundled there);
// once the matcher ships in e2e, call expect(context).toBeAccessible() instead.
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
const { chromium } = require('playwright-core');
const AXE = require.resolve('axe-core/axe.min.js', { paths: [fileURLToPath(new URL('app/', root))] });
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];

const urls = process.argv.slice(2);
if (!urls.length) { console.error('usage: node audit.mjs <url> [more urls]'); process.exit(2); }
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
      const axe = await page.evaluate(async (tags) => (await window.axe.run(document, { runOnly: tags })).violations
        .map((v) => ({ rule: v.id, impact: v.impact, nodes: v.nodes.length })), AXE_TAGS);
      const audit = await auditAccessibility(page, accessibilityRules('audit', undefined), { timeoutMs: 60_000, signal: new AbortController().signal });
      console.log(`\n== ${url} (${await page.title()})\n${describeAudit(audit)}\n  axe-core: ${axe.map((v) => `${v.rule} (${v.nodes})`).join(', ') || 'no violations'}`);
      results.push({ url, title: await page.title(), viewport, complete: audit.complete, findings: audit.findings, axe });
    } catch (err) {
      console.log(`\n== ${url}\nnot audited: ${err.message.split('\n')[0]}`);
      results.push({ url, viewport, error: err.message.split('\n')[0] });
    } finally { await context.close(); }
  }
} finally { await browser.close(); }

// Per site: how many elements each tool flags, and which of our rules found something axe-core has no rule for.
const AXE_COVERS = { contrast: 'color-contrast', name: /name|alt|label/, document: /lang|title|viewport/, 'target-size': 'target-size', 'link-purpose': 'link-name', landmarks: /landmark|region|heading/ };
const covered = (rule, axe) => axe.some((v) => (AXE_COVERS[rule] instanceof RegExp ? AXE_COVERS[rule].test(v.rule) : AXE_COVERS[rule] === v.rule));
console.log(`\n${'site'.padEnd(34)}${'ours'.padStart(6)}${'axe'.padStart(6)}  only ours`);
for (const r of results) {
  const site = r.url.replace(/^https?:\/\/(www\.)?/, '').slice(0, 33).padEnd(34);
  if (r.error) { console.log(`${site}  not audited: ${r.error}`); continue; }
  const rules = [...new Set(r.findings.map((f) => f.rule))].filter((rule) => !covered(rule, r.axe));
  console.log(`${site}${String(r.findings.length).padStart(6)}${String(r.axe.reduce((n, v) => n + v.nodes, 0)).padStart(6)}  ${rules.join(', ')}`);
}
if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({ date: new Date().toISOString(), results }, null, 2) + '\n');
process.exitCode = results.some((r) => r.error || r.findings?.length) ? 1 : 0;
