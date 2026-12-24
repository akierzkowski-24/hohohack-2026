// Tries rules/meaning.mjs on the benchmark or on live sites with any model you can hand a text file and a picture. Calls no model itself.
//   node meaning.mjs ask <dir> <dev|holdout>      writes batch-N.txt (+ batch-N.png) for the judges; twins never share a batch
//   node meaning.mjs ask <dir> <url> [more urls]  the same for live sites, one batch per site
//   node meaning.mjs score <dir>                  reads batch-N.answer.txt; for the benchmark also writes <dir>-result.json for ai-score.mjs
// The key is <dir>-key.json, beside the folder the judges see. --self-test checks the reading of answers.
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, resolve } from 'node:path';
import { chromium, VIEWPORT } from './engines.mjs';
import { collect, judge, question, verdicts } from '../../contrib/e2e-to-be-accessible/rules/meaning.mjs';
import { decodePng } from '../../contrib/e2e-to-be-accessible/rules/pixels.mjs';

const [mode, folder, ...what] = process.argv.slice(2);
const PER_BATCH = 12;

if (mode === '--self-test') {
  const items = [{ kind: 'title', label: 'Lost property', selector: 'title' }, { kind: 'picture', label: 'Keyboard', selector: '#a' }];
  const got = verdicts('1 choosing seats | WRONG: another page\n**2** red headphones | ok\n9 nothing | WRONG: no such number\nchatter', items);
  assert.equal(verdicts('1 seats | ok\n2 headphones | WRONG', items).length, 1, 'an ok does not swallow the next line');
  assert.equal(got.length, 1);
  assert.equal(got[0].selector, 'title');
  assert.equal(got.answered, 2);
  const browser = await chromium.launch(), page = await browser.newPage();
  await page.setContent(`<title>Lamps</title><h1>Lamps</h1><p>Every lamp we sell comes with a bulb and a plug.</p><h2>Returns</h2><p>Send it back within thirty days and pay nothing.</p>
    <img alt="A lamp" width=50 height=50 src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'/>"><button aria-label="Search"><svg width=20 height=20></svg></button><img alt="" width=50 height=50>
    <label>Email <input type=tel></label><a href="https://x.example/returns">Returns</a><a href="https://x.example/careers">Gift cards</a>`);
  const { items: found } = await collect(page);
  assert.deepEqual(found.map(({ kind, label }) => `${kind} ${label}`), ['title Lamps', 'heading Lamps', 'heading Returns', 'picture A lamp', 'picture Search', 'field Email', 'link Gift cards']);
  assert.ok((await question(found, page)).sheets[0].length > 100);
  // What a rule only suspects goes to the model, and its answer comes back at the same element.
  await page.setContent(`<title>Lamps</title><h1>Lamps</h1><p>Buy <img id=offer alt="" width=300 height=100 src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg'><text y='40'>30 off today</text></svg>"></p><p><a id=go href="https://x.example/complaints">Home</a> for all.</p>`);
  let asked = '';
  const suspected = [{ rule: 'picture-text', wcag: '1.1.1', selector: '#offer' }, { rule: 'vague-link', wcag: '2.4.4', selector: '#go' }, { rule: 'other', wcag: '1.3.1', selector: 'h1' }];
  const judged = await judge(page, await browser.newPage(), suspected, async (text, sheets) => { if (/outline/.test(text)) return { answer: `${/^\s*e(\d+) p "Buy"/m.exec(text)[1]} | 1.3.1 | fail | a price is missing\n1 | 2.4.6 | review | not sure` }; asked = text; assert.equal(sheets.length, 1); return { answer: '1 offer | WRONG: "30 off today" is only in the picture\n2 complaints | ok', tokens: { in: 1, out: 1 } }; });
  assert.match(asked, /\n1 text "".*\n2 vague "Home" - goes to x\.example\/complaints/);
  assert.deepEqual(judged.findings.map((f) => f.rule), ['meaning', 'whole-page'], 'what it is not sure of is left out');
  assert.equal(judged.findings[0].selector, '#offer');
  assert.equal(judged.skipped, 1, 'a line without an answer is counted');
  assert.deepEqual(judged.left.map((f) => f.rule), ['other'], 'a suspicion the model answered is settled');
  assert.equal((await judge(page, await browser.newPage(), suspected, async () => ({ answer: '' }))).left.length, 3, 'one it did not answer stays');
  assert.deepEqual((await judge(page, await browser.newPage(), suspected, async (text) => ({ answer: /outline/.test(text) ? '' : '1 a lamp | unsure\n2 complaints | ok' }))).left.map((f) => f.rule), ['picture-text', 'other'], 'so does one it is unsure of');
  // A cookie window in a shadow root must not be photographed instead of the picture under it.
  await page.setContent(`<h1>Lamps</h1><img alt="A red lamp" width=100 height=100 src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='100' height='100'><rect width='100' height='100' fill='red'/></svg>"><div id=consent></div>`);
  await page.evaluate(() => { document.getElementById('consent').attachShadow({ mode: 'open' }).innerHTML = '<div style="position:fixed;inset:0;background:#000;color:#fff">Cookies?</div>'; });
  const lamp = (await collect(page)).items.find((item) => item.label === 'A red lamp'), photo = decodePng(Buffer.from(lamp.png, 'base64')), middle = (50 * photo.width + 50) * photo.size;
  assert.deepEqual([...photo.data.slice(middle, middle + 3)], [255, 0, 0], 'the picture, not what lies over it');
  await assert.rejects(judge(page, page, suspected, async () => { throw new Error('no answer'); }), /no answer/);
  await browser.close();
  console.log('self-test OK');
} else if (mode === 'ask') {
  const dir = resolve(folder), live = /^https?:/.test(what[0]);
  mkdirSync(dir, { recursive: true });
  const browser = await chromium.launch(), context = await browser.newContext({ viewport: VIEWPORT, locale: 'en-GB', bypassCSP: true }), blank = await context.newPage();
  let batches;
  if (live) batches = what.map((url) => [{ url }]);
  else {
    const cases = JSON.parse(readFileSync(new URL('cases/cases.json', import.meta.url), 'utf8')).filter((c) => c.split === what[0]).map((c) => c.id).sort(() => Math.random() - 0.5);
    const half = cases.map((id) => [id, Math.random() < 0.5 ? ['bad', 'good'] : ['good', 'bad']]);
    const all = [0, 1].flatMap((side) => half.map(([id, twins]) => ({ case: id, twin: twins[side], url: new URL(`cases/${id}/${twins[side]}.html`, import.meta.url).href })));
    batches = Array.from({ length: Math.ceil(all.length / PER_BATCH) }, (_, i) => all.slice(i * PER_BATCH, (i + 1) * PER_BATCH));
  }
  const key = [];
  for (const [i, pages] of batches.entries()) {
    const items = [];
    let skipped = 0;
    for (const { url, ...rest } of pages) {
      const page = await context.newPage();
      try {
        await page.goto(url, { waitUntil: 'load', timeout: 45_000 });
        await page.waitForTimeout(live ? 3_000 : 200);
        const got = await collect(page);
        skipped += got.skipped;
        items.push(...got.items.map((item) => ({ ...item, ...rest, ...(live && { url }) })));
      } catch (err) { console.log(`${url} not read: ${err.message.split('\n')[0]}`); } finally { await page.close(); }
    }
    const { text, sheets } = await question(items, blank);
    writeFileSync(join(dir, `batch-${i + 1}.txt`), text);
    for (const [n, sheet] of sheets.entries()) writeFileSync(join(dir, `batch-${i + 1}${n ? `-${n + 1}` : ''}.png`), sheet);
    const size = sheets.reduce((sum, sheet) => sum + sheet.readUInt32BE(16) * sheet.readUInt32BE(20), 0);
    console.log(`batch ${i + 1}: ${live ? pages[0].url : `${pages.length} pages`}, ${items.length} pairs, ${skipped} left out; about ${Math.round(text.length / 3.5)} text + ${Math.round(size / 750)} picture tokens (estimate)`);
    key.push({ pages, items: items.map(({ png, ...item }) => item) });
  }
  writeFileSync(`${dir}-key.json`, JSON.stringify(key, null, 1));
  await browser.close();
} else if (mode === 'score') {
  const dir = resolve(folder), key = JSON.parse(readFileSync(`${dir}-key.json`, 'utf8')), result = [], names = {};
  for (const [i, { pages, items }] of key.entries()) {
    const file = join(dir, `batch-${i + 1}.answer.txt`);
    if (!existsSync(file)) { console.log(`batch ${i + 1}: no answer`); continue; }
    const answer = readFileSync(file, 'utf8'), found = verdicts(answer, items);
    console.log(`batch ${i + 1}: answered ${found.answered} of ${items.length}, ${found.length} wrong; about ${Math.round(answer.length / 3.5)} answer tokens`);
    if (!pages[0].case) for (const f of found) console.log(`  ${pages[0].url} ${f.wcag} ${f.detail}\n    at ${f.selector}`);
    else for (const page of pages) {
      const id = `${page.case}-${page.twin}`, own = (item) => item.case === page.case && item.twin === page.twin;
      names[id] = { case: page.case, twin: page.twin };
      result.push({ id, findings: verdicts(answer, items.map((item) => (own(item) ? item : null))).map((f) => ({ ...f, evidence: f.detail })) });
    }
  }
  if (result.length) {
    writeFileSync(`${dir}-result.json`, JSON.stringify(result, null, 1));
    writeFileSync(`${dir}-names.json`, JSON.stringify(names));
    console.log(`now: node ai-score.mjs ${dir}-names.json ${dir}-result.json`);
  }
} else console.error('usage: node meaning.mjs ask <dir> <dev|holdout|url...> | score <dir> | --self-test');
