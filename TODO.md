# Roadmap and Handoff Backlog

This file tracks what is already shipped (so nobody duplicates it) and the prioritized backlog for future work.

## 1. Already implemented (do not duplicate)

| Capability | Where | Notes |
|---|---|---|
| 25 WCAG 2.2 core rules + axe-core dedup | `contrib/e2e-to-be-accessible/0001-feat-web-add-expect-context-.toBeAccessible.patch`, `audit.mjs` | Includes `document`, `landmarks`, `input-purpose` (`autocomplete`), `authentication` (paste/CAPTCHA), `reflow`, `text-spacing`, `focus-visible`, `focus-obscured`, `target-size`, iframe & open shadow DOM |
| Deep interaction rules (`--deep`) | `contrib/e2e-to-be-accessible/rules/` | `behaviour`, `visual` (includes `contrast-dark`, `resize-text` `rem`/`clamp`), `content` (includes cross-page `siteRules`), `frame`, `walk`, `opened`, `looks`, `texts`, `documents` (PDF tags); batched in `MUTATING_BATCHES` (15 loads) with `softTimer` |
| Strict AAA & user-preference checks (`--strict`) | `contrib/e2e-to-be-accessible/rules/strict.mjs` | `target-44`, `easy-reading`, `small-text`, `bars-when-zoomed`, `endless-page`, `focus-walk`, `less-motion`, `scroll-motion`, `forced-colors` (`box-shadow` focus rings + vanishing SVG icons), `skip-link-works`, `root-font-size`, `prefers-contrast` |
| Zero-fork `e2e` fixture | `contrib/e2e-to-be-accessible/keyboard.mjs`, `patch-loader.mjs` | Exposes `keyboard.journey(steps, { audit })` and `keyboard.audit(options)` on stock published `@e2e-dev/web` |
| Combined keyboard journey + passive WCAG audit | `contrib/e2e-to-be-accessible/journey.mjs` | `press`, `fill`, `see`, `not-see`, `key`, `--audit`, `--storage-state`, repeatable `--header`, `HTML=` (with screenshots), `JSON=` |
| Website health checks (`--health` / `--check-links` / `--check-clicks`) | `contrib/e2e-to-be-accessible/rules/health.mjs` | Zero extra loads for `--health`: `runtime-error`, `failed-request`, `broken-image`, `layout-shift` (CLS), `mixed-content`, `security-headers`, `seo-meta`, `cookie-consent-parity`, `pre-consent-tracking`, `form-ergonomics`. Opt-in `--check-links` (up to 40 links, ignores 401/403/429) and `--check-clicks` (isolated context, up to 15 safe buttons, network writes blocked). Strictly separate from WCAG counts and exit codes |
| Multi-page site discovery | `contrib/e2e-to-be-accessible/audit.mjs` | `--crawl <N>` and `--sitemap <url\|file>` (supports `<sitemapindex>`); feeds `siteRules` consistency checks under `--deep` |
| CI, auth, diff CLI & standalone package | `contrib/e2e-to-be-accessible/package.json`, `deps.mjs`, `NOTICE`, `audit.mjs`, `diff.mjs`, `examples/accessibility-ci.yml` | Standalone `a11y-journey-audit` package (`npm pack` verified: 29 files, 339 kB, MPL-2.0 `axe-core` attribution in `NOTICE`, `bin`: `a11y-audit`, `a11y-journey`, `a11y-diff`). Supports `--config <file>`, `--storage-state`, `--header`, `--baseline`, `SARIF=`, `JSON=` (with top-level `summary` block), `HTML=`, `--ai-dir`, decoupled `--ai` (`AI_MODEL`), `npm run diff -- old.json new.json [--md] [--fail-on-new]` |
| Interactive, self-audited HTML report | `contrib/e2e-to-be-accessible/webpage.mjs` | Multi-page summary overview table, progressive-enhancement criterion/keyword filter, selector copy button, `Website health` section; verified clean by `audit.mjs` in `webpage.test.mjs` |

## 2. Prioritized backlog

### P1: Precision, cleanup, and packaging
- [ ] **Prune or demote noisy `behaviour.mjs` rules.** Phase-4 aggregate across 344 judged claims showed `P1:behaviour` was 52.6% wrong (9 right, 10 wrong). Review each sub-check in `behaviour.mjs`; demote weak heuristics to `certainty: 'review'` or delete rules superseded by `walk.mjs` and `opened.mjs`. Re-run `evals/competition/run.mjs` once after cleanup (do not open `evals/competition/cases/`).
- [ ] **Consolidate `looks.mjs` into `visual.mjs`.** Both overlap on contrast, reflow, and spacing checks (and `P2:looks` was 26.7% wrong). Merge the strongest parts into `visual.mjs` and trim duplicate code-golfed helpers. Keep total `--deep` loads at or below 15.
- [ ] **Re-run W3C ACT sample and 48-case twin benchmark** after the `behaviour.mjs`/`looks.mjs` cleanup, then update `evals/competition/RESULTS.md` and the table in `README.md` with exact dates and limits.

### P2: Publishing
- [ ] **Run `npm publish` from `contrib/e2e-to-be-accessible/`** once Adam picks the npm scope/name and wants public release (`package.json`, `deps.mjs`, and `NOTICE` are already in place and pass `npm pack --dry-run` with zero test files).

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
   - `node contrib/e2e-to-be-accessible/diff.test.mjs`
   - `node contrib/e2e-to-be-accessible/rules/health.test.mjs`
   - `node contrib/e2e-to-be-accessible/rules/strict.test.mjs`
   - `node contrib/e2e-to-be-accessible/journey.test.mjs`
   - `node contrib/e2e-to-be-accessible/webpage.test.mjs`
   - `npm run journey:e2e`
   - `npm run audit -- --self-test`
8. **Git hygiene:** personal account `akierzkowski-24`, no `Co-Authored-By`, never commit `.agents/rules/local-github.md`, fewer bigger commits, do not push after every small edit.
