# Feature request: expect(context).toBeAccessible() on the web engine

**Problem.** e2e suites pass on pages that fail WCAG 2.1/2.2 AA, which the EU Accessibility Act requires since 28 June 2025. Locators and `agent.act` operate a `<div onclick>`, a placeholder-only field, or an 18 px icon button as readily as a real control, and `agent.assert` judges one screenshot, so it can't see focus or keyboard reach. axe-core does not press keys, so it misses keyboard traps and invisible or hidden focus, and its 2.5.8 target-size rule is off by default.

**Proposed API** (web engine, beside `toHaveURL` / `toHaveTitle` / `toHaveClass`):

```ts
await expect(context).toBeAccessible();                       // every rule
await expect(context).toBeAccessible({ rules: ['keyboard'] }); // a subset
```

Rules (25): `document`, `landmarks`, `name`, `label-in-name`, `images-of-text`, `link-purpose`, `structure`, `state`, `status-messages`, `contrast`, `errors`, `input-purpose`, `redundant-entry`, `keyboard`, `character-keys`, `on-input`, `focus-order`, `focus-visible`, `focus-obscured`, `target-size`, `motion`, `orientation`, `reflow`, `text-spacing`, `authentication`, each naming its WCAG criteria.

**Upsides.** Deterministic, no model call, works with `--strict-cache`; reuses the in-page reader so "unnamed" means the same as for `getByRole`; no new dependency (no axe-core, MPL-2.0).

**Downsides.** Web only for now (could move to the engine contract later); the focus rules press Tab, so a page that reacts to focus sees it; `character-keys` presses every letter and digit and `on-input` changes each select, which `rules` can leave out; `authentication` sends an empty paste event; `link-purpose` uses an English and Polish word list; open shadow roots are read, closed ones and iframes are not; heuristics (pointer cursor as "clickable") can't see `addEventListener` handlers on elements with no cursor style; contrast over images is not measured; not a replacement for a manual screen reader pass.

A working implementation with tests and docs is ready; happy to open the PR once agreed.
