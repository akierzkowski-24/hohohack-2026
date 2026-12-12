import { test } from '@e2e-dev/web';
import { expect } from 'e2e';


test.beforeEach(async ({ app }) => {
  await app.open('/');
});

// What a typical suite checks: the purchase works. Green on the broken and the fixed shop.
test('plain e2e: add to cart and open checkout', async ({ screen }) => {
  await screen.locator('[data-add="plush"]').tap();
  await screen.getByRole('button', { name: 'Go to checkout' }).tap();
  await expect(screen.getByPlaceholder('Card number')).toBeVisible();
});

test('toBeAccessible: home', async ({ context }) => {
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

test('toBeAccessible: cart', async ({ screen, context }) => {
  await screen.locator('[data-add="plush"]').tap();
  await screen.locator('[data-add="socks"]').tap();
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

test('toBeAccessible: FAQ opened', async ({ screen, context }) => {
  await screen.locator('#faq-toggle').tap();
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

test('toBeAccessible: sign-in opened', async ({ screen, context }) => {
  await screen.getByRole('button', { name: 'Member prices' }).tap();
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

test('toBeAccessible: checkout', async ({ screen, context }) => {
  await screen.locator('[data-add="plush"]').tap();
  await screen.getByRole('button', { name: 'Go to checkout' }).tap();
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

test('toBeAccessible: checkout after a wrong submit', async ({ screen, context }) => {
  await screen.locator('[data-add="plush"]').tap();
  await screen.getByRole('button', { name: 'Go to checkout' }).tap();
  await screen.locator('#place-order').tap();
  await expect(context).toBeAccessible({ timeout: 10_000 });
});

// A11Y-8 (2.2.1): a time limit is not in the DOM until it fires, so the test moves the page's clock instead.
test('time limit: checkout keeps what was typed after two minutes', async ({ screen, context }) => {
  await context.clock.install();
  await screen.locator('[data-add="plush"]').tap();
  await screen.getByRole('button', { name: 'Go to checkout' }).tap();
  await screen.getByPlaceholder('Full name').fill('Ada Lovelace');
  await context.clock.fastForward('02:00');
  await expect(screen.getByPlaceholder('Full name')).toHaveValue('Ada Lovelace');
});
