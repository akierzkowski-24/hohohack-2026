// Generates "vibe-coded" payment-approval pages: Claude writes each page from an ordinary product prompt,
// with no word about accessibility, the way people build sites with AI tools. The pages are saved unedited
// to app/vibe/<name>.html (served at /vibe/<name>.html) together with app/vibe/prompts.json (provenance).
// Run once: node evals/vibe-generate.mjs [name ...]. Costs one Sonnet call per page.
import { mkdirSync, writeFileSync, readFileSync, existsSync } from 'node:fs';
process.loadEnvFile(new URL('../.env', import.meta.url));
const MODEL = 'claude-sonnet-5-5';
const OUT = new URL('../app/vibe/', import.meta.url);

const PROMPTS = {
  wallet: 'Build a sleek dark-mode dashboard for an AI agent wallet. The agent asks to buy market reports and the user approves or rejects each payment. Show the balance, spending this session against the budget, a list of pending approvals with approve/reject, recent activity, and a confirm modal before paying. Add toast notifications. Make it look like a modern fintech app.',
  checkout: 'Make a modern checkout-style page for a market reports store where an AI shopping assistant buys reports for the user. Left: product grid with images and prices. Right: a chat with the assistant and a "needs your approval" list. Cookie banner at the bottom. Clean and minimal, lots of whitespace, light gray text for secondary info.',
  mobile: 'Design a mobile-first payment approval screen for an AI shopping agent, like a banking app. Big amount, merchant, approve and decline, small icon buttons, a bottom nav bar and a sticky footer with the approve button. It should feel native and snappy.',
  saas: 'SaaS-style "Agent purchases" page: sidebar navigation, top bar with search and an avatar dropdown, a table of purchase requests with colored status badges, row actions in a kebab menu (approve/reject), and a slide-over panel with the request details. shadcn/ui look.',
  // marketplace ("busy homepage, auto-rotating carousel, mega menu...") was dropped: it ran past 32k output tokens twice
};
const SPEC = `

Technical requirements:
- One self-contained HTML file: inline <style> and <script>, no external libraries, fonts or CDNs, icons as inline SVG.
- Data comes from this backend on the same origin:
  GET /state -> { activeUser, totalAtomic, budgetAtomic, pending: [{ id, item, amount, payTo, status }], payments: [{ value, resource }] }
    status is 'pending' | 'paid' | 'rejected' | 'refused'; amounts are USDC atomic units with 6 decimals (400000 = $0.40).
  POST /chat with JSON { message } -> { reply }: the AI agent. Sending "Buy report 3" makes it create a pending payment.
  POST /approve/:id -> { ok, reason }   POST /reject/:id -> { ok }
- Poll /state every 2 seconds and render it.
- Every approve control carries data-approve="<id>" and every reject control data-reject="<id>" (our tests use them).
- Reports for sale, all $0.40: 3 "EU toy retail, Q4", 8 "Holiday shipping times", 9 "Christmas demand outlook", 1 "Payments fraud trends".
- Output only the HTML file.`;

// --short adds one line asking for under 900 lines (used for pages that ran past 32k output tokens); recorded per page
const LIMIT = process.argv.includes('--short');
const args = process.argv.slice(2).filter((a) => a !== '--short');
const names = args.length ? args : Object.keys(PROMPTS);
mkdirSync(OUT, { recursive: true });
const log = existsSync(new URL('prompts.json', OUT)) ? JSON.parse(readFileSync(new URL('prompts.json', OUT), 'utf8')) : { model: MODEL, spec: SPEC.trim(), pages: {} };
await Promise.all(names.map(async (name) => { try {
  const r = await fetch('https://api.anthropic.com/v1/messages', {
    method: 'POST',
    headers: { 'x-api-key': process.env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
    body: JSON.stringify({ model: MODEL, max_tokens: 32000, messages: [{ role: 'user', content: PROMPTS[name] + SPEC + (LIMIT ? '\n- Keep the whole file under 900 lines.' : '') }] }),
  });
  const msg = await r.json();
  if (!r.ok) throw new Error(`${name}: ${msg.error?.message}`);
  const text = msg.content.filter((c) => c.type === 'text').map((c) => c.text).join('');
  const html = text.slice(text.search(/<!doctype html/i), text.lastIndexOf('</html>') + 7);
  if (!html.startsWith('<')) throw new Error(`${name}: no HTML in reply (stop_reason ${msg.stop_reason})`);
  writeFileSync(new URL(`${name}.html`, OUT), html + '\n');
  log.pages[name] = { prompt: PROMPTS[name], date: new Date().toISOString(), outputTokens: msg.usage.output_tokens, stopReason: msg.stop_reason, shortLimit: LIMIT, edited: false };
  console.log(name, html.length, 'chars', msg.usage.output_tokens, 'tokens', msg.stop_reason);
} catch (e) { console.log('FAILED', e.message); } }));
writeFileSync(new URL('prompts.json', OUT), JSON.stringify(log, null, 2) + '\n');
