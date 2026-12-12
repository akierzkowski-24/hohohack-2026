# feat(web): add expect(context).toBeAccessible()

<!-- claude-projects-attribution -->
_Requested by **Jakub** · [project thread](https://claude.ai/code/project/chan_01FWZvddx21UAn5gBbZCYPGY?thread=cmsg_01FWZvddx21UAn5gBbZCYPGYRGED82vMYhXPixrZNasJbP)_

## Why

A suite stays green on a page a keyboard or screen reader user can't use: locators and the agent click a `<div onclick>`, find fields by placeholder, and hit 18 px icon buttons. Since June 2025 the EU Accessibility Act (WCAG 2.1/2.2 AA) makes them legal risks too.

## What

```ts
await expect(context).toBeAccessible();
await expect(context).toBeAccessible({ rules: ['keyboard', 'focus-visible'] });
```

- Deterministic, no model call. Eleven rules: `document` (3.1.1, 2.4.2, 1.4.4), `name` (1.1.1, 3.3.2, 4.1.2), `link-purpose` (2.4.4), `structure` (1.3.1), `state` (4.1.2), `keyboard` (2.1.1, 1.4.13), `focus-order` (2.4.3), `focus-visible` (2.4.7), `focus-obscured` (2.4.11), `target-size` (2.5.8), `authentication` (3.3.8).
- The focus rules walk the page with Tab, then restore focus and scroll; a walk cut short never passes.
- Names and visibility come from the reader `getByRole` and `toBeVisible` use.
- No new dependency.

## Issue

Feature request: <link once opened>

## Verified

- `accessibility.test.ts`: each rule fails its broken page and passes it fixed; lint, typecheck, dead-code, docs:check pass.
- `e2e run` on a demo shop with 29 planted defects, 5 states plus a phone viewport: plain tests green on both; `toBeAccessible` red on all 6 broken, green on all 6 fixed.

🤖 Generated with [Claude Code](https://claude.com/claude-code)

https://claude.ai/code/session_01ERiA4KcbrGXBfLRhT9e8JF
