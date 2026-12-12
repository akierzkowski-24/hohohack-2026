**Summary (EN).** `expect(context).toBeAccessible()` is a contribution to the e2e framework (`@e2e-dev/web`) that audits the live page against 24 WCAG 2.2 rules with zero model calls and no new dependencies.
On the Santa demo shop it catches all 29 planted accessibility bugs, fails every page of the broken shop and passes all 16 tests on the fixed one.
Run against our own `app/` (26 pages, safe and all-off builds), it fails the pages built with defects (16 to 47 findings each), and on `/shop/clean` and `/shop/bank` it found one real gap, the agent's reply was not in a live region (WCAG 4.1.3); we fixed it in the app and both pages are now green.
That run exposed three false alarms in the rules (hidden icons, event delegation, a logo read as a heading); they are fixed and covered by an integration test, and the demo shop verdicts did not change.
Proof: `proof/APP.md` for `app/`, `proof/run-summary.txt` for the demo shop; `npm run contrib:demo` re-runs the demo shop from a clean clone.

# Wkład do e2e: `expect(context).toBeAccessible()`

Poprawka do samego frameworka e2e (pakiet `@e2e-dev/web`), zrobiona według ich AGENTS.md / CONTRIBUTING.md: matcher obok `toHaveURL`/`toHaveTitle`/`toHaveClass`, ten sam `poll`/`step`, ten sam czytnik nazw co `getByRole`, testy integracyjne w ich stylu, dokumentacja (guide + reference), skill `skills/e2e`, changeset. Zero wywołań modelu, bez nowych zależności. 10 plików, +1548 linii.

| Reguła | WCAG | Łapie w sklepie (BUGS.md) |
|---|---|---|
| `document` | 3.1.1, 2.4.2, 1.4.4 | brak `lang`, brak tytułu, zablokowany zoom (A11Y-9) |
| `landmarks` | 1.3.1, 2.4.1 | brak `<main>`, brak nagłówków, divy udające nagłówki (A11Y-19) |
| `name` | 1.1.1, 1.3.1, 2.4.6, 3.3.2, 4.1.2 | obrazki bez alt (A11Y-10), pola tylko z placeholderem (A11Y-3), przyciski „−” „+” „✕” (A11Y-6) |
| `images-of-text` | 1.4.5 | tekst w obrazku SVG (A11Y-24) |
| `link-purpose` | 2.4.4 | „click here”, „More” (A11Y-22) |
| `structure` | 1.3.1 | tabela bez `<th>` (A11Y-27) |
| `state` | 4.1.2 | `aria-expanded` niezgodne z tym, co widać (A11Y-23) |
| `status-messages` | 4.1.3 | koszyk, sumy, kod rabatowy, „dodano do koszyka” bez live region (A11Y-7) |
| `contrast` | 1.4.3 | szary tekst ~2:1 (A11Y-4) |
| `errors` | 1.4.1, 3.3.1 | błąd pola tylko czerwoną ramką (A11Y-1) |
| `input-purpose` | 1.3.5 | `autocomplete="off"` na danych osobowych i karcie (A11Y-18) |
| `redundant-entry` | 3.3.7 | adres rozliczeniowy wpisywany drugi raz (A11Y-16) |
| `keyboard` | 2.1.1, 1.4.13, 2.5.7 | `<div>`/`<span>` z kliknięciem (A11Y-2), tooltip tylko na hover (A11Y-25), suwak tylko do przeciągania (A11Y-17) |
| `character-keys` | 2.1.4 | sam klawisz „c” otwiera checkout (A11Y-26) |
| `on-input` | 3.2.2 | wybór kraju sam otwiera checkout (A11Y-21) |
| `focus-order` | 2.4.3 | dodatni `tabindex` na polach karty (A11Y-20) |
| `focus-visible` | 2.4.7 | `outline: none` (A11Y-5), sprawdzane prawdziwym Tabem |
| `focus-obscured` | 2.4.11 | fokus pod sticky barem (A11Y-15), Tab ucieka spod modala (A11Y-11) |
| `target-size` | 2.5.8 | cele < 24×24 px bez odstępu |
| `motion` | 2.2.2 | śnieg w kółko i pasek promocji zmieniany co 4 s, bez pauzy (A11Y-14) |
| `orientation` | 1.3.4 | ekran „obróć telefon” w pionie (A11Y-29) |
| `reflow` | 1.4.10 | `min-width: 1100px` (A11Y-12) |
| `text-spacing` | 1.4.12 | opis ucięty przy większych odstępach (A11Y-13) |
| `authentication` | 3.3.8 | hasło blokuje wklejanie i CAPTCHA z obrazka (A11Y-28) |
| test z `context.clock` | 2.2.1 | checkout czyści formularz po 60 s (A11Y-8): przewijamy zegar o 2 min i sprawdzamy `toHaveValue` |

## Wynik (commit sklepu 6de907e, A11Y-1..29)
- 24 reguły, testy pakietu 17/17 (3 razy pod rząd); lint, typecheck, dead-code, docs:check OK.
- Prawdziwe `e2e run`, 8 testów na 4 celach (zepsuty/naprawiony, desktop/telefon 390×844):
  - zwykły test zakupu: zielony na zepsutym i naprawionym sklepie (na telefonie w pionie zepsuty sklep nie da się kliknąć, bo zasłania go ekran „obróć”),
  - `toBeAccessible` i test zegara: czerwone na zepsutym, zielone 16/16 na naprawionym (0 fałszywych alarmów).
- Pokrycie A11Y-1..29: **wszystkie 29**. 28 łapie `toBeAccessible`, A11Y-8 łapie test z `context.clock` (limitu czasu nie widać w DOM, dopóki nie minie).
- Naprawiona kopia sklepu: `demo-shop-fixed.diff`. Wyniki: `proof/run-summary.txt`.

## Jak to działa i ograniczenia (uczciwie)
- `status-messages`, `motion` (JS) i `orientation` czytają historię strony: skrypt startowy (jak istniejące skrypty czytnika e2e) zapisuje tekst zmieniony w ciągu 3 s po kliknięciu/klawiszu oraz timery `setInterval`. Asercję trzeba więc wołać po akcjach testu.
- `on-input` i `character-keys` to sondy: zmieniają select i wracają, wysyłają klawisze do body. Jeśli coś znajdą, strona zostaje zmieniona (np. otwarty dialog), ale wtedy test i tak jest czerwony.
- `images-of-text` czyta tylko SVG (tekst w `<text>`); obrazki rastrowe wymagałyby OCR.
- CAPTCHA i „same as” rozpoznawane po słowach (angielski i polski), jak już istniejące `link-purpose`.
- Przy okazji naprawiony błąd z pierwszej wersji: drugi audyt z rzędu mógł zacząć Tab od końca strony i fałszywie przejść. Teraz każdy walk startuje od góry i ma własne id.

## Jak użyć
```bash
git clone https://github.com/e2e-inc/e2e && cd e2e
git am /ścieżka/0001-feat-web-add-expect-context-.toBeAccessible.patch
pnpm install && pnpm build
pnpm --filter @e2e-dev/web exec vitest run tests/integration/accessibility.test.ts
```
Upstream: CONTRIBUTING wymaga zgody maintainera na nowy feature przed PR, więc najpierw issue (`ISSUE.md`), potem PR (`PR.md`, ich szablon).
