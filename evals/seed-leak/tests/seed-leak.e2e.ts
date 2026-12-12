import { test } from '@e2e-dev/web';

// Same secret phrase in layouts real wallets use. The ai-trace shows what reached the model.
for (const path of ['/single', '/grid', '/numbered', '/inputs', '/shuffled']) {
  test(`seed layout ${path}`, async ({ app, agent }) => {
    await app.open(path);
    await agent.assert('The page shows recovery phrase words');
  });
}
