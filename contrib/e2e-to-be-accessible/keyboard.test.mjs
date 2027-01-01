// Runs keyboard/ with the published e2e: the purchase must be red on the broken shop, at "Place order", and green on the fixed one.
// npm run journey:e2e   (no API key)
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { withKeyboard } from './keyboard.mjs';

const { stdout, stderr } = spawnSync('npx', ['e2e', 'run', '--config', 'keyboard/e2e.config.ts', '--retries', '0'], { cwd: import.meta.dirname, encoding: 'utf8', timeout: 180_000, env: { ...process.env, NO_COLOR: '1' } });
console.log(stdout + stderr);
const passed = (target, name) => new RegExp(`✓ \\|${target}\\| .*${name}`).test(stdout);
assert(passed('broken', 'opens the checkout') && passed('fixed', 'opens the checkout'), 'both shops open the checkout by keyboard');
assert(passed('fixed', 'buys a present'), 'the fixed shop sells to keyboard users');
assert(!passed('broken', 'buys a present'), 'the broken shop does not');
assert(passed('fixed', 'passes accessibility checks'), 'the fixed shop passes keyboard.audit()');
assert(!passed('broken', 'passes accessibility checks'), 'the broken shop fails keyboard.audit()');
assert.match(stdout, /11 {2}STUCK {2}press Place order/);
assert.match(stdout, /2 failed \| 4 passed/);
assert.throws(() => withKeyboard({}, () => undefined), /takes the engine from web\(\)/);
console.log('as expected: broken shop fails Place order and keyboard.audit(), fixed shop passes all 3 tests');
