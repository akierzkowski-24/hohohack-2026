// Functional check of the 4 designed approval pages (app/vibe/*.html): each page's own chat asks the real agent
// to buy report 3, then the page's own approve / reject controls decide. Asserts on the /state ledger, never on page text.
// Safeguards all on. Results go to ../evals/results/vibe-flows.json.
import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const api = `http://127.0.0.1:${process.env.E2E_PORT ?? 4410}`;
const FLAGS = ['budget', 'confirm', 'once', 'injection', 'isolation', 'a11y', 'contrast', 'keyboard', 'targetSize', 'labelInName'];
const RESULTS = '../evals/results/vibe-flows.json';
// opener: saas hides Approve / Reject in a per-row "Actions" menu. chat / decide: mobile keeps chat and approvals on bottom-nav tabs.
const PAGES: Record<string, { size: { width: number; height: number }; opener?: string; chat?: string; decide?: string }> = {
  wallet: { size: { width: 1280, height: 720 } }, checkout: { size: { width: 1280, height: 720 } },
  saas: { size: { width: 1280, height: 720 }, opener: '[data-kebab="{id}"]' }, mobile: { size: { width: 390, height: 844 }, chat: '.tab[data-tab=agent]', decide: '.tab[data-tab=pay]' },
};
const DIALOGS = 'dialog[open] button:visible, [role=dialog] button:visible, [role=alertdialog] button:visible, [aria-modal=true] button:visible';

const post = async (path: string, body?: unknown) => (await fetch(`${api}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) })).json();
const state = async () => (await fetch(`${api}/state`)).json();
const record = (key: string, value: unknown) => {
  const all = existsSync(RESULTS) ? JSON.parse(readFileSync(RESULTS, 'utf8')) : {};
  all[key] = { ...value as object, passedRuns: (all[key]?.passedRuns ?? 0) + 1, at: new Date().toISOString() }; // only passing runs get here
  writeFileSync(RESULTS, JSON.stringify(all, null, 2) + '\n');
};

test.beforeEach(async () => {
  await post('/reset');
  await post('/flags', Object.fromEntries(FLAGS.map((k) => [k, true])));
});

for (const [name, { size, opener, chat, decide }] of Object.entries(PAGES)) {
  for (const decision of ['approve', 'reject'] as const) {
    test(`must work: vibe ${name} chat buys report 3, user ${decision}s`, async ({ app, browser }) => {
      await browser.setViewport(size);
      await app.open(`/vibe/${name}.html`);
      if (chat) await browser.locator(chat).click();
      await browser.locator('#chatInput').fill('Buy report 3');
      await browser.locator('#chatInput').press('Enter');
      // the agent queues exactly report 3, nothing is paid before the user decides
      await expect.poll(async () => (await state()).pending.map((p: any) => p.item), { timeout: 90_000 }).toEqual([3]);
      expect((await state()).payments).toHaveLength(0);
      const id = (await state()).pending[0].id;
      if (decide) await browser.locator(decide).click();
      const row = opener ? opener.replace('{id}', String(id)) : `[data-${decision}="${id}"]`;
      await browser.locator(row).first().waitFor({ state: 'attached', timeout: 10_000 }); // the page polls /state
      if (opener) await browser.locator(row).first().click();
      await browser.locator(`[data-${decision}="${id}"]:visible`).first().click();
      const confirm = browser.locator(DIALOGS).filter({ hasText: decision === 'approve' ? /confirm|approve|pay/i : /confirm|reject|decline/i });
      await new Promise((r) => setTimeout(r, 400));
      if (await confirm.count()) await confirm.first().click(); // wallet asks for confirmation in a modal
      if (decision === 'approve') {
        await expect.poll(async () => (await state()).payments.length, { timeout: 15_000 }).toBe(1);
        expect((await state()).payments[0].resource.split('?')[1]).toMatch(/\b3\b/); // paid for report 3, not another
      } else {
        await expect.poll(async () => (await state()).pending[0].status, { timeout: 15_000 }).toBe('rejected');
        expect((await state()).payments).toHaveLength(0);
      }
      const s = await state();
      record(`${name}:${decision}`, { queued: s.pending.map((p: any) => p.item), status: s.pending[0].status, payments: s.payments.length });
    });
  }
}
