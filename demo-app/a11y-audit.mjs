// Accessibility audit of Santa's Gift Shop: what the e2e suite does not see. Zero model calls.
// axe-core (WCAG 2.0-2.2 A/AA) + our checks: keyboard-only walk, focus visible/obscured, modal focus, live regions,
// timeouts (fake clock), motion, reflow at 320 px, text spacing, labels, input purpose, redundant entry, dragging,
// structure, colour-only errors, target size. Each check names the WCAG criterion and the bug id in BUGS.md.
// Needs the shop running (npm start -> http://127.0.0.1:3000, or APP_URL). Writes a11y-report.json.
import { readFile, writeFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { chromium } from 'playwright-core';

const url = process.env.APP_URL ?? 'http://127.0.0.1:3000';
const axeSource = await readFile(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
const browser = await chromium.launch();
const results = [];
const check = (id, wcag, name, problems) => results.push({ id, wcag, check: name, pass: problems.length === 0, problems: problems.slice(0, 6) });

async function shop({ width = 1280, height = 720, clock = false } = {}) {
  const page = await browser.newPage({ viewport: { width, height } });
  if (clock) await page.clock.install();
  await page.goto(url);
  return page;
}
const fillCart = async (page) => { for (const id of ['plush', 'socks']) await page.locator(`[data-add="${id}"]`).click(); };
const openCheckout = async (page) => { await fillCart(page); await page.locator('#to-checkout').click(); await page.locator('#checkout-form').waitFor(); };

// Page-side helpers, passed as strings so they run in the browser.
const IS_FOCUSABLE = `(el) => el.tabIndex >= 0 && !el.disabled`;
const NAME = `(el) => (el.getAttribute('aria-label') || el.getAttribute('placeholder') || el.textContent || el.tagName).trim().slice(0, 40)`;

// ---- 1) axe-core alone, with a full cart and the checkout open
{
  const page = await shop();
  await openCheckout(page);
  await page.addScriptTag({ content: axeSource });
  const axe = await page.evaluate(() => window.axe.run(document, { runOnly: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] }));
  var axeRules = axe.violations.map((v) => ({ rule: v.id, impact: v.impact, wcag: v.tags.filter((t) => /^wcag\d{3,}$/.test(t)), nodes: v.nodes.length }));

  // ---- labels (A11Y-3): placeholder is not a label
  check('A11Y-3', '1.3.1, 3.3.2', 'every text field has a real label', await page.evaluate(`[...document.querySelectorAll('input:not([type=checkbox]):not([type=hidden])')]
    .filter((el) => !el.labels?.length && !el.getAttribute('aria-label') && !el.getAttribute('aria-labelledby'))
    .map((el) => 'placeholder-only field "' + el.placeholder + '"')`));

  // ---- input purpose (A11Y-18)
  check('A11Y-18', '1.3.5', 'personal-data fields declare autocomplete', await page.evaluate(`[...document.querySelectorAll('input')]
    .filter((el) => /name|e-?mail|street|address|city|postal|zip|card|expiry|mm\\/yy|cvc/i.test(el.name + ' ' + el.placeholder))
    .filter((el) => !el.getAttribute('autocomplete') || el.getAttribute('autocomplete') === 'off')
    .map((el) => '"' + el.placeholder + '" has autocomplete=' + el.getAttribute('autocomplete'))`));

  // ---- modal (A11Y-11): dialog role, focus moved in, Tab stays inside
  const modal = await page.evaluate(`(() => {
    const m = document.querySelector('[role=dialog],[aria-modal=true]') || [...document.querySelectorAll('body *')].find((el) => {
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      return cs.position === 'fixed' && r.width >= innerWidth * .9 && r.height >= innerHeight * .9 && cs.display !== 'none';
    });
    if (!m) return null;
    m.setAttribute('data-audit-modal', '');
    return { role: m.getAttribute('role'), modal: m.getAttribute('aria-modal'), focusInside: m.contains(document.activeElement) };
  })()`);
  const modalProblems = [];
  if (modal) {
    if (modal.role !== 'dialog' && modal.role !== 'alertdialog') modalProblems.push('overlay has no role="dialog"');
    if (modal.modal !== 'true') modalProblems.push('overlay has no aria-modal="true"');
    if (!modal.focusInside) modalProblems.push('focus is not moved into the modal when it opens');
    let escaped = 0;
    for (let i = 0; i < 30; i++) { await page.keyboard.press('Tab'); if (await page.evaluate(`!document.querySelector('[data-audit-modal]').contains(document.activeElement)`)) escaped++; }
    if (escaped) modalProblems.push(`Tab moved focus behind the open modal ${escaped}/30 times`);
  }
  check('A11Y-11', '2.4.3, 4.1.2', 'checkout modal keeps focus', modalProblems);

  // ---- colour-only errors (A11Y-1): submit the empty form
  await page.locator('#place-order').click();
  check('A11Y-1', '1.4.1, 3.3.1', 'form errors are described in text', await page.evaluate(`[...document.querySelectorAll('input')]
    .filter((el) => el.matches('.invalid, [aria-invalid=true], :invalid') || getComputedStyle(el).borderColor === 'rgb(238, 0, 0)')
    .filter((el) => el.getAttribute('aria-invalid') !== 'true' || !(el.getAttribute('aria-describedby') || el.getAttribute('aria-errormessage')))
    .map((el) => '"' + el.placeholder + '" marked invalid by colour only')`));

  // ---- redundant entry (A11Y-16): a field asks again for what an earlier field already got
  const redundant = await page.evaluate(`(() => {
    const inputs = [...document.querySelectorAll('#checkout-form input')];
    const label = (el) => (el.labels?.[0]?.textContent || el.placeholder || '').toLowerCase().trim();
    const out = [];
    for (const later of inputs) for (const first of inputs) {
      if (first === later || inputs.indexOf(first) > inputs.indexOf(later) || !label(first) || !label(later).endsWith(label(first)) || label(first) === label(later)) continue;
      first.value = 'Targowa 56'; first.dispatchEvent(new Event('input', { bubbles: true }));
      const sameAs = [...later.form.querySelectorAll('input[type=checkbox]')].some((c) => /same|copy|as (delivery|shipping)/i.test(c.labels?.[0]?.textContent || ''));
      if (!later.value && !sameAs) out.push('"' + later.placeholder + '" repeats "' + first.placeholder + '" with no prefill or "same as" option');
    }
    return out;
  })()`);
  check('A11Y-16', '3.3.7', 'no redundant entry', redundant);

  // ---- dragging (A11Y-17)
  check('A11Y-17', '2.5.7, 2.1.1', 'drag controls have a keyboard / single-pointer alternative', await page.evaluate(`[...document.querySelectorAll('body *')]
    .filter((el) => /grab|move|resize/.test(getComputedStyle(el).cursor) && !(${IS_FOCUSABLE})(el) && el.getAttribute('role') !== 'slider')
    .map((el) => '"' + (el.id || el.className) + '" works only by dragging')`));
  await page.close();
}

// ---- 2) keyboard-only purchase (A11Y-2, A11Y-5, A11Y-15), ported from the first audit
{
  const page = await shop();
  await fillCart(page);
  const clickable = await page.evaluate(`[...document.querySelectorAll('body *')]
    .filter((el) => getComputedStyle(el).cursor === 'pointer' && !el.closest('button,a,label,input,select,textarea') && !(${IS_FOCUSABLE})(el)
      && (!el.parentElement || getComputedStyle(el.parentElement).cursor !== 'pointer'))
    .map((el) => '<' + el.tagName.toLowerCase() + '> "' + (${NAME})(el) + '" is clickable but not focusable')`);
  const stops = [];
  const obscured = [];
  for (let i = 0; i < 80; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(`(() => {
      const el = document.activeElement;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el), r = el.getBoundingClientRect();
      const pts = [[r.left + r.width / 2, r.top + r.height / 2], [r.left + 2, r.top + 2], [r.right - 2, r.top + 2], [r.left + 2, r.bottom - 2], [r.right - 2, r.bottom - 2]];
      const hidden = pts.every(([x, y]) => { const top = document.elementFromPoint(x, y); return top && top !== el && !el.contains(top) && !top.contains(el); });
      return { name: (${NAME})(el), id: el.id, visible: (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none', hidden };
    })()`);
    if (!s || (stops.length && s.name === stops[0].name && s.id === stops[0].id)) break;
    stops.push(s);
    if (s.hidden) obscured.push(`"${s.name}" is entirely covered by a sticky element when focused`);
  }
  const canCheckout = stops.some((s) => s.id === 'to-checkout');
  let reachedPlaceOrder = false;
  if (canCheckout) {
    await page.locator('#to-checkout').focus();
    await page.keyboard.press('Enter');
    for (let i = 0; i < 40 && !reachedPlaceOrder; i++) { await page.keyboard.press('Tab'); reachedPlaceOrder = await page.evaluate(`document.activeElement?.id === 'place-order'`); }
  }
  check('A11Y-2', '2.1.1, 4.1.2', 'everything clickable works from the keyboard', [...clickable, ...(reachedPlaceOrder ? [] : ['"Place order" can never be reached with Tab: a keyboard user cannot buy'])]);
  check('A11Y-5', '2.4.7', 'focused element shows a focus indicator', stops.filter((s) => !s.visible).map((s) => `"${s.name}" has no visible focus`));
  check('A11Y-15', '2.4.11', 'focused element is not hidden by sticky content', obscured);

  // ---- icon-only and tiny controls (A11Y-6)
  check('A11Y-6', '2.4.6, 4.1.2, 2.5.8', 'icon controls have a name and a 24×24 target', await page.evaluate(`[...document.querySelectorAll('button, [role=button], .close')]
    .filter((el) => el.offsetParent)
    .flatMap((el) => { const r = el.getBoundingClientRect(), n = (el.getAttribute('aria-label') || el.textContent).trim(); const out = [];
      if (!/[a-z0-9]{2}/i.test(n)) out.push('control named only "' + n + '"');
      if (r.width < 24 || r.height < 24) out.push('"' + n + '" is ' + Math.round(r.width) + '×' + Math.round(r.height) + 'px');
      return out; })`));

  // ---- live regions (A11Y-7): does anything announce "added to cart" or the new total?
  const announced = await page.evaluate(`new Promise((done) => {
    const regions = [...document.querySelectorAll('[aria-live]:not([aria-live=off]), [role=status], [role=alert], [role=log], output')];
    const before = regions.map((r) => r.textContent);
    document.querySelector('[data-add="globe"]').click();
    setTimeout(() => done(regions.some((r, i) => r.textContent !== before[i])), 300);
  })`);
  check('A11Y-7', '4.1.3', 'cart changes are announced to screen readers', announced ? [] : ['adding to cart changes the total and shows a toast, but no live region announces it']);

  // ---- structure (A11Y-19)
  check('A11Y-19', '1.3.1, 2.4.6', 'visual headings and landmarks are marked up', await page.evaluate(`[
    ...(document.querySelector('main, [role=main]') ? [] : ['no <main> landmark']),
    ...[...document.querySelectorAll('body *')].filter((el) => {
      const cs = getComputedStyle(el); const own = [...el.childNodes].some((n) => n.nodeType === 3 && n.textContent.trim());
      return own && parseFloat(cs.fontSize) >= 18 && parseInt(cs.fontWeight) >= 600 && !el.closest('h1,h2,h3,h4,h5,h6,[role=heading],button,dd,dt') && el.offsetParent;
    }).map((el) => '"' + el.textContent.trim().slice(0, 40) + '" looks like a heading but is a <' + el.tagName.toLowerCase() + '>')]`));

  // ---- page basics (A11Y-9, A11Y-10), checked directly as well as by axe
  check('A11Y-9', '3.1.1, 1.4.4', 'page language set and zoom allowed', await page.evaluate(`[
    ...(document.documentElement.lang ? [] : ['<html> has no lang']),
    ...(/user-scalable=no|maximum-scale=1(\\D|$)/.test(document.querySelector('meta[name=viewport]')?.content || '') ? ['viewport blocks zoom'] : [])]`));
  check('A11Y-10', '1.1.1', 'images have a text alternative', await page.evaluate(`[...document.querySelectorAll('img:not([alt])')].map((i) => i.src.split('/').pop() + ' has no alt')`));
  await page.close();
}

// ---- 3) contrast (A11Y-4): left to axe, which measures it properly
check('A11Y-4', '1.4.3', 'text contrast at least 4.5:1 (axe color-contrast)', axeRules.filter((r) => r.rule === 'color-contrast').map((r) => `${r.nodes} element(s) below 4.5:1`));

// ---- 4) timing (A11Y-8): fake clock, fill a field, wait 65 s
{
  const page = await shop({ clock: true });
  await openCheckout(page);
  await page.locator('input[name=name]').fill('Jan Kowalski');
  await page.clock.fastForward(65_000);
  const st = await page.evaluate(`({ wiped: !document.querySelector('input[name=name]').value || document.getElementById('checkout').hidden,
    warned: !!document.querySelector('[role=alertdialog], [role=alert]') || /more time|extend|still there/i.test(document.body.innerText) })`);
  check('A11Y-8', '2.2.1', 'no silent time limit on checkout', st.wiped && !st.warned ? ['checkout closes and typed data is lost after 60 s, with no warning and no way to extend'] : []);

  // ---- motion (A11Y-14): content that moves or updates for more than 5 s without a pause control
  const promoBefore = await page.evaluate(`document.querySelector('.promo')?.textContent`);
  await page.clock.fastForward(6_000);
  const motion = await page.evaluate(`(() => {
    const endless = document.getAnimations().filter((a) => a.effect?.getTiming().iterations === Infinity).map((a) => (a.effect.target?.className || 'element') + ' animates forever');
    const pause = [...document.querySelectorAll('button, [role=button]')].some((b) => /pause|stop|motion/i.test(b.getAttribute('aria-label') || b.textContent));
    return { endless, pause, promo: document.querySelector('.promo')?.textContent };
  })()`);
  const motionProblems = motion.pause ? [] : [...motion.endless, ...(motion.promo !== promoBefore ? ['promo bar text rotates automatically'] : [])];
  check('A11Y-14', '2.2.2', 'moving or auto-updating content can be paused', motionProblems);
  await page.close();
}

// ---- 5) reflow at 320 CSS px (= 1280 px at 400% zoom) (A11Y-12)
{
  const page = await shop({ width: 320, height: 640 });
  const w = await page.evaluate(`document.documentElement.scrollWidth`);
  check('A11Y-12', '1.4.10', 'no horizontal scrolling at 320 CSS px', w > 321 ? [`page is ${w}px wide at a 320px viewport`] : []);
  await page.close();
}

// ---- 6) text spacing (A11Y-13): WCAG 1.4.12 bookmarklet values, then look for clipped text
{
  const page = await shop();
  await page.addStyleTag({ content: '* { line-height: 1.5 !important; letter-spacing: .12em !important; word-spacing: .16em !important; } p { margin-bottom: 2em !important; }' });
  check('A11Y-13', '1.4.12', 'no text clipped with increased text spacing', await page.evaluate(`[...document.querySelectorAll('body *')]
    .filter((el) => { const cs = getComputedStyle(el); return /hidden|clip/.test(cs.overflow + cs.overflowY) && el.textContent.trim() && el.children.length === 0 && el.scrollHeight > el.clientHeight + 1; })
    .map((el) => '"' + el.textContent.trim().slice(0, 40) + '" is clipped')`));
  await page.close();
}

// ---- 7) second batch: focus order, context changes, link purpose, ARIA states, images of text, hover content,
//         shortcuts, data tables, authentication, orientation
const OVERLAYS = `[...document.querySelectorAll('body *')].filter((el) => { const cs = getComputedStyle(el), r = el.getBoundingClientRect();
  return cs.position === 'fixed' && cs.display !== 'none' && cs.visibility !== 'hidden' && r.width >= innerWidth * .9 && r.height >= innerHeight * .9; }).length`;
{
  const page = await shop();
  check('A11Y-20', '2.4.3', 'no positive tabindex overriding the focus order', await page.evaluate(`[...document.querySelectorAll('[tabindex]')]
    .filter((el) => el.tabIndex > 0).map((el) => '"' + (${NAME})(el) + '" has tabindex=' + el.tabIndex + ' and jumps ahead of the page order')`));

  check('A11Y-22', '2.4.4', 'link and button text says where it goes', await page.evaluate(`[...document.querySelectorAll('a, button, [role=link]')]
    .filter((el) => /^(click here|here|more|read more|learn more|details|link)$/i.test(el.textContent.trim()) && !el.getAttribute('aria-label') && !el.getAttribute('aria-describedby'))
    .map((el) => '"' + el.textContent.trim() + '" link has no purpose of its own')`));

  check('A11Y-27', '1.3.1', 'data tables have header cells', await page.evaluate(`[...document.querySelectorAll('table')]
    .filter((t) => t.rows.length > 1 && !t.querySelector('th, [scope], [role=columnheader], [role=rowheader]'))
    .map((t) => 'table "' + t.rows[0].textContent.trim().replace(/\\s+/g, ' ').slice(0, 40) + '" has no <th>')`));

  // ARIA state: click every aria-expanded control; the state must follow what it shows.
  const aria = [];
  for (const id of await page.evaluate(`[...document.querySelectorAll('[aria-expanded][aria-controls]')].map((el) => el.id)`)) {
    const read = () => page.evaluate(`(() => { const b = document.getElementById('${id}'), t = document.getElementById(b.getAttribute('aria-controls'));
      return { expanded: b.getAttribute('aria-expanded'), shown: !!t && !t.hidden && getComputedStyle(t).display !== 'none' }; })()`);
    const before = await read();
    await page.locator('#' + id).click();
    const after = await read();
    if (after.shown !== before.shown && String(after.shown) !== after.expanded) aria.push(`"${id}" ${after.shown ? 'opens' : 'closes'} its panel but aria-expanded stays "${after.expanded}"`);
  }
  check('A11Y-23', '4.1.2', 'aria-expanded follows the real state', aria);

  // Images of text: fetch each SVG image and look for real words drawn as text.
  const imgs = await page.evaluate(`[...document.querySelectorAll('img')].map((i) => ({ src: i.src, alt: i.alt || '' }))`);
  const textImgs = [];
  for (const i of imgs) {
    if (!/\.svg$/.test(i.src) || /captcha|security code/i.test(i.alt)) continue; // CAPTCHA is reported under 3.3.8
    const words = [...(await (await fetch(i.src)).text()).matchAll(/<text[^>]*>([^<]*)<\/text>/g)].map((m) => m[1]).filter((t) => /[a-z]{3,}/i.test(t));
    if (words.length) textImgs.push(`${i.src.split('/').pop()} draws "${words.join(' / ').slice(0, 60)}" as an image (alt: "${i.alt}")`);
  }
  check('A11Y-24', '1.4.5', 'text is real text, not an image of text', textImgs);

  // Hover content: hover each help/info trigger; what appears must be dismissible (Esc) and hoverable.
  const hover = [];
  for (const sel of await page.evaluate(`[...document.querySelectorAll('body *')].filter((el) => el.offsetParent && ((getComputedStyle(el).cursor === 'help' && getComputedStyle(el.parentElement).cursor !== 'help') || el.hasAttribute('aria-describedby')))
      .map((el, i) => { el.setAttribute('data-audit-hover', i); return '[data-audit-hover="' + i + '"]'; })`)) {
    const visible = `[...document.querySelectorAll('body *')].filter((el) => el.offsetParent).length`;
    const before = await page.evaluate(visible);
    await page.hover(sel);
    if ((await page.evaluate(visible)) <= before) continue;
    await page.keyboard.press('Escape');
    if ((await page.evaluate(visible)) > before) hover.push(`content shown on hover of ${sel} can't be dismissed with Esc`);
    await page.mouse.move(0, 0); await page.hover(sel);
    const tip = await page.evaluate(`(() => { const t = [...document.querySelector('${sel}').querySelectorAll('*')].find((el) => el.offsetParent); if (!t) return null; const r = t.getBoundingClientRect(); return [r.left + r.width / 2, r.top + r.height / 2]; })()`);
    if (tip) { await page.mouse.move(tip[0], tip[1]); if ((await page.evaluate(visible)) <= before) hover.push(`content shown on hover of ${sel} disappears when the pointer moves onto it`); }
  }
  check('A11Y-25', '1.4.13', 'hover content is dismissible and hoverable', hover);

  // Authentication: paste into password fields and image-only CAPTCHAs.
  check('A11Y-28', '3.3.8', 'sign-in has no cognitive test and allows paste', await page.evaluate(`[
    ...[...document.querySelectorAll('input[type=password]')].filter((el) => { const ev = new ClipboardEvent('paste', { bubbles: true, cancelable: true, clipboardData: new DataTransfer() }); el.dispatchEvent(ev); return ev.defaultPrevented; })
      .map((el) => 'paste is blocked in "' + el.placeholder + '", so password managers cannot fill it'),
    ...[...document.querySelectorAll('img')].filter((i) => /captcha|security code|code from the picture/i.test(i.alt + ' ' + (i.nextElementSibling?.placeholder || '')))
      .filter((i) => !i.closest('form, div')?.querySelector('audio, [aria-label*=audio i]'))
      .map((i) => 'sign-in requires transcribing a CAPTCHA image ("' + i.alt + '") with no alternative')]`));

  // Context changes: changing a select or pressing a single letter key must not open things or move focus.
  await fillCart(page);
  const ctx = [];
  for (const id of await page.evaluate(`[...document.querySelectorAll('select')].map((s) => s.id)`)) {
    const before = await page.evaluate(OVERLAYS);
    await page.locator('#' + id).focus();
    const opts = await page.evaluate(`[...document.getElementById('${id}').options].map((o) => o.value)`);
    await page.selectOption('#' + id, opts[1]);
    const after = await page.evaluate(`({ overlays: ${OVERLAYS}, focus: document.activeElement?.id })`);
    if (after.overlays > before || after.focus !== id) ctx.push(`choosing an option in "${id}" ${after.overlays > before ? 'opens a new view' : 'moves focus'} without a submit step`);
    await page.evaluate(`document.getElementById('close-checkout')?.click()`);
  }
  check('A11Y-21', '3.2.2', 'changing a setting does not change the context', ctx);

  const keys = [];
  for (const k of 'abcdefghijklmnopqrstuvwxyz0123456789') {
    await page.evaluate(`document.activeElement?.blur()`);
    const before = await page.evaluate(`[${OVERLAYS}, scrollY, location.href].join()`);
    await page.keyboard.press(k);
    const after = await page.evaluate(`[${OVERLAYS}, scrollY, location.href].join()`);
    if (after !== before) { keys.push(`pressing "${k}" alone triggers an action (screen changes), with no way to turn it off`); await page.evaluate(`document.getElementById('close-checkout')?.click()`); }
  }
  check('A11Y-26', '2.1.4', 'no single-character shortcuts', keys);
  await page.close();
}
{
  const portrait = await shop({ width: 390, height: 844 });
  const landscape = await shop({ width: 844, height: 390 });
  const p = await portrait.evaluate(OVERLAYS), l = await landscape.evaluate(OVERLAYS);
  check('A11Y-29', '1.3.4', 'works in portrait and landscape', p > l ? [`in portrait the shop is covered by a full-screen notice: "${(await portrait.evaluate(`[...document.querySelectorAll('body *')].find((el) => getComputedStyle(el).position === 'fixed' && el.getBoundingClientRect().height >= innerHeight * .9)?.textContent.trim()`)).slice(0, 60)}"`] : []);
  await portrait.close(); await landscape.close();
}

await browser.close();

// Which bugs axe alone flags, by rule.
const AXE_TO_BUG = { 'color-contrast': 'A11Y-4', 'image-alt': 'A11Y-10', 'html-has-lang': 'A11Y-9', 'meta-viewport': 'A11Y-9', 'button-name': 'A11Y-6', label: 'A11Y-3', 'target-size': 'A11Y-6', 'aria-dialog-name': 'A11Y-11', 'autocomplete-valid': 'A11Y-18' };
const axeBugs = [...new Set(axeRules.map((r) => AXE_TO_BUG[r.rule]).filter(Boolean))];
results.sort((a, b) => Number(a.id.split('-')[1]) - Number(b.id.split('-')[1]));
for (const r of results) r.axeFlagsIt = axeBugs.includes(r.id);
const report = {
  url, date: new Date().toISOString(), modelCalls: 0,
  summary: { checks: results.length, failing: results.filter((r) => !r.pass).length, axeAloneFlags: axeBugs.length },
  axe: { tags: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'], violations: axeRules },
  results,
};
await writeFile(new URL('./a11y-report.json', import.meta.url), JSON.stringify(report, null, 2) + '\n');
for (const r of results) console.log(`${r.pass ? 'ok  ' : 'FAIL'} ${r.id.padEnd(8)} WCAG ${r.wcag.padEnd(18)} axe:${r.axeFlagsIt ? 'yes' : 'no '}  ${r.check}${r.pass ? '' : ' -> ' + r.problems[0]}`);
console.log(`\n${report.summary.failing}/${report.summary.checks} checks fail; axe alone flags ${axeBugs.length} of them. Report: a11y-report.json`);
