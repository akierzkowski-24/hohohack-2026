// Checks beyond what the law asks: WCAG 2.2 level AAA, and the settings people make in their own system. Zero AI.
//
//   target-44        2.5.5   controls smaller than 44x44 px
//   focus-clear      2.4.12  a control with focus that is partly covered (wholly covered is 2.4.11, level AA)
//   focus-strong     2.4.13  a focus mark smaller than a 2 px line around the control, or with less than 3:1 between its two states
//   easy-reading     1.4.8   long text in lines over 80 characters, justified, or with lines closer than 1.5
//   less-motion              movement that goes on although the system asks for less motion (prefers-reduced-motion)
//   small-text               running text under 14 px, or in a thin weight          )
//   bars-when-zoomed         fixed bars that take a third of the window at 400% zoom ) no WCAG rule asks for these;
//   endless-page             a footer that runs away because more keeps loading      ) people in forums do
//   forced-colors            custom box-shadow focus rings or SVG icons that vanish in Windows High Contrast
//   skip-link-works  2.4.1   first skip link points to a missing/hidden target or fails to move keyboard focus
//   root-font-size   1.4.4   running text ignores doubling html root font-size (px instead of rem)
//   prefers-contrast         borderless ghost controls that blend into the background under prefers-contrast: more
//
// They are advice: audit.mjs --strict lists them apart, does not count them and never fails because of them.
// The same component over and over is one finding that says how many there are.
// shortcut: main frame only, Chromium only, and the Tab walk ends after 80 controls; raise STOPS once someone needs a whole long page.
import { inPage } from './content.mjs';
import { strictRules } from './documents.mjs';
import { pastBanner } from './looks.mjs';
import { changed } from './pixels.mjs';

const STOPS = 80;
const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

// Runs in the page. `list` holds { el, detail, wcag }; elements built alike, with the same kind of problem, become one finding.
const FOLD = `(k, list) => {
  const like = (el) => [el.localName, el.getAttribute('role'), el.getAttribute('class')?.replace(/\\d+/g, '#'), el.parentElement?.localName, el.parentElement?.getAttribute('class')?.replace(/\\d+/g, '#')].join('|');
  for (const same of Map.groupBy(list, (f) => f.wcag + (f.kind ?? '') + like(f.el)).values()) k.add(same[0].wcag, same[0].el, same[0].detail + (same.length > 1 ? ' (and ' + (same.length - 1) + ' more like it)' : ''));
}`;
const reading = (id, wcag, read) => ({
  id, wcag, mutates: false,
  run: async (page, { signal } = {}) => (signal?.aborted ? Object.assign([], { incomplete: true })
    : (await inPage(page, `(k) => { (${FOLD})(k, (${read})(k)); return k.findings; }`)).map((f) => ({ rule: id, ...f }))),
});

function targets44(k) {
  const CONTROL = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=button], [role=link], [role=checkbox], [role=radio], [role=switch], [role=tab], [role=menuitem], [role=option]';
  // The area that answers a click: the control with its label, and what it holds.
  const area = (el) => {
    const boxes = [el, ...(el.labels ?? []), ...el.querySelectorAll('*')].filter((n) => k.shown(n)).flatMap((n) => [...n.getClientRects()]).filter((r) => r.width > 1 && r.height > 1);
    if (!boxes.length) return null;
    return { width: Math.max(...boxes.map((r) => r.right)) - Math.min(...boxes.map((r) => r.left)), height: Math.max(...boxes.map((r) => r.bottom)) - Math.min(...boxes.map((r) => r.top)) };
  };
  const small = (el) => { const a = area(el); return a && (Math.round(a.width) < 44 || Math.round(a.height) < 44) ? a : null; };
  const all = k.$$(CONTROL).filter((el) => k.shown(el) && !el.disabled && !el.parentElement?.closest(CONTROL) && getComputedStyle(el).pointerEvents !== 'none');
  const inText = (el) => { // a link in a line of text is as tall as the line
    if (!el.matches('a, [role=link]') || !/^inline$/.test(getComputedStyle(el).display)) return false;
    let block = el.parentElement;
    while (block && /^inline/.test(getComputedStyle(block).display)) block = block.parentElement;
    return block && [...block.childNodes].some((n) => n !== el && !n.contains?.(el) && !n.querySelector?.('a') && k.clean(n.textContent).length > 1);
  };
  return all.flatMap((el) => {
    const a = small(el);
    if (!a || inText(el)) return [];
    if (el.matches('input[type=checkbox], input[type=radio]') && getComputedStyle(el).appearance !== 'none' && !(el.labels?.length)) return []; // the browser's own size
    if (el.href && all.some((other) => other !== el && other.href === el.href && !small(other))) return []; // a large link does the same
    return [{ el, wcag: '2.5.5', detail: `can be hit on ${Math.round(a.width)}x${Math.round(a.height)} px; 44x44 is easier for people whose hands shake` }];
  });
}

function easyReading(k) {
  return k.$$('p, li, dd, blockquote').filter((el) => k.shown(el) && k.clean(el.textContent).length > 200 && !el.querySelector('p, li, table, pre, code')).flatMap((el) => {
    const style = getComputedStyle(el), range = document.createRange();
    range.selectNodeContents(el);
    // Lines by where they stand: rectangles that share a height are one line.
    const lines = [];
    for (const r of [...range.getClientRects()].filter((q) => q.width > 1).sort((a, b) => a.top - b.top)) { const last = lines.at(-1); if (last && r.top < last.bottom - 2) { last.right = Math.max(last.right, r.right); last.left = Math.min(last.left, r.left); last.bottom = Math.max(last.bottom, r.bottom); } else lines.push({ left: r.left, right: r.right, bottom: r.bottom }); }
    if (lines.length < 3 || /[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/.test(el.textContent)) return []; // 40 characters is the limit there; not measured
    const width = lines.reduce((sum, l) => sum + l.right - l.left, 0), longest = Math.max(...lines.map((l) => l.right - l.left));
    const characters = Math.round((k.clean(el.textContent).length / width) * longest), spacing = parseFloat(style.lineHeight) / parseFloat(style.fontSize);
    const wrong = [characters > 84 && `lines of about ${characters} characters (80 at most)`, style.textAlign === 'justify' && 'text stretched to both edges', // the count is an estimate, so a few over pass
      (style.lineHeight === 'normal' || spacing < 1.49) && `lines ${style.lineHeight === 'normal' ? 'at the browser\'s own tight distance' : `${Math.round(spacing * 100) / 100} apart`} (1.5 at least)`].filter(Boolean);
    return wrong.length ? [{ el, wcag: '1.4.8', kind: wrong.length, detail: `is hard to read for people with dyslexia: ${wrong.join(', ')}` }] : [];
  });
}

/** One walk with Tab for both focus checks: how much of each control is free, and what its picture gains when focus arrives. */
async function focusWalk(page, { signal } = {}) {
  const out = [], view = page.viewportSize(), end = Date.now() + 40_000;
  const at = () => inPage(page, `(k) => {
    let el = document.activeElement;
    while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement;
    if (!el || el === document.body || el === document.documentElement) return null;
    window.__strict ??= { seen: new Set(), last: null };
    const again = window.__strict.seen.has(el); window.__strict.seen.add(el); window.__strict.last = el;
    const r = el.getBoundingClientRect(), root = el.getRootNode(), s = getComputedStyle(el);
    // A grid over the part in view. Cover counts only when it is painted: an empty layer that catches clicks hides nothing.
    const points = [];
    for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const x = r.left + 2 + (r.width - 4) * i / 4, y = r.top + 2 + (r.height - 4) * j / 4; if (x >= 0 && y >= 0 && x < innerWidth && y < innerHeight) points.push([x, y]); }
    const solid = (n) => { const c = getComputedStyle(n), alpha = /rgba\\(.*, ([\\d.]+)\\)|\\/ ([\\d.]+)\\)/.exec(c.backgroundColor); return n.matches('img, video, canvas') || (c.opacity > 0.9 && c.backgroundColor !== 'transparent' && (!alpha || Number(alpha[1] ?? alpha[2]) > 0.9)); };
    const over = points.map(([x, y]) => { const top = root.elementFromPoint(x, y); if (!top || el.contains(top) || top.contains(el) || [...(el.labels ?? [])].some((l) => l.contains(top))) return null; for (let n = top; n && !n.contains(el); n = n.parentElement) if (solid(n)) return n; return null; }).filter(Boolean);
    return { again, box: { x: r.left, y: r.top, width: r.width, height: r.height }, own: /auto/.test(s.outlineStyle), tiny: r.width < 4 || r.height < 4 || s.opacity === '0', points: points.length, over: over.length, by: over[0] ? k.describe(over[0]) : '' };
  }`);
  // Kept in the page until the walk is over, so that one component with a weak mark is one finding.
  const tell = (wcag, detail, which) => page.evaluate((f) => { (window.__strict.list ??= []).push({ ...f, el: window.__strict[f.which] }); }, { wcag, detail, which });
  const clipOf = (b) => { const x = Math.max(0, Math.floor(b.x - 6)), y = Math.max(0, Math.floor(b.y - 6)); return { x, y, width: Math.min(view.width, Math.ceil(b.x + b.width + 6)) - x, height: Math.min(view.height, Math.ceil(b.y + b.height + 6)) - y }; };
  await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
  let before = null; // the control that had focus a moment ago, with its picture
  for (let i = 0; i < STOPS; i += 1) {
    if (signal?.aborted || Date.now() > end) { out.incomplete = true; break; }
    await page.keyboard.press('Tab');
    await sleep(120); // a mark may fade in, and the page scrolls
    if (before) {
      // Where it is now, without focus. The size asked for is that of a line 2 px thick just inside its edge.
      const now = await page.evaluate(() => { const el = window.__strict.last; window.__strict.previous = el; const r = el.isConnected ? el.getBoundingClientRect() : null; return r && { x: r.left, y: r.top, width: r.width, height: r.height }; });
      if (now && Math.round(now.width) === Math.round(before.box.width) && Math.round(now.height) === Math.round(before.box.height)) {
        const clip = clipOf(now);
        const diff = clip.width === before.clip.width && clip.height === before.clip.height && clip.width > 0 && clip.height > 0 ? changed(await page.screenshot({ clip }), before.picture) : null;
        const need = Math.max(8, 4 * (now.width + now.height) - 16);
        // No change at all is 2.4.7 and reported by the audit itself.
        if (diff && diff.any >= 8 && diff.strong < need * 0.9) await tell('2.4.13', `its focus mark is easy to miss: ${diff.strong} px change by 3:1 or more, where a 2 px line around it would be ${Math.round(need)}`, 'previous');
      }
    }
    before = null;
    const stop = await at();
    if (!stop) { if (i > 0) break; continue; }
    if (stop.again) break;
    if (stop.tiny || stop.points === 0) continue;
    if (stop.over > 0 && stop.over < stop.points) await tell('2.4.12', `is partly covered by ${stop.by} when it has focus`, 'last');
    const clip = clipOf(stop.box);
    // The browser's own mark is exempt; half a control in view would give half a mark.
    if (!stop.own && stop.over === 0 && stop.points === 25 && clip.width > 0 && clip.height > 0) before = { box: stop.box, clip, picture: await page.screenshot({ clip }) };
  }
  const found = await inPage(page, `(k) => { (${FOLD})(k, (window.__strict?.list ?? []).filter((f) => f.el.isConnected)); return k.findings; }`);
  out.push(...found.map((f) => ({ ...f, rule: f.wcag === '2.4.12' ? 'focus-clear' : 'focus-strong' })));
  return out;
}

function smallText(k) {
  return k.$$('p, li, dd, blockquote').filter((el) => k.shown(el) && k.clean(el.textContent).length > 100 && !el.querySelector('p, li, table')).flatMap((el) => {
    const { fontSize, fontWeight } = getComputedStyle(el), size = Math.round(parseFloat(fontSize) * 10) / 10;
    const wrong = [size < 14 && `only ${size} px`, Number(fontWeight) < 400 && size < 24 && `in a thin weight (${fontWeight})`].filter(Boolean);
    return wrong.length ? [{ el, wcag: 'reading comfort', kind: wrong.join(), detail: `is running text ${wrong.join(' and ')}; people with low vision or dyslexia name small, thin letters most often` }] : [];
  });
}

/** 1280x1024 at 400% zoom: how much of the window do bars that stay put leave for the page? */
async function barsWhenZoomed(page) {
  await pastBanner(page);
  await page.setViewportSize({ width: 320, height: 256 });
  await sleep(500);
  await page.mouse.move(160, 128);
  await page.mouse.wheel(0, 700);
  await sleep(700);
  return (await inPage(page, `(k) => { (${FOLD})(k, (${(k) => {
    const rows = new Array(innerHeight).fill(null);
    for (const el of k.$$('body *')) {
      const s = getComputedStyle(el);
      if (!/fixed|sticky/.test(s.position) || !k.painted(el)) continue;
      const r = el.getBoundingClientRect(), hit = document.elementFromPoint(innerWidth / 2, Math.min(innerHeight - 1, Math.max(0, r.top + r.height / 2)));
      if (r.width < innerWidth * 0.7 || !hit || !el.contains(hit)) continue;
      for (let y = Math.max(0, Math.floor(r.top)); y < Math.min(innerHeight, r.bottom); y += 1) rows[y] ??= el;
    }
    const taken = rows.filter(Boolean).length, share = Math.round((taken / innerHeight) * 100), el = rows.find(Boolean);
    return share >= 33 && scrollY > 0 ? [{ el, wcag: 'user settings', detail: `and bars like it stay in place and take ${share}% of the window at 400% zoom, so people who enlarge the page read through a slit; let them scroll away on small windows` }] : [];
  }})(k)); return k.findings; }`)).map((f) => ({ rule: 'bars-when-zoomed', ...f }));
}

/** Four times to the end of the page: does it ever come? */
async function endlessPage(page) {
  const end = () => page.evaluate(() => { const h = document.documentElement.scrollHeight; scrollTo(0, h); return h; });
  let grew = 0;
  for (let i = 0, last = await end(); i < 4; i += 1) { await sleep(1_500); const now = await end(); if (now > last + 200) grew += 1; last = now; }
  if (grew < 4) return [];
  return (await inPage(page, `(k) => { (${FOLD})(k, (${(k) => k.$$('footer, [role=contentinfo]').filter((el) => el.querySelector('a[href]') && !el.closest('article, main')).slice(-1)
    .map((el) => ({ el, wcag: 'user settings', detail: 'moves away each time a person gets near it, because more keeps loading; keyboard users never reach its links and nobody knows how much is left; load more with a button' }))})(k)); return k.findings; }`)).map((f) => ({ rule: 'endless-page', ...f }));
}

async function lessMotion(page, { signal } = {}) {
  await page.emulateMedia({ reducedMotion: 'reduce' });
  await page.reload({ waitUntil: 'load', timeout: 45_000 }); // scripts often ask only once
  await sleep(2_500);
  if (signal?.aborted) return Object.assign([], { incomplete: true });
  return (await inPage(page, `(k) => { (${FOLD})(k, (${(k) => {
    const MOVES = /^(transform|translate|rotate|scale|left|top|right|bottom|margin|offsetDistance|backgroundPosition|objectPosition)/;
    const busy = (el) => el.closest('[role=progressbar], [role=status], [aria-busy=true], video') || /skeleton|shimmer|load|spinner/i.test(`${el.getAttribute('class')} ${el.id}`);
    const moving = document.getAnimations().filter((a) => {
      const el = a.effect?.target, time = a.effect?.getComputedTiming();
      if (!(el instanceof Element) || a.playState !== 'running' || a.timeline !== document.timeline || !(time.endTime > 5_000) || busy(el) || !k.shown(el)) return false;
      const r = el.getBoundingClientRect(), frames = a.effect.getKeyframes();
      return r.width >= 48 && r.height >= 16 && Object.keys(frames[0] ?? {}).some((p) => MOVES.test(p) && new Set(frames.map((f) => f[p])).size > 1);
    }).map((a) => a.effect.target);
    const films = k.$$('video[autoplay]').filter((v) => k.shown(v) && !v.paused && v.getBoundingClientRect().width >= 100 && (v.loop || v.duration > 5));
    return [...new Set([...moving, ...films])].map((el) => ({ el, wcag: 'user settings', detail: 'keeps moving although the system asks for less motion, which makes some people dizzy or sick; stop it under @media (prefers-reduced-motion: reduce)' }));
  }})(k)); return k.findings; }`)).map((f) => ({ rule: 'less-motion', ...f }));
}

async function forcedColors(page, { signal } = {}) {
  const candidates = await page.evaluate(() => {
    const out = [];
    const controls = [...document.querySelectorAll('a[href], button, input:not([type=hidden]), select, textarea')]
      .filter((el) => el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }))
      .slice(0, 25);
    window.__forcedTargets = [];
    for (const el of controls) {
      el.blur();
      const rest = getComputedStyle(el);
      const restBorder = rest.borderTopWidth + '|' + rest.borderTopColor;
      el.focus({ preventScroll: true });
      if (document.activeElement !== el) continue;
      const s = getComputedStyle(el);
      const focusBorder = s.borderTopWidth + '|' + s.borderTopColor;
      const noOutline = s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0;
      if (noOutline && s.boxShadow !== 'none' && focusBorder === restBorder) {
        const idx = window.__forcedTargets.push(el) - 1;
        out.push(idx);
      }
      el.blur();
    }
    return out;
  });
  if (signal?.aborted) return Object.assign([], { incomplete: true });
  const found = [];
  try {
    await page.emulateMedia({ forcedColors: 'active' });
    await sleep(150);
    const results = await inPage(page, `(k) => {
      const list = [];
      const targets = window.__forcedTargets ?? [];
      for (const el of targets) {
        if (!el?.isConnected) continue;
        el.focus({ preventScroll: true });
        if (document.activeElement !== el) continue;
        const s = getComputedStyle(el);
        const noOutline = s.outlineStyle === 'none' || parseFloat(s.outlineWidth) === 0;
        if (noOutline && s.boxShadow === 'none') {
          list.push({ el, wcag: 'user settings', kind: 'focus-shadow', detail: 'draws its focus ring only with box-shadow, which forced-colors (High Contrast) mode removes; add outline: 2px solid transparent' });
        }
        el.blur();
      }
      const norm = (c) => (c || '').replace(/\\s+/g, '').toLowerCase();
      const canvasProbe = document.createElement('span');
      canvasProbe.style.backgroundColor = 'Canvas';
      document.body.append(canvasProbe);
      const canvasBg = norm(getComputedStyle(canvasProbe).backgroundColor);
      canvasProbe.remove();
      for (const el of k.$$('a[href], button, [role=button], [role=link]')) {
        if (!k.shown(el) || k.clean(el.textContent).length > 0) continue;
        const svg = el.querySelector('svg');
        if (!svg) continue;
        const shapes = [...svg.querySelectorAll('path, circle, rect, polygon, polyline, line, ellipse')];
        if (!shapes.length) continue;
        const elBg = norm(getComputedStyle(el).backgroundColor);
        const bg = elBg && !elBg.endsWith(',0)') && elBg !== 'transparent' ? elBg : canvasBg;
        let hasPainted = false, visiblePaint = false;
        for (const sh of shapes) {
          const st = getComputedStyle(sh);
          const f = norm(st.fill), sk = norm(st.stroke);
          if (f && f !== 'none' && f !== 'transparent') {
            hasPainted = true;
            if (f !== bg) visiblePaint = true;
          }
          if (sk && sk !== 'none' && sk !== 'transparent') {
            hasPainted = true;
            if (sk !== bg) visiblePaint = true;
          }
        }
        if (hasPainted && !visiblePaint) {
          list.push({ el, wcag: 'user settings', kind: 'svg-canvas', detail: 'its inline SVG icon matches the forced Canvas background and disappears in High Contrast mode; use currentColor or system colors' });
        }
      }
      (${FOLD})(k, list);
      return k.findings;
    }`);
    found.push(...results.map((f) => ({ rule: 'forced-colors', ...f })));
  } finally {
    await page.evaluate(() => { document.activeElement?.blur?.(); delete window.__forcedTargets; }).catch(() => {});
    await page.emulateMedia({ forcedColors: 'none' }).catch(() => {});
  }
  return found;
}

async function skipLinkWorks(page, { signal } = {}) {
  await page.evaluate(() => { document.activeElement?.blur?.(); window.scrollTo(0, 0); });
  const SKIP_RE = /\b(skip|jump|main|content)\b|przejd[zź]|do tre[sś]ci|zum inhalt|aller au contenu|ir al contenido/i;
  let foundSkip = null;
  for (let i = 0; i < 5; i += 1) {
    if (signal?.aborted) return Object.assign([], { incomplete: true });
    await page.keyboard.press('Tab');
    const hit = await page.evaluate((reSrc) => {
      const el = document.activeElement;
      if (!el || el.localName !== 'a') return null;
      const href = el.getAttribute('href') ?? '';
      if (!href.startsWith('#') || href.length < 2) return null;
      const text = (el.innerText || el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim();
      if (!new RegExp(reSrc, 'i').test(text)) return null;
      let targetId = href.slice(1);
      try { targetId = decodeURIComponent(targetId); } catch { /* keep raw id */ }
      const target = document.getElementById(targetId);
      const visible = Boolean(target && target.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }));
      window.__skipLinkEl = el;
      window.__skipTargetEl = target;
      return { targetId, exists: Boolean(target), visible };
    }, SKIP_RE.source);
    if (hit) { foundSkip = hit; break; }
  }
  if (!foundSkip) {
    await page.evaluate(() => { delete window.__skipLinkEl; delete window.__skipTargetEl; }).catch(() => {});
    return [];
  }
  try {
    if (!foundSkip.exists || !foundSkip.visible) {
      return (await inPage(page, `(k) => { const el = window.__skipLinkEl; if (el) k.add('2.4.1', el, ${JSON.stringify(`points to #${foundSkip.targetId}, which is missing or hidden`)}); return k.findings; }`)).map((f) => ({ rule: 'skip-link-works', ...f }));
    }
    await page.keyboard.press('Enter');
    await sleep(100);
    let inside = await page.evaluate(() => {
      const target = window.__skipTargetEl;
      const active = document.activeElement;
      return Boolean(target && active && (active === target || target.contains(active)));
    });
    if (!inside) {
      await page.keyboard.press('Tab');
      await sleep(50);
      inside = await page.evaluate(() => {
        const target = window.__skipTargetEl;
        const active = document.activeElement;
        return Boolean(target && active && (active === target || target.contains(active)));
      });
    }
    if (!inside) {
      return (await inPage(page, `(k) => { const el = window.__skipLinkEl; if (el) k.add('2.4.1', el, ${JSON.stringify(`activating the skip link did not move keyboard focus to #${foundSkip.targetId}; add tabindex="-1" on the target`)}); return k.findings; }`)).map((f) => ({ rule: 'skip-link-works', ...f }));
    }
    return [];
  } finally {
    await page.evaluate(() => { document.activeElement?.blur?.(); delete window.__skipLinkEl; delete window.__skipTargetEl; }).catch(() => {});
  }
}

async function rootFontSize(page, { signal } = {}) {
  if (signal?.aborted) return Object.assign([], { incomplete: true });
  const before = await page.evaluate(() => {
    const blocks = [...document.querySelectorAll('p, li, dd, blockquote')]
      .filter((el) => el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) && !el.querySelector('p, li, dd, blockquote') && (el.innerText ?? '').trim().length >= 60);
    if (blocks.length < 2 && !(blocks.length === 1 && (blocks[0].innerText ?? '').trim().length >= 120)) return null;
    window.__rootSizeBlocks = blocks;
    const sizes = blocks.map((el) => parseFloat(getComputedStyle(el).fontSize)).sort((a, b) => a - b);
    return {
      median: sizes[Math.floor(sizes.length / 2)],
      style: document.documentElement.getAttribute('style'),
    };
  });
  if (!before) return [];
  try {
    await page.evaluate(() => { document.documentElement.style.setProperty('font-size', '200%', 'important'); });
    await sleep(100);
    const afterMedian = await page.evaluate(() => {
      const blocks = window.__rootSizeBlocks ?? [];
      const sizes = blocks.filter((el) => el.isConnected).map((el) => parseFloat(getComputedStyle(el).fontSize)).sort((a, b) => a - b);
      return sizes.length ? sizes[Math.floor(sizes.length / 2)] : 0;
    });
    if (afterMedian > 0 && afterMedian < before.median * 1.3) {
      return [{
        rule: 'root-font-size',
        wcag: '1.4.4',
        element: '<html>',
        selector: 'html',
        detail: `body text stayed at ${Math.round(afterMedian * 10) / 10} px (from ${Math.round(before.median * 10) / 10} px) when browser root font-size doubled; use rem instead of px so user font-size settings work`,
      }];
    }
    return [];
  } finally {
    await page.evaluate((oldStyle) => {
      if (oldStyle === null) document.documentElement.removeAttribute('style');
      else document.documentElement.setAttribute('style', oldStyle);
      delete window.__rootSizeBlocks;
    }, before.style).catch(() => {});
  }
}

async function prefersContrast(page, { signal } = {}) {
  if (signal?.aborted) return Object.assign([], { incomplete: true });
  try {
    await page.emulateMedia({ contrast: 'more' });
    await sleep(150);
    const results = await inPage(page, `(k) => {
      const parseRgba = (str) => {
        const m = /rgba?\\(([\\d.]+)[,\\s]+([\\d.]+)[,\\s]+([\\d.]+)(?:[,/\\s]+([\\d.]+))?/.exec(str || '');
        if (!m) return null;
        return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: m[4] === undefined ? 1 : Number(m[4]) };
      };
      const lum = ({ r, g, b }) => {
        const ch = (v) => { const s = v / 255; return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
        return 0.2126 * ch(r) + 0.7152 * ch(g) + 0.0722 * ch(b);
      };
      const ratio = (c1, c2) => {
        const l1 = lum(c1), l2 = lum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };
      const bgOf = (el) => {
        for (let n = el; n; n = n.parentElement) {
          const c = parseRgba(getComputedStyle(n).backgroundColor);
          if (c && c.a > 0.05) return c;
        }
        return { r: 255, g: 255, b: 255, a: 1 };
      };
      const hasEdge = (s) => {
        for (const side of ['Top', 'Right', 'Bottom', 'Left']) {
          const style = s['border' + side + 'Style'];
          const width = parseFloat(s['border' + side + 'Width']);
          const col = parseRgba(s['border' + side + 'Color']);
          if (style && style !== 'none' && width > 0 && col && col.a > 0.05) return true;
        }
        if (s.boxShadow && s.boxShadow !== 'none') return true;
        const oCol = parseRgba(s.outlineColor);
        if (s.outlineStyle && s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) > 0 && oCol && oCol.a > 0.05) return true;
        return false;
      };
      const list = [];
      for (const el of k.$$('button, [role=button], input:not([type=hidden]):not([type=checkbox]):not([type=radio]):not([type=range]):not([type=file]), select, textarea')) {
        if (!k.shown(el) || el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        const r = el.getBoundingClientRect();
        if (r.width < 20 || r.height < 16) continue;
        const s = getComputedStyle(el);
        if (hasEdge(s)) continue;
        const own = bgOf(el);
        const parent = el.parentElement ? bgOf(el.parentElement) : { r: 255, g: 255, b: 255, a: 1 };
        if (ratio(own, parent) < 1.3) {
          list.push({ el, wcag: 'user settings', detail: 'has no visible border or background contrast under prefers-contrast: more; add a border in @media (prefers-contrast: more)' });
        }
      }
      (${FOLD})(k, list);
      return k.findings;
    }`);
    return results.map((f) => ({ rule: 'prefers-contrast', ...f }));
  } finally {
    await page.emulateMedia({ contrast: 'no-preference' }).catch(() => {});
  }
}

export const rules = [
  reading('target-44', '2.5.5', targets44),
  reading('easy-reading', '1.4.8', easyReading),
  reading('small-text', 'reading comfort', smallText),
  { id: 'bars-when-zoomed', wcag: 'user settings', mutates: true, run: barsWhenZoomed },
  { id: 'endless-page', wcag: 'user settings', mutates: true, run: endlessPage },
  { id: 'focus-walk', wcag: '2.4.12, 2.4.13', mutates: true, run: focusWalk }, // focus-clear and focus-strong
  { id: 'less-motion', wcag: 'user settings', mutates: true, run: lessMotion },
  { id: 'forced-colors', wcag: 'user settings', mutates: true, run: forcedColors },
  { id: 'skip-link-works', wcag: '2.4.1', mutates: true, run: skipLinkWorks },
  { id: 'root-font-size', wcag: '1.4.4', mutates: true, run: rootFontSize },
  { id: 'prefers-contrast', wcag: 'user settings', mutates: true, run: prefersContrast },
  ...strictRules,
];
