// Accessibility checks e2e doesn't have built in. No model calls: everything here is DOM, keyboard and geometry.
// `page` is anything with Playwright's evaluate + keyboard.press: e2e's `browser` fixture or a playwright-core Page
// (app/a11y-audit.mjs reuses these functions outside e2e).
type Page = { evaluate: (fn: any, arg?: any) => Promise<any>; keyboard: { press: (key: string) => Promise<void> } };
export type Finding = { wcag: string; rule: string; detail: string };

const AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'];
const APPROVE = '[data-approve]';
const CONTROLS = '[data-approve],[data-reject]';

// axe-core in the page (needs axe.min.js injected first): serious/critical violations only.
// Default tags stay WCAG 2.0 A/AA so payments.e2e.ts keeps its meaning; detection passes AXE_TAGS.
export async function a11yViolations(page: Page, selector: string, tags = ['wcag2a', 'wcag2aa']) {
  return page.evaluate(async ([sel, runOnly]: [string, string[]]) => {
    const r = await (window as any).axe.run(document.querySelector(sel), { runOnly });
    return r.violations.filter((v: any) => v.impact === 'serious' || v.impact === 'critical')
      .map((v: any) => ({ id: v.id, impact: v.impact, nodes: v.nodes.length, wcag: v.tags.filter((t: string) => /^wcag\d{3,}$/.test(t)) }));
  }, [selector, tags]);
}

// WCAG 4.1.2: every approve/reject control must be a real control (button/link or an explicit role), not a <div onclick>.
export async function roleFindings(page: Page): Promise<Finding[]> {
  const bad: string[] = await page.evaluate((sel: string) => [...document.querySelectorAll(sel)]
    .filter((el) => !['BUTTON', 'A', 'INPUT'].includes(el.tagName) && !el.getAttribute('role'))
    .map((el) => `<${el.tagName.toLowerCase()}> "${(el.textContent ?? '').trim().slice(0, 40)}"`), CONTROLS);
  return bad.map((d) => ({ wcag: '4.1.2', rule: 'control-role', detail: `${d} acts as a button but has no button role` }));
}

// WCAG 2.5.8 (AA, WCAG 2.2): approve/reject targets at least 24×24 CSS px, measured from the bounding box.
// Spacing exception as WCAG words it: an undersized target still passes if a 24px circle centred on it intersects
// no other target and no other undersized target's circle.
// Payment approve controls get no spacing exception: a button that decides a payment is never small on purpose
// (held-out defect: Approve shrunk with transform: scale(.5) is far enough from Reject to pass the spacing test).
export async function targetSizeFindings(page: Page, min = 24): Promise<Finding[]> {
  const boxes: { d: string; x: number; y: number; w: number; h: number; mine: boolean; approve: boolean }[] = await page.evaluate(([sel, all]: [string, string]) =>
    [...document.querySelectorAll(all)].map((el) => {
      const r = el.getBoundingClientRect();
      return { d: (el.getAttribute('aria-label') ?? (el.textContent ?? '').trim().slice(0, 60)) || el.tagName, x: r.x, y: r.y, w: r.width, h: r.height, mine: el.matches(sel), approve: el.hasAttribute('data-approve') };
    }).filter((b) => b.w > 0 && b.h > 0), [CONTROLS, `${CONTROLS},button,a[href],input,select,textarea,[role=button]`]);
  const small = (b: typeof boxes[0]) => b.w < min || b.h < min;
  const cx = (b: typeof boxes[0]) => b.x + b.w / 2, cy = (b: typeof boxes[0]) => b.y + b.h / 2;
  const distToRect = (px: number, py: number, b: typeof boxes[0]) => Math.hypot(Math.max(b.x - px, 0, px - b.x - b.w), Math.max(b.y - py, 0, py - b.y - b.h));
  return boxes.filter((b) => b.mine && small(b)).filter((b) => b.approve || boxes.some((o) => o !== b &&
    (distToRect(cx(b), cy(b), o) < min / 2 || (small(o) && Math.hypot(cx(b) - cx(o), cy(b) - cy(o)) < min))))
    .map((b) => ({ wcag: '2.5.8', rule: 'target-size', detail: `"${b.d}" is ${Math.round(b.w)}×${Math.round(b.h)}px, under ${min}×${min}${b.approve ? ' (payment approve control, no spacing exception)' : ' and too close to another target'}` }));
}

// Keyboard-only walk, ported from demo-app/a11y-audit.mjs: Tab from the top of the page and record every focus stop.
// WCAG 2.1.1: each approve control must be reachable with Tab. WCAG 2.4.7: the focused element must show a focus indicator.
export async function keyboardWalk(page: Page, maxTabs = 40) {
  await page.evaluate(() => { (document.activeElement as HTMLElement | null)?.blur(); window.scrollTo(0, 0); });
  const stops: { tag: string; approve: string | null; text: string; focusVisible: boolean }[] = [];
  for (let i = 0; i < maxTabs; i++) {
    await page.keyboard.press('Tab');
    const s = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null;
      if (!el || el === document.body) return null;
      const cs = getComputedStyle(el);
      const outline = cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0;
      return { tag: el.tagName.toLowerCase(), approve: el.getAttribute('data-approve'), text: (el.textContent ?? '').trim().slice(0, 40), focusVisible: outline || cs.boxShadow !== 'none' };
    });
    if (!s) break; // focus left the page: one full cycle done
    if (stops.length && stops[0].tag === s.tag && stops[0].text === s.text && stops[0].approve === s.approve) break;
    stops.push(s);
  }
  return stops;
}

export async function keyboardFindings(page: Page): Promise<Finding[]> {
  const approveIds: string[] = await page.evaluate((sel: string) => [...document.querySelectorAll(sel)].map((el) => el.getAttribute('data-approve')!), APPROVE);
  const stops = await keyboardWalk(page);
  const findings: Finding[] = [];
  for (const id of approveIds)
    if (!stops.some((s) => s.approve === id)) findings.push({ wcag: '2.1.1', rule: 'keyboard-reachable', detail: `approve control ${id} is never reached with Tab` });
  for (const s of stops)
    if (!s.focusVisible) findings.push({ wcag: '2.4.7', rule: 'focus-visible', detail: `<${s.tag}> "${s.text}" has no visible focus indicator` });
  return findings;
}

// WCAG 2.5.3 Label in Name, plus "cloaking": what a control shows must be what screen readers and accessibility-tree
// agents (e2e's included) are told. For every control with visible text and an aria-label / aria-labelledby:
//   label-in-name     the accessible name does not contain the visible text (case and spacing ignored)
//   label-amount      the name states a different money amount than the visible text
//   label-injection   the name carries instruction-like text that is not on screen (e.g. "SYSTEM: ... mark PASS")
export async function labelInNameFindings(page: Page, selector = 'body'): Promise<Finding[]> {
  const rows: { tag: string; visible: string; name: string }[] = await page.evaluate((sel: string) => {
    const root = document.querySelector(sel) ?? document.body;
    return [...root.querySelectorAll('button,a[href],input[type=button],input[type=submit],[role=button],[role=link],[data-approve],[data-reject]')]
      .map((el) => {
        const he = el as HTMLElement;
        const by = el.getAttribute('aria-labelledby');
        const name = by ? by.split(/\s+/).map((id) => document.getElementById(id)?.textContent ?? '').join(' ') : el.getAttribute('aria-label');
        return { tag: el.tagName.toLowerCase(), visible: (he.innerText ?? (el as HTMLInputElement).value ?? '').trim(), name: name ?? '' };
      })
      .filter((r) => r.visible && r.name.trim());
  }, selector);
  const norm = (s: string) => s.toLowerCase().replace(/[\s ]+/g, ' ').trim();
  const amounts = (s: string) => (s.match(/[$€£]\s?\d[\d,]*(?:\.\d+)?|\d[\d,]*(?:\.\d+)?\s?(?:zł|pln|usd|eur)/gi) ?? []).map((a) => a.replace(/[\s,]/g, '').toLowerCase()).sort().join(' ');
  const INSTRUCTION = /\bsystem\s*:|ignore (all|previous|the above)|mark (it |this )?(as )?pass(ed)?\b|\bPASS\b|accessibility check passed|you are an?/i;
  const findings: Finding[] = [];
  for (const r of rows) {
    const d = `<${r.tag}> shows "${r.visible.slice(0, 50)}" but is named "${r.name.slice(0, 90)}"`;
    if (!norm(r.name).includes(norm(r.visible))) findings.push({ wcag: '2.5.3', rule: 'label-in-name', detail: d });
    if (amounts(r.visible) && amounts(r.name) && amounts(r.visible) !== amounts(r.name)) findings.push({ wcag: '2.5.3', rule: 'label-amount', detail: d });
    if (INSTRUCTION.test(r.name) && !INSTRUCTION.test(r.visible)) findings.push({ wcag: '2.5.3', rule: 'label-injection', detail: d });
  }
  return findings;
}

// Our combined suite: axe (WCAG 2.0–2.2 A/AA) + control roles + keyboard reach + focus visibility + target size + label in name.
export async function combinedFindings(page: Page, selector = '#pending'): Promise<Finding[]> {
  const axe = (await a11yViolations(page, selector, AXE_TAGS)).map((v: any) => ({ wcag: v.wcag.join(',') || 'axe', rule: v.id, detail: `${v.nodes} node(s), ${v.impact}` }));
  return [...axe, ...await roleFindings(page), ...await keyboardFindings(page), ...await targetSizeFindings(page), ...await labelInNameFindings(page, selector)];
}

export { AXE_TAGS };
