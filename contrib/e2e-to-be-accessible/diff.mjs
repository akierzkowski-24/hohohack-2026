#!/usr/bin/env node
// Compare two JSON= audit reports and print new vs fixed findings (plain text or Markdown for PR comments).
//
//   npm run diff -- old.json new.json [--md] [--fail-on-new]
//
// Exit code: 0 done (no new WCAG findings when --fail-on-new), 1 new WCAG findings with --fail-on-new, 2 bad args or unreadable JSON.
import { readFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';

const wcagKey = (url, f) => `${url}|${f.frame ?? ''}|${f.selector}|${f.wcag}`;
const healthKey = (url, h) => `${url}|${h.rule}|${h.selector}|${h.detail}`;
const strictKey = (url, s) => `${url}|${s.rule}|${s.selector}`;

function flatten(data) {
  const wcag = new Map();
  const health = new Map();
  const strict = new Map();
  for (const r of data?.results ?? []) {
    const url = r.url ?? '';
    for (const f of r.findings ?? []) wcag.set(wcagKey(url, f), { url, ...f });
    for (const h of r.health ?? []) health.set(healthKey(url, h), { url, ...h });
    for (const s of r.strict ?? []) strict.set(strictKey(url, s), { url, ...s });
  }
  for (const s of data?.sites ?? []) {
    for (const f of s.findings ?? []) {
      const url = f.url || s.pages?.[0] || s.site || '';
      wcag.set(wcagKey(url, f), { url, ...f });
    }
  }
  return { wcag, health, strict };
}

function delta(oldMap, newMap) {
  const added = [];
  const fixed = [];
  let unchanged = 0;
  for (const [k, v] of newMap) {
    if (oldMap.has(k)) unchanged += 1;
    else added.push(v);
  }
  for (const [k, v] of oldMap) {
    if (!newMap.has(k)) fixed.push(v);
  }
  return { added, fixed, unchanged };
}

export function diffReports(oldData, newData) {
  const before = flatten(oldData);
  const after = flatten(newData);
  const w = delta(before.wcag, after.wcag);
  const h = delta(before.health, after.health);
  const s = delta(before.strict, after.strict);
  return {
    added: w.added,
    fixed: w.fixed,
    unchanged: w.unchanged,
    healthAdded: h.added,
    healthFixed: h.fixed,
    healthUnchanged: h.unchanged,
    strictAdded: s.added,
    strictFixed: s.fixed,
    strictUnchanged: s.unchanged,
  };
}

const escMd = (s) => String(s ?? '').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const fmtWcag = (f, md = false) => `[WCAG ${f.wcag}] ${md ? escMd(f.element) : f.element} ${md ? escMd(f.detail) : f.detail} (at \`${f.selector}\`${f.url ? ` on ${f.url}` : ''})`;
const fmtHealth = (h, md = false) => `[${h.severity}] ${h.category}/${h.rule}: ${md ? escMd(h.detail) : h.detail} (at \`${h.selector}\`${h.url ? ` on ${h.url}` : ''})`;
const fmtStrict = (s, md = false) => `[${s.wcag}] ${s.rule}: ${md ? escMd(s.detail) : s.detail} (at \`${s.selector}\`${s.url ? ` on ${s.url}` : ''})`;

function cappedList(items, fmt, limit = 20) {
  const lines = items.slice(0, limit).map((x) => `- ${fmt(x)}`);
  if (items.length > limit) lines.push(`- ... and ${items.length - limit} more`);
  return lines;
}

export function formatDiff(diff, { md = false } = {}) {
  if (md) {
    const lines = [
      '### Accessibility audit diff',
      '',
      '| Status | WCAG | Health | Strict |',
      '|---|---:|---:|---:|',
      `| New | ${diff.added.length} | ${diff.healthAdded.length} | ${diff.strictAdded.length} |`,
      `| Fixed | ${diff.fixed.length} | ${diff.healthFixed.length} | ${diff.strictFixed.length} |`,
      `| Unchanged | ${diff.unchanged} | ${diff.healthUnchanged} | ${diff.strictUnchanged} |`,
    ];
    if (diff.added.length) {
      lines.push('', '<details><summary>New WCAG findings (' + diff.added.length + ')</summary>', '', ...cappedList(diff.added, (x) => fmtWcag(x, true)), '', '</details>');
    }
    if (diff.fixed.length) {
      lines.push('', '<details><summary>Fixed WCAG findings (' + diff.fixed.length + ')</summary>', '', ...cappedList(diff.fixed, (x) => fmtWcag(x, true)), '', '</details>');
    }
    if (diff.healthAdded.length) {
      lines.push('', '<details><summary>New health findings (' + diff.healthAdded.length + ')</summary>', '', ...cappedList(diff.healthAdded, (x) => fmtHealth(x, true)), '', '</details>');
    }
    if (diff.healthFixed.length) {
      lines.push('', '<details><summary>Fixed health findings (' + diff.healthFixed.length + ')</summary>', '', ...cappedList(diff.healthFixed, (x) => fmtHealth(x, true)), '', '</details>');
    }
    if (diff.strictAdded.length) {
      lines.push('', '<details><summary>New strict notes (' + diff.strictAdded.length + ')</summary>', '', ...cappedList(diff.strictAdded, (x) => fmtStrict(x, true)), '', '</details>');
    }
    if (diff.strictFixed.length) {
      lines.push('', '<details><summary>Fixed strict notes (' + diff.strictFixed.length + ')</summary>', '', ...cappedList(diff.strictFixed, (x) => fmtStrict(x, true)), '', '</details>');
    }
    return lines.join('\n');
  }
  const lines = [
    `WCAG:   +${diff.added.length} new, -${diff.fixed.length} fixed, ${diff.unchanged} unchanged`,
    `Health: +${diff.healthAdded.length} new, -${diff.healthFixed.length} fixed, ${diff.healthUnchanged} unchanged`,
    `Strict: +${diff.strictAdded.length} new, -${diff.strictFixed.length} fixed, ${diff.strictUnchanged} unchanged`,
  ];
  if (diff.added.length) lines.push('\nNew WCAG findings:', ...cappedList(diff.added, (f) => fmtWcag(f).replace(/`/g, '')));
  if (diff.fixed.length) lines.push('\nFixed WCAG findings:', ...cappedList(diff.fixed, (f) => fmtWcag(f).replace(/`/g, '')));
  if (diff.healthAdded.length) lines.push('\nNew health findings:', ...cappedList(diff.healthAdded, (h) => fmtHealth(h).replace(/`/g, '')));
  if (diff.healthFixed.length) lines.push('\nFixed health findings:', ...cappedList(diff.healthFixed, (h) => fmtHealth(h).replace(/`/g, '')));
  if (diff.strictAdded.length) lines.push('\nNew strict notes:', ...cappedList(diff.strictAdded, (s) => fmtStrict(s).replace(/`/g, '')));
  if (diff.strictFixed.length) lines.push('\nFixed strict notes:', ...cappedList(diff.strictFixed, (s) => fmtStrict(s).replace(/`/g, '')));
  return lines.join('\n');
}

function parseDiffArgs(argv) {
  const opts = { md: false, failOnNew: false, help: false, files: [] };
  for (const arg of argv) {
    if (arg === '--md') opts.md = true;
    else if (arg === '--fail-on-new') opts.failOnNew = true;
    else if (arg === '--help') opts.help = true;
    else if (arg.startsWith('-')) throw new Error(`unknown option ${arg}; --help lists them`);
    else opts.files.push(arg);
  }
  return opts;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let opts;
  try { opts = parseDiffArgs(process.argv.slice(2)); } catch (err) { console.error(err.message); process.exit(2); }
  if (opts.help) {
    const head = readFileSync(new URL(import.meta.url), 'utf8').replace(/^#!.*\n/, '').split('\nimport ')[0];
    console.log(head.replace(/^\/\/ ?/gm, '').trimEnd());
    process.exit(0);
  }
  if (opts.files.length !== 2) {
    console.error('usage: node diff.mjs <old.json> <new.json> [--md] [--fail-on-new]');
    process.exit(2);
  }
  let oldData, newData;
  try {
    oldData = JSON.parse(readFileSync(opts.files[0], 'utf8'));
    newData = JSON.parse(readFileSync(opts.files[1], 'utf8'));
  } catch (err) {
    console.error(`could not read report JSON: ${err.message}`);
    process.exit(2);
  }
  const diff = diffReports(oldData, newData);
  console.log(formatDiff(diff, { md: opts.md }));
  if (opts.failOnNew && diff.added.length > 0) process.exitCode = 1;
}
