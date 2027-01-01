// Shared DOM, shadow-DOM, selector, and timing helpers for rule modules.
// Keep `domKit` and `locateElement` self-contained: callers serialize them into page.evaluate().

export const LOCAL = /^(file|data|about|blob):|^https?:\/\/(localhost|127\.0\.0\.1|\[::1\]|[^/:]*\.(localhost|test))([:/]|$)/;

export const sleep = (ms) => new Promise((resolve) => { setTimeout(resolve, ms); });

export function locateElement(element) {
  const MADE_UP = /[:«»]|^_r_|[a-z]\d+[a-z]|\d[a-z]+\d/i;
  const root = element.getRootNode();
  const steps = [];
  for (let node = element; node !== null; node = node.parentElement) {
    const own = node.getAttribute('id') ?? '';
    const id = `#${CSS.escape(own)}`;
    if (own !== '' && !MADE_UP.test(own) && root.querySelectorAll(id).length === 1) { steps.unshift(id); break; }
    const twins = [...(node.parentNode?.children ?? [])].filter((other) => other.localName === node.localName);
    steps.unshift(CSS.escape(node.localName) + (twins.length > 1 ? `:nth-of-type(${twins.indexOf(node) + 1})` : ''));
    if (node === document.body) break;
  }
  const path = steps.join(' > ');
  return root instanceof ShadowRoot ? `${locateElement(root.host)} >> ${path}` : path;
}

export function domKit() {
  const clean = (text) => (text ?? '').replace(/\s+/g, ' ').trim();
  const up = (el) => (el ? el.assignedSlot ?? el.parentElement ?? (el.getRootNode() instanceof ShadowRoot ? el.getRootNode().host : null) : null);
  const chain = (el) => { const out = []; for (let n = el; n; n = up(n)) out.push(n); return out; };
  const inside = (outer, el) => { for (let n = el; n; n = up(n)) if (n === outer) return true; return false; };
  const near = (el, css, levels = Infinity) => { let i = 0; for (let n = el; n && i < levels; n = up(n), i += 1) if (n.matches(css)) return n; return null; };
  const active = () => { let el = document.activeElement; while (el?.shadowRoot?.activeElement) el = el.shadowRoot.activeElement; return el && el !== document.documentElement ? el : document.body; };
  const hitAt = (x, y) => { let el = document.elementFromPoint(x, y); while (el?.shadowRoot) { const d = el.shadowRoot.elementFromPoint(x, y); if (!d || d === el) break; el = d; } return el; };
  const kids = (el) => (el.shadowRoot ? [...el.shadowRoot.children, ...el.children] : [...el.children]);
  return { clean, up, chain, inside, near, active, hitAt, kids };
}
