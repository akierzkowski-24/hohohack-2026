// A shown iframe, of any origin, in the shape of a page, so that the rules here can read and use it as they do a page.
// Positions in the frame are turned into positions in the window for the mouse and for pictures. Nothing is ever pressed through
// what the page around it lays over the frame, as a cookie banner: that click would land on the banner.
//
// shortcut: a frame scaled or turned by CSS gets the wrong positions; work with a matrix once such a frame matters.

// Left to the page as a whole: the title (a frame's is not shown; axe judges the iframe's own), time limits (they need a second load
// with a clock of its own), flashing (its pictures of the window show the frames too), and other window sizes and the dark theme.
const WHOLE_PAGE = ['page-title', 'timing', 'flashing', 'other-screens'];
export const inFrames = (rules) => rules.filter((rule) => !WHOLE_PAGE.includes(rule.id));
/** Rules that read pixels, so a frame that something lies on cannot be judged by them. */
export const PIXELS = ['contrast-painted', 'non-text-contrast', 'contrast-states', 'focus-contrast'];

/** `at` is the selector of the iframe; one inside another is `outer >>> inner`. With `use`, keys go to the frame. */
export async function framePage(page, at, { use = false } = {}) {
  let chain = [], frame, reloading = false, over = false, pressed = false;
  const enter = async () => {
    chain = []; frame = page;
    for (const part of at.split(' >>> ')) {
      const handle = await frame.locator(part).elementHandle({ timeout: 5_000 });
      chain.push(handle);
      frame = await handle.contentFrame();
      if (!frame) throw new Error('not an iframe any more');
    }
    await frame.waitForLoadState('load', { timeout: 10_000 });
    // All of a tall frame in the window, so that a picture can hold what it shows.
    const size = page.viewportSize(), { height } = await chain[0].boundingBox() ?? { height: 0 };
    if (size && height > size.height) { await page.setViewportSize({ width: size.width, height: Math.min(2_000, Math.ceil(height)) }); await page.waitForTimeout(300); }
    for (const handle of chain) await handle.evaluate((node) => node.scrollIntoView({ block: 'center', behavior: 'instant' }));
    if (use) await frame.evaluate(() => { const mark = document.createElement('span'); mark.tabIndex = -1; document.body.prepend(mark); mark.focus({ preventScroll: true }); mark.remove(); });
  };
  /** A point of the frame's window as a point of the page's, and whether the frame is what lies there. */
  const outward = async (x, y) => {
    let point = { x, y, free: true };
    for (const handle of chain.toReversed()) {
      const outer = await handle.evaluate((node, [x, y]) => {
        const box = node.getBoundingClientRect(), style = getComputedStyle(node);
        const at = { x: box.left + node.clientLeft + parseFloat(style.paddingLeft) + x, y: box.top + node.clientTop + parseFloat(style.paddingTop) + y };
        return { ...at, free: node.getRootNode().elementFromPoint(at.x, at.y) === node };
      }, [point.x, point.y]);
      point = { ...outer, free: outer.free && point.free };
    }
    return point;
  };
  const guard = (route) => {
    const request = route.request();
    let top = false;
    try { top = request.isNavigationRequest() && request.frame() === page.mainFrame(); } catch { /* a request with no frame */ }
    return (top && !reloading ? route.fulfill({ status: 204 }) : route.fallback()).catch(() => {});
  };
  const mouse = {
    move: async (x, y, options) => { const to = await outward(x, y); over = to.free; await page.mouse.move(over ? to.x : 0, over ? to.y : 0, options); },
    down: async () => { if (over) { pressed = true; await page.mouse.down(); } },
    up: async () => { if (pressed) { pressed = false; await page.mouse.up(); } },
    click: async (x, y) => { await mouse.move(x, y); if (over) { const to = await outward(x, y); await page.mouse.click(to.x, to.y); } },
  };
  /** DevTools for the frame: its own process has a session, else its document is one of several in its parent's. */
  const newCDPSession = async () => {
    const context = page.context(), main = await context.newCDPSession(page);
    let own = main, contextId;
    for (let owner = frame; owner !== page.mainFrame(); owner = owner.parentFrame()) {
      const session = await context.newCDPSession(owner).catch(() => null);
      if (session) { own = session; break; }
    }
    const token = String(Math.random()), key = 'audit.frame', worlds = [];
    own.on('Runtime.executionContextCreated', ({ context: world }) => worlds.push(world.id));
    await frame.evaluate(([key, token]) => { window[Symbol.for(key)] = token; }, [key, token]);
    await own.send('Runtime.enable');
    for (const id of worlds) {
      const { result } = await own.send('Runtime.evaluate', { contextId: id, expression: `window[Symbol.for(${JSON.stringify(key)})]` }).catch(() => ({ result: {} }));
      if (result.value === token) contextId = id;
    }
    await own.send('Runtime.disable');
    return {
      send: async (method, params) => {
        if (method === 'Page.captureScreenshot') {
          const [from, inner, around] = [await outward(0, 0), await frame.evaluate(() => [scrollX, scrollY]), await page.evaluate(() => [scrollX, scrollY])];
          return main.send(method, { ...params, clip: { ...params.clip, x: params.clip.x + from.x - inner[0] + around[0], y: params.clip.y + from.y - inner[1] + around[1] } });
        }
        return own.send(method, method === 'Runtime.evaluate' ? { ...params, contextId } : params);
      },
      detach: async () => { for (const session of new Set([own, main])) await session.detach().catch(() => {}); },
    };
  };
  await page.route('**/*', guard);
  await enter();
  return {
    evaluate: (...args) => frame.evaluate(...args), locator: (...args) => frame.locator(...args), content: () => frame.content(), setContent: (...args) => frame.setContent(...args),
    // A frame written by the page has no address of its own, and what may be done in it is decided by the page's.
    url: () => (/^(about|data|blob):/.test(frame.url()) ? page.url() : frame.url()),
    mainFrame: () => frame, isClosed: () => page.isClosed() || frame.isDetached(),
    // Escape is for what the pointer opened in the frame, which hears no key while the page around it has the focus. Tab may leave.
    keyboard: { press: async (key) => { if (key === 'Escape') await frame.evaluate(() => { if (!document.hasFocus()) window.focus(); }); await page.keyboard.press(key); } }, mouse, context: () => ({ newCDPSession }),
    route: (...args) => page.route(...args), unroute: (...args) => page.unroute(...args), on: (...args) => page.on(...args), off: (...args) => page.off(...args),
    viewportSize: () => page.viewportSize(), waitForTimeout: (ms) => page.waitForTimeout(ms),
    reload: async (options) => { reloading = true; try { await page.reload(options); await enter(); } finally { reloading = false; } },
    /** Whether nothing of the page around it lies on the frame. */
    clear: async () => {
      const [width, height] = await frame.evaluate(() => [innerWidth, innerHeight]);
      for (const [x, y] of [[0.5, 0.5], [0.05, 0.05], [0.95, 0.05], [0.05, 0.95], [0.95, 0.95]]) if (!(await outward(width * x, height * y)).free) return false;
      return true;
    },
    leave: () => page.unroute('**/*', guard).catch(() => {}),
  };
}
