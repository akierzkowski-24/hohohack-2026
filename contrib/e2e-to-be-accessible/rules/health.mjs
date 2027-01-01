// Passive website health checks run on the existing initial page load (zero extra loads).
// Kept separate from WCAG counts and exit codes (--health).
import { locateElement } from './dom.mjs';

const REFUSE = /^(i )?(reject|refuse|decline|deny|disagree|do not (accept|consent)|don.t (accept|allow)|no,? thanks|continue without (accepting|consent)|(use |accept |allow )?(only )?(strictly )?(necessary|essential|required)( cookies)?( only)?$)|only (necessary|essential|required)|(necessary|essential) (cookies )?only|(odrzu[ćc]|nie zgadzam|nie akceptuj|tylko (niezbędne|wymagane)|(zezwól|akceptuj) (tylko )?(na )?niezbędne|przejdź (dalej )?bez)|ablehnen|nur (notwendige|erforderliche|essenzielle|technisch)|refuser|continuer sans accepter|rechazar|solo (necesarias|esenciales)|rifiuta|continua senza accettare|weigeren|alleen (noodzakelijke|functionele)|avvis|bare nødvendige|neka|avböj|endast nödvändiga|afvis|kun nødvendige|hylkää|vain välttämättömät|odmítnout|elutasít|recusar|rejeitar|refuz/i;
const ACCEPT = /^(accept( all)?|allow( all)?|agree( to all)?|i agree|consent|got it|ok,?\s*accept|yes,?\s*i agree|akceptuj( wszystkie| wszystko)?|zgadzam si[eę]|alle akzeptieren|akzeptieren|zustimmen|tout accepter|accepter( tout)?|aceptar( todo| todas)?|accetta( tutto| tutti)?|alles accepteren|accepteren|godta( alle)?|godkänn( alla)?|accepter( alle)?|hyväksy( kaikki)?|přijmout( vše)?|elfogadom|aceitar( tudo)?|accept[aă]( tot)?)$/i;
const ABOUT_COOKIE = /cookie|consent|privacy|gdpr|rodo|prywatno|datenschutz|confidentialité/i;

/** Installs a buffered PerformanceObserver for Cumulative Layout Shift before page scripts run. */
export function HEALTH_INIT_SCRIPT() {
  window.__healthCls = { value: 0, shifts: 0 };
  try {
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (!entry.hadRecentInput) {
          window.__healthCls.value += entry.value;
          window.__healthCls.shifts += 1;
        }
      }
    }).observe({ type: 'layout-shift', buffered: true });
  } catch { /* browser does not expose layout-shift */ }
}

/** Pure helper checking HTTPS mixed content, baseline security headers, and X-Robots-Tag noindex. */
export function checkResponseHealth(pageUrl, docHeaders = {}, subresources = []) {
  const findings = [];
  const headers = Object.fromEntries(Object.entries(docHeaders).map(([k, v]) => [k.toLowerCase(), String(v ?? '')]));
  if (/noindex/i.test(headers['x-robots-tag'] ?? '')) {
    findings.push({
      rule: 'seo-meta',
      category: 'seo',
      severity: 'error',
      selector: 'html',
      detail: `X-Robots-Tag header contains noindex (${headers['x-robots-tag'].slice(0, 80)})`,
    });
  }
  let parsed;
  try { parsed = new URL(pageUrl); } catch { return findings; }
  if (parsed.protocol !== 'https:') return findings;

  const mixed = [...new Set(subresources.filter((u) => typeof u === 'string' && u.startsWith('http://')))];
  if (mixed.length) {
    findings.push({
      rule: 'mixed-content',
      category: 'security',
      severity: 'error',
      selector: 'html',
      detail: `loads ${mixed.length} insecure http:// subresource${mixed.length === 1 ? '' : 's'} on an https:// page (first: ${mixed[0].slice(0, 100)})`,
    });
  }

  const missing = [];
  if (!headers['strict-transport-security']) missing.push('Strict-Transport-Security');
  const csp = headers['content-security-policy'] ?? '';
  if (!csp) missing.push('Content-Security-Policy');
  if (!/nosniff/i.test(headers['x-content-type-options'] ?? '')) missing.push('X-Content-Type-Options: nosniff');
  if (!headers['x-frame-options'] && !/frame-ancestors/i.test(csp)) missing.push('X-Frame-Options or CSP frame-ancestors');
  if (missing.length) {
    findings.push({
      rule: 'security-headers',
      category: 'security',
      severity: 'warn',
      selector: 'html',
      detail: `missing baseline security header${missing.length === 1 ? '' : 's'}: ${missing.join(', ')}`,
    });
  }
  return findings;
}

/** Attaches passive listeners before page.goto() so health checks add zero extra page loads. */
export function watchHealth(page) {
  let pageErrors = [];
  let consoleErrors = [];
  let failedRequests = [];
  let subresources = [];
  let docHeaders = {};

  const reset = () => {
    pageErrors = [];
    consoleErrors = [];
    failedRequests = [];
    subresources = [];
    docHeaders = {};
  };

  page.on('pageerror', (err) => {
    const msg = String(err?.message ?? err).split('\n')[0].slice(0, 200);
    if (msg && !pageErrors.includes(msg) && pageErrors.length < 10) pageErrors.push(msg);
  });
  page.on('console', (msg) => {
    if (msg.type() !== 'error') return;
    const text = msg.text().split('\n')[0].slice(0, 200);
    if (text && !consoleErrors.includes(text) && consoleErrors.length < 10) consoleErrors.push(text);
  });
  page.on('response', (res) => {
    const req = res.request();
    const resUrl = res.url();
    if (req.isNavigationRequest() && req.frame() === page.mainFrame()) {
      docHeaders = res.headers();
      return;
    }
    subresources.push(resUrl);
    const status = res.status();
    if (status >= 400) {
      const type = req.resourceType();
      const severe = status >= 500 || ['script', 'stylesheet', 'document', 'xhr', 'fetch'].includes(type);
      failedRequests.push({ url: resUrl.split('?')[0].slice(0, 120), status, type, severity: severe ? 'error' : 'warn' });
    }
  });

  async function collect(targetPage, url) {
    const findings = [];
    for (const msg of [...new Set([...pageErrors, ...consoleErrors])].slice(0, 10)) {
      findings.push({ rule: 'runtime-error', category: 'runtime', severity: 'error', selector: 'html', detail: msg });
    }
    const seenReq = new Set();
    for (const r of failedRequests) {
      const key = `${r.status}|${r.url}`;
      if (seenReq.has(key) || seenReq.size >= 15) continue;
      seenReq.add(key);
      findings.push({
        rule: 'failed-request',
        category: 'network',
        severity: r.severity,
        selector: 'html',
        detail: `${r.type} request answered HTTP ${r.status}: ${r.url}`,
      });
    }
    findings.push(...checkResponseHealth(url, docHeaders, subresources));

    const domFindings = await targetPage.evaluate(
      `((locate, refuseSrc, acceptSrc, aboutSrc) => {
        const out = [];
        const REFUSE_RE = new RegExp(refuseSrc, 'i');
        const ACCEPT_RE = new RegExp(acceptSrc, 'i');
        const ABOUT_RE = new RegExp(aboutSrc, 'i');

        // Broken visible images (skip hidden, aria-hidden, and <= 2px tracking pixels).
        const seenImgs = new Set();
        for (const img of document.querySelectorAll('img')) {
          if (!img.complete || img.naturalWidth > 0) continue;
          if (img.closest('[aria-hidden="true"]')) continue;
          if (!img.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
          const r = img.getBoundingClientRect();
          const hasAttrSize = (Number(img.getAttribute('width')) > 0 && Number(img.getAttribute('width')) <= 2)
            || (Number(img.getAttribute('height')) > 0 && Number(img.getAttribute('height')) <= 2);
          if (hasAttrSize || (r.width > 0 && r.height > 0 && r.width <= 2 && r.height <= 2)) continue;
          const sel = locate(img);
          if (seenImgs.has(sel)) continue;
          seenImgs.add(sel);
          const src = (img.currentSrc || img.getAttribute('src') || '').slice(0, 100);
          out.push({
            rule: 'broken-image',
            category: 'media',
            severity: 'error',
            selector: sel,
            detail: 'image failed to load' + (src ? ' (' + src + ')' : ''),
          });
        }

        // Cumulative Layout Shift (CLS).
        const cls = window.__healthCls?.value ?? 0;
        if (cls > 0.1) {
          out.push({
            rule: 'layout-shift',
            category: 'performance',
            severity: cls > 0.25 ? 'error' : 'warn',
            selector: 'html',
            detail: 'cumulative layout shift (CLS) is ' + cls.toFixed(3) + ' (' + (window.__healthCls?.shifts ?? 0) + ' shifts; aim for <= 0.10)',
          });
        }

        // SEO / metadata sanity.
        const robots = [...document.querySelectorAll('meta[name="robots" i], meta[name="googlebot" i]')]
          .map((m) => m.getAttribute('content') ?? '')
          .find((c) => /noindex/i.test(c));
        if (robots) {
          out.push({
            rule: 'seo-meta',
            category: 'seo',
            severity: 'error',
            selector: 'meta[name="robots"]',
            detail: 'meta robots contains noindex (' + robots.slice(0, 80) + ')',
          });
        }
        if (!document.querySelector('meta[name="viewport" i]')) {
          out.push({
            rule: 'seo-meta',
            category: 'seo',
            severity: 'warn',
            selector: 'head',
            detail: 'missing <meta name="viewport"> tag',
          });
        }
        const desc = document.querySelector('meta[name="description" i]')?.getAttribute('content')?.trim() ?? '';
        if (!desc) {
          out.push({
            rule: 'seo-meta',
            category: 'seo',
            severity: 'warn',
            selector: 'head',
            detail: 'missing or empty <meta name="description"> tag',
          });
        }

        // Cookie banner one-click Accept/Reject parity.
        const containers = [...document.querySelectorAll('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"], div, section, aside, footer')]
          .filter((el) => {
            if (!el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) return false;
            const isDialog = el.matches('dialog[open], [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
            const pos = getComputedStyle(el).position;
            if (!isDialog && !/fixed|sticky/.test(pos)) return false;
            const text = (el.innerText ?? '').slice(0, 2000);
            return ABOUT_RE.test(text) && el.getBoundingClientRect().height >= 40;
          });
        const outer = containers.filter((el) => !containers.some((other) => other !== el && el.contains(other)));
        for (const box of outer) {
          const buttons = [...box.querySelectorAll('button, a, [role="button"], input[type="button"], input[type="submit"]')]
            .filter((b) => b.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) && b.getBoundingClientRect().width > 0)
            .map((b) => ((b.innerText || b.getAttribute('aria-label') || b.value || b.title || '').replace(/\\s+/g, ' ').trim()))
            .filter((t) => t && t.length <= 70);
          const hasAccept = buttons.some((t) => ACCEPT_RE.test(t));
          const hasRefuse = buttons.some((t) => REFUSE_RE.test(t));
          if (hasAccept && !hasRefuse) {
            out.push({
              rule: 'cookie-consent-parity',
              category: 'privacy',
              severity: 'warn',
              selector: locate(box),
              detail: 'cookie banner offers a one-click Accept control without a visible one-click Reject or Essential-only button',
            });
            break;
          }
        }
        return out;
      })(${locateElement}, ${JSON.stringify(REFUSE.source)}, ${JSON.stringify(ACCEPT.source)}, ${JSON.stringify(ABOUT_COOKIE.source)})`,
    ).catch(() => []);

    findings.push(...domFindings);
    return findings;
  }

  return { reset, collect };
}

export function formatHealth(findings) {
  if (!findings?.length) return '';
  const errors = findings.filter((f) => f.severity === 'error').length;
  const warns = findings.length - errors;
  const lines = [`\n  Website health (${findings.length}: ${errors} error${errors === 1 ? '' : 's'}, ${warns} warning${warns === 1 ? '' : 's'}), not counted above:`];
  for (const f of findings) {
    lines.push(`    [${f.severity}] ${f.category}/${f.rule}: ${f.detail}`, `      at ${f.selector}`);
  }
  return lines.join('\n');
}
