// The audit as one web page to pass on: HTML=report.html npm run audit -- <url>
// Every kind of problem once, with a picture of the first place it was found. The file holds its pictures, so it can be mailed as it is.
import { escHtml as esc } from '../../app/lib/format.mjs';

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
  await el.evaluate((node) => node.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' }));
  const hidden = [await el.evaluateHandle(uncover)];
  try {
    const inFrame = f.frame && await el.boundingBox();
    if (inFrame) hidden.push(await (await page.locator(f.frame.split(' >>> ')[0]).elementHandle()).evaluateHandle(uncover, [inFrame.x + inFrame.width / 2, inFrame.y + inFrame.height / 2])); // shortcut: not what covers an iframe inside another, until that is seen on a real page
    await page.waitForTimeout(150); // what loads or slides in once it is scrolled to
    const box = await el.isVisible() ? await el.boundingBox() : null, view = page.viewportSize();
    if (!box || box.width < 2 || box.height < 2) return { why: 'No picture: it cannot be seen, or only once something is opened, such as a menu.' };
    const left = Math.max(0, box.x), top = Math.max(0, box.y), right = Math.min(view.width, box.x + box.width), bottom = Math.min(view.height, box.y + box.height);
    if (right - left < 2 || bottom - top < 2) return { why: 'No picture: it lies outside the window.' };
    // Enough around it to know the place again, and no less than 480 x 200.
    const span = (from, to, least, max) => { const room = Math.max(60, (least - (to - from)) / 2), a = Math.max(0, Math.min(from - room, max - least)); return [a, Math.min(max, Math.max(to + room, a + least))]; };
    const [x, x2] = span(left, right, Math.min(480, view.width), view.width), [y, y2] = span(top, bottom, 200, view.height);
    const mark = await page.evaluateHandle(([x, y, w, h]) => {
      const m = document.createElement('div');
      m.style.cssText = `all:initial;position:fixed;inset:auto;margin:0;padding:0;left:${x - 4}px;top:${y - 4}px;width:${w + 8}px;height:${h + 8}px;box-sizing:border-box;border:3px solid #d6006c;outline:2px solid #fff;background:none;pointer-events:none;z-index:2147483647`;
      document.documentElement.append(m);
      m.popover = 'manual';
      m.showPopover(); // above an open dialog too
      return m;
    }, [left, top, right - left, bottom - top]);
    try {
      const shot = await page.screenshot({ clip: { x, y, width: x2 - x, height: y2 - y }, type: 'jpeg', quality: 75, animations: 'disabled', timeout: 10_000 });
      return { src: `data:image/jpeg;base64,${shot.toString('base64')}`, width: Math.round(x2 - x), height: Math.round(y2 - y), ...((await Promise.all(hidden.map((h) => h.evaluate((a) => a.length)))).some(Boolean) && { note: 'Something that lay on top was put away for this picture.' }) };
    } finally { await mark.evaluate((m) => m.remove()).catch(() => {}); }
  } finally {
    for (const h of hidden) await h.evaluate((away) => { for (const [n, style] of away.reverse()) if (style === null) n.removeAttribute('style'); else n.setAttribute('style', style); }).catch(() => {});
  }
}

const many = (n, one, more = `${one}s`) => `${n} ${n === 1 ? one : more}`;
const sentence = (text) => text[0].toUpperCase() + text.slice(1).replace(/\.*$/, '.');
const place = (f) => `<li><code>${esc(f.selector)}</code>${f.url ? ` on ${esc(f.url)}` : ''}${f.frame ? ` in the iframe <code>${esc(f.frame)}</code>` : ''}</li>`;

/** One kind of problem. `level` is the heading level. */
function card([f, ...same], { shots, criteria, level }) {
  const id = f.wcag.split(', ')[0], shot = shots.get(f), all = [f, ...same];
  return `<article>
<h${level}>${esc(criteria[id] ?? 'Other')}: ${esc(f.element)}</h${level}>
<p>${esc(sentence(f.detail))}</p>
${shot?.src ? `<figure><img src="${shot.src}" width="${shot.width}" height="${shot.height}" alt="Part of the page with a frame around ${esc(f.element)}">${shot.note ? `<figcaption>${shot.note}</figcaption>` : ''}</figure>` : `<p class="none">${shot?.why ?? ''}</p>`}
<dl>${who(id) ? `<div><dt>Who it affects</dt><dd>${who(id)}</dd></div>` : ''}<div><dt>How often</dt><dd>${same.length ? `${many(all.length, 'place')} like this` : 'Once'}</dd></div><div><dt>WCAG</dt><dd>${esc(f.wcag)}</dd></div></dl>
<details><summary>Where in the code<span class="hidden">: ${esc(criteria[id] ?? 'Other')}, ${esc(f.element)}</span></summary><ul>${all.slice(0, 50).map(place).join('')}${all.length > 50 ? `<li>and ${all.length - 50} more</li>` : ''}</ul></details>
</article>`;
}

/** The page. `results` and `sites` are what audit.mjs collects, `kindsOf` groups findings that are alike, `shots` is what pictures() gave. */
export function webpage({ results, sites = [], kindsOf, criteria, shots, date = new Date() }) {
  const list = (title, findings, note = '') => {
    if (!findings?.length) return '';
    return `<h3>${title}</h3>${note && `<p>${note}</p>`}${kindsOf(findings).map((kind) => card(kind, { shots, criteria, level: 4 })).join('\n')}`;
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
:root { color-scheme: light; --ink: #1c1f26; --soft: #525866; --line: #d5d9e2; --mark: #b3005a; }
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
img { display: block; max-width: 100%; height: auto; border: 1px solid var(--line); }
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
@media print { body { background: #fff; } article { break-inside: avoid; } }
</style>
</head>
<body>
<main>
<h1>Accessibility report</h1>
<p>${esc(date.toLocaleDateString('en-GB', { day: 'numeric', month: 'long', year: 'numeric' }))}. The pink frame in a picture marks the place. The pictures show the page as it normally looks, so a problem that comes with zooming, hovering or the keyboard is described but not seen in them.</p>
<p>This was an automatic check. Some findings are wrong: on sites it had never seen, about one kind in six. So look at the picture before you change anything. It cannot find every barrier either, so a page without findings can still shut people out.</p>
${parts.length > 1 ? `<nav aria-label="Pages in this report"><ul>${parts.map((p, i) => `<li><a href="#page-${i + 1}">${esc(p.name)}</a>: ${p.error ? 'not checked' : count(p.findings, p.unfinished).toLowerCase()}</li>`).join('')}</ul></nav>` : ''}
${parts.map((p, i) => `<section aria-labelledby="page-${i + 1}">
<h2 id="page-${i + 1}">${esc(p.name)}</h2>
${p.link ? `<p>${/^https?:/.test(p.link) ? `<a href="${esc(p.link)}">${esc(p.link)}</a>` : esc(p.link.slice(0, 100))}${p.viewport ? `, in a window of ${p.viewport.width} × ${p.viewport.height}` : ''}</p>` : ''}
${p.error ? `<p class="open"><strong>Not checked.</strong> ${esc(p.error)}</p>` : `<p class="count">${count(p.findings, p.unfinished)}</p>
${open(p.unfinished)}
${list('Problems', p.findings)}
${list('For a person to check', p.review, 'The check is not sure about these. They are not counted above.')}
${list('Beyond what the law asks', p.strict, 'Advice for making it easier still. Not counted above.')}`}
</section>`).join('\n')}
</main>
</body>
</html>
`;
}
