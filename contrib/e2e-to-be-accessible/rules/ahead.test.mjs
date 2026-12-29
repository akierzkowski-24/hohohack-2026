// node contrib/e2e-to-be-accessible/rules/ahead.test.mjs
// A page that loads the next one in advance: without help a click leaves it unseen, with nothingAhead() the click is a request.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { nothingAhead } from './ahead.mjs';

const { chromium } = createRequire(new URL('../../../package.json', import.meta.url))('playwright-core');
const rules = (how, eagerness) => JSON.stringify({ [how]: [{ source: 'document', where: { href_matches: '/next*' }, eagerness }] });
const script = (how, eagerness) => `<script type=speculationrules>${rules(how, eagerness)}</script>`;
const cases = {
  prefetch: script('prefetch', 'moderate'), prerender: script('prerender', 'moderate'), 'at once': script('prefetch', 'immediate'), header: '',
  'added later': `<script>onload = () => { const box = document.createElement('div'), s = document.createElement('script'); s.type = 'speculationrules'; s.textContent = ${JSON.stringify(rules('prefetch', 'moderate'))}; box.append(s); document.body.append(box); };</script>`,
};
const server = createServer((req, res) => {
  const name = decodeURIComponent(req.url.slice(1));
  if (name === 'rules.json') return res.writeHead(200, { 'content-type': 'application/speculationrules+json' }).end(rules('prefetch', 'moderate'));
  res.writeHead(200, { 'content-type': 'text/html', ...(name === 'header' && { 'speculation-rules': '"/rules.json"' }) });
  res.end(`<!doctype html><html lang=en><title>${name}</title><body>${cases[name] ?? ''}<h1>Ferns</h1><a href="/next?${encodeURIComponent(name)}">Next</a>`);
});
await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const browser = await chromium.launch();
try {
  await Promise.all(Object.keys(cases).flatMap((name) => [false, true].map(async (helped) => {
    const page = await browser.newPage(), address = `http://127.0.0.1:${server.address().port}/${encodeURIComponent(name)}`;
    if (helped) await nothingAhead(page);
    await page.goto(address);
    let held = 0;
    await page.route('**/*', (route) => { if (!route.request().isNavigationRequest()) return route.fallback(); held += 1; return route.fulfill({ status: 204 }); });
    await page.hover('a');
    await page.waitForTimeout(1_000);
    await page.click('a', { noWaitAfter: true });
    await page.waitForTimeout(600);
    assert.deepEqual([page.url() === address, held], helped ? [true, 1] : [false, 0], `${name}, ${helped ? 'with' : 'without'} help`);
    await page.close();
  })));
  console.log(`ok: ${Object.keys(cases).length} ways to load a page in advance`);
} finally { await browser.close(); server.close(); }
