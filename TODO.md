# Roadmap and Handoff Backlog

This file tracks what is already shipped (so nobody duplicates it) and the prioritized backlog for future work.

## 1. Already implemented (do not duplicate)

| Capability | Where | Notes |
|---|---|---|
| 25 WCAG 2.2 core rules + axe-core dedup | `contrib/e2e-to-be-accessible/0001-feat-web-add-expect-context-.toBeAccessible.patch`, `audit.mjs` | Includes `document`, `landmarks`, `input-purpose` (`autocomplete`), `authentication` (paste/CAPTCHA), `reflow`, `text-spacing`, `focus-visible`, `focus-obscured`, `target-size`, iframe & open shadow DOM |
| Deep interaction rules (`--deep`) | `contrib/e2e-to-be-accessible/rules/` | `behaviour`, `visual` (includes `contrast-dark`, `resize-text` `rem`/`clamp`), `content` (includes cross-page `siteRules`), `frame`, `walk`, `opened`, `looks`, `texts`, `documents` (PDF tags); batched in `MUTATING_BATCHES` (15 loads) with `softTimer` |
| Strict AAA & user-preference checks (`--strict`) | `contrib/e2e-to-be-accessible/rules/strict.mjs` | `target-44`, `easy-reading`, `small-text`, `bars-when-zoomed`, `endless-page`, `focus-walk`, `less-motion`, `scroll-motion`, `forced-colors` (`box-shadow` focus rings + vanishing SVG icons) |
| Zero-fork `e2e` fixture | `contrib/e2e-to-be-accessible/keyboard.mjs`, `patch-loader.mjs` | Exposes `keyboard.journey(steps, { audit })` and `keyboard.audit(options)` on stock published `@e2e-dev/web` |
| Combined keyboard journey + passive WCAG audit | `contrib/e2e-to-be-accessible/journey.mjs` | `--audit`, `--storage-state`, repeatable `--header`, `HTML=` (with screenshots), `JSON=` |
| Passive website health checks (`--health`) | `contrib/e2e-to-be-accessible/rules/health.mjs` | Zero extra loads: `runtime-error`, `failed-request`, `broken-image`, `layout-shift` (CLS), `mixed-content`, `security-headers`, `seo-meta`, `cookie-consent-parity`; strictly separate from WCAG counts and exit codes |
| Multi-page site discovery | `contrib/e2e-to-be-accessible/audit.mjs` | `--crawl <N>` and `--sitemap <url\|file>` (supports `<sitemapindex>`); feeds `siteRules` consistency checks under `--deep` |
| CI & auth features | `contrib/e2e-to-be-accessible/audit.mjs`, `examples/accessibility-ci.yml` | `--storage-state`, `--header`, `--baseline`, `SARIF=`, `JSON=`, `HTML=`, `--ai-dir` (zero-API outline export), decoupled `--ai` (`AI_MODEL`) |
| Interactive, self-audited HTML report | `contrib/e2e-to-be-accessible/webpage.mjs` | Progressive-enhancement criterion/keyword filter, selector copy button, `Website health` section; verified clean by `audit.mjs` in `webpage.test.mjs` |

## 2. Prioritized backlog

### P1: Precision, cleanup, and packaging
- [ ] **Prune or demote noisy `behaviour.mjs` rules.** Phase-4 aggregate across 344 judged claims showed `P1:behaviour` was 52.6% wrong (9 right, 10 wrong). Review each sub-check in `behaviour.mjs`; demote weak heuristics to `certainty: 'review'` or delete rules superseded by `walk.mjs` and `opened.mjs`. Re-run `evals/competition/run.mjs` once after cleanup (do not open `evals/competition/cases/`).
- [ ] **Consolidate `looks.mjs` into `visual.mjs`.** Both overlap on contrast, reflow, and spacing checks (and `P2:looks` was 26.7% wrong). Merge the strongest parts into `visual.mjs` and trim duplicate code-golfed helpers. Keep total `--deep` loads at or below 15.
- [ ] **Re-run W3C ACT sample and 48-case twin benchmark** after the `behaviour.mjs`/`looks.mjs` cleanup, then update `evals/competition/RESULTS.md` and the table in `README.md` with exact dates and limits.
- [ ] **Publishable standalone CLI (`bin`).** Package `contrib/e2e-to-be-accessible/` with a minimal `package.json`, `bin` entry (`a11y-audit` / `a11y-journey`), and explicit axe-core MPL-2.0 attribution so teams can run it via `npx` without cloning the repo.

### P2: Useful gaps outside current rules
- [ ] **Dead-link checker (`--check-links` inside `--health`).** Opt-in HEAD/GET check for same-origin and external `<a href>` targets with concurrency cap, timeout, and skip list for auth/logout/rate-limited hosts.
- [ ] **Dead-click detection.** Optional interactive check inside an existing `--deep` batch for prominent buttons/cards that produce zero DOM, focus, scroll, navigation, or network response when clicked.
- [ ] **Pre-consent cookie/tracker check (`--health`).** Record cookies and known third-party tracker requests fired before any interaction with the consent banner.
- [ ] **Password-manager & login form ergonomics.** Check `autocomplete="off"` on login/password fields, missing show-password toggle, and missing `inputmode` on numeric OTP/phone/ZIP inputs (`--strict` or `--health`).
- [ ] **Skip-link functional test.** Extend `walk.mjs` or `strict.mjs` to actually activate the first skip link (`a[href^="#"]`) and verify focus moves into `<main>` (not just that a skip link exists).
- [ ] **Root text-size scaling (`rem` vs `px`).** Check `html { font-size: 200% }` separately from viewport zoom in `visual.mjs` or `strict.mjs` to catch elements that ignore user browser font-size settings.
- [ ] **`prefers-contrast: more` check (`--strict`).** Verify custom focus rings and borders remain distinguishable when `emulateMedia({ contrast: 'more' })` is active.
- [ ] **Multi-page `HTML=` summary & trend diff.** Add a compact overview table at the top of multi-page reports and a `--diff <old.json> <new.json>` CLI helper for PR comments.

### P3: Upstream & benchmark hygiene
- [ ] **Sync `contrib/e2e-to-be-accessible/0001-*.patch` against latest `@e2e-dev/web`** once upstream maintainer feedback arrives on `ISSUE.md` / `PR.md`. Do not open an upstream issue/PR unless Adam asks.
- [ ] **Fresh real-site evaluation** to replace the 23 Dec 2026 numbers in `docs/real-world.md` once P1 rule cleanup lands.
- [ ] **Update `.agents/rules/claude-memory.md`** whenever CLI flags, batching, or precision numbers change.

## 3. Claude handoff constraints

1. **Never open `evals/competition/cases/`.** Half the benchmark cases are held out.
2. **Never call the Anthropic API (`ANTHROPIC_API_KEY`)** without explicit permission for that exact call.
3. **Zero extra page loads in `--deep`:** hook passive checks into the existing initial load and interactive checks into existing `MUTATING_BATCHES`.
4. **Keep non-WCAG checks strictly separate** behind `--health` or `--strict`; never mix them into WCAG counts or exit codes.
5. **Every new rule ships with deterministic `bad`/`good` twin tests**, and every new `rules/*.test.mjs` must be added to `.github/workflows/ci.yml`.
6. **Avoid single-site exceptions;** send uncertain findings to `certainty: 'review'`.
7. **Verification before committing:**
   - `npm run verify`
   - `node contrib/e2e-to-be-accessible/rules/health.test.mjs`
   - `node contrib/e2e-to-be-accessible/rules/strict.test.mjs`
   - `node contrib/e2e-to-be-accessible/journey.test.mjs`
   - `node contrib/e2e-to-be-accessible/webpage.test.mjs`
   - `npm run journey:e2e`
   - `npm run audit -- --self-test`
8. **Git hygiene:** personal account `akierzkowski-24`, no `Co-Authored-By`, never commit `.agents/rules/local-github.md`, fewer bigger commits, do not push after every small edit.
