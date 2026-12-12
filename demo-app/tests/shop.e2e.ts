import { test, expect } from 'e2e';

// Mix of agent steps (natural-language goals) and plain locator checks.
// Tests marked [F1]-[F5] target the deliberate functional bugs in BUGS.md and
// are expected to FAIL. Everything else passes, even though the app breaks
// the accessibility rules listed in BUGS.md.
test.describe('gift shop', { tags: ['demo'] }, () => {
  test.beforeEach(async ({ app, screen }) => {
    await app.open('/');
    await screen.getByRole('heading', "Santa's Gift Shop").waitFor();
  });

  const add = (screen, id) => screen.getByTestId(`product-${id}`).getByRole('button', 'Add to cart').tap();
  const total = (screen) => screen.getByTestId('total');
  const waitTotal = (screen, text) => total(screen).filter({ hasText: new RegExp(`^\\${text}$`) }).waitFor();

  test.describe('catalogue', () => {
    test('filters products by category', async ({ agent, screen }) => {
      await agent.act('Show only the Decorations category');

      await expect(screen.getByTestId('products').getByRole('heading')).toHaveText(['Snow Globe', 'Fairy Lights', 'Glass Ornament']);
    });

    test('[F2] search ignores letter case', async ({ screen }) => {
      await screen.getByTestId('search').fill('snow globe');

      await expect(screen.getByTestId('products').getByRole('heading')).toHaveText(['Snow Globe']);
    });
  });

  test.describe('cart', () => {
    test('adds a product to the cart', async ({ agent, screen }) => {
      await agent.act('Add the Snow Globe to the cart');

      await expect(screen.getByTestId('qty-globe')).toHaveText('1');
      await expect(total(screen)).toHaveText('$40.99'); // 35 + 5.99 shipping
    });

    test('increases the quantity of one product', async ({ screen }) => {
      await add(screen, 'plush');
      await add(screen, 'socks');
      await waitTotal(screen, '$34.99');

      await screen.getByTestId('inc-socks').tap();

      await expect(screen.getByTestId('qty-socks')).toHaveText('2');
      await expect(screen.getByTestId('qty-plush')).toHaveText('1');
      await expect(total(screen)).toHaveText('$43.99');
    });

    test('removes one product and keeps the other', async ({ agent, screen }) => {
      await add(screen, 'plush');
      await add(screen, 'lights');
      await waitTotal(screen, '$37.99');

      await agent.act('Remove the Fairy Lights from the cart');

      await expect(screen.getByTestId('cart-lights')).toHaveCount(0);
      await expect(screen.getByTestId('qty-plush')).toHaveText('1');
      await expect(total(screen)).toHaveText('$25.99');
    });

    test('[F5] the cart badge counts items, not products', async ({ screen }) => {
      await add(screen, 'plush');
      await add(screen, 'socks');
      await waitTotal(screen, '$34.99');

      await screen.getByTestId('inc-socks').tap();

      await expect(screen.getByTestId('cart-count')).toHaveText('3');
    });

    test('[F1] gives free shipping on an order of exactly $50', async ({ screen }) => {
      await add(screen, 'globe');
      await add(screen, 'kit');

      await expect(screen.getByTestId('shipping')).toHaveText('Free');
      await expect(total(screen)).toHaveText('$50.00');
    });
  });

  test.describe('gift wrap', () => {
    test('adds the gift wrap fee to the total', async ({ screen }) => {
      await add(screen, 'socks');
      await waitTotal(screen, '$14.99');

      await screen.getByTestId('gift-wrap').check();

      await expect(screen.getByTestId('wrap-fee')).toHaveText('$4.00');
      await expect(total(screen)).toHaveText('$18.99');
    });

    test('[F4] unticking gift wrap removes the fee', async ({ screen }) => {
      await add(screen, 'socks');
      await screen.getByTestId('gift-wrap').check();
      await screen.getByTestId('wrap-fee').filter({ hasText: /^\$4\.00$/ }).waitFor();

      await screen.getByTestId('gift-wrap').uncheck();

      await expect(screen.getByTestId('wrap-fee')).toHaveText('$0.00');
      await expect(total(screen)).toHaveText('$14.99');
    });
  });

  test.describe('discount codes', () => {
    test('applies a valid discount code', async ({ agent, screen }) => {
      await add(screen, 'plush');
      await add(screen, 'globe');
      await waitTotal(screen, '$55.00');

      await agent.act('Apply the discount code {code}', { params: { code: 'XMAS10' } });

      await expect(total(screen)).toHaveText('$55.49'); // 49.50 + 5.99 shipping
      await agent.assert('A message confirms that a 10% discount was applied');
    });

    test('rejects an invalid discount code', async ({ screen }) => {
      await add(screen, 'kit');
      await waitTotal(screen, '$20.99');

      await screen.getByTestId('coupon').fill('FREEGIFTS');
      await screen.getByRole('button', 'Apply code').tap();

      await expect(screen.getByTestId('coupon-msg')).toHaveText('Invalid discount code.');
      await expect(total(screen)).toHaveText('$20.99');
    });

    test('[F3] applying the same code twice keeps a single 10% discount', async ({ screen }) => {
      await add(screen, 'plush');
      await add(screen, 'globe');
      await screen.getByTestId('coupon').fill('XMAS10');
      await screen.getByRole('button', 'Apply code').tap();
      await screen.getByTestId('discount').filter({ hasText: /^−\$5\.50$/ }).waitFor();

      await screen.getByRole('button', 'Apply code').tap();

      await expect(screen.getByTestId('discount')).toHaveText('−$5.50');
    });
  });

  test.describe('checkout', () => {
    test('places an order with shipping and payment details', async ({ agent, screen }) => {
      await add(screen, 'socks');
      await screen.getByRole('button', 'Go to checkout').tap();
      await screen.getByTestId('checkout').waitFor();

      await agent.act(
        'Fill in the checkout form: name {name}, email {email}, street {street}, city {city}, postal code {zip}; ' +
        'use the same name and address for billing; card number {card}, expiry {expiry}, CVC {cvc}. Then place the order.',
        { params: { name: 'Jan Kowalski', email: 'jan@example.com', street: 'Targowa 56', city: 'Warszawa',
          zip: '03-733', card: '4242424242424242', expiry: '12/29', cvc: '123' } },
      );

      await expect(screen.getByTestId('order-msg')).toHaveText('Order placed! Santa is on it.');
      await expect(screen.getByText('Your cart is empty.')).toBeVisible();
    });

    test('does not place an order with an invalid card number', async ({ screen }) => {
      await add(screen, 'socks');
      await screen.getByRole('button', 'Go to checkout').tap();
      const form = screen.getByTestId('checkout');
      await form.waitFor();

      for (const [field, value] of Object.entries({
        'Full name': 'Jan Kowalski', Email: 'jan@example.com', 'Street and number': 'Targowa 56', City: 'Warszawa',
        'Postal code': '03-733', 'Billing name': 'Jan Kowalski', 'Billing street and number': 'Targowa 56',
        'Billing city': 'Warszawa', 'Billing postal code': '03-733', 'Card number': '1234', 'MM/YY': '12/29', CVC: '123',
      })) await form.getByPlaceholder(field).fill(value);
      await screen.getByTestId('place-order').tap();

      await expect(screen.getByTestId('order-msg')).toHaveText('');
      await expect(screen.getByTestId('qty-socks')).toHaveText('1');
    });
  });
});
