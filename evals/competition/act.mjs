// The same engines on a test nobody here wrote: the W3C ACT Rules test cases, zero AI.
//
//   node act.mjs                 clone the cases once (into out/, gitignored: not ours to redistribute), run, table and out/act.json
//   --engine axe,patch           only these engines
//   --per-rule 0                 every example; by default a fixed sample, two failed and two passed per rule
//
// Only rules that decide conformance with a WCAG 2.2 A/AA criterion, and only their passed and failed examples.
// Caught: any `fail` finding of a criterion of the rule on a failed example. Wrongly failed: the same on a passed example.
// `patch` is our 24 rules straight from the patch: audit.mjs refuses pages with almost no text, which most of these are. "ours"
// is patch + axe-core, as in audit.mjs, but without its look inside iframes and its filter for punctuation in names.
// Testaro's own rules and Editoria11y tie nothing to a WCAG criterion, so they cannot be scored here.
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { AA, fromSuite, median, newRules, OUT, RIVALS, runAll, table, version } from './engines.mjs';

const REPO = new URL('act-suite/', OUT), SUITE = new URL('content-assets/wcag-act-rules/', REPO);
const { values: args } = parseArgs({ options: { engine: { type: 'string' }, 'per-rule': { type: 'string', default: '2' } } });

// One shallow clone of the folder W3C serves the suite from (w3.org itself answers a script with a bot check).
if (!existsSync(SUITE)) {
  const git = (...rest) => execFileSync('git', rest, { stdio: 'inherit' });
  git('clone', '--quiet', '--depth', '1', '--filter=blob:none', '--sparse', 'https://github.com/w3c/wcag-act-rules.git', fileURLToPath(REPO));
  git('-C', fileURLToPath(REPO), 'sparse-checkout', 'set', 'content-assets/wcag-act-rules');
}
const suite = execFileSync('git', ['-C', fileURLToPath(REPO), 'rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
const { testcases } = JSON.parse(readFileSync(new URL('testcases.json', SUITE), 'utf8'));
const everything = testcases.filter((t) => ['passed', 'failed'].includes(t.expected)).map((t) => ({ id: `${t.ruleId}/${t.testcaseId}`, url: t.url, rule: t.ruleName, ruleId: t.ruleId, expected: t.expected,
  wcag: Object.entries(t.ruleAccessibilityRequirements ?? {}).filter(([, r]) => r.forConformance).map(([key]) => key.match(/^wcag2\d:([\d.]+)$/)?.[1]).filter((c) => AA.has(c)) })).filter((t) => t.wcag.length);
// The sample is seeded by the example's own id, so it is the same on every run and nobody picks it.
const order = (t) => createHash('sha256').update(`act-sample-1 ${t.id}`).digest('hex');
const perRule = Number(args['per-rule']) || Infinity;
const cases = Object.values(Object.groupBy(everything, (t) => `${t.ruleId} ${t.expected}`)).flatMap((list) => list.sort((a, b) => order(a).localeCompare(order(b))).slice(0, perRule));
const missing = cases.filter((t) => !existsSync(fromSuite(t.url))).map((t) => t.url);
console.log(`${cases.length} of ${everything.length} examples${cases.length < everything.length ? ` (a fixed sample: up to ${perRule} failed and ${perRule} passed per rule)` : ''}, ${new Set(cases.map((t) => t.ruleId)).size} rules${missing.length ? `; ${missing.length} pages missing from the clone` : ''}`);

const all = [...Object.keys(RIVALS).filter((e) => !['testaro', 'ed11y'].includes(e)), 'patch', 'modules'];
const engines = args.engine ? args.engine.split(',') : all;
const unknown = engines.filter((engine) => !all.includes(engine));
if (unknown.length) throw new Error(`no engine ${unknown}: use ${all.join(' ')}`);
const start = Date.now(), ours = version();
const pages = await runAll(cases.map(({ id, url }) => ({ id, url })), { engines, settle: 500, fromClone: true });

const rivals = engines.filter((engine) => RIVALS[engine]), has = (...names) => names.every((name) => engines.includes(name));
const tools = [...rivals.map((engine) => [RIVALS[engine], [engine]]), ...(rivals.length > 1 ? [['everyone else together', rivals]] : []),
  ...(has('patch') ? [['our 24 rules alone', ['patch']]] : []), ...(has('patch', 'axe') ? [['ours (with axe-core)', ['patch', 'axe']]] : []), ...(has('patch', 'axe', 'modules') ? [['ours + new rules', ['patch', 'axe', 'modules']]] : [])];
const summary = tools.map(([tool, own]) => {
  const flagged = cases.filter((t) => pages.get(t.id).findings.some((f) => own.includes(f.engine) && f.certainty === 'fail' && f.wcag.some((c) => t.wcag.includes(c)))).map((t) => t.id);
  return { tool, engines: own, flagged, errors: cases.flatMap((t) => own.filter((e) => pages.get(t.id).errors[e]).map((e) => `${t.id} ${e}: ${pages.get(t.id).errors[e]}`)),
    medianSeconds: median(cases.map((t) => own.reduce((sum, e) => sum + (pages.get(t.id).time[e] ?? NaN), 0))) };
});
const count = (flagged, expected) => { const some = cases.filter((t) => t.expected === expected), hit = some.filter((t) => flagged.includes(t.id)).length; return `${hit}/${some.length} (${Math.round(100 * hit / some.length)}%)`; };
console.log();
table(['tool', 'failed examples caught', 'passed examples wrongly failed', 'errors', 'median s'], summary.map((s) => [s.tool, count(s.flagged, 'failed'), count(s.flagged, 'passed'), s.errors.length, s.medianSeconds.toFixed(1)]));
console.log('\nAlfa, axe-core, QualWeb and IBM Equal Access publish results on this very suite (W3C lists them), so it favours them.\nA miss may also be a criterion the tool names differently: only findings of the rule\'s own criterion count.');
const { rules, broken } = has('modules') ? await newRules() : { rules: [], broken: [] };
const file = new URL('act.json', OUT);
writeFileSync(file, JSON.stringify({ date: new Date().toISOString(), version: ours, suite, seconds: (Date.now() - start) / 1000, engines, newRules: rules.map((r) => r.id), notLoaded: broken, missing, cases, summary, pages: Object.fromEntries(pages) }, null, 1) + '\n');
console.log(`commit ${ours.commit.slice(0, 7)}, uncommitted: ${ours.uncommitted.map((line) => line.split('/').pop()).join(', ') || 'nothing'}; new rules loaded: ${rules.length}; ${Math.round((Date.now() - start) / 1000)}s, every finding in ${fileURLToPath(file)}`);
