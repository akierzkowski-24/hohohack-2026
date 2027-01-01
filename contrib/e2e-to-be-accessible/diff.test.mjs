// Unit tests for diff.mjs: node contrib/e2e-to-be-accessible/diff.test.mjs
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { diffReports, formatDiff } from './diff.mjs';

const diffBin = fileURLToPath(new URL('diff.mjs', import.meta.url));
const f = (selector, wcag, detail, extra = {}) => ({ rule: 'test', wcag, element: '<button>', detail, selector, ...extra });
const h = (rule, detail, severity = 'warn') => ({ rule, category: 'seo', severity, selector: 'head', detail });
const s = (rule, selector, detail) => ({ rule, wcag: '2.5.5', selector, detail });

const oldReport = {
  results: [{
    url: 'https://shop.example/',
    findings: [f('#kept', '4.1.2', 'has no name'), f('#fixed', '1.4.3', 'low contrast')],
    health: [h('seo-meta', 'missing description'), h('broken-image', 'gone.png', 'error')],
    strict: [s('target-44', '#old-btn', '30x30 px')],
  }],
  sites: [{
    site: 'shop.example',
    pages: ['https://shop.example/', 'https://shop.example/about'],
    findings: [f('body > nav', '3.2.3', 'reordered nav', { url: 'https://shop.example/about' })],
  }],
};
const newReport = {
  results: [{
    url: 'https://shop.example/',
    findings: [f('#kept', '4.1.2', 'has no name'), f('#added', '2.1.1', 'cannot be reached')],
    health: [h('seo-meta', 'missing description'), h('runtime-error', 'boom', 'error')],
    strict: [s('target-44', '#new-btn', '28x28 px')],
  }],
  sites: [{
    site: 'shop.example',
    pages: ['https://shop.example/', 'https://shop.example/about'],
    findings: [f('body > nav', '3.2.3', 'reordered nav', { url: 'https://shop.example/about' })],
  }],
};

const diff = diffReports(oldReport, newReport);
assert.deepEqual(diff.added.map((x) => x.selector), ['#added']);
assert.deepEqual(diff.fixed.map((x) => x.selector), ['#fixed']);
assert.equal(diff.unchanged, 2);
assert.deepEqual(diff.healthAdded.map((x) => x.rule), ['runtime-error']);
assert.deepEqual(diff.healthFixed.map((x) => x.rule), ['broken-image']);
assert.equal(diff.healthUnchanged, 1);
assert.deepEqual(diff.strictAdded.map((x) => x.selector), ['#new-btn']);
assert.deepEqual(diff.strictFixed.map((x) => x.selector), ['#old-btn']);
assert.equal(diff.strictUnchanged, 0);

const plain = formatDiff(diff);
assert.match(plain, /WCAG:\s+\+1 new, -1 fixed, 2 unchanged/);
assert.match(plain, /Health:\s+\+1 new, -1 fixed, 1 unchanged/);
assert.match(plain, /Strict:\s+\+1 new, -1 fixed, 0 unchanged/);
assert.match(plain, /#added/);
assert.match(plain, /#fixed/);

const md = formatDiff(diff, { md: true });
assert.match(md, /\| New \| 1 \| 1 \| 1 \|/);
assert.match(md, /\| Fixed \| 1 \| 1 \| 1 \|/);
assert.match(md, /\| Unchanged \| 2 \| 1 \| 0 \|/);
assert.match(md, /<details><summary>New WCAG findings \(1\)<\/summary>/);
assert.match(md, /&lt;button&gt;/);
assert.doesNotMatch(md, /\[WCAG 2\.1\.1\] <button>/);

// CLI exit codes
const dir = mkdtempSync(join(tmpdir(), 'a11y-diff-'));
try {
  const oldPath = join(dir, 'old.json');
  const newPath = join(dir, 'new.json');
  const samePath = join(dir, 'same.json');
  writeFileSync(oldPath, JSON.stringify(oldReport));
  writeFileSync(newPath, JSON.stringify(newReport));
  writeFileSync(samePath, JSON.stringify(oldReport));

  const badArgs = spawnSync(process.execPath, [diffBin, oldPath], { encoding: 'utf8' });
  assert.equal(badArgs.status, 2);

  const help = spawnSync(process.execPath, [diffBin, '--help'], { encoding: 'utf8' });
  assert.equal(help.status, 0);
  assert.doesNotMatch(help.stdout, /^#!/);

  const failNew = spawnSync(process.execPath, [diffBin, oldPath, newPath, '--fail-on-new', '--md'], { encoding: 'utf8' });
  assert.equal(failNew.status, 1);
  assert.match(failNew.stdout, /Accessibility audit diff/);

  const noNew = spawnSync(process.execPath, [diffBin, oldPath, samePath, '--fail-on-new'], { encoding: 'utf8' });
  assert.equal(noNew.status, 0);
  assert.match(noNew.stdout, /\+0 new, -0 fixed, 3 unchanged/);
} finally {
  rmSync(dir, { recursive: true, force: true });
}
console.log('ok: diff CLI and reports');
