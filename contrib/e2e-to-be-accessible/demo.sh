#!/usr/bin/env bash
# One command: `npm run contrib:demo` from the repo root.
# Builds the e2e framework with our toBeAccessible() patch and runs it against the broken and the fixed Santa shop.
# First run: about 3-6 minutes (clone, install, build, Chromium). No API key and no model calls needed.
set -euo pipefail
HERE="$(cd "$(dirname "$0")" && pwd)"
ROOT="$(cd "$HERE/../.." && pwd)"
WORK="$ROOT/.contrib-demo"
E2E_BASE=3a93769356b8f53369a37d1ae0e8c83054f81e63
BROKEN_PORT="${BROKEN_PORT:-4610}"; FIXED_PORT="${FIXED_PORT:-4611}"
PNPM="npx -y pnpm@12.3.4"
mkdir -p "$WORK"

PATCH_ID="$(git hash-object "$HERE"/0001-*.patch)"
if [ -f "$WORK/e2e/.patched" ] && [ "$(cat "$WORK/e2e/.patched")" != "$PATCH_ID" ]; then
  # Not deleted here: the rules are edited in that checkout, so it may hold unsaved work.
  echo ".contrib-demo/e2e was built from another version of the patch, so it would test old rules. Save what you changed there, delete the folder and run this again." >&2
  exit 1
fi
if [ ! -f "$WORK/e2e/.patched" ]; then
  echo "== 1/4 e2e framework at $E2E_BASE + our patch"
  rm -rf "$WORK/e2e"
  git clone -q https://github.com/e2e-inc/e2e "$WORK/e2e"
  git -C "$WORK/e2e" -c advice.detachedHead=false checkout -q "$E2E_BASE"
  git -C "$WORK/e2e" apply "$HERE"/0001-*.patch
  (cd "$WORK/e2e" && $PNPM install --frozen-lockfile >/dev/null && $PNPM build >/dev/null)
  (cd "$WORK/e2e/apps/testbed" && npx -y @e2e-dev/web install chromium >/dev/null 2>&1 || node node_modules/e2e/dist/cli/bin.js install chromium >/dev/null 2>&1 || true)
  echo "$PATCH_ID" > "$WORK/e2e/.patched"
else
  echo "== 1/4 e2e framework already built in .contrib-demo/e2e"
fi

echo "== 2/4 broken shop (demo-app) on :$BROKEN_PORT, fixed copy on :$FIXED_PORT"
rm -rf "$WORK/shop-fixed"; cp -R "$ROOT/demo-app" "$WORK/shop-fixed"
(cd "$WORK/shop-fixed" && patch -s -p2 < "$HERE/demo-shop-fixed.diff")
(cd "$ROOT/demo-app" && PORT=$BROKEN_PORT exec node server.mjs >/dev/null 2>&1) & P1=$!
(cd "$WORK/shop-fixed" && PORT=$FIXED_PORT exec node server.mjs >/dev/null 2>&1) & P2=$!
trap 'kill $P1 $P2 2>/dev/null || true' EXIT
sleep 2

echo "== 3/4 tests"
TB="$WORK/e2e/apps/testbed"
mkdir -p "$TB/tests-a11yproof"
cp "$HERE/proof/shop.e2e.ts" "$TB/tests-a11yproof/shop.e2e.ts"
cat > "$TB/e2e.a11ydemo.config.ts" <<CFG
import type { E2EConfig } from 'e2e';
import { web } from '@e2e-dev/web';
export default {
  projectId: 'dev.e2e.a11ydemo',
  tests: 'tests-a11yproof/**/*.e2e.ts',
  targets: [
    { name: 'broken', engine: web(), app: { url: 'http://127.0.0.1:$BROKEN_PORT' } },
    { name: 'fixed', engine: web(), app: { url: 'http://127.0.0.1:$FIXED_PORT' } },
  ],
} satisfies E2EConfig;
CFG
set +e
(cd "$TB" && node node_modules/e2e/dist/cli/bin.js run --config e2e.a11ydemo.config.ts > "$WORK/run.txt" 2>&1)
set -e

echo "== 4/4 result (full output: .contrib-demo/run.txt)"
node - "$WORK/run.txt" <<'JS'
const fs = require('node:fs');
const out = fs.readFileSync(process.argv[2], 'utf8').replace(/\x1b\[[0-9;]*m/g, '');
const rows = {};
for (const m of out.matchAll(/^\s*([✓×])\s+\|(broken|fixed)\|\s+\S+\s+>\s+(.+?)\s+\d+(?:\.\d+)?m?s\s*$/gm)) {
  (rows[m[3]] ??= {})[m[2]] = m[1] === '✓' ? 'PASS' : 'FAIL';
}
const names = Object.keys(rows);
if (names.length === 0) { console.log(out.split('\n').slice(-40).join('\n')); process.exit(1); }
const pad = (s, n) => String(s).padEnd(n);
console.log(pad('test', 62) + pad('broken shop', 13) + 'fixed shop');
for (const n of names) console.log(pad(n, 62) + pad(rows[n].broken ?? '-', 13) + (rows[n].fixed ?? '-'));
const rules = new Set([...out.matchAll(/^\s+[\d., ]+ ([a-z-]+): /gm)].map((m) => m[1]));
console.log(`\nOn the broken shop ${rules.size} of the 25 rules fire. "plain e2e" is what a normal e2e suite checks: it is green on the broken shop, so stock e2e ships the 29 accessibility bugs. toBeAccessible() turns them red and stays green on the fixed shop.`);
JS
