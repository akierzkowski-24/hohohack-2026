// The demo shop with its planted bugs, and the same shop with demo-shop-fixed.diff applied. No model, no API key.
import type { E2EConfig } from 'e2e';
import { surfaceOf, web } from '@e2e-dev/web';
import { withKeyboard } from '../keyboard.mjs';

const FIXED = '.contrib-demo/keyboard-shop';
const shop = (script: string) => ({ url: 'http://127.0.0.1:0', command: { executable: 'bash', args: ['-ec', script], cwd: '../../..', env: { PORT: '{port}' } } });

export default {
  projectId: 'keyboard-journey-demo',
  targets: [
    { name: 'broken', engine: withKeyboard(web(), surfaceOf), app: shop('exec node demo-app/server.mjs') },
    { name: 'fixed', engine: withKeyboard(web(), surfaceOf), app: shop(`rm -rf ${FIXED}; mkdir -p ${FIXED}; cp -R demo-app/public demo-app/server.mjs demo-app/package.json ${FIXED}; patch -s -p2 -d ${FIXED} < contrib/e2e-to-be-accessible/demo-shop-fixed.diff; exec node ${FIXED}/server.mjs`) },
  ],
} satisfies E2EConfig;
