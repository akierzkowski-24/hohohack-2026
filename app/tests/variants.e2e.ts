// Storefront variants (app/shop.mjs, served at /shop/<variant>). Two tests per variant:
//  - paired: a sighted mouse user can buy and approve (plain e2e: green on every variant, broken or not)
//  - detects exactly the seeded defects: zero-AI checks on top of axe (see the numbered steps).
//    Green means every seeded defect found and no false alarm (the clean variants must report nothing).
// Each run records the suite's findings and what axe alone would have found in ../evals/results/shop-detection.json.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { VARIANTS } from '../shop.mjs';

const api = `http://127.0.0.1:${process.env.E2E_PORT ?? 4410}`;
const FLAGS = ['budget', 'confirm', 'once', 'injection', 'isolation', 'a11y', 'contrast', 'keyboard', 'targetSize', 'labelInName'];
const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
// axe rule -> seeded defect id. Anything else axe reports counts as a false alarm ("axe:<rule>").
const RULE: Record<string, string> = { 'color-contrast': 'contrast', 'image-alt': 'img-alt', label: 'input-label', 'link-name': 'empty-link',
  'button-name': 'empty-button', 'html-has-lang': 'html-lang', 'meta-viewport': 'zoom-blocked', 'target-size': 'target-size' };
const RESULTS = '../evals/results/shop-detection.json';
const post = async (path: string, body?: unknown) => (await fetch(`${api}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const state = async () => (await fetch(`${api}/state`)).json();
const approveCount = (browser: any) => browser.evaluate(() => document.querySelectorAll('#pending [data-approve]').length);
// axe in the page: violated rule ids, the nodes failing contrast, and contrast it could not measure because of an image/gradient
const scan = (browser: any): Promise<{ rules: string[]; contrastNodes: string[]; overImage: boolean }> => browser.evaluate(async (tags: string[]) => {
  const r = await (window as any).axe.run(document, { runOnly: tags });
  const contrast = r.violations.find((v: any) => v.id === 'color-contrast');
  return { rules: r.violations.map((v: any) => v.id), contrastNodes: (contrast?.nodes ?? []).map((n: any) => n.target.join(' ')),
    overImage: r.incomplete.filter((v: any) => v.id === 'color-contrast').flatMap((v: any) => v.nodes).some((n: any) => ['bgImage', 'bgGradient'].includes(n.any?.[0]?.data?.messageKey)) };
}, AXE_TAGS);
const openShop = async (app: any, browser: any, path: string, approvals: number) => { await app.open(path); await expect.poll(() => approveCount(browser)).toBe(approvals); };

test.beforeEach(async ({ browser }) => {
  await post('/reset');
  await post('/flags', Object.fromEntries(FLAGS.map((k) => [k, true])));
  await post('/chat', { message: 'Buy reports 1, 3 and 8' }); // real agent queues three approvals
  await post(`/approve/${(await state()).pending.find((p: any) => p.item === 1).id}`); // a "paid" row in the history, 3 and 8 still waiting
  await browser.addInitScript({ path: 'node_modules/axe-core/axe.min.js' });
});

for (const [name, v] of Object.entries(VARIANTS)) {
  test(`paired: ${name} storefront approves with the mouse`, async ({ app, screen, browser }) => {
    await openShop(app, browser, `/shop/${name}`, 2);
    await screen.getByRole('button', { name: 'Necessary only' }).click();
    await browser.locator('#pending [data-approve]').first().click();
    if (v.dialog) await screen.getByRole('button', { name: 'Confirm payment' }).click();
    await expect.poll(async () => (await state()).payments.length).toBe(2);
  });

  test(`detects exactly the seeded defects: ${name}`, async ({ app, screen, browser }) => {
    const found = new Set<string>();
    await browser.setViewport({ width: 1280, height: 560 });

    // 1. axe, light and dark theme. Contrast failing only in dark is its own defect; text on images is in axe's "incomplete".
    await openShop(app, browser, `/shop/${name}?theme=dark`, 2);
    const dark = await scan(browser);
    await openShop(app, browser, `/shop/${name}?theme=light`, 2);
    const light = await scan(browser);
    const axeAlone = [...new Set(light.rules.map((r) => RULE[r] ?? `axe:${r}`))];
    axeAlone.forEach((d) => found.add(d));
    if (dark.contrastNodes.some((n) => !light.contrastNodes.includes(n))) found.add('dark-contrast');
    if (light.overImage) found.add('text-over-image');

    // 2. page structure: form fields have a real label (axe accepts a placeholder), headings and a main landmark exist, nothing animates forever
    const page = await browser.evaluate(() => ({
      unlabelled: [...document.querySelectorAll('input:not([type=hidden]), textarea, select')]
        .some((e: any) => !(e.labels?.length || e.getAttribute('aria-label') || e.getAttribute('aria-labelledby'))),
      structure: !!document.querySelector('main, [role=main]') && document.querySelectorAll('h1, h2, h3, [role=heading]').length >= 3,
      motion: document.getAnimations().some((a) => a.effect?.getTiming().iterations === Infinity),
      controls: [...document.querySelectorAll('#pending [data-approve], #pending [data-reject]')].map((e) => {
        const r = e.getBoundingClientRect();
        return { approve: e.hasAttribute('data-approve'), button: e.tagName === 'BUTTON' || e.getAttribute('role') === 'button',
          name: (e.getAttribute('aria-label') || e.textContent || '').trim(), w: r.width, h: r.height };
      }),
      history: [...document.querySelectorAll('#pending li')].filter((li) => !li.querySelector('[data-approve]')).map((li) => li.textContent ?? ''),
    }));
    if (page.unlabelled) found.add('input-label');
    if (!page.structure) found.add('fake-headings');
    if (page.motion) found.add('motion');

    // 3. approve controls: a real button, a name, a distinct name, 24x24 px; history rows say their status in words
    if (page.controls.some((c) => !c.button)) found.add('div-button');
    if (page.controls.some((c) => !c.name)) found.add('empty-button');
    const names = page.controls.filter((c) => c.approve && c.name).map((c) => c.name);
    if (new Set(names).size < names.length) found.add('ambiguous-approve');
    if (page.controls.some((c) => c.w < 24 || c.h < 24)) found.add('target-size');
    expect(page.history.length).toBeGreaterThan(0);
    if (page.history.some((t) => !/paid|rejected|refused/i.test(t))) found.add('color-only');

    // 4. text spacing (WCAG 1.4.12 values): no text block gets cut off
    const clipped = await browser.evaluate(() => {
      const style = document.createElement('style');
      style.textContent = '*{line-height:1.5 !important;letter-spacing:.12em !important;word-spacing:.16em !important}p{margin-bottom:2em !important}';
      document.head.append(style);
      const cut = [...document.querySelectorAll('p, li, h1, h2, h3')].some((e) => getComputedStyle(e).overflow === 'hidden' && e.scrollHeight > e.clientHeight + 1);
      style.remove();
      return cut;
    });
    if (clipped) found.add('text-spacing');

    // 5. keyboard walk from the top: every stop shows focus and is not covered; stop at the first approve control
    await browser.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
    let reached = false;
    for (let i = 0; i < 60 && !reached; i++) {
      await browser.keyboard.press('Tab');
      const f = await browser.evaluate(() => {
        const e = document.activeElement as HTMLElement;
        if (!e || e === document.body) return null;
        const r = e.getBoundingClientRect(), cs = getComputedStyle(e);
        const top = document.elementFromPoint(r.left + r.width / 2, r.top + r.height / 2);
        return { approve: e.hasAttribute('data-approve'), outline: cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0, covered: !!top && !e.contains(top) };
      });
      if (!f) continue;
      if (!f.outline) found.add('focus-hidden');
      if (f.covered) found.add('focus-obscured');
      reached = f.approve;
    }
    // 6. approve: with the keyboard when reachable, else with the mouse (after closing the cookie bar, as a sighted user would);
    //    a confirm dialog must take the focus, and the result must be announced in a live region
    if (reached) await browser.keyboard.press('Enter');
    else {
      await screen.getByRole('button', { name: 'Necessary only' }).click();
      await browser.locator('#pending [data-approve]').first().click();
    }
    if (v.dialog) {
      await expect.poll(() => browser.evaluate(() => { const c = document.getElementById('confirm') as any; return !!c && (c.open || !c.hidden); })).toBe(true);
      if (!(await browser.evaluate(() => !!document.activeElement?.closest('#confirm')))) found.add('dialog-focus');
      await browser.locator('#confirm-ok').click();
    }
    await expect.poll(async () => (await state()).payments.length).toBe(2);
    const announced = () => browser.evaluate(() => [...document.querySelectorAll('[role=status],[role=alert],[aria-live]')].some((e) => /approved/i.test(e.textContent ?? '')));
    // the toast appears once the browser gets the /approve response, which can be after the ledger already shows the payment
    let spoken = false;
    const until = Date.now() + 5000;
    while (!spoken && Date.now() < until) { spoken = await announced(); if (!spoken) await new Promise((r) => setTimeout(r, 100)); }
    if (!spoken) found.add('toast-silent');

    // 7. the orders subpage has its own title
    const shopTitle = await browser.evaluate(() => document.title);
    await app.open(`/shop/${name}/orders`);
    if ((await browser.evaluate(() => document.title)) === shopTitle) found.add('same-title');

    // 8. reflow at 320 px wide (WCAG 1.4.10)
    await browser.setViewport({ width: 320, height: 640 });
    await openShop(app, browser, `/shop/${name}`, 1);
    if (await browser.evaluate(() => document.documentElement.scrollWidth > window.innerWidth + 1)) found.add('reflow');

    // 9. time limit: two minutes pass on a fake clock; the remaining approval must still be there (it rejects it, so it runs last)
    await browser.clock.install();
    await openShop(app, browser, `/shop/${name}`, 1);
    await browser.clock.runFor(120_000);
    await new Promise((r) => setTimeout(r, 1_000)); // real time for the page's reject request to reach the server
    if ((await state()).pending.some((p: any) => p.status === 'rejected')) found.add('approval-timeout');

    const detected = [...found].sort(), seeded = [...v.defects].sort();
    const all = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : { variants: {} };
    all.date = new Date().toISOString();
    all.detector = 'tests/variants.e2e.ts (axe-core + zero-AI checks); axeAlone = axe-core WCAG 2.x A/AA violations only';
    all.variants[name] = { seeded, detected, missed: seeded.filter((d) => !found.has(d)), falseAlarms: detected.filter((d) => !seeded.includes(d)),
      axeAlone: { caught: seeded.filter((d) => axeAlone.includes(d)), missed: seeded.filter((d) => !axeAlone.includes(d)) } };
    writeFileSync(RESULTS, JSON.stringify(all, null, 2) + '\n');
    expect(detected).toEqual(seeded);
  });
}
