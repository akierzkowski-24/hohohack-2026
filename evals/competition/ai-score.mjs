// Scores AI judges on the pages from `node run.mjs --ai-input <dir>`, with the same "at the target" rule as run.mjs.
//   node ai-score.mjs <key.json> <result.json> [more results] [--dev]     (--dev: print each dev case and each false alarm)
// A judge returns [{ id, findings: [{ wcag, selector, certainty: 'fail' | 'review', detail, evidence }] }].
// Unlike for the engines, a finding is not compared with the good twin: another judge saw that one, as in real use.
import { readFileSync, writeFileSync } from 'node:fs';
import { chromium, OUT, table } from './engines.mjs';

const args = process.argv.slice(2).filter((a) => a !== '--dev'), dev = process.argv.includes('--dev');
const key = JSON.parse(readFileSync(args[0], 'utf8'));
const cases = JSON.parse(readFileSync(new URL('cases/cases.json', import.meta.url), 'utf8'));
const judged = args.slice(1).flatMap((file) => JSON.parse(readFileSync(file, 'utf8')));
const place = ({ target, selector }) => { // runs in the page
  const t = document.querySelector(target); let el; try { el = document.querySelector(selector); } catch {}
  if (!el) return 'not found';
  const pageLevel = (e) => e === document.documentElement || e === document.body || document.head.contains(e);
  if (pageLevel(t)) return pageLevel(el) ? 'at' : 'elsewhere';
  const ids = (e) => ['aria-labelledby', 'aria-describedby'].flatMap((a) => (e.getAttribute(a) ?? '').split(/\s+/)).filter(Boolean);
  const near = [t.parentElement, t.parentElement?.parentElement, ...(t.labels ?? []), t.control, ...ids(t).map((id) => document.getElementById(id))].filter((e) => e && !pageLevel(e));
  return t.contains(el) || near.includes(el) || (t.id && ids(el).includes(t.id)) ? 'at' : 'elsewhere';
};
const browser = await chromium.launch(), page = await browser.newPage(), rows = [];
for (const { id, findings } of judged) {
  const { case: name, twin } = key[id], c = cases.find((x) => x.id === name);
  await page.setContent(readFileSync(new URL(`cases/${name}/${twin}.html`, import.meta.url), 'utf8'));
  for (const f of findings) f.place = await page.evaluate(place, { target: c.target, selector: f.selector });
  rows.push({ ...c, twin, findings });
}
await browser.close();
const bad = rows.filter((r) => r.twin === 'bad').map((r) => { const hit = (certainty) => r.findings.some((f) => f.place === 'at' && f.certainty === certainty); return { ...r, caught: hit('fail'), review: !hit('fail') && hit('review') }; });
const wrong = rows.filter((r) => r.twin === 'good').flatMap((r) => r.findings.filter((f) => f.certainty === 'fail').map((f) => ({ ...f, id: r.id, split: r.split, target: f.place === 'at' })));
const extra = bad.flatMap((r) => r.findings.filter((f) => f.certainty === 'fail' && f.place !== 'at').map((f) => ({ ...f, id: r.id, split: r.split })));
const of = (where) => { const some = bad.filter(where); return `${some.filter((r) => r.caught).length}/${some.length}`; };
table(['caught', 'dev', 'holdout', 'rule', 'judgement', '+review', 'false alarms', 'on good pages', 'other fails on bad pages'], [[of(() => true), of((r) => r.split === 'dev'), of((r) => r.split === 'holdout'), of((r) => r.kind === 'rule'), of((r) => r.kind === 'judgement'),
  bad.filter((r) => r.review).length, wrong.length, new Set(wrong.map((f) => f.id)).size, extra.length]]);
console.log(`${rows.length} pages judged, ${rows.flatMap((r) => r.findings).filter((f) => f.place === 'not found').length} findings whose selector matches nothing`);
if (dev) {
  for (const r of bad.filter((r) => r.split === 'dev')) { const f = r.findings.find((x) => x.place === 'at'); console.log(`${r.caught ? 'CAUGHT' : r.review ? 'review' : 'MISS  '} ${r.kind} ${r.wcag} ${r.id}${f ? ` | ${f.evidence}` : ''}`); }
  for (const f of [...wrong.map((f) => ({ ...f, on: 'GOOD' })), ...extra.map((f) => ({ ...f, on: 'bad, elsewhere' }))].filter((f) => f.split === 'dev')) console.log(`${f.on} ${f.id} ${f.wcag} ${f.selector} [${f.place}] ${f.detail}`);
}
writeFileSync(new URL('ai.json', OUT), JSON.stringify(rows.map(({ id, split, kind, wcag, twin, findings }) => ({ id, split, kind, wcag, twin, findings })), null, 1) + '\n');
