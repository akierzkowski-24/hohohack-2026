---
trigger: always_on
---

# hohohack-2026 project memory

## Product direction

- Goal: accessibility auditing and keyboard journey testing tool for real apps (including authenticated staging and CI), plus the upstream `e2e` proposal. Hackathon demos (`demo-app/`, `app/`) are built-in testbeds.
- Zero-fork `e2e` fixture: `contrib/e2e-to-be-accessible/keyboard.mjs` exposes both `keyboard.journey()` and `keyboard.audit()` on stock published `@e2e-dev/web`, sharing `patch-loader.mjs` with `audit.mjs`. `webpage.mjs` is decoupled from `app/` (local `esc`).
- Real-app & CI flags in `audit.mjs`: `--config <file>`, `--storage-state`, repeatable `--header "Name: Value"`, `--baseline`, `--crawl <N>`, `--sitemap <url|file>`, `--health` (passive `rules/health.mjs` checks on initial load: runtime, network, broken images, CLS, mixed content, security headers, SEO, cookie parity, pre-consent tracking, form ergonomics — strictly separate from WCAG counts/exit code), `--check-links` (opt-in broken-link check, ignores 401/403/429), `--check-clicks` (opt-in dead-click check in isolated context with `nothingAhead`), `SARIF=` (2.1.0), `HTML=` (multi-page overview table, filterable, copy-selector buttons, self-audited), `JSON=` (with `summary` block), `--ai-dir` (zero-API outline + screenshots export), and decoupled `--ai` (`AI_MODEL` override, default `claude-haiku-5-5`). `rules/strict.mjs` includes `forced-colors`, `skip-link-works`, `root-font-size`, and `prefers-contrast`. `diff.mjs` (`npm run diff -- old.json new.json [--md] [--fail-on-new]`) compares `JSON=` reports. Root `package.json` and standalone `contrib/e2e-to-be-accessible/package.json` (`a11y-journey-audit`, `deps.mjs`, `NOTICE`) declare `bin` entries (`a11y-audit`, `a11y-journey`, `a11y-diff`). `journey.mjs` supports `press`, `fill`, `see`, `not-see`, `key`, `--audit` (passive WCAG checks on URL/dialog/control changes; also `keyboard.journey(steps, { audit })`), `--storage-state`, `--header`, `HTML=`, and `JSON=`. Sample workflow: `contrib/e2e-to-be-accessible/examples/accessibility-ci.yml`. Backlog: `TODO.md`.
- User-facing reports show one unified list (problem, WCAG criterion, place). Never label findings as `axe` or `ours` outside benchmarks. Keep axe-core's license notice wherever it is redistributed.
- Judge new work by better results or lower cost.

## Deep-audit architecture & precision rules

- Shared in-page DOM/shadow-DOM, selector (`locateElement`), `LOCAL`, and `sleep` helpers live in `contrib/e2e-to-be-accessible/rules/dom.mjs`. Keep `domKit` and `locateElement` self-contained (serialized into `page.evaluate()`).
- `audit.mjs` batches compatible mutating rules (`MUTATING_BATCHES`, 23 → 15 full page loads) and uses a `softTimer` before the hard `limitMs` so cooperative rules keep partial findings on timeout. Rules that inject styles or resize viewports must restore state in `try/finally` (e.g., `looks.mjs` `spacingCuts()` / `seenAgain()`).
- `behaviour.mjs` uses `Hands.cleanReset()` to skip reloads when `trace()` matches the load snapshot and caps non-local `controls()` to 30 (sorted one-per-group first).
- Avoid single-site exception whack-a-mole; send uncertain findings to `certainty: 'review'`. Phase-4 aggregate across 344 judged claims showed `P1:behaviour` (52.6% wrong) and `P2:looks` (26.7% wrong) are the noisiest modules, while `P2:walk` (10.3%), `P1:visual` (12.2%), `P2:texts` (12.5%), `P2:opened` (14.6%), and `P1:content` (0%) carry the strongest signal.

## Engine benchmarking

- Tested on 2026-12-23 across 12 real home pages plus the demo shop: bundling IBM Equal Access, Alfa, and HTML_CodeSniffer added 334 extra findings, most of them false alarms (Testaro already bundles 12 engines without deduplicating).
- Port single checks rather than adding whole extra engines.
- Competition benchmark (`evals/competition/RESULTS.md`): ours scored 26/48 on the blind first run and 31/48 after tuning (30/48 since 2026-12-31; 10/24 held-out), ten rivals combined 8/48, Claude Sonnet 44/48. Half the cases are held out: never open `evals/competition/cases/` when tuning rules.

## Commits and API calls

- Aim for at least one real commit per day pushed to personal GitHub when work is done and tested (real work, real dates, never empty or backdated, no `Co-Authored-By`).
- Do not call the Anthropic API using the project's `.env` key (`ANTHROPIC_API_KEY`) to test `--ai` or anything else without explicit permission for that exact call. Approving a plan does not approve a paid API call. Use subagents instead when possible.
