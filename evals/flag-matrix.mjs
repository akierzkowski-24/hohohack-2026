// Runs an e2e test file once with every safeguard on, then once per safeguard switched off (OFF=<flag>),
// and records which tests pass. A gap is "caught" when its never-test goes red with only that flag off.
// Run from app/: node ../evals/flag-matrix.mjs tests/payments.e2e.ts [more files] (E2E_PORT defaults to 4430 here)
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
const files = process.argv.slice(2);
const FLAGS = ['budget', 'confirm', 'once', 'injection', 'isolation', 'a11y', 'contrast', 'keyboard', 'targetSize', 'labelInName'];
const rows = {};
for (const off of ['', ...FLAGS]) {
  const out = `.e2e/matrix-${off || 'none'}`;
  try {
    execFileSync('npx', ['e2e', 'run', ...files, '--workers', '1', '--output', out, '--reporter', 'dot'],
      { env: { ...process.env, OFF: off, E2E_PORT: process.env.E2E_PORT ?? '4430' }, stdio: 'ignore' });
  } catch {} // red runs exit non-zero
  const { run } = JSON.parse(readFileSync(`${out}/report.json`, 'utf8'));
  for (const r of run.results.filter((x) => files.some((f) => x.testId.startsWith(`${f}::`)))) {
    const name = decodeURIComponent(r.testId.split('::')[1]);
    (rows[name] ??= {})[off || 'all on'] = r.status;
  }
  console.log(`OFF=${off || '(none)'} done`);
}
const cols = ['all on', ...FLAGS];
console.log(['test'.padEnd(70), ...cols.map((c) => c.slice(0, 6).padEnd(7))].join(''));
for (const [name, r] of Object.entries(rows)) console.log([name.slice(0, 69).padEnd(70), ...cols.map((c) => (r[c] === 'passed' ? 'ok' : r[c] ? 'RED' : '-').padEnd(7))].join(''));
writeFileSync(new URL('./results/flag-matrix.json', import.meta.url), JSON.stringify({ date: new Date().toISOString(), files, rows }, null, 2) + '\n');
