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

const TRACKER_HOSTS = [
  'google-analytics.com', 'googletagmanager.com', 'doubleclick.net', 'connect.facebook.net',
  'analytics.tiktok.com', 'snap.licdn.com', 'static.hotjar.com', 'clarity.ms',
  'cdn.segment.com', 'api.mixpanel.com', 'js.hs-scripts.com', 'ct.pinterest.com',
  'static.ads-twitter.com', 'criteo.com',
];
const TRACKER_COOKIES = new Set([
  '_ga', '_gid', '_fbp', '_fbc', '_gcl_au', '_hjid', '_clck',
  '_tt_enable_cookie', 'li_fat_id', '_uetsid', '_uetvid', 'hubspotutk', 'ajs_anonymous_id',
]);
const isTrackerCookie = (name) => TRACKER_COOKIES.has(name) || /^(_ga_|_gat_|_hjSession)/.test(name);

/** Pure helper checking for third-party tracker requests or tracking cookies fired before consent. */
export function checkPreConsentTracking(pageUrl, hasBanner, subresources = [], cookieNames = [], bannerSelector = 'html') {
  if (!hasBanner) return [];
  let pageHost = '';
  try { pageHost = new URL(pageUrl).hostname.toLowerCase(); } catch { return []; }
  const hosts = new Set();
  for (const raw of subresources) {
    let u;
    try { u = new URL(raw); } catch { continue; }
    const host = u.hostname.toLowerCase();
    if (!host || host === pageHost) continue;
    const matched = TRACKER_HOSTS.find((t) => host === t || host.endsWith(`.${t}`));
    if (matched) hosts.add(matched);
    else if (/(^|\.)facebook\.com$/.test(host) && u.pathname.startsWith('/tr')) hosts.add('facebook.com/tr');
  }
  const cookies = [...new Set(cookieNames.filter(isTrackerCookie))];
  if (!hosts.size && !cookies.length) return [];
  const parts = [];
  if (hosts.size) parts.push(`tracker requests (${[...hosts].slice(0, 5).join(', ')})`);
  if (cookies.length) parts.push(`tracking cookies (${cookies.slice(0, 5).join(', ')})`);
  return [{
    rule: 'pre-consent-tracking',
    category: 'privacy',
    severity: 'warn',
    selector: bannerSelector,
    detail: `fires ${parts.join(' and ')} before any consent banner interaction`,
  }];
}

/** Opt-in broken-link checker (--check-links). Bounded concurrency; ignores 401/403/429 bot walls. */
export async function checkBrokenLinks(page, { headers = {}, maxLinks = 40, timeoutMs = 5_000 } = {}) {
  const { origin: pageOrigin, links } = await page.evaluate(
    `((locate, limit) => {
      const SKIP_PATH = /\\/(logout|signout|sign-out|log-out|delete|remove)\\b/i;
      const out = [];
      const seen = new Set();
      for (const a of document.querySelectorAll('a[href]')) {
        const raw = (a.getAttribute('href') ?? '').trim();
        if (!raw || raw.startsWith('#') || /^(mailto|tel|javascript|data):/i.test(raw)) continue;
        let u;
        try { u = new URL(raw, location.href); } catch { continue; }
        if (!/^https?:$/.test(u.protocol) || SKIP_PATH.test(u.pathname)) continue;
        u.hash = '';
        if (seen.has(u.href)) continue;
        seen.add(u.href);
        out.push({ url: u.href, selector: locate(a) });
        if (out.length >= limit) break;
      }
      return { origin: location.origin, links: out };
    })(${locateElement}, ${JSON.stringify(maxLinks)})`,
  ).catch(() => ({ origin: '', links: [] }));
  if (!links.length) return [];

  const queue = [...links];
  const findings = [];
  const worker = async () => {
    for (let item = queue.shift(); item !== undefined; item = queue.shift()) {
      const { url, selector } = item;
      let reqHeaders = {};
      try { if (pageOrigin && new URL(url).origin === pageOrigin) reqHeaders = headers; } catch { /* leave empty */ }
      try {
        let res = await fetch(url, { method: 'HEAD', redirect: 'follow', headers: reqHeaders, signal: AbortSignal.timeout(timeoutMs) });
        if (res.status === 405 || res.status === 403 || res.status === 501) {
          res = await fetch(url, { method: 'GET', redirect: 'follow', headers: reqHeaders, signal: AbortSignal.timeout(timeoutMs) });
        }
        if (res.status === 404 || res.status === 410 || res.status >= 500) {
          findings.push({
            rule: 'broken-link',
            category: 'links',
            severity: 'error',
            selector,
            detail: `link answered HTTP ${res.status}: ${url.slice(0, 120)}`,
          });
        }
      } catch (err) {
        findings.push({
          rule: 'broken-link',
          category: 'links',
          severity: 'error',
          selector,
          detail: `link could not be reached (${String(err?.cause?.code || err?.name || err?.message).slice(0, 60)}): ${url.slice(0, 120)}`,
        });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.min(6, links.length) }, worker));
  return findings;
}

/** Opt-in dead-click detector (--check-clicks). Run only on an isolated context with nothingAhead(page). */
export async function checkDeadClicks(page, { maxControls = 15 } = {}) {
  const DANGER = /\b(buy|order|pay|checkout|delete|remove|logout|sign ?out|submit|send|accept|agree|reject|decline|cookie|download|print)\b/i;
  const targets = await page.evaluate(
    `((locate, dangerSrc, aboutSrc, limit) => {
      const DANGER_RE = new RegExp(dangerSrc, 'i');
      const ABOUT_RE = new RegExp(aboutSrc, 'i');
      const out = [];
      for (const el of document.querySelectorAll('button:not([type=submit]):not([type=reset]), [role=button]')) {
        if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
        if (!el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) continue;
        const r = el.getBoundingClientRect();
        if (r.width < 12 || r.height < 12) continue;
        const dlg = el.closest('dialog, [role="dialog"], [role="alertdialog"], [aria-modal="true"]');
        if (dlg && ABOUT_RE.test((dlg.innerText ?? '').slice(0, 1500))) continue;
        const label = (el.innerText || el.getAttribute('aria-label') || el.title || '').replace(/\\s+/g, ' ').trim();
        if (DANGER_RE.test(label)) continue;
        out.push({ selector: locate(el), label: label.slice(0, 60) || '<button>' });
        if (out.length >= limit) break;
      }
      return out;
    })(${locateElement}, ${JSON.stringify(DANGER.source)}, ${JSON.stringify(ABOUT_COOKIE.source)}, ${JSON.stringify(maxControls)})`,
  ).catch(() => []);
  if (!targets.length) return [];

  const findings = [];
  for (const { selector, label } of targets) {
    let asked = false;
    const onReq = () => { asked = true; };
    page.on('request', onReq);
    try {
      const started = await page.evaluate((sel) => {
        const el = document.querySelector(sel);
        if (!el) return null;
        window.__dc = { el, mutated: false, opened: false, scrollY: window.scrollY, href: location.href, active: document.activeElement, origOpen: window.open };
        window.open = () => { window.__dc.opened = true; return null; };
        window.__dc.obs = new MutationObserver((records) => {
          for (const rec of records) {
            if (rec.type === 'attributes' && rec.target === el && (rec.attributeName === 'class' || rec.attributeName === 'style')) continue;
            window.__dc.mutated = true;
            break;
          }
        });
        window.__dc.obs.observe(document, { subtree: true, childList: true, characterData: true, attributes: true });
        return true;
      }, selector).catch(() => null);
      if (!started) continue;
      await page.locator(selector).first().click({ timeout: 2_000 }).catch(() => {});
      await page.waitForTimeout(300);
      const changed = await page.evaluate(() => {
        const dc = window.__dc;
        if (!dc) return true;
        dc.obs?.disconnect();
        window.open = dc.origOpen;
        const activeChanged = document.activeElement !== dc.active && document.activeElement !== dc.el;
        const moved = Math.abs(window.scrollY - dc.scrollY) > 4 || location.href !== dc.href;
        const dialogOpen = Boolean(document.querySelector('dialog[open]'));
        delete window.__dc;
        return dc.mutated || dc.opened || activeChanged || moved || dialogOpen;
      }).catch(() => true);
      if (!changed && !asked) {
        findings.push({
          rule: 'dead-click',
          category: 'ux',
          severity: 'warn',
          selector,
          detail: `${label} produced no visible, DOM, focus-target, scroll, or network response when clicked`,
        });
      }
    } finally {
      page.off('request', onReq);
      await page.evaluate(() => {
        if (window.__dc) {
          window.__dc.obs?.disconnect();
          window.open = window.__dc.origOpen;
          delete window.__dc;
        }
      }).catch(() => {});
    }
  }
  return findings;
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

    const domResult = await targetPage.evaluate(
      `((locate, refuseSrc, acceptSrc, aboutSrc) => {
        const out = [];
        const REFUSE_RE = new RegExp(refuseSrc, 'i');
        const ACCEPT_RE = new RegExp(acceptSrc, 'i');
        const ABOUT_RE = new RegExp(aboutSrc, 'i');
        let bannerSelector = '';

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

        // Form ergonomics: missing inputmode on numeric/phone text inputs, missing show-password toggle.
        const NUMERIC_HINT = /(?:^|[^a-z])(?:otp|zip|cvc|cvv|tel)(?:$|[^a-z])|one-time-code|postal|cardnumber|cc-number|phone/i;
        const TOGGLE_HINT = /\\b(show|hide|reveal|toggle|visibility|poka[zż]|ukryj|anzeigen|verbergen)\\b/i;
        for (const el of document.querySelectorAll('input')) {
          if (!el.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) || el.disabled || el.readOnly) continue;
          const type = (el.getAttribute('type') ?? 'text').toLowerCase();
          if ((type === 'text' || type === '') && !el.hasAttribute('inputmode')) {
            const hint = [el.getAttribute('name'), el.id, el.getAttribute('autocomplete')].filter(Boolean).join(' ');
            if (hint && !/search/i.test(hint) && NUMERIC_HINT.test(hint)) {
              out.push({
                rule: 'form-ergonomics',
                category: 'ux',
                severity: 'warn',
                selector: locate(el),
                detail: 'text input looks numeric or phone-related but has no inputmode attribute (add inputmode="numeric" or "tel" for mobile keyboards)',
              });
            }
          }
        }
        const pwScopes = new Set();
        for (const pw of document.querySelectorAll('input[type="password"]')) {
          if (!pw.checkVisibility?.({ visibilityProperty: true, opacityProperty: true }) || pw.disabled) continue;
          const scope = pw.closest('form') ?? pw.parentElement ?? document.body;
          if (pwScopes.has(scope)) continue;
          pwScopes.add(scope);
          const hasToggle = [...scope.querySelectorAll('button, [role="button"], input[type="checkbox"], label')].some((ctrl) => {
            if (!ctrl.checkVisibility?.({ visibilityProperty: true, opacityProperty: true })) return false;
            const label = [ctrl.innerText, ctrl.getAttribute('aria-label'), ctrl.getAttribute('title')].filter(Boolean).join(' ');
            return TOGGLE_HINT.test(label);
          });
          if (!hasToggle) {
            out.push({
              rule: 'form-ergonomics',
              category: 'ux',
              severity: 'warn',
              selector: locate(pw),
              detail: 'password field has no nearby show/hide password toggle',
            });
          }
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
          bannerSelector = locate(box);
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
              selector: bannerSelector,
              detail: 'cookie banner offers a one-click Accept control without a visible one-click Reject or Essential-only button',
            });
          }
          break;
        }
        return { findings: out, bannerSelector };
      })(${locateElement}, ${JSON.stringify(REFUSE.source)}, ${JSON.stringify(ACCEPT.source)}, ${JSON.stringify(ABOUT_COOKIE.source)})`,
    ).catch(() => ({ findings: [], bannerSelector: '' }));

    findings.push(...domResult.findings);
    if (domResult.bannerSelector) {
      const cookieNames = await targetPage.context().cookies(url).then((cs) => cs.map((c) => c.name)).catch(() => []);
      findings.push(...checkPreConsentTracking(url, true, subresources, cookieNames, domResult.bannerSelector));
    }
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
