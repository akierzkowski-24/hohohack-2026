// journey.mjs inside an e2e test, with the published e2e (no fork):
//
//   e2e.config.ts    import { web, surfaceOf } from '@e2e-dev/web';
//                    targets: [{ engine: withKeyboard(web(), surfaceOf), app: ... }]
//   a test file      import { test as base } from '@e2e-dev/web';
//                    const test = base.extend({ keyboard });
//                    test('...', async ({ app, keyboard }) => { await app.open('/'); await keyboard.journey(['press Add to cart']); });
//
// This file imports nothing from e2e, so it always uses the copy the project has.
import { journey, report } from './journey.mjs';

// e2e loads the config apart from the test files, so the engine a test can import is not the one that runs. They meet here.
const surfaces = globalThis[Symbol.for('keyboard-journey')] ??= new Set();

/** Wraps `web()` in the config, so that the `keyboard` fixture can find the page. Returns the same engine. */
export function withKeyboard(engine, surfaceOf) {
  const surface = surfaceOf(engine);
  if (!surface) throw new Error('withKeyboard() takes the engine from web(), with surfaceOf from the same @e2e-dev/web');
  surfaces.add(surface);
  return engine;
}

function openPage() {
  for (const surface of surfaces) try { return surface.page(); } catch { /* another target's engine, or no page yet */ }
  throw new Error(surfaces.size ? 'no page is open: call app.open() before keyboard.journey()' : 'wrap the engine in e2e.config.ts: withKeyboard(web(), surfaceOf)');
}

/** The fixture. `journey(steps)` fails the test when the keyboard gets stuck; barriers that slow people down are in what it returns. */
export const keyboard = async ({}, use) => use({
  async journey(steps) {
    if (!steps.length) throw new Error('keyboard.journey() needs at least one step');
    const result = await journey(openPage(), steps);
    if (result.state !== 'ok') throw new Error(`keyboard only:\n${report(result, steps.length)}`);
    return result;
  },
});
