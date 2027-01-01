// Tries the question of `audit.mjs --ai` with any model you can hand a text file and pictures. Calls no model itself.
//   node outline.mjs ask <dir> <url> [more urls]   writes site-N.txt and site-N-<slice>.png for the judge
//   node outline.mjs ask <dir> cases               the same for the 48 barriers: 96 pages, the twin of page N is N + 48 (give them to another judge)
//   node outline.mjs score <dir>                   reads site-N.answer.txt; prints each finding, or for the cases writes what ai-score.mjs reads
// What the question is: contrib/e2e-to-be-accessible/rules/outline.mjs. Its test: rules/meaning.test.mjs.
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, VIEWPORT } from './engines.mjs';
import { readPage, verdicts } from '../../contrib/e2e-to-be-accessible/rules/outline.mjs';

const [mode, folder, ...what] = process.argv.slice(2);
if (mode === 'ask') {
  const dir = resolve(folder), key = [];
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch(), context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-GB', bypassCSP: true });
  const cases = what[0] === 'cases' ? JSON.parse(readFileSync(new URL('cases/cases.json', import.meta.url), 'utf8')) : [];
  const pages = cases.length ? [0, 1].flatMap((side) => cases.map(({ id }, n) => { const twin = ['bad', 'good'][(n + side) % 2]; return { case: id, twin, url: new URL(`cases/${id}/${twin}.html`, import.meta.url).href }; })) : what.map((url) => ({ url }));
  const left = [...pages.entries()];
  await Promise.all([1, 2, 3, 4].map(async () => { for (let next = left.shift(); next; next = left.shift()) {
    const [i, { url }] = next, page = await context.newPage(), blank = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
    if (!cases.length) await page.waitForTimeout(12_000); // --ai comes after a minute of rules, so late windows are there
    const { text, sheets, refs, lines, full, opened } = await readPage(page, blank);
    for (const [n, png] of sheets.entries()) writeFileSync(join(dir, `site-${i + 1}-${n + 1}.png`), png);
    writeFileSync(join(dir, `site-${i + 1}.txt`), text);
    key[i] = { ...pages[i], refs };
    console.log(`site ${i + 1} ${url}: ${lines} lines${full ? ' (cut)' : ''}, ${opened} opened, about ${Math.round(text.length / 3.5)} text + ${sheets.length} x 600 picture tokens (estimate)`);
    await page.close();
    await blank.close();
  } }));
  writeFileSync(`${dir}-key.json`, JSON.stringify(key));
  await browser.close();
} else if (mode === 'score') {
  const dir = resolve(folder);
  const result = [], names = {};
  for (const [i, { url, refs, case: name, twin }] of JSON.parse(readFileSync(`${dir}-key.json`, 'utf8')).entries()) {
    const file = join(dir, `site-${i + 1}.answer.txt`);
    if (!existsSync(file)) { console.log(`site ${i + 1}: no answer`); continue; }
    const answer = readFileSync(file, 'utf8'), found = verdicts(answer, refs);
    if (name) { names[i] = { case: name, twin }; result.push({ id: i, findings: found.map((f) => ({ ...f, evidence: f.detail })) }); continue; }
    console.log(`\n${url}: ${found.length} findings from ${answer.trim().split('\n').length} lines`);
    for (const f of found) console.log(`  ${f.wcag} ${f.certainty} ${f.element}\n    ${f.detail}\n    at ${f.selector}`);
  }
  if (result.length) {
    writeFileSync(`${dir}-result.json`, JSON.stringify(result));
    writeFileSync(`${dir}-names.json`, JSON.stringify(names));
    console.log(`now: node ai-score.mjs ${dir}-names.json ${dir}-result.json`);
  }
} else console.error('usage: node outline.mjs ask <dir> <url...|cases> | score <dir>');
