#!/usr/bin/env node
// Can someone finish this without a mouse? Walks through a task on a live page with real key presses only. Zero AI.
//
//   npm run journey -- https://shop.example 'press Add to basket' 'fill Email=me@example.com' 'see Thank you'
//   npm run journey -- https://shop.example steps.txt        one step a line, # starts a comment
//   --storage-state <file>  Playwright storageState JSON for authenticated apps
//   --header <Name: Value>  extra HTTP header for every request (repeatable)
//   --audit                 also run passive WCAG checks on the initial page and whenever URL or dialog/control count changes
//   HTML=journey.html       writes a single-file HTML report with screenshots of stuck/failed steps (or final step)
//   JSON=journey.json       writes the structured step report as JSON (without embedded screenshots)
//
//   press <words>          Tab to the control people see or hear by these words, then Enter (or Space, or arrow keys in a group)
//   fill <field>=<value>   Tab to the field and type; in a list, type the option
//   see <words>            the words must show on the page
//   not-see <words>        the words must not show on the page (e.g. after pressing Escape)
//   key <Key>              press a keyboard key directly (e.g. Escape, ArrowDown, Enter, Space)
//
// When the keyboard fails, the same step is tried with a mouse. If that works, the step is a barrier: it is reported, and the
// journey goes on, so one run finds the later ones too. If the mouse fails as well, the step is wrong or the site is broken.
// Exit code: 0 done by keyboard, 1 the keyboard got stuck, 2 the journey could not be finished at all.
//
// It really does what the steps say: do not end a journey on a live shop with "press Pay". Values are never printed.
// shortcut: in Chromium only, and it does not know what a screen reader says between the steps; test that with people.
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { pathToFileURL } from 'node:url';
import { loadDep } from './deps.mjs';
import { changed } from './rules/pixels.mjs';
import { esc } from './webpage.mjs';

const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });
const words = (text) => (text ?? '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const says = (text, wanted) => (words(wanted) === '' ? (text ?? '').trim() === wanted.trim() : ` ${words(text)} `.includes(` ${words(wanted)} `));
// The same comparison for Playwright's locators: whole words, whatever stands between them.
const pattern = (wanted) => (words(wanted) === '' ? new RegExp(`^\\s*${wanted.trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\s*$`, 'u')
  : new RegExp(`(?<![\\p{L}\\p{N}])${words(wanted).split(' ').join('[^\\p{L}\\p{N}]+')}(?![\\p{L}\\p{N}])`, 'iu'));
const CONTROLS = ['button', 'link', 'checkbox', 'radio', 'switch', 'tab', 'menuitem', 'menuitemcheckbox', 'menuitemradio', 'option', 'treeitem', 'combobox'];
const FIELDS = ['textbox', 'searchbox', 'combobox', 'spinbutton', 'listbox'];
const ARROWS = { radio: 'ArrowDown', tab: 'ArrowRight', menuitem: 'ArrowDown', menuitemcheckbox: 'ArrowDown', menuitemradio: 'ArrowDown', option: 'ArrowDown', treeitem: 'ArrowDown' };
const MAX_KEYS = 600;
const NON_MUTATING = new Set(['on-input', 'character-keys', 'focus-visible', 'focus-obscured', 'keyboard', 'reflow', 'orientation']);
const UNPROVEN = new Set(['state', 'errors', 'silent-picture', 'popup-order']);

const stateSignature = (page) => page.evaluate(() => {
  const dialogs = document.querySelectorAll('dialog[open], [role=dialog]:not([hidden]), [aria-modal=true]:not([hidden])').length;
  const controls = document.querySelectorAll('a[href], button, input, select, textarea').length;
  return `${location.href}|${dialogs}|${controls}`;
}).catch(() => page.url());

async function runPassiveAudit(page, patch, rules, seenKeys) {
  const res = await patch.auditAccessibility(page, rules, { timeoutMs: 15_000, signal: new AbortController().signal });
  const fresh = [];
  for (const f of res.findings) {
    if (f.certainty === 'review' || UNPROVEN.has(f.rule)) continue;
    const key = `${page.url()}|${f.selector}|${f.wcag}`;
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    fresh.push({ rule: f.rule, wcag: f.wcag, element: f.element, detail: f.detail, selector: f.selector, url: page.url() });
  }
  return fresh;
}

export function parseStep(line) {
  const [, verb, rest] = /^(press|fill|see|not-see|key)\s+(.+)$/su.exec(line.trim()) ?? [];
  const [, field, value] = verb === 'fill' ? /^([^=]+)=(.*)$/su.exec(rest) ?? [] : [];
  if (!verb || (verb === 'fill' && !field)) throw new Error(`cannot read the step "${verb === 'fill' ? line.split('=')[0] : line}": use press <words>, fill <field>=<value>, see <words>, not-see <words>, or key <Key>`);
  return { verb, wanted: (field ?? rest).trim(), value: value?.trim(), text: `${verb} ${(field ?? rest).trim()}` };
}

/** Where the keyboard is: the focused element, inside shadow roots and iframes too. Null when nothing has focus. */
async function focused(page) {
  let frame = page.mainFrame();
  for (;;) {
    const handle = (await frame.evaluateHandle(() => {
      let el = document.activeElement;
      while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
      return el === document.body || el === document.documentElement ? null : el;
    })).asElement();
    if (!handle) return frame === page.mainFrame() ? null : { frame, id: `frame ${page.frames().indexOf(frame)}`, name: '', shown: '' };
    const inner = await handle.contentFrame();
    if (inner) { frame = inner; continue; }
    const about = await handle.evaluate((el) => {
      window.__journey ??= { ids: new WeakMap(), next: 0 };
      if (!window.__journey.ids.has(el)) window.__journey.ids.set(el, window.__journey.next += 1);
      const holds = [...el.querySelectorAll('a[href], button, input, select, textarea, [tabindex]')].length > 0;
      return { id: window.__journey.ids.get(el), tag: el.localName, type: el.type ?? '', holds, native: el.matches('a[href], button, input, select, textarea, summary'),
        shown: el.matches('input[type=submit], input[type=button], input[type=reset]') ? el.value : el.matches('input, select, textarea') ? '' : (el.innerText ?? '').slice(0, 400) };
    });
    // The role and name a screen reader gets, as Playwright computes them for getByRole.
    const aria = await frame.locator(':focus').last().ariaSnapshot({ timeout: 1_000 }).catch(() => '');
    const [, role = '', name = ''] = /^- ['"]?([a-z]+)(?: "((?:[^"\\]|\\.)*)")?/u.exec(aria) ?? [];
    // A box without a role has no line of its own there: the first line is then that of something inside it.
    const own = role !== '' && role !== 'text' && await frame.getByRole(role).and(frame.locator(':focus')).count().catch(() => 0) > 0;
    return { ...about, id: `${page.frames().indexOf(frame)}:${about.id}`, role: own ? role : '', name: !own ? '' : name.replace(/\\(.)/g, '$1').replaceAll("''", "'"), frame, handle };
  }
}

const isIt = (stop, wanted, target) => {
  if (!stop?.handle) return false;
  if (target && stop.id === target.id) return true;
  // A focusable box around half the page says everything in it; only a control, or a box with none inside, is meant by its words.
  if (stop.holds && !CONTROLS.includes(stop.role)) return false;
  return says(stop.name, wanted) || says(stop.shown, wanted);
};

/** What someone with a mouse would aim at. */
async function locate(page, wanted, verb) {
  const name = pattern(wanted);
  for (const frame of page.frames()) {
    const any = (list) => list.reduce((a, b) => a.or(b)).filter({ visible: true }).first();
    const tries = verb === 'fill'
      ? [any([...FIELDS.map((role) => frame.getByRole(role, { name })), frame.getByLabel(name).and(frame.locator('input, select, textarea, [contenteditable]')), frame.getByPlaceholder(name)]),
        frame.getByText(name).locator('xpath=following::*[self::input or self::select or self::textarea][1]').filter({ visible: true }).first()] // text beside a field, tied to nothing
      : [any(CONTROLS.map((role) => frame.getByRole(role, { name }))), any([frame.getByText(name), frame.getByAltText(name), frame.getByTitle(name)])];
    for (const locator of tries) {
      const handle = await locator.elementHandle({ timeout: 300 }).catch(() => null);
      if (!handle) continue;
      const id = await handle.evaluate((el) => {
        window.__journey ??= { ids: new WeakMap(), next: 0 };
        if (!window.__journey.ids.has(el)) window.__journey.ids.set(el, window.__journey.next += 1);
        return window.__journey.ids.get(el);
      });
      const role = (await Promise.all(CONTROLS.map(async (r) => (await frame.getByRole(r, { name }).and(locator).count().catch(() => 0)) && r))).find(Boolean) ?? '';
      return { id: `${page.frames().indexOf(frame)}:${id}`, handle, frame, role };
    }
  }
  return null;
}

/** Presses Tab until the control has focus, and arrow keys inside a group that has it. */
async function reach(page, wanted, target) {
  const seen = new Map();
  let keys = 0, tops = 0, last = await focused(page);
  if (isIt(last, wanted, target)) return { stop: last, keys, seen: 1 };
  const press = async (key) => { await page.keyboard.press(key); keys += 1; last = await focused(page); return isIt(last, wanted, target); };
  while (keys < MAX_KEYS) {
    if (await press('Tab')) return { stop: last, keys, seen: seen.size };
    // Past the last control the focus leaves the page and comes back at the top: twice means every control had its turn.
    if (!last) { if ((tops += 1) === 2) break; continue; }
    const times = (seen.get(last.id) ?? 0) + 1;
    seen.set(last.id, times);
    if (times === 3) break;
    if (target?.role && target.role === last.role && ARROWS[last.role] && times === 1) {
      const start = last.id;
      for (let i = 0; i < 30; i += 1) {
        if (await press(ARROWS[target.role])) return { stop: last, keys, seen: seen.size };
        if (!last || last.id === start) break;
      }
    }
  }
  return { stop: null, keys, seen: seen.size, trapped: tops === 0 };
}

/** Does something, and tells whether the page answered: a change in the page, a request, a new address or a new window. */
async function answered(page, act) {
  let asked = false;
  const url = page.url(), onRequest = () => { asked = true; };
  const watch = () => {
    const target = window.__journeyTarget;
    window.__journeyChanges = 0;
    window.__journeyWatch = new MutationObserver((list) => {
      // A pressed look on the control itself is no answer.
      window.__journeyChanges += list.filter((m) => !(m.type === 'attributes' && /^(class|style)$/.test(m.attributeName) && target?.contains(m.target))).length;
    });
    window.__journeyWatch.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
  };
  await Promise.all(page.frames().map((frame) => frame.evaluate(watch).catch(() => {})));
  page.on('request', onRequest);
  try {
    await act();
    await sleep(250);
    const changes = await Promise.all(page.frames().map((frame) => frame.evaluate(() => { window.__journeyWatch?.disconnect(); return window.__journeyChanges ?? 1; }).catch(() => 1)));
    return asked || page.url() !== url || changes.some((n) => n > 0);
  } finally { page.off('request', onRequest); }
}
const aim = (handle) => handle.evaluate((el) => { window.__journeyTarget = el; }).catch(() => {});

async function settle(page) {
  await page.waitForLoadState('load', { timeout: 15_000 }).catch(() => {});
  await page.waitForLoadState('networkidle', { timeout: 1_500 }).catch(() => {});
  await sleep(200);
}

/** What a sighted keyboard user has at this stop: is the control in view, uncovered and marked as the focused one? */
async function look(page, stop, again) {
  const notes = [];
  const points = await stop.handle.evaluate((el) => {
    const r = el.getBoundingClientRect(), root = el.getRootNode();
    const at = [[0.5, 0.5], [0.1, 0.5], [0.9, 0.5], [0.5, 0.15], [0.5, 0.85]].map(([x, y]) => [r.left + r.width * x, r.top + r.height * y]).filter(([x, y]) => x >= 0 && y >= 0 && x < innerWidth && y < innerHeight);
    const own = (n) => n && (el.contains(n) || n.contains(el) || [...(el.labels ?? [])].some((l) => l.contains(n)));
    // A field that is drawn by its label, as styled tick boxes are, has no size of its own.
    return { small: r.width < 4 || r.height < 4 || getComputedStyle(el).opacity === '0', inView: at.length, free: at.filter(([x, y]) => own(root.elementFromPoint(x, y))).length };
  });
  if (!points.small && points.inView > 0 && points.free === 0) notes.push(['2.4.11', 'has focus but lies hidden under something else']);
  // The same place without focus: one step back, a picture, one step on. A caret marks a text field, and in a group the arrows would choose.
  const plain = stop.frame === page.mainFrame() && !points.small && points.free > 0 && !ARROWS[stop.role] && !FIELDS.includes(stop.role);
  if (!plain) return notes;
  const box = async () => {
    const b = await stop.handle.boundingBox(), view = page.viewportSize() ?? await page.evaluate(() => ({ width: innerWidth, height: innerHeight })); // null when the window sets the size
    if (!b) return null;
    const x = Math.max(0, Math.floor(b.x - 8)), y = Math.max(0, Math.floor(b.y - 8));
    return { x, y, width: Math.min(view.width, Math.ceil(b.x + b.width + 8)) - x, height: Math.min(view.height, Math.ceil(b.y + b.height + 8)) - y };
  };
  const clip = await box();
  if (!clip || clip.width <= 0 || clip.height <= 0) return notes;
  await sleep(150); // a ring may fade in
  const withFocus = await page.screenshot({ clip });
  await page.keyboard.press('Shift+Tab');
  await sleep(150);
  const same = JSON.stringify(await box()) === JSON.stringify(clip);
  const without = same && await page.screenshot({ clip });
  await page.keyboard.press('Tab');
  if ((await focused(page))?.id !== stop.id) await again();
  else if (without && changed(without, withFocus)?.any < 8) notes.push(['2.4.7', 'looks the same with and without focus, so nobody sees where they are']);
  return notes;
}

const value = (handle) => handle.evaluate((el) => (el.localName === 'select' ? el.selectedOptions[0]?.label : el.value ?? el.innerText) ?? '');
const holds = async (handle, wanted) => { const now = await value(handle).catch(() => ''); return now === wanted || (words(wanted) !== '' && words(now).replaceAll(' ', '') === words(wanted).replaceAll(' ', '')); }; // a mask may add spaces

/**
 * Walks the steps on a Playwright page. Returns { steps: [{ step, state: 'ok' | 'stuck' | 'failed', keys, notes: [[wcag, text]] }], state }.
 * 'stuck' is a barrier: the mouse could, the keyboard could not. 'failed' ends the journey.
 */
export async function journey(page, lines, { screenshots = false, audit = false } = {}) {
  const plan = lines.map((line) => (typeof line === 'string' ? parseStep(line) : line)), steps = [];
  const snap = async () => {
    const buf = await page.screenshot({ type: 'jpeg', quality: 75 }).catch(() => null);
    return buf ? `data:image/jpeg;base64,${buf.toString('base64')}` : undefined;
  };
  const patch = audit ? await (await import('./patch-loader.mjs')).loadPatchRules() : null;
  const auditRules = patch ? patch.accessibilityRules('audit', undefined).filter((r) => !NON_MUTATING.has(r)) : [];
  const seenKeys = new Set();
  const auditFindings = [];
  const initialAudit = audit ? await runPassiveAudit(page, patch, auditRules, seenKeys).catch(() => []) : undefined;
  if (initialAudit?.length) auditFindings.push(...initialAudit);
  let lastSig = audit ? await stateSignature(page) : '';
  for (const [idx, { verb, wanted, value: typed, text }] of plan.entries()) {
    const done = { step: text, state: 'ok', keys: 0, notes: [] };
    steps.push(done);
    const fail = (why) => { done.state = 'failed'; done.notes.push(['', why]); };
    if (verb === 'see') {
      let shown = false;
      for (const until = Date.now() + 6_000; !shown && Date.now() < until; shown || await sleep(200)) {
        for (const frame of page.frames()) shown ||= await frame.getByText(pattern(wanted)).filter({ visible: true }).count().catch(() => 0) > 0;
      }
      if (!shown) {
        fail('these words never showed on the page');
        if (screenshots) done.shot = await snap();
        break;
      }
      if (screenshots && idx === plan.length - 1) done.shot = await snap();
      continue;
    }
    if (verb === 'not-see') {
      let gone = false;
      for (const until = Date.now() + 3_000; !gone && Date.now() < until; gone || await sleep(150)) {
        let seen = false;
        for (const frame of page.frames()) seen ||= await frame.getByText(pattern(wanted)).filter({ visible: true }).count().catch(() => 0) > 0;
        gone = !seen;
      }
      if (!gone) {
        fail('these words stayed visible on the page');
        if (screenshots) done.shot = await snap();
        break;
      }
      if (screenshots && idx === plan.length - 1) done.shot = await snap();
      continue;
    }
    if (verb === 'key') {
      try {
        const key = wanted.toLowerCase() === 'space' ? ' ' : wanted;
        await page.keyboard.press(key);
        await settle(page);
        if (audit) {
          const sig = await stateSignature(page);
          if (sig !== lastSig) {
            lastSig = sig;
            const fresh = await runPassiveAudit(page, patch, auditRules, seenKeys).catch(() => []);
            if (fresh.length) { done.audit = fresh; auditFindings.push(...fresh); }
          }
        }
        if (screenshots && idx === plan.length - 1) done.shot = await snap();
      } catch (err) {
        fail(err.message.split('\n')[0]);
        if (screenshots) done.shot = await snap();
        break;
      }
      continue;
    }
    let target = null;
    for (const until = Date.now() + 5_000; !target && Date.now() < until; target || await sleep(250)) target = await locate(page, wanted, verb);
    const popup = [], onPopup = (p) => popup.push(p);
    page.context().on('page', onPopup);
    try {
      const { stop, keys, seen, trapped } = await reach(page, wanted, target);
      done.keys = keys;
      let works = false;
      if (stop) {
        done.notes.push(...await look(page, stop, async () => { done.keys += (await reach(page, wanted, target)).keys; }));
        if (!stop.name) done.notes.push(['4.1.2', 'has no name, so a screen reader cannot say what it is']);
        else if (verb === 'press' && !says(stop.name, wanted)) done.notes.push(['2.5.3', `is announced as ${JSON.stringify(stop.name.slice(0, 80))}, not by the words it shows`]);
        if (verb === 'press' && !CONTROLS.includes(stop.role)) done.notes.push(['4.1.2', 'is not announced as a button or link']);
        await aim(stop.handle);
        if (verb === 'fill') {
          if (stop.tag !== 'select') await page.keyboard.press('ControlOrMeta+A');
          await page.keyboard.type(typed);
          works = await holds(stop.handle, typed);
          if (!works) done.notes.push(['2.1.1', 'does not take what is typed']);
        } else {
          const ticks = /^(checkbox|radio|switch|menuitemcheckbox|menuitemradio)$/.test(stop.role);
          const chosen = stop.type === 'radio' && await stop.handle.evaluate((el) => el.checked); // the arrow keys have chosen it
          // The browser itself turns these keys into a click on its own controls; anything else has to listen for them.
          works = chosen;
          for (const key of chosen ? [] : ticks ? ['Space'] : ['Enter', 'Space']) {
            works = await answered(page, () => page.keyboard.press(key)) || stop.native;
            if (works) break;
          }
          if (!works) done.notes.push(['2.1.1', 'has focus, but Enter and Space do nothing']);
        }
      } else if (target) done.notes.push(trapped ? ['2.1.2', `is out of reach: Tab goes round ${seen} other control${seen === 1 ? '' : 's'} and never gets out`] : ['2.1.1', `cannot be reached: Tab went through all ${seen} controls`]);
      if (!works) {
        if (!target) {
          fail(stop ? 'the keyboard did nothing here' : `nothing on the page goes by these words, for the eye or for the keyboard (${seen} controls tried)`);
          if (screenshots) done.shot = await snap();
          break;
        }
        if (screenshots) done.shot = await snap();
        await aim(target.handle);
        const mouse = verb === 'fill'
          ? await target.handle.evaluate((el) => el.localName).then((tag) => (tag === 'select' ? target.handle.selectOption({ label: typed }, { timeout: 3_000 }) : target.handle.fill(typed, { timeout: 3_000 }))).then(() => holds(target.handle, typed), () => false)
          : await target.handle.hover({ timeout: 3_000 }).then(() => sleep(100)).then(() => answered(page, () => target.handle.click({ timeout: 3_000 })), () => false);
        if (!mouse) {
          fail('a mouse gets nowhere here either, so this is not a keyboard barrier');
          break;
        }
        done.state = 'stuck';
      }
      await settle(page);
      if (popup.length) { page = popup.at(-1); await settle(page); } // the journey goes on in the new window
      if (audit) {
        const sig = await stateSignature(page);
        if (sig !== lastSig) {
          lastSig = sig;
          const fresh = await runPassiveAudit(page, patch, auditRules, seenKeys).catch(() => []);
          if (fresh.length) { done.audit = fresh; auditFindings.push(...fresh); }
        }
      }
      if (screenshots && idx === plan.length - 1 && done.state === 'ok') done.shot = await snap();
    } catch (err) {
      fail(err.message.split('\n')[0]);
      if (screenshots) done.shot = await snap();
      break;
    } finally { page.context().off('page', onPopup); }
  }
  return { steps, state: steps.at(-1)?.state === 'failed' ? 'failed' : steps.some((s) => s.state === 'stuck') ? 'stuck' : 'ok', ...(audit && { initialAudit, auditFindings }) };
}

const formatAuditLines = (list, pad) => [
  ...list.slice(0, 5).map((f) => `${pad}${f.wcag} ${f.element} ${f.detail} (at ${f.selector})`),
  ...(list.length > 5 ? [`${pad}and ${list.length - 5} more`] : []),
];

export function report({ steps, state, initialAudit, auditFindings }, total) {
  const lines = [];
  if (initialAudit?.length) {
    lines.push(`     audit  Initial page (${initialAudit.length} finding${initialAudit.length === 1 ? '' : 's'})`, ...formatAuditLines(initialAudit, '              '));
  }
  for (const [i, s] of steps.entries()) {
    lines.push(`${String(i + 1).padStart(3)}  ${{ ok: 'ok   ', stuck: 'STUCK', failed: 'FAILED' }[s.state].padEnd(6)} ${s.step}${s.keys ? `  (${s.keys} key${s.keys === 1 ? '' : 's'} to get there)` : ''}${s.notes.map(([wcag, text]) => `\n              ${wcag ? `${wcag} ` : ''}${text}`).join('')}`);
    if (s.audit?.length) lines.push(...formatAuditLines(s.audit, '              audit: '));
  }
  const stuck = steps.filter((s) => s.state === 'stuck').length, first = steps.findIndex((s) => s.state === 'stuck') + 1, noted = steps.filter((s) => s.state === 'ok' && s.notes.length).length;
  const also = noted ? ` ${noted} step${noted === 1 ? '' : 's'} worked but ${noted === 1 ? 'has' : 'have'} a barrier noted.` : '';
  const a11yNote = auditFindings?.length ? ` ${auditFindings.length} accessibility finding${auditFindings.length === 1 ? '' : 's'} caught along the way.` : '';
  lines.push('', state === 'ok' ? `Done by keyboard alone, all ${total} steps.${also}${a11yNote}`
    : `${stuck ? `Without a mouse, people get stuck at step ${first} of ${total}. ${stuck} step${stuck === 1 ? '' : 's'} worked only with a mouse.${also}` : ''}${state === 'failed' ? `${stuck ? '\n' : ''}The journey ended at step ${steps.length} of ${total}, so what comes after it was not tried.` : ''}${a11yNote}`);
  return lines.join('\n');
}

/** Single-file HTML report for a keyboard journey, embedding screenshots of stuck/failed steps (or the final step). */
export function journeyHtml({ url, result, total, date = new Date() }) {
  const badge = (state) => ({ ok: 'ok', stuck: 'STUCK', failed: 'FAILED' }[state] ?? state);
  const stuck = result.steps.filter((s) => s.state === 'stuck').length;
  const a11yCount = result.auditFindings?.length ?? 0;
  const a11ySummary = a11yCount ? ` ${a11yCount} accessibility finding${a11yCount === 1 ? '' : 's'} caught along the way.` : '';
  const summary = (result.state === 'ok'
    ? `Done by keyboard alone, all ${total} steps.`
    : result.state === 'stuck'
      ? `Blocked without a mouse: ${stuck} step${stuck === 1 ? '' : 's'} of ${total} worked only with a mouse.`
      : `Journey stopped at step ${result.steps.length} of ${total}.`) + a11ySummary;
  const auditList = (list, heading) => (list?.length
    ? `<h3>${esc(heading)} (${list.length})</h3><ul>${list.map((f) => `<li><strong>${esc(f.wcag)}</strong> ${esc(f.element)} ${esc(f.detail)} <code>${esc(f.selector)}</code></li>`).join('')}</ul>`
    : '');
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Keyboard journey: ${esc(url)}</title>
<style>
:root { color-scheme: light; --ink: #1c1f26; --soft: #525866; --line: #d5d9e2; --ok: #0a6e31; --stuck: #b3005a; --failed: #9e1c1c; }
* { box-sizing: border-box; }
body { margin: 0; font: 1.0625rem/1.55 system-ui, sans-serif; color: var(--ink); background: #f5f6f9; }
main { max-width: 56rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 .5rem; }
h2 { font-size: 1.15rem; margin: 0; }
h3 { font-size: 1rem; margin: .75rem 0 .25rem; }
.summary { font-size: 1.2rem; font-weight: 600; margin: .75rem 0 1.5rem; }
article { background: #fff; border: 1px solid var(--line); border-radius: .5rem; padding: 1.1rem 1.25rem; margin: .75rem 0; }
.badge { display: inline-block; font: 700 .75rem/1 system-ui, sans-serif; padding: .3rem .5rem; border-radius: .25rem; color: #fff; margin-right: .5rem; vertical-align: middle; }
.ok { background: var(--ok); }
.stuck { background: var(--stuck); }
.failed { background: var(--failed); }
.meta { color: var(--soft); font-size: .9rem; margin: .35rem 0 0; }
ul { margin: .5rem 0 0; padding-left: 1.25rem; }
code { font-size: .875rem; }
figure { margin: .75rem 0 0; }
img { display: block; max-width: 100%; height: auto; border: 1px solid var(--line); }
</style>
</head>
<body>
<main>
<h1>Keyboard journey report</h1>
<p class="meta">${esc(url)} · ${esc(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}</p>
<p class="summary">${esc(summary)}</p>
${result.initialAudit?.length ? `<article>${auditList(result.initialAudit, 'Accessibility findings on initial page')}</article>` : ''}
${result.steps.map((s, i) => `<article>
<h2><span class="badge ${esc(s.state)}">${esc(badge(s.state))}</span>${i + 1}. ${esc(s.step)}</h2>
${s.keys ? `<p class="meta">${s.keys} key${s.keys === 1 ? '' : 's'} to get there</p>` : ''}
${s.notes.length ? `<ul>${s.notes.map(([wcag, text]) => `<li>${wcag ? `<strong>${esc(wcag)}</strong> ` : ''}${esc(text)}</li>`).join('')}</ul>` : ''}
${auditList(s.audit, 'New accessibility findings after this step')}
${s.shot ? `<figure><img src="${esc(s.shot)}" alt="Screenshot at step ${i + 1}: ${esc(s.step)}"></figure>` : ''}
</article>`).join('\n')}
</main>
</body>
</html>
`;
}

function parseJourneyArgs(argv) {
  const opts = { help: false, audit: false, storageState: '', headers: {}, rest: [] };
  for (let i = 0; i < argv.length; i += 1) {
    const arg = argv[i];
    if (!arg.startsWith('-')) { opts.rest.push(arg); continue; }
    const eq = arg.indexOf('='), flag = eq > 0 ? arg.slice(0, eq) : arg;
    if (flag === '--help' && eq < 0) { opts.help = true; continue; }
    if (flag === '--audit' && eq < 0) { opts.audit = true; continue; }
    if (flag === '--storage-state' || flag === '--header') {
      const value = eq > 0 ? arg.slice(eq + 1) : argv[++i];
      if (!value) throw new Error(`missing value for ${flag}`);
      if (flag === '--storage-state') opts.storageState = value;
      else {
        const colon = value.indexOf(':');
        if (colon <= 0) throw new Error(`invalid --header ${JSON.stringify(value)}; expected "Name: Value"`);
        opts.headers[value.slice(0, colon).trim()] = value.slice(colon + 1).trim();
      }
      continue;
    }
    throw new Error(`unknown option ${flag}; --help lists them`);
  }
  return opts;
}

/** The address a person typed: example.com and localhost:3000 work as they do in a browser. */
export const address = (typed) => (/^(https?|file|data|about):/i.test(typed) ? typed : `${/^(localhost|127\.0\.0\.1|\[::1\]|[\w.-]+\.localhost)([:/]|$)/i.test(typed) ? 'http' : 'https'}://${typed}`);

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  let opts;
  try { opts = parseJourneyArgs(process.argv.slice(2)); } catch (err) { console.error(err.message); process.exit(2); }
  if (opts.help) { console.log(readFileSync(new URL(import.meta.url), 'utf8').replace(/^#!.*\n/, '').split('\n//\n// When the keyboard')[0].replace(/^\/\/ ?/gm, '')); process.exit(0); }
  const [url, ...rest] = opts.rest;
  const lines = rest.length === 1 && existsSync(rest[0]) ? readFileSync(rest[0], 'utf8').split('\n').map((l) => l.trim()).filter((l) => l && !l.startsWith('#')) : rest;
  if (!url || !lines.length) { console.error("usage: node journey.mjs <url> [--audit] [--storage-state <file>] [--header 'Name: Value'] 'press Add to basket' 'fill Email=me@example.com' 'see Thank you'   (or a file with one step a line)"); process.exit(2); }
  let plan;
  try { plan = lines.map(parseStep); } catch (err) { console.error(err.message); process.exit(2); }
  const { chromium } = loadDep('playwright-core');
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport: process.env.PHONE ? { width: 390, height: 844 } : { width: 1280, height: 800 },
      locale: 'en-GB',
      ...(opts.storageState && { storageState: opts.storageState }),
      ...(Object.keys(opts.headers).length && { extraHTTPHeaders: opts.headers }),
    });
    const page = await context.newPage();
    const response = await page.goto(address(url), { waitUntil: 'load', timeout: 45_000 });
    if (response?.status() >= 400) throw new Error(`not tried: the page answered HTTP ${response.status()}`);
    await page.waitForTimeout(2_000); // late scripts and banners
    const result = await journey(page, plan, { screenshots: Boolean(process.env.HTML), audit: opts.audit });
    if (process.env.HTML) writeFileSync(process.env.HTML, journeyHtml({ url: address(url), result, total: plan.length }));
    if (process.env.JSON) writeFileSync(process.env.JSON, JSON.stringify({
      date: new Date().toISOString(),
      url: address(url),
      state: result.state,
      ...(opts.audit && { initialAudit: result.initialAudit, auditFindings: result.auditFindings }),
      steps: result.steps.map(({ shot, ...step }) => step),
    }, null, 2) + '\n');
    console.log(`\n== ${url}, keyboard only\n${report(result, plan.length)}`);
    process.exitCode = result.state === 'failed' ? 2 : (result.state === 'stuck' || (opts.audit && result.auditFindings?.length > 0)) ? 1 : 0;
  } catch (err) { console.error(err.message.split('\n')[0]); process.exitCode = 2; } finally { await browser.close(); }
}
