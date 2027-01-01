// Good and bad twins for rules/health.mjs: node contrib/e2e-to-be-accessible/rules/health.test.mjs
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { checkBrokenLinks, checkDeadClicks, checkPreConsentTracking, checkResponseHealth, formatHealth, HEALTH_INIT_SCRIPT, watchHealth } from './health.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');

// Pure unit tests for HTTPS mixed content, security headers, and X-Robots-Tag.
{
  const bad = checkResponseHealth('https://shop.example/', { 'x-robots-tag': 'noindex, nofollow' }, ['http://cdn.example/a.js', 'https://cdn.example/b.css']);
  assert.deepEqual(bad.map((f) => f.rule).sort(), ['mixed-content', 'seo-meta', 'security-headers'].sort());
  assert.equal(bad.find((f) => f.rule === 'mixed-content')?.severity, 'error');
  assert.equal(bad.find((f) => f.rule === 'seo-meta')?.severity, 'error');
  assert.equal(bad.find((f) => f.rule === 'security-headers')?.severity, 'warn');

  const good = checkResponseHealth('https://shop.example/', {
    'strict-transport-security': 'max-age=31536000',
    'content-security-policy': "default-src 'self'; frame-ancestors 'none'",
    'x-content-type-options': 'nosniff',
  }, ['https://cdn.example/b.css']);
  assert.deepEqual(good, []);

  // Plain HTTP pages never get HTTPS header warnings.
  assert.deepEqual(checkResponseHealth('http://localhost:3000/', {}, ['http://localhost:3000/a.js']), []);

  // Pre-consent tracking pure unit tests.
  const preBad = checkPreConsentTracking('https://shop.example/', true, ['https://www.googletagmanager.com/gtm.js'], ['_ga', 'session_id'], '#banner');
  assert.equal(preBad.length, 1);
  assert.equal(preBad[0].rule, 'pre-consent-tracking');
  assert.match(preBad[0].detail, /googletagmanager\.com/);
  assert.match(preBad[0].detail, /_ga/);
  assert.deepEqual(checkPreConsentTracking('https://shop.example/', false, ['https://www.googletagmanager.com/gtm.js'], ['_ga']), []);
  assert.deepEqual(checkPreConsentTracking('https://shop.example/', true, ['https://shop.example/app.js'], ['session_id']), []);
}

const HEAD = '<meta charset=utf-8><meta name=viewport content="width=device-width"><meta name=description content="Demo shop">';
const pages = {
  '/clean': `<!doctype html><html lang=en><head><title>Clean</title>${HEAD}</head><body><h1>Clean shop</h1><p>Everything works.</p></body></html>`,
  '/runtime-bad': `<!doctype html><html lang=en><head><title>Err</title>${HEAD}</head><body><h1>Boom</h1><script>console.error('console-boom'); setTimeout(() => { throw new Error('uncaught-boom'); }, 10);</script></body></html>`,
  '/net-bad': `<!doctype html><html lang=en><head><title>Net</title>${HEAD}<script src="/missing.js"></script></head><body><h1>Missing</h1></body></html>`,
  '/img-bad': `<!doctype html><html lang=en><head><title>Img</title>${HEAD}</head><body><h1>Broken</h1><img id=b src="/nope.png" width=100 height=100 alt="Broken"></body></html>`,
  '/img-good': `<!doctype html><html lang=en><head><title>Img</title>${HEAD}</head><body><h1>OK</h1><img src="data:image/svg+xml,<svg xmlns='http://www.w3.org/2000/svg' width='20' height='20'></svg>" alt="Dot"><img src="/nope.png" width=1 height=1 alt=""></body></html>`,
  '/cls-bad': `<!doctype html><html lang=en><head><title>CLS</title>${HEAD}</head><body style="margin:0"><div id=push></div><div style="height:400px;background:#eee">Content shifts down</div><script>setTimeout(() => { push.style.height = '350px'; }, 80);</script></body></html>`,
  '/seo-bad': `<!doctype html><html lang=en><head><title>SEO</title><meta name=robots content="noindex"></head><body><h1>No meta</h1></body></html>`,
  '/cookie-bad': `<!doctype html><html lang=en><head><title>Cookies</title>${HEAD}</head><body><h1>Shop</h1><div role=dialog aria-label="Cookie notice" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff"><p>We use cookies for analytics.</p><button>Accept all</button><button>Manage settings</button></div></body></html>`,
  '/cookie-good': `<!doctype html><html lang=en><head><title>Cookies</title>${HEAD}</head><body><h1>Shop</h1><div role=dialog aria-label="Cookie notice" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff"><p>We use cookies for analytics.</p><button>Accept all</button><button>Reject all</button></div></body></html>`,
  '/cookie-track-bad': `<!doctype html><html lang=en><head><title>Track</title>${HEAD}</head><body><h1>Shop</h1><div role=dialog aria-label="Cookie notice" style="position:fixed;bottom:0;left:0;right:0;height:120px;background:#fff"><p>We use cookies for analytics.</p><button>Accept all</button><button>Reject all</button></div></body></html>`,
  '/form-bad': `<!doctype html><html lang=en><head><title>Login</title>${HEAD}</head><body><h1>Sign in</h1><form><label>OTP <input id=otp name=otp type=text></label><label>Password <input id=pw type=password></label><button type=submit>Sign in</button></form></body></html>`,
  '/form-good': `<!doctype html><html lang=en><head><title>Login</title>${HEAD}</head><body><h1>Sign in</h1><form><label>Hotel <input id=hotel name=hotel type=text></label><label>OTP <input id=otp name=otp type=text inputmode=numeric></label><label>Password <input id=pw type=password></label><button type=button>Show password</button><button type=submit>Sign in</button></form></body></html>`,
  '/links': `<!doctype html><html lang=en><head><title>Links</title>${HEAD}</head><body><h1>Links</h1><a href="/clean">OK</a><a href="/missing-page">Missing</a><a href="/boom">Server error</a><a href="/walled">Bot wall</a></body></html>`,
  '/dead-clicks': `<!doctype html><html lang=en><head><title>Clicks</title>${HEAD}</head><body><h1>Clicks</h1><button id=dead>Apply</button><button id=live onclick="out.textContent='ok'">Toggle</button><button id=buy>Buy now</button><p id=out></p></body></html>`,
};

const server = createServer((req, res) => {
  if (req.url === '/boom') return res.writeHead(500, { 'content-type': 'text/plain' }).end('boom');
  if (req.url === '/walled') return res.writeHead(403, { 'content-type': 'text/plain' }).end('forbidden');
  if (req.url === '/cookie-track-bad') {
    return res.writeHead(200, { 'content-type': 'text/html', 'set-cookie': '_ga=GA1.2.123.456; Path=/' }).end(pages[req.url]);
  }
  const body = pages[req.url];
  if (!body) return res.writeHead(404, { 'content-type': 'text/plain' }).end('not found');
  res.writeHead(200, { 'content-type': 'text/html' }).end(body);
}).listen(0, '127.0.0.1');
await new Promise((done) => { server.on('listening', done); });
const base = `http://127.0.0.1:${server.address().port}`;
const browser = await chromium.launch();

let failed = 0;
async function check(name, path, testFn) {
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 } });
  await context.addInitScript(HEALTH_INIT_SCRIPT);
  const page = await context.newPage();
  const watch = watchHealth(page);
  try {
    await page.goto(`${base}${path}`, { waitUntil: 'load' });
    await page.waitForTimeout(300);
    const findings = await watch.collect(page, `${base}${path}`);
    testFn(findings);
  } catch (err) {
    failed += 1;
    console.log(`FAILED ${name}: ${err.message}`);
  } finally {
    await context.close();
  }
}

await check('clean page', '/clean', (f) => assert.deepEqual(f, []));
await check('runtime error + console.error', '/runtime-bad', (f) => {
  const errs = f.filter((x) => x.rule === 'runtime-error');
  assert.ok(errs.some((x) => x.detail.includes('console-boom')), 'console error');
  assert.ok(errs.some((x) => x.detail.includes('uncaught-boom')), 'pageerror');
});
await check('failed script request', '/net-bad', (f) => {
  assert.ok(f.some((x) => x.rule === 'failed-request' && x.severity === 'error' && x.detail.includes('404')));
});
await check('broken visible image', '/img-bad', (f) => {
  assert.ok(f.some((x) => x.rule === 'broken-image' && x.selector === '#b'));
});
await check('valid svg + 1x1 tracking pixel', '/img-good', (f) => {
  assert.equal(f.filter((x) => x.rule === 'broken-image').length, 0, JSON.stringify(f));
});
await check('layout shift CLS', '/cls-bad', (f) => {
  assert.ok(f.some((x) => x.rule === 'layout-shift' && x.severity === 'error'), JSON.stringify(f));
});
await check('seo metadata missing + noindex', '/seo-bad', (f) => {
  const seo = f.filter((x) => x.rule === 'seo-meta');
  assert.ok(seo.some((x) => x.severity === 'error' && x.detail.includes('noindex')));
  assert.ok(seo.some((x) => x.detail.includes('viewport')));
  assert.ok(seo.some((x) => x.detail.includes('description')));
});
await check('cookie banner missing reject', '/cookie-bad', (f) => {
  assert.ok(f.some((x) => x.rule === 'cookie-consent-parity'), JSON.stringify(f));
  assert.match(formatHealth(f), /Website health/);
});
await check('cookie banner with reject twin', '/cookie-good', (f) => {
  assert.equal(f.filter((x) => x.rule === 'cookie-consent-parity').length, 0, JSON.stringify(f));
  assert.equal(f.filter((x) => x.rule === 'pre-consent-tracking').length, 0, JSON.stringify(f));
});
await check('pre-consent tracking cookie', '/cookie-track-bad', (f) => {
  assert.ok(f.some((x) => x.rule === 'pre-consent-tracking' && x.detail.includes('_ga')), JSON.stringify(f));
});
await check('form ergonomics bad', '/form-bad', (f) => {
  const ux = f.filter((x) => x.rule === 'form-ergonomics');
  assert.ok(ux.some((x) => x.selector === '#otp'), JSON.stringify(ux));
  assert.ok(ux.some((x) => x.selector === '#pw'), JSON.stringify(ux));
});
await check('form ergonomics good', '/form-good', (f) => {
  assert.equal(f.filter((x) => x.rule === 'form-ergonomics').length, 0, JSON.stringify(f));
});

// Broken link checker (opt-in --check-links).
{
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/links`, { waitUntil: 'load' });
  const broken = await checkBrokenLinks(page);
  try {
    assert.ok(broken.some((x) => x.detail.includes('/missing-page') && x.detail.includes('404')), JSON.stringify(broken));
    assert.ok(broken.some((x) => x.detail.includes('/boom') && x.detail.includes('500')), JSON.stringify(broken));
    assert.equal(broken.some((x) => x.detail.includes('/clean')), false, JSON.stringify(broken));
    assert.equal(broken.some((x) => x.detail.includes('/walled')), false, JSON.stringify(broken));
  } catch (err) {
    failed += 1;
    console.log(`FAILED broken-links: ${err.message}`);
  } finally {
    await context.close();
  }
}

// Dead-click detector (opt-in --check-clicks).
{
  const context = await browser.newContext();
  const page = await context.newPage();
  await page.goto(`${base}/dead-clicks`, { waitUntil: 'load' });
  const dead = await checkDeadClicks(page);
  try {
    assert.ok(dead.some((x) => x.selector === '#dead' && x.rule === 'dead-click'), JSON.stringify(dead));
    assert.equal(dead.some((x) => x.selector === '#live'), false, JSON.stringify(dead));
    assert.equal(dead.some((x) => x.selector === '#buy'), false, JSON.stringify(dead));
  } catch (err) {
    failed += 1;
    console.log(`FAILED dead-clicks: ${err.message}`);
  } finally {
    await context.close();
  }
}

await browser.close();
server.close();
console.log(`${14 - failed}/14 health checks as expected`);
process.exitCode = failed ? 1 : 0;
