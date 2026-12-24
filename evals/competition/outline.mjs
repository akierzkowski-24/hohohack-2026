// Experiment: a whole real page, shortened until a small model can read it. Calls no model itself.
//   node outline.mjs ask <dir> <url> [more urls]   writes site-N.txt and site-N-<slice>.png for the judge
//   node outline.mjs score <dir>                   reads site-N.answer.txt and prints each finding with its selector
//   node outline.mjs --self-test
// What the outline is: contrib/e2e-to-be-accessible/rules/outline.mjs.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, existsSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, VIEWPORT } from './engines.mjs';
import { inPage } from '../../contrib/e2e-to-be-accessible/rules/content.mjs';
import { outline, readPage, verdicts } from '../../contrib/e2e-to-be-accessible/rules/outline.mjs';

const [mode, folder, ...urls] = process.argv.slice(2);
if (mode === '--self-test') {
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.setContent(`<title>Shop</title><body><style>b{color:red}</style><div><div><h1><p>Lamps</p></h1><div role=dialog aria-labelledby=n><b id=n>Cookies</b></div></div></div><img src="x"><div style="cursor:pointer">Open</div><button></button>
    <x-y></x-y><script>document.querySelector('x-y').attachShadow({mode:'open'}).innerHTML='<p>In shadow</p>'</script><ul>${'<li><a href="/a?b=1"><img alt="Lamp">Lamp</a></li>'.repeat(6)}</ul><p hidden>secret</p><div style="visibility:hidden"><a href=/m>secret menu</a><b style="visibility:visible">Shown again</b></div>`);
  const got = await inPage(page, outline, { max: 100 }), text = got.lines.join('\n');
  assert.match(text, /^e1 h1 "Lamps"$/m);
  assert.match(text, /img no alt/);
  assert.match(text, /div \[mouse pointer cursor, itself no keyboard focus\] "Open"/);
  assert.match(text, /button \[.*NO name\]/);
  assert.match(text, /… 3 more built the same way/);
  assert.match(text, /In shadow/);
  assert.match(text, /Shown again/);
  assert.match(text, /role="dialog" \[name "Cookies"\]/);
  assert.doesNotMatch(text, /secret|color:red|b=1/);
  assert.equal(await page.locator(got.refs[0].selector).textContent(), 'Lamps');
  assert.equal(verdicts('e1 | 1.1.1 | fail | no name\n99 | 1.1.1 | fail | x\nnone', got.refs).length, 1);
  // What opens, and what a frame holds; nothing risky is pressed.
  await page.setContent(`<title>Shop</title><h1>Lamps</h1><button onclick="m.hidden=!m.hidden">Filters</button><div id=m hidden><p>Colour</p><span style="cursor:pointer">Red</span><img src="x" width=20 height=20></div>
    <button onclick="document.body.append('Bought')">Buy now</button><iframe title="Offer" width=300 height=90 srcdoc="<a href=/x><img src=x width=40 height=40></a>"></iframe>`);
  const used = await readPage(page, await browser.newPage());
  assert.match(used.text, /WHEN PRESSED .*Filters.* \(states told before: none; after: none\):\ne\d+ p "Colour"/);
  assert.match(used.text, /IN FRAME .* title="Offer":\ne\d+ a href=\/x \[.*NO name\]/);
  assert.doesNotMatch(used.text, /WHEN PRESSED .*Buy|Bought/);
  assert.equal(used.sheets.length, 2);
  const at = (re) => used.refs[re.exec(used.text)[1] - 1];
  assert.match(at(/^ *e(\d+) span .*"Red"/m).selector, /span/);
  assert.match(at(/^ *e(\d+) a href=\/x/m).frame, /iframe/);
  await browser.close();
  console.log('self-test OK');
} else if (mode === 'ask') {
  const dir = resolve(folder), key = [];
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch(), context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-GB', bypassCSP: true });
  await Promise.all(urls.map(async (url, i) => {
    const page = await context.newPage();
    await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
    await page.waitForTimeout(12_000); // --ai comes after a minute of rules, so late windows are there
    const { text, sheets, refs, lines, full, opened } = await readPage(page, await context.newPage());
    for (const [n, png] of sheets.entries()) writeFileSync(join(dir, `site-${i + 1}-${n + 1}.png`), png);
    writeFileSync(join(dir, `site-${i + 1}.txt`), text);
    key[i] = { url, refs };
    console.log(`site ${i + 1} ${url}: ${lines} lines${full ? ' (cut)' : ''}, ${opened} opened, about ${Math.round(text.length / 3.5)} text + ${sheets.length} x 1667 picture tokens (estimate)`);
  }));
  writeFileSync(`${dir}-key.json`, JSON.stringify(key));
  await browser.close();
} else if (mode === 'score') {
  const dir = resolve(folder);
  for (const [i, { url, refs }] of JSON.parse(readFileSync(`${dir}-key.json`, 'utf8')).entries()) {
    const file = join(dir, `site-${i + 1}.answer.txt`);
    if (!existsSync(file)) { console.log(`site ${i + 1}: no answer`); continue; }
    const answer = readFileSync(file, 'utf8'), found = verdicts(answer, refs);
    console.log(`\n${url}: ${found.length} findings from ${answer.trim().split('\n').length} lines`);
    for (const f of found) console.log(`  ${f.wcag} ${f.certainty} ${f.element}\n    ${f.detail}\n    at ${f.selector}`);
  }
} else console.error('usage: node outline.mjs ask <dir> <url...> | score <dir> | --self-test');
