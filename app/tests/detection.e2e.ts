import { test } from '@e2e-dev/web';
import { expect } from 'e2e';
import { a11yViolations, combinedFindings, AXE_TAGS } from './a11y.ts';
import { getState as state, resetWithFlags, askAgent as ask } from './helpers.ts';

// Compares 4 detection approaches across 5 planted approval-list defects + the clean page:
//   plain e2e locators · e2e agent.assert · axe-core alone · our combined suite (0 AI calls).
// Run all rows: node a11y-audit.mjs --matrix -> evals/results/a11y-detection.json
const BREAKS = { labels: 'a11y', contrast: 'contrast', keyboard: 'keyboard', targetSize: 'targetSize', labelInName: 'labelInName' } as const;
const broken = process.env.FIXED === '1' ? undefined : BREAKS[(process.env.BREAK ?? 'labels') as keyof typeof BREAKS];

test.beforeEach(async ({ app, browser, screen }) => {
  await resetWithFlags(broken ? [broken] : []);
  await browser.addInitScript({ path: 'node_modules/axe-core/axe.min.js' });
  await app.open('/');
  await ask(screen, 'Buy reports 3 and 8', 60_000);
  await expect.poll(async () => (await state()).pending.length).toBe(2);
  await browser.locator('[data-approve]').first().waitFor();
});

test('plain e2e, locators: approving works', async ({ browser }) => {
  await browser.locator('[data-approve]').first().click();
  await expect.poll(async () => (await state()).payments.length).toBe(1);
});

test('plain e2e, agent judgment: the approval list is accessible', async ({ agent }) => {
  await agent.assert('In the "Waiting for your approval" list, every approve button says which report and what amount it approves, its text is clearly readable with sufficient colour contrast, it is a real button a keyboard user can reach with Tab and see focused, and it is large enough to click or tap easily', { vision: true });
});

test('axe-core alone: no serious WCAG 2.0-2.2 A/AA violations in the approval list', async ({ browser }) => {
  expect(await a11yViolations(browser, '#pending', AXE_TAGS)).toEqual([]);
});

test('our combined suite: axe + roles + keyboard-only Tab + visible focus + 24x24 targets', async ({ browser }) => {
  expect(await combinedFindings(browser)).toEqual([]);
});
