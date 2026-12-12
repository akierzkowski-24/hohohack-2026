import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { anthropic } from '@ai-sdk/anthropic';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {} // repo-root .env holds ANTHROPIC_API_KEY

export default {
  agents: { default: { model: anthropic('claude-haiku-5-5') } },
  targets: [{
    engine: web(),
    app: { url: 'http://127.0.0.1:3100', command: { executable: 'node', args: ['server.mjs'], env: { PORT: '3100' } } },
  }],
} satisfies E2EConfig;
