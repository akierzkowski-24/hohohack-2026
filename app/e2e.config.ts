import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
import { anthropic } from '@ai-sdk/anthropic';

try { process.loadEnvFile(new URL('../.env', import.meta.url)); } catch {} // repo-root .env holds ANTHROPIC_API_KEY

export default {
  agents: { default: { model: anthropic('claude-haiku-5-5') } },
  targets: [{
    engine: web(),
    // Tests set the safeguards through POST /flags (OFF=budget,confirm,a11y or OFF=all for red runs).
    // e2e passes the app only PATH, HOME and command.env, so never rely on inherited env vars for switches.
    app: { url: 'http://127.0.0.1:4410', command: { executable: 'node', args: ['server.mjs', '4410'], env: { ANTHROPIC_API_KEY: process.env.ANTHROPIC_API_KEY } } },
  }],
} satisfies E2EConfig;
