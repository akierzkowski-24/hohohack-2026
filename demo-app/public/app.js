// Santa's Gift Shop. Deliberate bugs are marked F1-F5 (functional, e2e catches them) and
// A11Y-1..29 (accessibility, e2e passes); see ../BUGS.md.
const products = [
  { id: 'plush', name: 'Reindeer Plush', price: 20, cat: 'toys', desc: 'Soft and cuddly, with a velvet red nose.' },
  { id: 'globe', name: 'Snow Globe', price: 35, cat: 'decorations', desc: 'Shake for snow over a tiny village.' },
  { id: 'kit', name: 'Gingerbread Kit', price: 15, cat: 'food', desc: 'Bake and build your own house.' },
  { id: 'lights', name: 'Fairy Lights', price: 12, cat: 'decorations', desc: '10 m of warm white LEDs.' },
  { id: 'ornament', name: 'Glass Ornament', price: 8, cat: 'decorations', desc: 'Hand painted in Kraków.' },
  { id: 'socks', name: 'Elf Socks', price: 9, cat: 'toys', desc: 'One size fits all elves.' },
  { id: 'cocoa', name: 'Hot Cocoa Set', price: 14, cat: 'food', desc: 'Dark cocoa, marshmallows, cinnamon.' },
  { id: 'sleigh', name: 'Wooden Sleigh', price: 28, cat: 'toys', desc: 'Beech wood, made to last generations.' },
];
const byId = Object.fromEntries(products.map((p) => [p.id, p]));
const codes = { XMAS10: 0.1 };
const FREE_SHIPPING_FROM = 50;
const SHIPPING = 5.99;
const WRAP_FEE = 4;
const SESSION_MS = 60_000;
const DAYS = ['18 December', '19 December', '20 December', '21 December', '22 December', '23 December'];

const cart = {};      // id -> quantity
let discount = 0;     // fraction
let wrapFee = 0;
let category = 'all';
const $ = (id) => document.getElementById(id);
const money = (n) => `$${n.toFixed(2)}`;

function renderProducts() {
  const q = $('search').value.trim();
  const list = products.filter((p) =>
    (category === 'all' || p.cat === category) &&
    p.name.includes(q)); // F2: search is case-sensitive ("snow" finds nothing)
  $('no-results').hidden = list.length > 0;
  // A11Y-10: images have no alt text
  document.querySelector('.products').innerHTML = list.map((p) => `
    <li data-testid="product-${p.id}">
      <img src="/img/${p.id}.svg">
      <div class="body">
        <h3>${p.name}</h3>
        <p class="desc">${p.desc}</p>
        <div class="row">
          <p class="price">${money(p.price)}</p>
          <button class="btn-add" data-add="${p.id}">Add to cart</button>
        </div>
      </div>
    </li>`).join('');
}

function totals() {
  const subtotal = Object.entries(cart).reduce((s, [id, n]) => s + byId[id].price * n, 0);
  const off = subtotal * discount;
  // F1: should be >=, so an order of exactly $50 still pays shipping
  const shipping = subtotal === 0 || subtotal - off > FREE_SHIPPING_FROM ? 0 : SHIPPING;
  return { subtotal, off, shipping, wrap: wrapFee, total: subtotal - off + wrapFee + shipping };
}

function renderCart() {
  const ids = Object.keys(cart);
  $('empty').hidden = ids.length > 0;
  $('to-checkout').disabled = ids.length === 0;
  $('cart-count').textContent = ids.length; // F5: counts products, not items (2 socks + 1 plush shows 2)
  // A11Y-6: icon-only buttons with no accessible name, 18×18 px
  $('cart-items').innerHTML = ids.map((id) => `
    <li data-testid="cart-${id}">
      <span class="name">${byId[id].name}</span>
      <button class="icon" data-dec="${id}" data-testid="dec-${id}">−</button>
      <span data-testid="qty-${id}">${cart[id]}</span>
      <button class="icon" data-inc="${id}" data-testid="inc-${id}">+</button>
      <button class="icon" data-del="${id}" data-testid="del-${id}">✕</button>
    </li>`).join('');
  const t = totals();
  $('subtotal').textContent = money(t.subtotal);
  $('discount').textContent = t.off ? `−${money(t.off)}` : money(0);
  $('wrap-fee').textContent = money(t.wrap);
  $('shipping').textContent = t.shipping ? money(t.shipping) : 'Free';
  $('total').textContent = money(t.total);
  const left = FREE_SHIPPING_FROM - (t.subtotal - t.off);
  $('ship-bar').style.width = `${Math.min(100, ((t.subtotal - t.off) / FREE_SHIPPING_FROM) * 100)}%`;
  $('ship-hint').textContent = left > 0 ? `Add ${money(left)} more for free shipping.` : 'You get free shipping.';
}

// A11Y-7: "Added to cart" toast is not a live region and vanishes after 2 s.
let toastTimer;
function toast(text) {
  $('toast').textContent = text;
  $('toast').classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => $('toast').classList.remove('show'), 2000);
}

$('search').addEventListener('input', renderProducts);

document.querySelector('.tabs').addEventListener('click', (e) => {
  const cat = e.target.dataset.cat;
  if (!cat) return;
  category = cat;
  document.querySelectorAll('.tab').forEach((t) => t.classList.toggle('active', t === e.target));
  renderProducts();
});

document.querySelector('.products').addEventListener('click', (e) => {
  const id = e.target.dataset.add;
  if (!id) return;
  cart[id] = (cart[id] ?? 0) + 1;
  renderCart();
  toast(`${byId[id].name} added to cart`);
});

$('cart-items').addEventListener('click', (e) => {
  const { inc, dec, del } = e.target.dataset;
  if (inc) cart[inc] += 1;
  if (dec && --cart[dec] === 0) delete cart[dec];
  if (del) delete cart[del];
  renderCart();
});

$('gift-wrap').addEventListener('change', (e) => {
  if (e.target.checked) wrapFee = WRAP_FEE; // F4: unticking never removes the fee
  renderCart();
});

$('coupon-form').addEventListener('submit', (e) => {
  e.preventDefault();
  const code = $('coupon').value.trim().toUpperCase();
  if (codes[code]) {
    // F3: applying the same code again stacks the discount (10% -> 19%)
    discount = 1 - (1 - discount) * (1 - codes[code]);
    $('coupon-msg').textContent = `Code ${code} applied: ${codes[code] * 100}% off.`;
  } else {
    $('coupon-msg').textContent = 'Invalid discount code.';
  }
  renderCart();
});

// A11Y-14: the promo bar rotates every 4 s and cannot be paused.
const promos = ['Free shipping on orders from $50', 'Use code XMAS10 for 10% off', 'Gift wrap available for every order'];
let promo = 0;
setInterval(() => { promo = (promo + 1) % promos.length; $('promo-text').textContent = promos[promo]; }, 4000);

// A11Y-17: delivery day is chosen only by dragging the thumb; no keys, no buttons.
let dayIndex = 4;
function renderDay() {
  const track = $('day-slider').getBoundingClientRect().width - 20;
  $('day-thumb').style.left = `${(dayIndex / (DAYS.length - 1)) * Math.max(track, 0)}px`;
  $('day-label').textContent = `Delivery on ${DAYS[dayIndex]}`;
}
$('day-slider').addEventListener('pointerdown', (e) => {
  const slider = $('day-slider');
  const move = (ev) => {
    const r = slider.getBoundingClientRect();
    dayIndex = Math.round(Math.min(1, Math.max(0, (ev.clientX - r.left) / r.width)) * (DAYS.length - 1));
    renderDay();
  };
  move(e);
  const up = () => { window.removeEventListener('pointermove', move); window.removeEventListener('pointerup', up); };
  window.addEventListener('pointermove', move);
  window.addEventListener('pointerup', up);
});

let sessionTimer;
function closeCheckout() { clearTimeout(sessionTimer); $('checkout').hidden = true; }
$('to-checkout').addEventListener('click', () => {
  $('checkout').hidden = false;
  $('order-msg').textContent = '';
  renderDay();
  // A11Y-11: focus stays on the page behind the modal
  clearTimeout(sessionTimer);
  // A11Y-8 (2.2.1): the form is wiped after 60 s, with no warning and no way to extend
  sessionTimer = setTimeout(() => {
    $('checkout-form').reset();
    $('checkout').hidden = true;
  }, SESSION_MS);
});
$('close-checkout').addEventListener('click', closeCheckout);
const openCheckout = () => { if (Object.keys(cart).length) $('to-checkout').click(); };

// A11Y-21 (3.2.2): picking a country is a change of context: checkout opens on its own.
$('country').addEventListener('change', openCheckout);

// A11Y-26 (2.1.4): single-key shortcut "c" opens checkout; it can't be turned off or remapped.
document.addEventListener('keydown', (e) => {
  if (e.key === 'c' && !e.ctrlKey && !e.metaKey && !e.altKey && !e.target.closest('input, textarea, select')) openCheckout();
});

// A11Y-23 (4.1.2): the accordion opens, but aria-expanded stays "false".
$('faq-toggle').addEventListener('click', () => { $('faq-body').hidden = !$('faq-body').hidden; });

// A11Y-25 (1.4.13): hover-only tooltip, not dismissible, disappears when the pointer moves onto it.
$('ship-info').addEventListener('mouseenter', () => $('ship-info').classList.add('hover'));
$('ship-info').addEventListener('mouseleave', () => $('ship-info').classList.remove('hover'));
$('ship-tip').addEventListener('mouseenter', () => $('ship-info').classList.remove('hover'));

// A11Y-28 (3.3.8): paste is blocked in the password, and sign-in needs the image-only CAPTCHA.
$('signin-toggle').addEventListener('click', () => { $('signin').hidden = !$('signin').hidden; });
$('signin-password').addEventListener('paste', (e) => e.preventDefault());
$('signin-submit').addEventListener('click', () => {
  $('signin-msg').textContent = $('signin-captcha').value === 'kR7pX2' ? 'Signed in. Member prices are coming soon.' : 'Wrong code, try again.';
});

const rules = {
  name: (v) => v.length > 1,
  email: (v) => /^\S+@\S+\.\S+$/.test(v),
  address: (v) => v.length > 2,
  city: (v) => v.length > 1,
  zip: (v) => /^\d{2}-?\d{3}$/.test(v),
  billName: (v) => v.length > 1,
  billAddress: (v) => v.length > 2,
  billCity: (v) => v.length > 1,
  billZip: (v) => /^\d{2}-?\d{3}$/.test(v),
  card: (v) => /^\d{16}$/.test(v.replace(/\s/g, '')),
  expiry: (v) => /^(0[1-9]|1[0-2])\/\d{2}$/.test(v),
  cvc: (v) => /^\d{3}$/.test(v),
};

$('place-order').addEventListener('click', () => {
  const form = $('checkout-form');
  let ok = true;
  for (const [name, valid] of Object.entries(rules)) {
    const input = form.elements[name];
    const good = valid(input.value.trim());
    input.classList.toggle('invalid', !good); // A11Y-1: colour is the only signal
    ok &&= good;
  }
  if (!ok) return;
  closeCheckout();
  for (const id of Object.keys(cart)) delete cart[id];
  discount = 0;
  wrapFee = 0;
  $('gift-wrap').checked = false;
  form.reset();
  $('coupon-msg').textContent = '';
  renderCart();
  $('order-msg').textContent = 'Order placed! Santa is on it.';
});

renderProducts();
renderCart();
