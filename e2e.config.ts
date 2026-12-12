import { existsSync } from 'node:fs';
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { anthropic } from '@ai-sdk/anthropic';

// Load ANTHROPIC_API_KEY from .env (gitignored) before the model is created.
if (existsSync('.env')) process.loadEnvFile('.env');

export default {
  // Agent steps (agent.act / agent.assert) use the hackathon Anthropic key.
  agents: { default: { model: anthropic('claude-sonnet-5-5') } },
  targets: [{
    engine: web(),
    app: {
      url: process.env.APP_URL ?? 'http://localhost:3000',
      // Or let the runner start the dev server:
      // command: { executable: 'npm', args: ['run', 'dev'] },
    },
  }],
} satisfies E2EConfig;
