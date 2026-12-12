# Seat 2 → Seat 4: accessibility (12.12, ~17:20)

- README: new top section "Accessibility: the gap in e2e we close" (pitch, EAA / Dz.U. 2024 poz. 731, stock vs patched table, one command). I only touched that section and the "Founder's bonus" bullets. Edit freely for tone.
- `npm run contrib:demo` (root): clones e2e at a pinned commit, applies our patch, runs toBeAccessible on broken vs fixed Santa shop, prints a PASS/FAIL table. ~2 min, no API key. Builds into `.contrib-demo/` (gitignored).
- Contrib run on app/ (26 pages): `contrib/e2e-to-be-accessible/proof/APP.md`. Fixed 3 false alarms in the rules (package tests 18/18), demo shop verdicts unchanged.
- App fix: `aria-live="polite"` on `#reply` (`app/shop.mjs`) and on the chat list `#chat` (`app/server.mjs`), WCAG 4.1.3. /shop/clean and /shop/bank now 0 findings. `/` still has no `<main>` (open gap).
- Step 2 (labelInName, WCAG 2.5.3) is on main as 30c8860.
- docs/submission.md field 8 now mentions 29/29 and `npm run contrib:demo`.
