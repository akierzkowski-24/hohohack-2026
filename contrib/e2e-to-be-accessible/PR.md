# feat(web): add expect(context).toBeAccessible()

## Why

A suite stays green on a page a keyboard user can't use: locators and the agent click a `<div onclick>` as readily as a button.

## What

```ts
await expect(context).toBeAccessible();
await expect(context).toBeAccessible({ rules: ['keyboard', 'focus-visible'] });
```

- 25 WCAG 2.2 AA rules, no model call, no new dependency. Reads open shadow roots.
- Chromium only: elsewhere it fails with `UNSUPPORTED_CAPABILITY` rather than a wrong answer.
- Walks the page with Tab, then restores focus and scroll. A walk cut short never passes.
- Presses each letter and digit, and changes each select. `rules` leaves that out.

## Issue

Feature request: <link once opened>

## Verified

- `accessibility.test.ts` has a failing and a passing page per behaviour.
- A demo shop with 29 planted defects fails; its fixed copy passes.

🤖 Generated with [Claude Code](https://claude.com/claude-code)
