import { expect } from 'e2e';
import { test as base } from '@e2e-dev/web';
import { keyboard } from '../../keyboard.mjs';

const test = base.extend({ keyboard });

test.describe('shopping without a mouse', () => {
  test.beforeEach(async ({ app }) => {
    await app.open('/');
  });

  test('opens the checkout', async ({ keyboard, screen }) => {
    await keyboard.journey(['press Add to cart', 'press Go to checkout']);

    await expect(screen.getByPlaceholder('Card number')).toBeVisible();
  });

  // Red on the broken shop: "Place order" is a <div> that only a mouse can use.
  test('buys a present', async ({ keyboard, screen }) => {
    await keyboard.journey([
      'press Add to cart', 'press Go to checkout',
      'fill Full name=Ada Nowak', 'fill Email=ada@example.com', 'fill Street and number=Prosta 1', 'fill City=Warszawa', 'fill Postal code=00-001',
      'fill Card number=4242424242424242', 'fill MM/YY=12/28', 'fill CVC=123',
      'press Place order',
    ]);

    await expect(screen.getByText('Order placed! Santa is on it.')).toBeVisible();
  });

  // Red on the broken shop, green on the fixed one: zero-fork accessibility audit on stock e2e.
  test('passes accessibility checks', async ({ keyboard }) => {
    await keyboard.audit();
  });
});
