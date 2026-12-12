// Counts how many words of the secret phrase reached the model (ai-trace) and the report, per page layout.
// Usage: node evals/seed-leak/measure.mjs  (after: npx e2e run --config evals/seed-leak/e2e.config.ts --ai-trace)
import { readFileSync, writeFileSync } from 'node:fs';
const dir = new URL('./.e2e/', import.meta.url);
const words = 'maple orbit candle river silent tiger velvet harbor pencil lunar frost bamboo'.split(' ');
const trace = readFileSync(new URL('ai-trace.json', dir), 'utf8');
const report = readFileSync(new URL('report.json', dir), 'utf8');
const layouts = {};
for (const m of trace.matchAll(/<observation [^>]*location=\\+"(\/\w+)\\+"[^>]*>([\s\S]*?)<\/observation>/g)) {
  const leaked = words.filter((w) => m[2].includes(w)).length;
  layouts[m[1]] = Math.max(layouts[m[1]] ?? 0, leaked);
}
if (Object.keys(layouts).length === 0) throw new Error('no observations found: run with --ai-trace first');
const result = {
  date: new Date().toISOString(),
  e2e: JSON.parse(readFileSync(new URL('../../node_modules/e2e/package.json', import.meta.url), 'utf8')).version,
  wordsInPhrase: words.length,
  leakedToModelByLayout: layouts,
  distinctWordsInReport: words.filter((w) => report.includes(w)).length,
};
writeFileSync(new URL('../results/seed-leak.json', import.meta.url), JSON.stringify(result, null, 2) + '\n');
console.log(JSON.stringify(result, null, 2));
