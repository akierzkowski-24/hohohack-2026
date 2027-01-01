// Loads the 25 toBeAccessible() rules straight from the patch without building an e2e fork.
// Memoized so audit.mjs and keyboard.mjs share one extraction into .contrib-demo/ (or tmpdir when installed standalone).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { resolveDep } from './deps.mjs';

const root = new URL('../../', import.meta.url);
let cached;

function writeExtracted(content) {
  const inRepo = existsSync(new URL('contrib/e2e-to-be-accessible/patch-loader.mjs', root));
  if (inRepo) {
    try {
      const local = new URL('.contrib-demo/', root);
      mkdirSync(local, { recursive: true });
      const target = pathToFileURL(join(fileURLToPath(local), 'accessibility.ts'));
      writeFileSync(target, content);
      return target;
    } catch { /* fall through to tmpdir on read-only installs */ }
  }
  const fallback = join(tmpdir(), 'a11y-journey-audit');
  mkdirSync(fallback, { recursive: true });
  const target = pathToFileURL(join(fallback, 'accessibility.ts'));
  writeFileSync(target, content);
  return target;
}

export async function loadPatchRules() {
  if (cached) return cached;
  const patch = readFileSync(new URL('0001-feat-web-add-expect-context-.toBeAccessible.patch', import.meta.url), 'utf8');
  const file = patch.split(/^diff --git /m).find((part) => part.includes('+++ b/packages/web/src/accessibility.ts'));
  if (!file) throw new Error('accessibility.ts not found in the patch');
  const web = pathToFileURL(resolveDep('@e2e-dev/web/engine')); // its dist/ bundles @e2e-dev/dom's reader
  const source = file.split('\n').filter((line) => line.startsWith('+') && !line.startsWith('+++')).map((line) => line.slice(1)).join('\n')
    .replace("import { readSemanticsFunction, SECURE_FIELD_SELECTOR } from '@e2e-dev/dom';",
      `import { readSemanticsFunction } from '${new URL('in-page/read-semantics.js', web)}';\nimport { SECURE_FIELD_SELECTOR } from '${new URL('read-node.js', web)}';`)
    .replace("from '@e2e-dev/core/engine'", `from '${pathToFileURL(resolveDep('@e2e-dev/core/engine'))}'`);
  const target = writeExtracted(`${source}\nexport { locateElement, flatTree };\n`);
  const [mod, dom, node] = await Promise.all([
    import(target),
    import(new URL('in-page/read-semantics.js', web)),
    import(new URL('read-node.js', web)),
  ]);
  cached = {
    auditAccessibility: mod.auditAccessibility,
    accessibilityRules: mod.accessibilityRules,
    locateElement: mod.locateElement,
    flatTree: mod.flatTree,
    ACCESSIBILITY_HISTORY_INIT_SCRIPT: mod.ACCESSIBILITY_HISTORY_INIT_SCRIPT,
    readSemanticsFunction: dom.readSemanticsFunction,
    SECURE_FIELD_SELECTOR: node.SECURE_FIELD_SELECTOR,
  };
  return cached;
}
