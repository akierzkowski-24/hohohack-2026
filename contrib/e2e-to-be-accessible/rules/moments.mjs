// A picture of the window at the moment a rule sees a fault: the menu open, the mouse on it, the page 320 px wide. The report shows it.
// Nothing is drawn into the page, since rules watch it for changes: `mark` says where the place is, and the report lays a frame there.
// shortcut: Chromium only (CDP), and not in iframes, where the report's own picture at rest stands in; take them there once a frame's fault needs one.
const kept = new WeakSet();
/** Rules take pictures only on pages given here: it costs them time. */
export const keepPictures = (page) => { kept.add(page); };
export const wanted = (page) => kept.has(page);

/** What to cut out of the window for a box in it: enough around it to know the place again, no less than 480 x 200. Null when it is not in the window. */
export function crop(box, view) {
  const left = Math.max(0, box.x), top = Math.max(0, box.y), right = Math.min(view.width, box.x + box.width), bottom = Math.min(view.height, box.y + box.height);
  if (right - left < 2 || bottom - top < 2) return null;
  const span = (from, to, least, max) => { const room = Math.max(60, (least - (to - from)) / 2), a = Math.max(0, Math.min(from - room, max - least)); return [a, Math.min(max, Math.max(to + room, a + least))]; };
  const [x, x2] = span(left, right, Math.min(480, view.width), view.width), [y, y2] = span(top, bottom, Math.min(200, view.height), view.height);
  return { x, y, width: x2 - x, height: y2 - y, mark: [left - x, top - y, right - left, bottom - top] };
}

/**
 * The window now, with the place of `selector` in it; undefined when pictures are not wanted or it cannot be seen. It never fails a rule.
 * `near` cuts out the place, for what is about the thing itself and not about the window; never while the mouse holds something open; `scroll` brings it into view first, and puts the page back.
 */
export async function moment(page, selector, { near = false, scroll = false } = {}) {
  if (!wanted(page)) return undefined;
  let cdp, places;
  try {
    const el = await page.locator(selector).first().elementHandle({ timeout: 500 });
    if (scroll) places = await el.evaluateHandle((node) => {
      const was = [];
      for (let n = node; n; n = n.parentNode?.host ?? n.parentElement) was.push([n, n.scrollLeft, n.scrollTop]);
      node.scrollIntoView({ block: 'center', inline: 'nearest', behavior: 'instant' });
      return was;
    });
    const box = await el.boundingBox(), view = page.viewportSize(), cut = box && crop(box, view);
    if (!cut) return undefined;
    const part = near ? cut : { x: 0, y: 0, ...view, mark: [cut.x + cut.mark[0], cut.y + cut.mark[1], cut.mark[2], cut.mark[3]] };
    const [left, top] = near ? await page.evaluate(() => [scrollX, scrollY]) : [];
    cdp = await page.context().newCDPSession(page);
    const { data } = await cdp.send('Page.captureScreenshot', { format: 'jpeg', quality: 70, ...(near && { clip: { x: part.x + left, y: part.y + top, width: part.width, height: part.height, scale: 1 } }) }); // with a clip the page is told that the mouse left, which shuts a menu
    return { src: `data:image/jpeg;base64,${data}`, width: Math.round(part.width), height: Math.round(part.height), mark: part.mark, note: 'Taken the moment the check saw it.' };
  } catch { return undefined; } finally {
    await places?.evaluate((was) => { for (const [n, left, top] of was) n.scrollTo({ left, top, behavior: 'instant' }); }).catch(() => {});
    await cdp?.detach().catch(() => {});
  }
}
/** The same for findings that are already told, each brought into view. */
export async function moments(page, findings, options) {
  if (!wanted(page)) return findings;
  for (const f of findings) { const shot = await moment(page, f.selector, { scroll: true, ...options }); if (shot) f.shot = shot; }
  return findings;
}
