# Feature request: expect(context).toBeAccessible() on the web engine

**Problem.** e2e suites pass on pages that fail WCAG 2.1/2.2 AA, which the EU Accessibility Act requires since 28 June 2025. Locators and `agent.act` operate a `<div onclick>`, a placeholder-only field, or an 18 px icon button as readily as a real control, and `agent.assert` judges one screenshot, so it can't see focus or keyboard reach. axe-core alone misses keyboard traps, invisible focus, and WCAG 2.2's 2.5.8 target size.

**Proposed API** (web engine, beside `toHaveURL` / `toHaveTitle` / `toHaveClass`):

```ts
await expect(context).toBeAccessible();                       // every rule
await expect(context).toBeAccessible({ rules: ['keyboard'] }); // a subset
```

Rules: `document` (3.1.1, 2.4.2, 1.4.4), `name` (1.1.1, 1.3.1, 2.4.6, 3.3.2, 4.1.2), `link-purpose` (2.4.4), `structure` (1.3.1), `state` (4.1.2), `keyboard` (2.1.1, 1.4.13), `focus-order` (2.4.3), `focus-visible` (2.4.7), `focus-obscured` (2.4.11), `target-size` (2.5.8), `authentication` (3.3.8). Failure lists each finding with its WCAG criterion and element.

**Upsides.** Deterministic, no model call, works with `--strict-cache`; reuses the in-page reader so "unnamed" means the same as for `getByRole`; no new dependency (no axe-core, MPL-2.0).

**Downsides.** Web only for now (could move to the engine contract later); the focus rules press Tab, so a page that reacts to focus sees it; `authentication` sends an empty paste event; `link-purpose` uses an English and Polish word list; main document only (no iframes or shadow roots yet); heuristics (pointer cursor as "clickable") can't see `addEventListener` handlers on elements with no cursor style; not a replacement for contrast checks or a manual screen reader pass.

A working implementation with tests and docs is ready; happy to open the PR once agreed.
