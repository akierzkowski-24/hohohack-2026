// The audit as one web page to pass on: HTML=report.html npm run audit -- <url>
// Every kind of problem once, with a picture of the first place it was found. The file holds its pictures, so it can be mailed as it is.
export const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
import { crop } from './rules/moments.mjs';

const WHO = Object.entries({
  'People who use the keyboard instead of a mouse': '2.1.1 2.1.2 2.1.4 2.4.1 2.4.3 2.4.7 2.4.11 2.4.12 2.4.13 3.2.1',
  'People who have the page read aloud': '1.1.1 1.3.1 1.3.2 1.3.5 2.4.2 2.4.4 2.4.6 2.4.9 3.1.1 3.1.2 4.1.2 4.1.3',
  'People who see poorly, or have the page enlarged': '1.4.1 1.4.3 1.4.4 1.4.5 1.4.6 1.4.8 1.4.10 1.4.11 1.4.12 1.4.13',
  'People whose hands are not steady, or who cannot turn their device': '1.3.4 2.5.1 2.5.2 2.5.4 2.5.5 2.5.7 2.5.8',
  'People who speak to their device': '2.5.3',
  'People who are distracted or made ill by movement': '2.2.2 2.3.1 2.3.3',
  'People who need more time, or help with forms': '2.2.1 3.3.1 3.3.2 3.3.3 3.3.4 3.3.7 3.3.8',
  'People who need pages to work the same way each time': '3.2.2 3.2.3 3.2.4 3.2.6',
});
const who = (id) => WHO.find(([, ids]) => ids.split(' ').includes(id))?.[0];

/** Pictures of findings on a loaded page, the place marked: Map(finding => { src } or { why } there is none). It leaves the page as it was, but for the scroll position. */
export async function pictures(page, findings) {
  const taken = new Map();
  for (const f of findings) taken.set(f, await picture(page, f).catch(() => ({ why: 'No picture: it was not on the page any more, or only shows up once something is opened.' })));
  return taken;
}

/** Puts away what lies on top of a node, as a cookie window does, and returns what to give back. `at` is the point to clear, the middle of the node by default. */
function uncover(node, at) {
  const away = [];
  const up = (n) => n.parentNode?.host ?? n.parentElement;
  const inside = (a, b) => { for (let n = b; n; n = up(n)) if (n === a) return true; return false; };
  for (let i = 0; i < 6; i += 1) {
    const r = node.getBoundingClientRect();
    const [x, y] = at ?? [Math.min(innerWidth - 1, Math.max(0, r.left + r.width / 2)), Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2))];
    let hit = document.elementFromPoint(x, y);
    while (hit?.shadowRoot?.elementFromPoint(x, y) && hit.shadowRoot.elementFromPoint(x, y) !== hit) hit = hit.shadowRoot.elementFromPoint(x, y);
    if (!hit || inside(node, hit) || inside(hit, node)) break;
    let top = null;
    for (let n = hit; n && !inside(n, node); n = up(n)) if (/fixed|sticky/.test(getComputedStyle(n).position) || n.matches(':modal')) top = n;
    if (!top) break;
    away.push([top, top.getAttribute('style')]);
    top.style.setProperty('visibility', 'hidden', 'important');
    for (const n of top.querySelectorAll('*')) if (getComputedStyle(n).visibility === 'visible') { away.push([n, n.getAttribute('style')]); n.style.setProperty('visibility', 'hidden', 'important'); }
  }
  return away;
}

async function picture(page, f) {
  if (/^(html|body|(html > )?head\b.*|title|meta\S*)$/.test(f.selector)) return { why: 'No picture: it concerns the page as a whole.' };
  const scope = (f.frame?.split(' >>> ') ?? []).reduce((outer, part) => outer.frameLocator(part), page);
  const el = await scope.locator(f.selector).first().elementHandle({ timeout: 1_500 });
  // What is wrong with keyboard focus shows only with the focus on it, where the browser scrolls to, and under what covers it there.
  const focused = /^2\.4\.(7|11)\b/.test(f.wcag) && await el.evaluate((node) => { node.focus(); return node.matches(':focus'); });
  if (!focused) await el.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
  const hidden = focused ? [] : [await el.evaluateHandle(uncover)];
  try {
    const inFrame = !focused && f.frame && await el.boundingBox();
    if (inFrame) hidden.push(await (await page.locator(f.frame.split(' >>> ')[0]).elementHandle()).evaluateHandle(uncover, [inFrame.x + inFrame.width / 2, inFrame.y + inFrame.height / 2])); // shortcut: not what covers an iframe inside another, until that is seen on a real page
    await page.waitForTimeout(150); // what loads or slides in once it is scrolled to
    const box = await el.isVisible() ? await el.boundingBox() : null;
    if (!box || box.width < 2 || box.height < 2) return { why: 'No picture: it cannot be seen, or only once something is opened, such as a menu.' };
    const cut = crop(box, page.viewportSize());
    if (!cut) return { why: 'No picture: it lies outside the window.' };
    const { mark, ...clip } = cut, shot = await page.screenshot({ clip, type: 'jpeg', quality: 75, animations: 'disabled', timeout: 10_000 });
    return { src: `data:image/jpeg;base64,${shot.toString('base64')}`, width: Math.round(clip.width), height: Math.round(clip.height), mark, ...(focused && { note: 'Taken with keyboard focus on it.' }), ...((await Promise.all(hidden.map((h) => h.evaluate((a) => a.length)))).some(Boolean) && { note: 'Something that lay on top was put away for this picture.' }) };
  } finally {
    if (focused) await el.evaluate((node) => node.blur()).catch(() => {});
    for (const h of hidden) await h.evaluate((away) => { for (const [n, style] of away.reverse()) if (style === null) n.removeAttribute('style'); else n.setAttribute('style', style); }).catch(() => {});
  }
}

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const sentence = (text) => text[0].toUpperCase() + text.slice(1).replace(/\.*$/, '.');
const place = (f) => `<li><code>${esc(f.selector)}</code> <button type="button" class="copy" data-copy="${esc(f.selector)}" aria-label="Copy selector ${esc(f.selector)}">Copy</button>${f.url ? ` on ${esc(f.url)}` : ''}${f.frame ? ` in the iframe <code>${esc(f.frame)}</code>` : ''}</li>`;

/** Where the frame lies on a picture, in shares of it, so that it stays in place when the picture shrinks. */
const frame = ({ width, height, mark: [x, y, w, h] }) => Object.entries({ left: x / width, top: y / height, width: w / width, height: h / height }).map(([side, share]) => `${side}:${(share * 100).toFixed(2)}%`).join(';');

/** One kind of problem. `level` is the heading level. */
function card([f, ...same], { shots, criteria, level }) {
  const id = f.wcag.split(', ')[0], shot = shots.get(f), all = [f, ...same];
  const search = `${criteria[id] ?? ''} ${f.wcag} ${f.element} ${f.detail} ${all.slice(0, 50).map((x) => x.selector).join(' ')}`.toLowerCase();
  return `<article data-wcag="${esc(id)}" data-search="${esc(search)}">
<h${level}>${esc(criteria[id] ?? 'Other')}: ${esc(f.element)}</h${level}>
<p>${esc(sentence(f.detail))}</p>
${shot?.src ? `<figure><div class="shot"><img src="${shot.src}" width="${shot.width}" height="${shot.height}" alt="Part of the page with a frame around ${esc(f.element)}"><span style="${frame(shot)}"></span></div>${shot.note ? `<figcaption>${shot.note}</figcaption>` : ''}</figure>` : `<p class="none">${shot?.why ?? ''}</p>`}
<dl>${who(id) ? `<div><dt>Who it affects</dt><dd>${who(id)}</dd></div>` : ''}<div><dt>How often</dt><dd>${same.length ? `${many(all.length, 'place')} like this` : 'Once'}</dd></div><div><dt>WCAG</dt><dd>${esc(f.wcag)}</dd></div></dl>
<details><summary>Where in the code<span class="hidden">: ${esc(criteria[id] ?? 'Other')}, ${esc(f.element)}</span></summary><ul>${all.slice(0, 50).map(place).join('')}${all.length > 50 ? `<li>and ${all.length - 50} more</li>` : ''}</ul></details>
</article>`;
}

/** Optional passive website-health section (kept out of WCAG counts). */
function healthList(items) {
  if (!items?.length) return '';
  return `<h3>Website health</h3><p>Not counted in the accessibility findings above.</p>${items.map((h) => `<article class="health">
<h4><span class="badge ${esc(h.severity === 'error' ? 'err' : 'warn')}">${esc(h.severity)}</span>${esc(h.category)}/${esc(h.rule)}</h4>
<p>${esc(sentence(h.detail))}</p>
<p class="none">At <code>${esc(h.selector)}</code> <button type="button" class="copy" data-copy="${esc(h.selector)}" aria-label="Copy selector ${esc(h.selector)}">Copy</button></p>
</article>`).join('\n')}`;
}

/** The page. `results` and `sites` are what audit.mjs collects, `kindsOf` groups findings that are alike, `shots` is what pictures() gave. */
export function webpage({ results, sites = [], kindsOf, criteria, shots, date = new Date() }) {
  const list = (title, findings, note = '') => {
    if (!findings?.length) return '';
    return `<h3>${title}</h3>${note && `<p>${note}</p>`}${kindsOf(findings).map((kind) => card(kind, { shots, criteria, level: 4 })).join('\n')}`;
  };
  const filterBar = (p, idx) => {
    const all = [...(p.findings ?? []), ...(p.review ?? []), ...(p.strict ?? [])];
    if (!all.length) return '';
    const ids = [...new Set(all.map((f) => f.wcag.split(', ')[0]))].sort();
    return `<div class="filters" hidden>
<label>Criterion <select data-filter-wcag="${idx}"><option value="">All criteria</option>${ids.map((id) => `<option value="${esc(id)}">${esc(id)} ${esc(criteria[id] ?? '')}</option>`).join('')}</select></label>
<label>Search <input type="search" data-filter-q="${idx}" placeholder="Filter by text or selector"></label>
<span role="status" class="status" data-filter-count="${idx}"></span>
</div>`;
  };
  const count = (findings, unfinished) => `${findings.length ? `${many(kindsOf(findings).length, 'kind')} of problem, in ${many(findings.length, 'place')}` : 'No problems found'}${unfinished?.length ? ' so far' : ''}`;
  const open = (unfinished) => (unfinished?.length ? `<p class="open"><strong>Not finished, so there may be more.</strong> These checks ran out of time: ${esc(unfinished.join(', '))}.</p>` : '');
  const parts = [
    ...results.map((r) => ({ name: r.title || r.url, link: r.url, ...r })),
    ...sites.map((s) => ({ name: `The ${s.pages.length} pages of ${s.site} compared`, ...s })),
  ];
  return `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Accessibility report: ${esc(parts.map((p) => p.name).join(', ').slice(0, 100))}</title>
<style>
:root { color-scheme: light; --ink: #1c1f26; --soft: #525866; --line: #d5d9e2; --mark: #b3005a; --err: #9e1c1c; --warn: #8a4b00; }
* { box-sizing: border-box; }
body { margin: 0; font: 1.0625rem/1.55 system-ui, sans-serif; color: var(--ink); background: #f5f6f9; }
main { max-width: 56rem; margin: 0 auto; padding: 2.5rem 1.25rem 4rem; }
h1 { font-size: 2rem; line-height: 1.2; margin: 0 0 .5rem; }
h2 { font-size: 1.5rem; line-height: 1.25; margin: 3.5rem 0 .25rem; padding-top: 1.5rem; border-top: 3px solid var(--ink); }
h3 { font-size: 1.2rem; margin: 2.25rem 0 .5rem; }
h4 { font-size: 1.0625rem; margin: 0; }
h1, h2, h4, p, dd, li, code { overflow-wrap: anywhere; }
article { background: #fff; border: 1px solid var(--line); border-radius: .5rem; padding: 1.25rem; margin: 1rem 0; }
article p { margin: .4rem 0 1rem; }
figure { margin: 0 0 1rem; }
img { display: block; max-width: 100%; height: auto; }
.shot { position: relative; width: fit-content; border: 1px solid var(--line); }
.shot span { position: absolute; outline: 3px solid #d6006c; outline-offset: 6px; } /* the gap leaves room for a focus ring */
figcaption, .none { color: var(--soft); font-size: .9375rem; }
dl { display: flex; flex-wrap: wrap; gap: .5rem 2rem; margin: 0 0 .75rem; }
dt { color: var(--soft); font-size: .875rem; }
dd { margin: 0; }
summary { cursor: pointer; padding: .25rem 0; }
code { font-size: .875rem; }
.count { font-size: 1.2rem; font-weight: 600; margin: .75rem 0; }
.open { border-left: 4px solid var(--mark); padding-left: 1rem; }
a { color: #0b4fb3; }
.hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
.filters { display: flex; flex-wrap: wrap; gap: .75rem 1rem; align-items: end; margin: 1rem 0 1.25rem; padding: .75rem 1rem; background: #fff; border: 1px solid var(--line); border-radius: .5rem; }
.filters label { display: flex; flex-direction: column; gap: .25rem; font-size: .875rem; color: var(--soft); }
.filters select, .filters input { font: inherit; color: var(--ink); background: #fff; border: 1px solid #8a92a3; border-radius: .25rem; padding: .35rem .5rem; min-height: 2rem; }
.status { font-size: .875rem; color: var(--soft); margin-left: auto; }
.copy { font: 600 .8125rem/1 system-ui, sans-serif; color: #0b4fb3; background: #eef3fb; border: 1px solid #0b4fb3; border-radius: .25rem; padding: .35rem .55rem; min-height: 28px; cursor: pointer; margin-left: .35rem; }
.badge { display: inline-block; font: 700 .75rem/1 system-ui, sans-serif; padding: .3rem .5rem; border-radius: .25rem; color: #fff; margin-right: .5rem; text-transform: uppercase; vertical-align: middle; }
.badge.err { background: var(--err); }
.badge.warn { background: var(--warn); }
.table-wrap { overflow-x: auto; margin: 1.5rem 0; }
.overview { width: 100%; border-collapse: collapse; background: #fff; border: 1px solid var(--line); border-radius: .5rem; }
.overview caption { text-align: left; font-weight: 700; font-size: 1.1rem; margin-bottom: .5rem; }
.overview th, .overview td { padding: .6rem .75rem; border-bottom: 1px solid var(--line); text-align: left; }
.overview th[scope="col"]:not(:first-child), .overview td.num { text-align: right; white-space: nowrap; }
.overview tr:last-child td { border-bottom: 0; }
@media print { body { background: #fff; } article { break-inside: avoid; } .filters, .copy { display: none !important; } }
</style>
</head>
<body>
<main>
<h1>Accessibility report</h1>
<p>${esc(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}. The pink frame in a picture marks the place. A picture marked “taken the moment the check saw it” shows the problem as it happened, such as with a menu open or the page enlarged. The others show the page as it normally looks.</p>
<p>This was an automatic check. Some findings are wrong: on sites it had never seen, about one kind in six. So look at the picture before you change anything. It cannot find every barrier either, so a page without findings can still shut people out.</p>
${parts.length > 1 ? `<nav aria-label="Pages in this report"><div class="table-wrap"><table class="overview"><caption>Pages in this report</caption><thead><tr><th scope="col">Page</th><th scope="col">Findings</th><th scope="col">To check</th><th scope="col">Health</th><th scope="col">Status</th></tr></thead><tbody>${parts.map((p, i) => {
  const status = p.error ? 'Not checked' : p.unfinished?.length ? 'Incomplete' : p.findings.length ? many(p.findings.length, 'issue') : 'Clean';
  return `<tr><td><a href="#page-${i + 1}">${esc(p.name)}</a></td><td class="num">${p.error ? '—' : p.findings.length}</td><td class="num">${p.error ? '—' : (p.review?.length ?? 0)}</td><td class="num">${p.error ? '—' : (p.health?.length ?? 0)}</td><td>${esc(status)}</td></tr>`;
}).join('')}</tbody></table></div></nav>` : ''}
${parts.map((p, i) => `<section aria-labelledby="page-${i + 1}" data-section="${i + 1}">
<h2 id="page-${i + 1}">${esc(p.name)}</h2>
${p.link ? `<p>${/^https?:/.test(p.link) ? `<a href="${esc(p.link)}">${esc(p.link)}</a>` : esc(p.link.slice(0, 100))}${p.viewport ? `, in a window of ${p.viewport.width} × ${p.viewport.height}` : ''}</p>` : ''}
${p.error ? `<p class="open"><strong>Not checked.</strong> ${esc(p.error)}</p>` : `<p class="count">${count(p.findings, p.unfinished)}</p>
${open(p.unfinished)}
${filterBar(p, i + 1)}
${list('Problems', p.findings)}
${list('For a person to check', p.review, 'The check is not sure about these. They are not counted above.')}
${list('Beyond what the law asks', p.strict, 'Advice for making it easier still. Not counted above.')}
${healthList(p.health)}`}
</section>`).join('\n')}
</main>
<script>
for (const bar of document.querySelectorAll('.filters')) bar.hidden = false;
function applyFilter(idx) {
  const section = document.querySelector('[data-section="' + idx + '"]');
  const wcag = section.querySelector('[data-filter-wcag]')?.value ?? '';
  const q = (section.querySelector('[data-filter-q]')?.value ?? '').trim().toLowerCase();
  const cards = [...section.querySelectorAll('article[data-wcag]')];
  let shown = 0;
  for (const c of cards) {
    const ok = (!wcag || c.dataset.wcag === wcag) && (!q || c.dataset.search.includes(q));
    c.hidden = !ok;
    if (ok) shown += 1;
  }
  const status = section.querySelector('[data-filter-count]');
  if (status) status.textContent = 'Showing ' + shown + ' of ' + cards.length;
}
document.addEventListener('change', (e) => {
  const idx = e.target.getAttribute?.('data-filter-wcag');
  if (idx) applyFilter(idx);
});
document.addEventListener('input', (e) => {
  const idx = e.target.getAttribute?.('data-filter-q');
  if (idx) applyFilter(idx);
});
document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('.copy');
  if (!btn) return;
  const text = btn.getAttribute('data-copy') ?? '';
  navigator.clipboard?.writeText(text).catch(() => {});
  const old = btn.textContent;
  btn.textContent = 'Copied';
  setTimeout(() => { btn.textContent = old; }, 1200);
});
</script>
</body>
</html>
`;
}
