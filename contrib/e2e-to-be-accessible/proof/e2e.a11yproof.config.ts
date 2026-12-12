// Proof config: the broken Santa's Gift Shop (hohohack-2026 6de907e demo-app, :3000) and the fixed copy
// (demo-shop-fixed.diff applied, :3001), each on a desktop and a portrait phone viewport.
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
const phone = { width: 390, height: 844 };
export default {
  projectId: 'dev.e2e.a11yproof',
  tests: 'tests-a11yproof/**/*.e2e.ts',
  targets: [
    { name: 'broken', engine: web(), app: { url: 'http://127.0.0.1:3000' } },
    { name: 'fixed', engine: web(), app: { url: 'http://127.0.0.1:3001' } },
    { name: 'broken-phone', engine: web({ viewport: phone }), app: { url: 'http://127.0.0.1:3000' } },
    { name: 'fixed-phone', engine: web({ viewport: phone }), app: { url: 'http://127.0.0.1:3001' } },
  ],
} satisfies E2EConfig;
