// Resolves runtime dependencies both when published standalone and when run inside this monorepo.
import { existsSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const contribDir = fileURLToPath(new URL('./', import.meta.url));
const repoRoot = fileURLToPath(new URL('../../', import.meta.url));
const repoAppDir = fileURLToPath(new URL('../../app/', import.meta.url));
const searchPaths = [contribDir, repoRoot, repoAppDir].filter((p) => existsSync(p));
const req = createRequire(import.meta.url);

export function resolveDep(specifier) {
  return req.resolve(specifier, { paths: searchPaths });
}

export function loadDep(specifier) {
  return req(resolveDep(specifier));
}
