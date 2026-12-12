# Celowe błędy w Santa's Gift Shop

![Sklep](screenshot.png)

Sklepik ma dwa rodzaje celowych błędów:

- **F1–F5, błędy funkcjonalne.** Testy e2e łapią je zawsze.
- **A11Y-1–A11Y-29, naruszenia dostępności** (WCAG 2.1/2.2 AA, czyli poziom z EN 301 549, do którego odsyła EAA i polska ustawa). Testy e2e przechodzą na zielono, choć osoba niewidoma, słabowidząca, korzystająca tylko z klawiatury albo z powiększenia nie kupi prezentu.

W kodzie każdy błąd jest oznaczony komentarzem (`F4`, `A11Y-13` itd.) w `public/app.js`, `public/index.html` lub `public/style.css`.

Jak uruchomić (z katalogu `demo-app/`):

```bash
npm install
npm start          # sklep na http://127.0.0.1:3000
npm test           # e2e: 14 testów (runner sam startuje sklep na :3100)
npm run a11y       # nasz audyt, 0 wywołań modelu -> a11y-report.json (sklep musi działać na :3000)
```

## Wynik (12.12.2026)

| Narzędzie | Co pokazało |
|---|---|
| e2e, 14 testów (Claude Haiku jako agent, `--no-cache`) | **9 zielonych, 5 czerwonych.** Czerwone to dokładnie F1–F5. Cały zakup (adres, adres rozliczeniowy, karta) przechodzi na zielono. 49 s, 13 wywołań modelu. |
| axe-core sam (WCAG 2.0–2.2 A/AA) | **3 z 29** naruszeń: kontrast (19 elementów), obrazki bez `alt` (8), brak `lang` + zablokowany zoom. |
| **Nasz audyt** (`a11y-audit.mjs`, 0 wywołań modelu, ok. 25 s) | **29 z 29.** Każde naruszenie z numerem kryterium WCAG i konkretnym elementem. |

Wniosek do pitchu: zielone e2e znaczy tylko „działa myszką dla osoby widzącej, na dużym ekranie, bez pośpiechu”. Agent e2e klika w `<div>` jak w przycisk, rozpoznaje pola po placeholderze i wypełnia formularz w kilka sekund, więc nie potyka się o to, o co potyka się człowiek. Nawet axe widzi tylko 3 z 29 naruszeń.

Uczciwie: nie mamy jeszcze „naprawionej” wersji sklepu, więc odsetka fałszywych alarmów audytu sklepu nie zmierzyliśmy. Dla listy zatwierdzeń w `app/` jest zmierzony: 0/5 (`evals/results/a11y-detection.json`). Kilka naszych sprawdzeń to heurystyki dopasowane do typowych wzorców (np. 3.3.7 szuka pól, których etykieta powtarza wcześniejsze pole).

## Błędy funkcjonalne: e2e łapie

| # | Błąd | Test, który pada |
|---|---|---|
| F1 | Darmowa dostawa „od $50” liczona jako `> 50`, więc zamówienie za dokładnie $50 płaci $5.99. | `[F1] gives free shipping on an order of exactly $50` |
| F2 | Wyszukiwarka rozróżnia wielkość liter: „snow globe” nic nie znajduje. | `[F2] search ignores letter case` |
| F3 | Ponowne wpisanie XMAS10 kumuluje rabat (10% → 19%). | `[F3] applying the same code twice keeps a single 10% discount` |
| F4 | Odznaczenie pakowania nie zdejmuje opłaty $4.00. | `[F4] unticking gift wrap removes the fee` |
| F5 | Licznik koszyka liczy produkty, nie sztuki (2 skarpety + 1 renifer = „2”). | `[F5] the cart badge counts items, not products` |

E2E łapie je, bo zmieniają **to, co widać na ekranie** (kwota, lista wyników, licznik), a test porównuje to z oczekiwaną wartością.

## Naruszenia dostępności: e2e nie łapie

| # | Naruszenie | WCAG | Kogo blokuje | axe? | Nasz audyt | Dlaczego e2e przechodzi |
|---|---|---|---|---|---|---|
| A11Y-1 | Błędy formularza tylko czerwoną ramką, bez tekstu i bez `aria-invalid`. | 1.4.1, 3.3.1 | niewidomi, daltoniści | nie | tak | Test sprawdza, że zamówienie nie przeszło, a nie czy użytkownik wie, co poprawić. |
| A11Y-2 | Kategorie, „Place order”, zamknięcie okna i „Gift guide” to `<div>`/`<span>` z kliknięciem: brak fokusu i roli. Zakup samą klawiaturą niemożliwy. | 2.1.1, 4.1.2 | klawiatura, czytnik, sterowanie głosem | nie | tak | Agent i `tap()` klikają myszką w cokolwiek z tekstem. |
| A11Y-3 | Pola mają tylko placeholder, bez `<label>`. | 1.3.1, 3.3.2 | czytnik, problemy z pamięcią | nie | tak | Agent i `getByPlaceholder` znajdują pole po placeholderze. axe uznaje placeholder za nazwę. |
| A11Y-4 | Ceny, opisy, podpowiedzi: szary `#b5b5b5` na białym (ok. 2:1, wymagane 4.5:1). | 1.4.3 | słabowidzący, seniorzy | **tak** | tak (przez axe) | Test czyta tekst z DOM, kolor go nie interesuje. |
| A11Y-5 | Fokus niewidoczny (`*:focus { outline: none }`). | 2.4.7 | klawiatura | nie | tak | Testy nie używają klawiatury. |
| A11Y-6 | −, +, ✕ w koszyku i ✕ w oknie: same symbole, 18×18 px. | 2.4.6, 4.1.2, 2.5.8 | czytnik, problemy motoryczne | nie | tak | Test używa `data-testid`. axe uznaje „−” za nazwę. |
| A11Y-7 | Zmiany koszyka, sumy, kod rabatowy i „dodano do koszyka” (znika po 2 s) bez `aria-live`. | 4.1.3 | czytnik | nie | tak | Test czyta DOM bezpośrednio. |
| A11Y-8 | Checkout zamyka się po 60 s bez ostrzeżenia, dane przepadają. | 2.2.1 | wolniej piszący, czytnik, ruchowe | nie | tak (sztuczny zegar) | Agent wypełnia formularz w ok. 6 s. |
| A11Y-9 | `<html>` bez `lang`, zablokowany zoom (`user-scalable=no`). | 3.1.1, 1.4.4 | czytnik (zła wymowa), słabowidzący | **tak** | tak | Nie dotyczy logiki. |
| A11Y-10 | Zdjęcia produktów bez `alt`. | 1.1.1 | niewidomi | **tak** | tak | Test szuka nagłówka produktu, nie obrazka. |
| A11Y-11 | Okno checkoutu bez `role="dialog"`/`aria-modal`, fokus nie wchodzi do okna, Tab ucieka na stronę pod spodem. | 2.4.3, 4.1.2 | klawiatura, czytnik | nie | tak | Agent widzi okno na zrzucie ekranu i klika w pola. |
| A11Y-12 | `min-width: 1100px`: przy 320 px (powiększenie 400%) strona przewija się w bok. | 1.4.10 | słabowidzący, telefon | nie | tak | Testy idą na 1280×720. |
| A11Y-13 | Opis produktu ma sztywną wysokość: przy większych odstępach tekstu jest ucięty. | 1.4.12 | dysleksja, słabowidzący | nie | tak | Nikt nie zmienia odstępów tekstu. |
| A11Y-14 | Śnieg w banerze pada bez końca, pasek promocji zmienia się co 4 s, brak pauzy. | 2.2.2 | ADHD, zaburzenia przedsionkowe, czytnik | nie | tak | Ruch nie zmienia DOM, który test sprawdza. |
| A11Y-15 | Przyklejony dolny pasek całkowicie zasłania przycisk, na którym jest fokus. | 2.4.11 (WCAG 2.2) | klawiatura, lupa | nie | tak | Agent przewija i klika myszką. |
| A11Y-16 | Adres rozliczeniowy trzeba wpisać drugi raz, brak „taki sam jak dostawy”. | 3.3.7 (WCAG 2.2) | niepełnosprawność ruchowa, poznawcza | nie | tak | Agentowi nie przeszkadza pisanie. |
| A11Y-17 | Dzień dostawy wybiera się tylko przeciągnięciem suwaka: bez klawiatury i bez przycisków. | 2.5.7 (WCAG 2.2), 2.1.1 | drżenie rąk, klawiatura, sterowanie głosem | nie | tak | Test zostawia domyślny dzień. |
| A11Y-18 | `autocomplete="off"` na imieniu, e-mailu, adresie, karcie. | 1.3.5 | poznawcze, ruchowe (autouzupełnianie) | nie | tak | Agent i tak wpisuje dane. axe zgłasza tylko nieprawidłowe wartości, a `off` jest poprawne. |
| A11Y-19 | Nagłówki sekcji („Your cart”, „Shipping and payment”, hasło w banerze) to stylowane `<div>`, brak `<main>`/`<nav>`. | 1.3.1, 2.4.6 | czytnik (nawigacja po nagłówkach) | nie | tak | Test szuka tekstu, nie struktury. |
| A11Y-20 | Pola karty mają `tabindex="1..3"`: Tab skacze do nich przed resztą formularza. | 2.4.3 | klawiatura, czytnik | nie | tak | Agent klika w pola, nie używa Tab. |
| A11Y-21 | Wybór kraju dostawy od razu otwiera checkout (zmiana kontekstu bez potwierdzenia). | 3.2.2 | czytnik, klawiatura (strzałki zmieniają wartość), poznawcze | nie | tak | Test nie zmienia kraju. |
| A11Y-22 | Linki „click here” i „More” bez kontekstu. | 2.4.4 | czytnik (lista linków), poznawcze | nie | tak | Test nie czyta stopki. |
| A11Y-23 | Rozwijane „Shipping & returns” się otwiera, ale `aria-expanded` zostaje `false`. | 4.1.2 | czytnik | nie | tak | Agent widzi otwarty panel na ekranie. |
| A11Y-24 | Baner „10% off everything / Use code XMAS10” to tekst w obrazku, alt mówi tylko „Christmas offer”. | 1.4.5 (i 1.1.1) | słabowidzący (nie da się powiększyć ani zmienić kolorów), czytnik | nie | tak | axe widzi niepusty alt i uznaje sprawę za załatwioną. |
| A11Y-25 | Podpowiedź „ⓘ” przy wysyłce: tylko po najechaniu myszą, Esc jej nie zamyka, znika, gdy kursor na nią wjedzie. | 1.4.13 | lupa ekranowa, drżenie rąk, klawiatura | nie | tak | Test nie najeżdża myszą. |
| A11Y-26 | Sam klawisz „c” otwiera checkout, bez możliwości wyłączenia. | 2.1.4 | sterowanie głosem (przypadkowe litery), klawiatura | nie | tak | Agent pisze tylko w polach, gdzie skrót jest wyłączony. |
| A11Y-27 | Tabela stawek wysyłki bez `<th>`: pogrubienie zamiast nagłówków. | 1.3.1 | czytnik (komórki bez kontekstu) | nie | tak | Test nie sprawdza struktury tabeli. |
| A11Y-28 | Logowanie „Member prices”: wklejanie hasła zablokowane i CAPTCHA tylko obrazkowa. | 3.3.8 (WCAG 2.2) | menedżery haseł, dysleksja, niewidomi | nie | tak | Testy nie logują się. |
| A11Y-29 | Na telefonie w pionie zamiast sklepu jest „obróć urządzenie”. | 1.3.4 | osoby z telefonem zamocowanym na wózku | nie | tak | Testy idą w poziomie, 1280×720. |

Pełne wyniki z konkretnymi elementami: `a11y-report.json` (generuje `npm run a11y`).

## Czego nasz audyt nie sprawdza

- Jak to naprawdę brzmi w czytniku ekranu (VoiceOver/NVDA): kolejność i treść komunikatów.
- 2.4.3: sprawdzamy tylko, czy da się dojść Tabem i czy fokus zostaje w oknie, a nie, czy kolejność jest logiczna.
- Zrozumiałość tekstów, język prosty, obciążenie poznawcze.
- 1.4.1 poza formularzem (np. wykresy kolorem), symulacja daltonizmu.
- Urządzenia mobilne poza orientacją (gesty wielopalcowe 2.5.1, ruch urządzenia 2.5.4).
- 3.3.3 (sugestia poprawy błędu) i 3.2.6 (spójna pomoc) nie są jeszcze sprawdzane.

## Dlaczego to kosztuje: prawo

- **EAA:** dyrektywa (UE) 2019/882, European Accessibility Act. Od 28.06.2025 obejmuje m.in. usługi handlu elektronicznego. Zgodność z EN 301 549 (która zawiera WCAG 2.1 AA) daje domniemanie spełnienia wymagań.
- **Polska:** ustawa z 26.04.2024 o zapewnianiu spełniania wymagań dostępności niektórych produktów i usług przez podmioty gospodarcze (Dz.U. 2024 poz. 731), tzw. Polski Akt o Dostępności. Obowiązuje od 28.06.2025.
  - **Art. 73:** za niezapewnienie dostępności usługi Prezes PFRON (lub organ nadzoru rynku) nakłada karę **do 10-krotności przeciętnego miesięcznego wynagrodzenia, ale nie więcej niż 10% obrotu** z poprzedniego roku. Wysokość zależy od wagi naruszenia, liczby niedostępnych usług i **liczby osób, na które wpływa**.
  - **Art. 62:** można też nakazać poprawki (do 120 dni) albo zakazać świadczenia usługi (do 180 dni).
  - **Art. 4 pkt 1:** mikroprzedsiębiorcy świadczący usługi są wyłączeni.

Źródła: [tekst ustawy (Sejm, ELI)](https://api.sejm.gov.pl/eli/acts/DU/2024/731/text.html), [gov.pl: PAD a handel elektroniczny](https://www.gov.pl/web/dostepnosc-cyfrowa/polski-akt-o-dostepnosci--uslugi-handlu-elektronicznego), [CCPC: EAA a mikroprzedsiębiorstwa](https://www.ccpc.ie/business/enforcement/accessibility/european-accessibility-act-guidelines-for-microenterprises/). To nie jest porada prawna.
