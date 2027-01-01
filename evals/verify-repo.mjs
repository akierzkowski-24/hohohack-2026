// Zero-AI repository integrity check: markdown links, root npm scripts, result JSONs, videos, and secrets.
// Run from repo root: npm run verify
import { execFileSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { dirname, resolve } from 'node:path';

const root = resolve(dirname(new URL(import.meta.url).pathname), '..');
const fails = [];
const warn = [];

const tracked = execFileSync('git', ['ls-files'], { cwd: root, encoding: 'utf8' }).trim().split('\n').filter(Boolean);

// 1. Local links in every tracked markdown file must resolve on disk (.agents/ is a vendored skill copy).
for (const doc of tracked.filter((f) => f.endsWith('.md') && !f.startsWith('.agents/'))) {
  const full = resolve(root, doc);
  if (!existsSync(full)) continue; // deleted in the working tree, not yet committed
  const text = readFileSync(full, 'utf8');
  for (const [, rawTarget] of text.matchAll(/\[[^\]]+\]\(([^)]+)\)/g)) {
    const target = rawTarget.split('#')[0].trim();
    if (!target || /^(?:https?:|mailto:|#)/.test(target)) continue;
    if (!existsSync(resolve(dirname(full), target))) fails.push(`${doc}: broken link -> ${target}`);
  }
}

// 2. Every "npm run <script>" in README.md must exist in root package.json.
const rootPkg = JSON.parse(readFileSync(resolve(root, 'package.json'), 'utf8'));
const scripts = new Set(Object.keys(rootPkg.scripts ?? {}));
const readme = readFileSync(resolve(root, 'README.md'), 'utf8');
for (const [, name] of readme.matchAll(/\bnpm run ([a-zA-Z0-9:_-]+)/g)) {
  if (!scripts.has(name)) fails.push(`README.md references "npm run ${name}" but root package.json has no "${name}" script`);
}

// 3. Every JSON in evals/results must parse cleanly.
const resDir = resolve(root, 'evals/results');
for (const f of readdirSync(resDir, { recursive: true }).filter((x) => x.endsWith('.json'))) {
  try { JSON.parse(readFileSync(resolve(resDir, f), 'utf8')); }
  catch (e) { fails.push(`evals/results/${f}: invalid JSON (${e.message})`); }
}

// 4. Demo videos exist and are non-empty.
const vidDir = resolve(root, 'docs/videos');
const vids = existsSync(vidDir) ? readdirSync(vidDir).filter((x) => /\.(webm|mp4)$/.test(x)) : [];
if (!vids.length) fails.push('docs/videos/: no .webm/.mp4 videos found');
for (const v of vids) if (statSync(resolve(vidDir, v)).size === 0) fails.push(`docs/videos/${v}: empty file`);

// 5. No tracked .env, leaked API keys, 64-hex private keys, or merge conflict markers.
for (const f of tracked) {
  if (/(^|\/)\.env$/.test(f)) fails.push(`secret file tracked in git: ${f}`);
  if (f.endsWith('package-lock.json') || /\.(png|webm|mp4|pdf|svg|jpg)$/i.test(f)) continue;
  const fullPath = resolve(root, f);
  if (!existsSync(fullPath) || !statSync(fullPath).isFile()) continue;
  const content = readFileSync(fullPath, 'utf8');
  if (/sk-ant-[A-Za-z0-9_-]{10,}/.test(content)) fails.push(`possible Anthropic API key in ${f}`);
  if (!f.endsWith('.patch') && /^<<<<<<< /m.test(content)) fails.push(`unresolved merge conflict marker in ${f}`);
  if (f !== 'evals/verify-repo.mjs' && !f.endsWith('.json') && !f.endsWith('.patch') && /0x[0-9a-fA-F]{64}/.test(content)) {
    warn.push(`64-hex literal in ${f} (verify it is a hash/tx, not a private key)`);
  }
}

if (warn.length) console.log('WARNINGS:\n' + warn.map((w) => `  ! ${w}`).join('\n'));
if (fails.length) {
  console.error('REPO CHECK FAILED:\n' + fails.map((f) => `  x ${f}`).join('\n'));
  process.exit(1);
}
console.log(`REPO CHECK OK (${tracked.length} tracked files, ${vids.length} videos, ${scripts.size} root scripts)`);
