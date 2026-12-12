# Wkład do e2e: `expect(context).toBeAccessible()`

Poprawka do samego frameworka e2e (pakiet `@e2e-dev/web`), zrobiona według ich AGENTS.md / CONTRIBUTING.md: matcher obok `toHaveURL`/`toHaveTitle`/`toHaveClass`, ten sam `poll`/`step`, ten sam czytnik nazw co `getByRole`, testy integracyjne w ich stylu, dokumentacja (guide + reference), skill `skills/e2e`, changeset. Zero wywołań modelu, bez nowych zależności. 9 plików, +950 linii.

| Reguła | WCAG | Łapie w sklepie (BUGS.md) |
|---|---|---|
| `document` | 3.1.1, 2.4.2, 1.4.4 | brak `lang`, brak tytułu, zablokowany zoom (A11Y-9) |
| `landmarks` | 1.3.1, 2.4.1 | brak `<main>`, brak nagłówków, divy udające nagłówki (A11Y-19) |
| `name` | 1.1.1, 1.3.1, 2.4.6, 3.3.2, 4.1.2 | obrazki bez alt (A11Y-10), pola tylko z placeholderem (A11Y-3), przyciski „−” „+” „✕” (A11Y-6) |
| `link-purpose` | 2.4.4 | „click here”, „More” (A11Y-22) |
| `structure` | 1.3.1 | tabela bez `<th>` (A11Y-27) |
| `state` | 4.1.2 | `aria-expanded` niezgodne z tym, co widać (A11Y-23) |
| `contrast` | 1.4.3 | szary tekst ~2:1 (A11Y-4) |
| `errors` | 1.4.1, 3.3.1 | błąd pola tylko czerwoną ramką (A11Y-1) |
| `input-purpose` | 1.3.5 | `autocomplete="off"` na danych osobowych i karcie (A11Y-18) |
| `keyboard` | 2.1.1, 1.4.13, 2.5.7 | `<div>`/`<span>` z kliknięciem (A11Y-2), tooltip tylko na hover (A11Y-25), suwak tylko do przeciągania (A11Y-17) |
| `focus-order` | 2.4.3 | dodatni `tabindex` na polach karty (A11Y-20) |
| `focus-visible` | 2.4.7 | `outline: none` (A11Y-5), sprawdzane prawdziwym Tabem |
| `focus-obscured` | 2.4.11 | fokus pod sticky barem (A11Y-15), Tab ucieka spod modala (A11Y-11), ekran „obróć telefon” w pionie (A11Y-29, pośrednio) |
| `target-size` | 2.5.8 | cele < 24×24 px bez odstępu |
| `motion` | 2.2.2 | animacja w kółko bez pauzy (A11Y-14, śnieg) |
| `reflow` | 1.4.10 | `min-width: 1100px` (A11Y-12) |
| `text-spacing` | 1.4.12 | opis ucięty przy większych odstępach (A11Y-13) |
| `authentication` | 3.3.8 | hasło blokuje wklejanie (A11Y-28, część) |

## Wynik (commit sklepu 6de907e, A11Y-1..29)
- 18 reguł, testy pakietu 14/14; lint, typecheck, dead-code, docs:check OK.
- Prawdziwe `e2e run`, 6 stanów sklepu (start, koszyk, FAQ, logowanie, checkout, checkout po złym wysłaniu) + telefon 390×844:
  - zwykły test zakupu: zielony na zepsutym i naprawionym sklepie,
  - `toBeAccessible`: czerwony 7/7 na zepsutym (61–138 znalezisk; komunikat pokazuje do 5 na regułę, resztę liczy), zielony 7/7 na naprawionym (0 fałszywych alarmów).
- Pokrycie A11Y-1..29: w pełni 20 (1, 2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 15, 17, 18, 19, 20, 22, 23, 25, 27), częściowo 3 (14: animacje CSS tak, pasek promocji w JS nie; 28: wklejanie tak, CAPTCHA nie; 29: tylko na viewporcie telefonu), brak 7, 8, 16, 21, 24, 26.
- Naprawiona kopia sklepu: `demo-shop-fixed.diff`. Wyniki: `proof/run-summary.txt`.

## Czego nie łapie (uczciwie)
- Wymaga działania, które ma skutki uboczne, więc asercja tego nie robi: A11Y-21 (zmiana wyboru otwiera checkout), A11Y-26 (skrót jednym klawiszem), A11Y-8 (timeout sesji), A11Y-7 (live region po dodaniu do koszyka).
- Wymaga rozpoznania obrazu: A11Y-24 (tekst w obrazku), CAPTCHA obrazkowa w A11Y-28.
- A11Y-29 tylko pośrednio: jak test działa na viewporcie telefonu, ekran „obróć” wychodzi jako zasłonięty fokus, a nie jako 1.3.4.
- Nadal nie łapie: A11Y-16 (powtórne wpisywanie adresu). A11Y-14 tylko częściowo: łapie śnieg (animacja CSS), nie łapie paska promocji zmienianego w JS.

## Jak użyć
```bash
git clone https://github.com/e2e-inc/e2e && cd e2e
git am /ścieżka/0001-feat-web-add-expect-context-.toBeAccessible.patch
pnpm install && pnpm build
pnpm --filter @e2e-dev/web exec vitest run tests/integration/accessibility.test.ts
```
Upstream: CONTRIBUTING wymaga zgody maintainera na nowy feature przed PR, więc najpierw issue (`ISSUE.md`), potem PR (`PR.md`, ich szablon).
