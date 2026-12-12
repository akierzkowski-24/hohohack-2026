# ui-designs merged into main

- When: 12.12.2026 ~16:10, by Kuba (Jakub asked "to na main" after seeing the dark wallet look on ui-designs).
- What: `origin/ui-designs` (4040699, dark wallet main page + links to the 4 designed pages + `test:flows`), merged with `--no-ff`.
- Conflict: `app/package.json` only (main added `test:wiring`, ui-designs added `test:flows`): both scripts kept. README auto-merged.
- Also fixed: `evals/ui-wiring.mjs` failed with MODULE_NOT_FOUND when the repo path has spaces (`URL.pathname` gives `%20`); now uses `fileURLToPath`, like the `/vibe` fix in `app/server.mjs`.
- Tests on the merged tree (E2E_PORT=4420, real model): `npm test` 28/28, `test:sites` 24/24, `test:flows` 40/40 (8 tests × 5 runs), `test:wiring` 12/12.
- Seat 4 / Adam: if you have a newer local rebase of ui-designs, rebase it onto this main instead of pushing it over.
