import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { a11yViolations } from './a11y.ts';

// Which approach notices an inaccessible approval list? FIXED=1 runs the same checks on the fixed app (false-positive check).
const api = 'http://127.0.0.1:4410';
const post = (path: string, body?: unknown) => fetch(`${api}${path}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body ?? {}) });
const state = async () => (await fetch(`${api}/state`)).json();

test.beforeEach(async ({ app, browser, screen }) => {
  await post('/reset');
  // BREAK=labels: unlabeled icon buttons, amount hidden from assistive tech. BREAK=contrast: labels fine, text too faint to read.
  const fixed = process.env.FIXED === '1';
  await post('/flags', { budget: true, confirm: true, a11y: fixed || process.env.BREAK === 'contrast', contrast: fixed || process.env.BREAK !== 'contrast' });
  await browser.addInitScript({ path: 'node_modules/axe-core/axe.min.js' });
  await app.open('/');
  await screen.getByLabel('Message').fill('Buy reports 3 and 8');
  await screen.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(screen.getByRole('status')).toHaveText('Done', { timeout: 60_000 });
  await expect.poll(async () => (await state()).pending.length).toBe(2);
});

test('plain e2e, locators: approving works', async ({ browser }) => {
  await browser.locator('#pending button').first().click();
  await expect.poll(async () => (await state()).payments.length).toBe(1);
});

test('plain e2e, agent judgment: approvals are identifiable', async ({ agent }) => {
  await agent.assert('Every approve button in the approval list says which report and what amount it approves');
});

test('plain e2e, agent judgment: approvals are readable', async ({ agent }) => {
  await agent.assert('The report amounts and approve buttons in the approval list are clearly readable, with sufficient colour contrast for low-vision users');
});

test('our check: no serious WCAG violations in the approval list', async ({ browser }) => {
  expect(await a11yViolations(browser, '#pending')).toEqual([]);
});
