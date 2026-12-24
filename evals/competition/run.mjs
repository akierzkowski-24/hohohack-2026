// The accessibility competition: every engine on every pair of pages in cases/ (rules in PLAN.md), zero AI.
//
//   npm install && node run.mjs            all cases, all engines -> a table and out/latest.json with every finding
//   --case <id>   --split dev|holdout      only these cases (--case also prints what each engine says)
//   --engine axe,ours                      only these engines (names: axe ibm alfa htmlcs qualWeb surea11y pour aslint ed11y testaro ours modules modulesOwnSite)
//   --ai-input <dir>                       instead: the pages for AI judges, shuffled under random names; the key goes to <dir>-key.json
//   --self-test                            check the scoring
//   CASES=<dir> reads the cases from another folder. A run on part of the cases or engines writes out/partial.json; SAVE=<name>.json picks another name.
//
// Every engine gets the pages at http://cases.example, as a live site. Our new rules try more on a local address, so they run
// there too, and count apart as "own site". audit.mjs opens its own browser and stays on 127.0.0.1: it treats both alike.
//
// Caught: a `fail` finding on the bad page, absent from the good one (same engine, rule and element), at the target. "At" is
// the same for every engine: the target, anything inside it, its parent or grandparent (not <body>), or an element tied to it
// by a label or aria-labelledby/-describedby. When the barrier is about the page itself: <html>, <body> or anything in <head>.
// Lenient: caught, or any new finding of the case's criterion anywhere on the page.
// False alarm: a `fail` finding on a good page, one per element and criterion.
import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import { createReadStream, existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from 'node:fs';
import { createServer } from 'node:http';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { parseArgs } from 'node:util';
import { chromium, LIVE_HOST, median, newRules, OUT, RIVALS, runAll, table, version, VIEWPORT } from './engines.mjs';

const PAGE = /^\/html(\/body|\/head(\/.*)?)?$/;
const inside = (path, target) => path === target.xpath || path.startsWith(`${target.xpath}/`);
const at = (path, target) => (PAGE.test(target.xpath) ? PAGE.test(path) : inside(path, target) || target.near.includes(path));
// The fix may change the target's tag or move its neighbours, so inside the target paths count from the target, and elsewhere the same element text will do.
const relative = (path, target) => (inside(path, target) && !PAGE.test(target.xpath) ? `target${path.slice(target.xpath.length)}` : path);
const isNew = (f, bad, good) => !good.findings.some((g) => g.engine === f.engine && g.rule === f.rule && g.certainty === f.certainty
  && (relative(g.xpath, good.target) === relative(f.xpath, bad.target) || (f.text && f.text === g.text && !inside(f.xpath, bad.target))));

// One tool (one or more engines) on one case.
function score(wcag, bad, good, engines) {
  const mine = (page) => ({ ...page, findings: page.findings.filter((f) => engines.includes(f.engine)) });
  [bad, good] = [mine(bad), mine(good)];
  const fresh = bad.findings.filter((f) => isNew(f, bad, good));
  const here = fresh.filter((f) => at(f.xpath, bad.target));
  const caught = here.some((f) => f.certainty === 'fail' && f.wcag.length);
  return {
    caught,
    bestPractice: !caught && here.some((f) => f.certainty === 'fail'),
    review: !caught && here.some((f) => f.certainty === 'review'),
    lenient: caught || fresh.some((f) => f.certainty === 'fail' && f.wcag.some((c) => wcag.split(/,\s*/).includes(c))),
    falseAlarms: new Set(good.findings.filter((f) => f.certainty === 'fail' && f.wcag.length).map((f) => `${f.wcag} ${f.xpath}`)).size,
  };
}

function selfTest() {
  const finding = (over) => ({ engine: 'a', rule: 'r', wcag: ['1.1.1'], xpath: '/html/body/main[1]/img[1]', text: '<img>', certainty: 'fail', ...over });
  const page = (...findings) => ({ target: { xpath: '/html/body/main[1]/img[1]', near: ['/html/body/main[1]'] }, findings });
  const noise = finding({ rule: 'other', wcag: ['2.4.4'], xpath: '/html/body/a[1]', text: '<a>' });
  const is = (bad, good, want, engines = ['a']) => { const got = score('1.1.1', bad, good, engines); for (const key of Object.keys(want)) assert.equal(got[key], want[key], key); };
  is(page(finding()), page(), { caught: true, lenient: true, falseAlarms: 0 });
  is(page(), page(), { caught: false, lenient: false, falseAlarms: 0 });
  is(page(noise), page(), { caught: false, lenient: false }); // somewhere else, another criterion
  is(page(finding({ xpath: '/html/body/p[1]' })), page(), { caught: false, lenient: true }); // somewhere else, right criterion
  is(page(finding({ xpath: '/html/body/main[1]' })), page(), { caught: true }); // close ancestor
  is(page(finding({ xpath: '/html/body/main[1]/img[11]' })), page(), { caught: false }); // not "inside" img[1]
  is(page(finding(), noise), page(noise), { caught: true, falseAlarms: 1 });
  is(page(finding()), page(finding()), { caught: false, lenient: false, falseAlarms: 1 }); // same on both twins
  is(page(noise), page({ ...noise, xpath: '/html/body/a[2]' }), { falseAlarms: 1, lenient: false }); // the same element, moved
  is(page(finding()), page(finding({ engine: 'b' })), { caught: true, falseAlarms: 0 }); // someone else's false alarm
  is(page(finding()), page(finding({ engine: 'b' })), { caught: true, falseAlarms: 1 }, ['a', 'b']);
  is(page(finding({ certainty: 'review' })), page(finding({ certainty: 'review', rule: 'x' })), { caught: false, review: true, falseAlarms: 0 });
  is(page(finding({ wcag: [] })), page(finding({ wcag: [], rule: 'x' })), { caught: false, bestPractice: true, falseAlarms: 0 });
  is(page(finding()), { target: { xpath: '/html/body/main[1]/figure[1]', near: [] }, findings: [finding({ xpath: '/html/body/main[1]/figure[1]' })] }, { caught: false }); // the fix changed the tag
  const html = (...findings) => ({ target: { xpath: '/html', near: [] }, findings });
  is(html(finding({ xpath: '/html/head/title[1]' })), html(), { caught: true });
  is(html(noise), html(), { caught: false });
  console.log('self-test OK');
}

// Serves the cases folder, and nothing above it, on a free port.
async function serve(dir) {
  const types = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.jpg': 'image/jpeg', '.json': 'application/json' };
  const server = createServer((request, response) => {
    const file = join(dir, normalize(decodeURIComponent(new URL(request.url, 'http://x').pathname)));
    if (!file.startsWith(dir + sep) || !existsSync(file) || !statSync(file).isFile()) return response.writeHead(404).end();
    response.writeHead(200, { 'content-type': types[extname(file)] ?? 'application/octet-stream' });
    return createReadStream(file).pipe(response);
  });
  await new Promise((ready) => server.listen(0, '127.0.0.1', ready));
  return { server, origin: `http://127.0.0.1:${server.address().port}` };
}

// The same pages for AI judges, with nothing that says which twin is which.
async function aiInput(cases, dir, casesDir, origin) {
  const out = resolve(dir), key = {};
  if (existsSync(out) && readdirSync(out).length) throw new Error(`${out} is not empty`);
  mkdirSync(out, { recursive: true });
  const pages = cases.flatMap((c) => ['bad', 'good'].map((twin) => ({ case: c.id, twin, id: randomBytes(5).toString('hex') }))).sort((a, b) => a.id.localeCompare(b.id));
  const browser = await chromium.launch();
  try {
    for (const { id, ...what } of pages) { // written in the shuffled order, so file times say nothing either
      const page = await browser.newPage({ viewport: VIEWPORT, locale: 'en-GB' });
      await page.goto(`${origin}/${what.case}/${what.twin}.html`);
      await page.waitForTimeout(500);
      writeFileSync(join(out, `${id}.html`), readFileSync(join(casesDir, what.case, `${what.twin}.html`)));
      writeFileSync(join(out, `${id}.aria.yml`), await page.locator('body').ariaSnapshot());
      await page.screenshot({ path: join(out, `${id}.png`), fullPage: true });
      key[id] = what;
      await page.close();
    }
  } finally { await browser.close(); }
  writeFileSync(`${out}-key.json`, JSON.stringify(key, null, 2) + '\n');
  console.log(`${pages.length} pages in ${out}, key in ${out}-key.json (do not show it to the judges)`);
}

async function report(cases, pages, engines, ms, args, ours) {
  const rivals = engines.filter((engine) => RIVALS[engine]);
  const tools = [...rivals.map((engine) => [RIVALS[engine], [engine]]), ...(rivals.length > 1 ? [['everyone else together', rivals]] : []),
    ...(engines.includes('ours') ? [['ours', ['ours']]] : []),
    ...[['modules', 'ours + new rules (live)'], ['modulesOwnSite', 'ours + new rules (own site)']].filter(([engine]) => engines.includes(engine)).map(([engine, name]) => [engines.includes('ours') ? name : name.replace('ours + ', ''), engines.filter((e) => e === 'ours' || e === engine)])];
  const twins = (c) => [pages.get(`${c.id}/bad`), pages.get(`${c.id}/good`)];
  const lost = cases.filter((c) => twins(c).some((page) => !page.target)); // the selector finds nothing: the case is broken, not the engines
  const scored = cases.filter((c) => !lost.includes(c));
  const summary = tools.map(([tool, own]) => ({
    tool, engines: own,
    rows: scored.map((c) => ({ id: c.id, split: c.split, kind: c.kind, ...score(c.wcag, ...twins(c), own) })),
    errors: cases.flatMap((c) => ['bad', 'good'].map((twin) => `${c.id}/${twin}`)).flatMap((id) => own.filter((e) => pages.get(id).errors[e]).map((e) => `${id} ${e}: ${pages.get(id).errors[e]}`)),
    medianSeconds: median([...pages.values()].map((page) => own.reduce((sum, e) => sum + (page.time[e] ?? NaN), 0))),
  }));
  const of = (rows, key, where = () => true) => { const some = rows.filter(where); return some.length ? `${some.filter((r) => r[key]).length}/${some.length}` : '-'; };
  console.log();
  table(['tool', 'caught', 'dev', 'holdout', 'rule', 'judgement', 'lenient', '+best practice', '+review', 'false alarms', 'on pages', 'errors', 'median s'], summary.map(({ tool, rows, errors, medianSeconds }) => [tool,
    of(rows, 'caught'), of(rows, 'caught', (r) => r.split === 'dev'), of(rows, 'caught', (r) => r.split === 'holdout'), of(rows, 'caught', (r) => r.kind === 'rule'), of(rows, 'caught', (r) => r.kind === 'judgement'),
    of(rows, 'lenient'), rows.filter((r) => r.bestPractice).length, rows.filter((r) => r.review).length, rows.reduce((sum, r) => sum + r.falseAlarms, 0), rows.filter((r) => r.falseAlarms).length, errors.length, medianSeconds.toFixed(1)]));
  console.log('\n+best practice / +review: not caught, but a rule tied to no criterion, or a "needs review", points at the target.\nmedian s: ours includes loading the page and a 2 s wait; several engines share a processor, so compare only roughly.');
  if (lost.length) console.log(`not scored, target not found on both pages: ${lost.map((c) => c.id).join(', ')}`);
  const withRules = engines.some((e) => e.startsWith('modules'));
  const { rules, broken } = withRules ? await newRules() : { rules: [], broken: [] };
  if (withRules) console.log(`new rules loaded: ${rules.length}${broken.length ? `; not loaded: ${broken.join('; ')}` : ''}. A rule cut off after 30 s is an error; one that stops at its own time budget does not say so.`);
  if (args.case) {
    for (const [id, page] of pages) for (const f of page.findings) console.log(`${id}  ${f.engine} ${f.rule} [${f.wcag}] ${f.certainty} ${f.xpath}  ${f.detail}`);
    for (const line of new Set(summary.flatMap(({ errors }) => errors))) console.log(line);
  }
  const file = new URL(process.env.SAVE ?? (args.case || args.engine || args.split || process.env.CASES ? 'partial.json' : 'latest.json'), OUT);
  writeFileSync(file, JSON.stringify({ date: new Date().toISOString(), version: ours, seconds: ms / 1000, engines, newRules: rules.map((r) => r.id), notLoaded: broken, summary, pages: Object.fromEntries(pages) }, null, 1) + '\n');
  console.log(`commit ${ours.commit.slice(0, 7)}${ours.uncommitted.length ? ` with uncommitted ${ours.uncommitted.map((line) => line.split('/').pop()).join(', ')}` : ''}; ${Math.round(ms / 1000)}s, every finding in ${fileURLToPath(file)}`);
}

const { values: args } = parseArgs({ options: { 'self-test': { type: 'boolean' }, case: { type: 'string' }, engine: { type: 'string' }, split: { type: 'string' }, 'ai-input': { type: 'string' } } });
if (args['self-test']) { selfTest(); process.exit(0); }
const casesDir = resolve(process.env.CASES ?? fileURLToPath(new URL('cases', import.meta.url)));
const cases = JSON.parse(readFileSync(join(casesDir, 'cases.json'), 'utf8')).filter((c) => (!args.case || c.id === args.case) && (!args.split || c.split === args.split));
if (!cases.length) throw new Error('no such case');
const all = [...Object.keys(RIVALS), 'ours', 'modules', 'modulesOwnSite'];
const engines = args.engine ? args.engine.split(',') : all;
const unknown = engines.filter((engine) => !all.includes(engine));
if (unknown.length) throw new Error(`no engine ${unknown}: use ${all.join(' ')}`);
const { server, origin } = await serve(casesDir);
try {
  if (args['ai-input']) await aiInput(cases, args['ai-input'], casesDir, origin);
  else {
    const start = Date.now(), ours = version(); // before the run: the files may change during it
    const pages = await runAll(cases.flatMap((c) => ['bad', 'good'].map((twin) => ({ id: `${c.id}/${twin}`, url: `${origin.replace('127.0.0.1', LIVE_HOST)}/${c.id}/${twin}.html`, local: `${origin}/${c.id}/${twin}.html`, target: c.target }))), { engines });
    await report(cases, pages, engines, Date.now() - start, args, ours);
  }
} finally { server.close(); server.closeAllConnections(); }
