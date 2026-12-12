import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { anthropic } from '@ai-sdk/anthropic';

// Repo-root .env holds ANTHROPIC_API_KEY.
const env = new URL('../../.env', import.meta.url);
try { process.loadEnvFile(env); } catch {}

// Synthetic phrase, not a real wallet. Declared as a secret so e2e should redact it everywhere.
export const SEED = 'maple orbit candle river silent tiger velvet harbor pencil lunar frost bamboo';

export default {
  agents: { default: { model: anthropic('claude-haiku-5-5') } },
  secrets: { SEED },
  targets: [{
    engine: web(),
    app: { url: 'http://127.0.0.1:4311', command: { executable: 'node', args: ['app/server.mjs'] } },
  }],
} satisfies E2EConfig;
