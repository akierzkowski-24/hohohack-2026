# Analiza frameworka e2e (github.com/e2e-inc/e2e)

> **Uwaga: to analiza do niezależnej weryfikacji.**
> Tekst powstał 12.12.2026 w rozmowie z asystentem AI (Claude). Część wniosków opiera się na dokumentacji, blogu i zgłoszeniach na GitHubie, część na lekturze kodu z gałęzi `main`. Kodu e2e nie uruchamiano. Kwoty kar i dane o przepisach pochodzą z artykułów, nie z samego tekstu ustawy.
> Prośba do weryfikującego: sprawdź każde twierdzenie z numerem zgłoszenia, ścieżką pliku lub liczbą (gwiazdki, pobrania, commity, finansowanie, daty) i oznacz, co się zgadza, co nie, a czego nie da się potwierdzić.

## Spis treści

1. [Czym jest e2e](#1-czym-jest-e2e)
2. [Problemy i możliwe usprawnienia](#2-problemy-i-możliwe-usprawnienia)
3. [Kreatywne kierunki rozwoju](#3-kreatywne-kierunki-rozwoju)
4. [Czy e2e już to ma i dlaczego nie](#4-czy-e2e-już-to-ma-i-dlaczego-nie)
5. [Dostępność: co mają, czego brakuje](#5-dostępność-co-mają-czego-brakuje)
6. [Weryfikacja propozycji dostępności w kodzie](#6-weryfikacja-propozycji-dostępności-w-kodzie)
7. [Pomysły według rodzaju niepełnosprawności](#7-pomysły-według-rodzaju-niepełnosprawności)
8. [Wymogi prawne (EAA, WCAG) a e2e](#8-wymogi-prawne-eaa-wcag-a-e2e)
9. [Źródła](#9-źródła)

---

## 1. Czym jest e2e

e2e to otwarte narzędzie do automatycznych testów aplikacji webowych i mobilnych, w których pomaga AI.

- Test pisze się w TypeScripcie. Część kroków to zwykłe polecenia w stylu „kliknij przycisk X”. Część to cel opisany słowami, np. „przejdź na plan Pro”, i wtedy agent AI sam klika w aplikacji.
- Działa w przeglądarkach, na iOS i Androidzie. Wersja na Maca i Windowsa jest eksperymentalna.
- Najważniejszy pomysł: gdy agent raz przejdzie dany krok poprawnie, jego ruchy są zapisywane. Kolejne uruchomienia odtwarzają ten zapis bez pytania AI, więc są szybkie, darmowe i za każdym razem idą tą samą drogą.
- Ma serwer MCP, czyli sposób na podłączenie go do Claude Code lub Cursora. Agent widzi wtedy aplikację, klika w nią i od razu dostaje gotowe linijki testu.

**Skala i właściciel**

- Repozytorium powstało w lipcu 2026 i ma około 15 tys. gwiazdek.
- Licencja Apache-2.0, czyli darmowe także do użytku komercyjnego.
- Stoi za nim firma e2e Inc. (strona e2e.com), która zatrudnia.
- Projekt jest przed wersją 1.0. Domyślnie wysyła anonimowe statystyki użycia, da się to wyłączyć.

---

## 2. Problemy i możliwe usprawnienia

Źródło: dokumentacja i 81 otwartych zgłoszeń. Kodu nie uruchamiano.

Pomysł e2e jest mocny, ale najsłabsze miejsca są wokół zapisu kroków i w tym, że projekt rozwija się naraz w zbyt wielu kierunkach.

### 2.1 Samonaprawianie może ukryć prawdziwy błąd
Jeśli przycisk „Apply” zmieni się w „Redeem”, agent sam znajdzie nowy, test przejdzie, a nowy zapis nadpisze stary. To samo stanie się, gdy zmiana była przypadkowa. W raporcie pojawia się tylko licznik „handed off”.
**Usprawnienie:** każdą naprawę pokazywać jako różnicę do zatwierdzenia, np. w komentarzu do pull requesta, zamiast zapisywać ją po cichu.

### 2.2 Sprawdzenia przez AI kosztują przy każdym uruchomieniu
`agent.assert`, `agent.waitFor` i `agent.extract` zawsze pytają model, także w trybie ścisłym. Testy w CI dalej kosztują i mogą raz przejść, a raz nie.
**Usprawnienie:** po pierwszym udanym sprawdzeniu proponować zamianę na zwykłą, deterministyczną asercję, tak jak robią to z krokami `agent.act`.

### 2.3 Zapis łatwo traci ważność
Wystarczy zmienić nazwę testu, przenieść plik albo poprawić jedno słowo w poleceniu. Zapis przestaje pasować i krok idzie znowu przez AI, czyli płatnie.
**Usprawnienie:** polecenie do przenoszenia zapisów, np. `e2e cache mv`, albo automatyczne wykrywanie zmiany nazwy.

### 2.4 Wspólny zapis dla kilku gałęzi się psuje
Sami piszą, że nieudany test w jednej kopii projektu usuwa zapis wszystkim, a różne gałęzie nadpisują sobie nawzajem.
**Usprawnienie:** osobne zapisy dla każdej gałęzi i usuwanie zapisu tylko na głównej.

### 2.5 Zapisy mogą być luką bezpieczeństwa
Przechowują wpisany tekst jawnie, nie są podpisane i odtwarzają się z uprawnieniami użytkownika. Ktoś mógłby przemycić zmieniony zapis w pull requeście.
**Usprawnienie:** podpisywać lub haszować zapisy i ostrzegać, gdy ktoś zmieni je ręcznie.

### 2.6 Agent może wyjść poza testowaną aplikację
Nie ma listy dozwolonych stron. Jeśli aplikacja linkuje na inną stronę, agent może tam przejść i użyć dostępnych w kroku haseł.
**Usprawnienie:** domyślnie ograniczyć agenta do domeny aplikacji, a inne strony dopuszczać tylko na wyraźne życzenie.

### 2.7 Za szeroko jak na wersję 0.x
Obsługują przeglądarki, iOS, Androida, Maca, Windowsa, Electrona i API, a do tego 13 integracji z chmurami. Tymczasem 39 otwartych błędów dotyczy głównie urządzeń mobilnych, np. niestabilnego rozpoznawania, czy element jest widoczny (#1324), albo dotknięć, które trafiają przed zamknięciem okienka (#1682). Wydali 96 wersji w 5 miesięcy i aktualizacje potrafią się wykluczać (#1657).
**Usprawnienie:** zamrozić nowe integracje i dopracować web i mobile do wersji 1.0.

### 2.8 Dokumentacja jest pisana dla agentów, nie dla ludzi
Jest bardzo szczegółowa, ale gęsta: pojedyncze zdania mają po kilka warunków. Nawet jedno ze zgłoszeń z opinią użytkownika napisał agent Devin.
**Usprawnienie:** dodać krótką warstwę dla człowieka: pięć najczęstszych przepisów i typowe błędy.

### 2.9 Twarde limity i luki w zapisie
- Krok dłuższy niż 50 akcji nie zostanie zapisany.
- Jednorazowe kody i wartości zmieniające się na żywo psują odtwarzanie. Na przykład prędkość „84.82 Mbps” sprawia, że zapis za każdym razem jest nieaktualny (#2327).
- Kod jednorazowy wysłany klawiszem odtwarza się z poprzedniego uruchomienia (#2060).

**Usprawnienie:** oznaczanie pól, których wartość się zmienia, i lepsze komunikaty, gdy krok trzeba podzielić.

### 2.10 Statystyki domyślnie włączone
Anonimowe dane użycia idą do PostHoga, dopóki użytkownik sam ich nie wyłączy. Dla firm z ostrymi zasadami bezpieczeństwa to przeszkoda.
**Usprawnienie:** pytać o zgodę przy `e2e init`.

### Warto wiedzieć
- Zespół wygląda na polski. Główni autorzy to m.in. okwasniewski (877 commitów), kacperkapusciak i KrzysztofMoch. To tylko obserwacja.
- 6,3 mln pobrań z npm miesięcznie to podejrzanie dużo jak na pięciomiesięczny projekt. Nazwa „e2e” jest bardzo ogólna, więc część pobrań może pochodzić z innych źródeł. **Niesprawdzone.**
- Nie widać, na czym zarabiają. Kod jest otwarty, model AI użytkownik podłącza sam, a w dokumentacji nie ma płatnej usługi. Mimo to zatrudniają, więc pewnie mają inwestora albo płatną usługę dopiero planują. (Patrz sekcja 4: runda 8 mln USD i zapowiedź e2e cloud.)

---

## 3. Kreatywne kierunki rozwoju

Agent e2e jest w praktyce sztucznym użytkownikiem. Może nie tylko sprawdzać, czy test przechodzi, ale też mówić, jak trudno jest z aplikacji korzystać. Pomysły od najmocniejszych:

1. **Wskaźnik „ile się namęczył agent”.** Przy każdym kroku e2e i tak liczy akcje, wywołania modelu i wahania. Jeśli agent potrzebuje 14 kliknięć, żeby anulować subskrypcję, a 2, żeby ją wykupić, to sygnał złego UX albo celowo utrudnionego wyjścia. Raport w PR mógłby mówić np. „rejestracja wymaga teraz 3 kroków więcej niż wczoraj”.
2. **Dostępność przy okazji testów.** Agent porusza się po opisie interfejsu, z którego korzystają też czytniki ekranu. Kiedy przycisk nie ma nazwy i agent musi prosić o zrzut ekranu, to gotowy błąd dostępności. Od 2025 roku w UE obowiązuje Europejski Akt o Dostępności.
3. **Ciągłe sprawdzanie produkcji jako płatna usługa.** Zapisane kroki odtwarzają się bez AI, czyli tanio. Można je puszczać co 5 minut na działającej stronie i alarmować, gdy „koszyk → płatność” przestanie działać. Framework zostaje darmowy, płaci się za serwery i alerty.
4. **Testy z prawdziwych sesji użytkowników.** Narzędzia takie jak PostHog czy Sentry nagrywają, co klikają ludzie. Agent mógłby zamieniać najczęstsze ścieżki na testy.
5. **Mapa aplikacji zamiast pokrycia kodu.** Agent eksploruje aplikację, rysuje graf ekranów i przejść i zaznacza ścieżki pokryte testami oraz te, których nikt nie sprawdził.
6. **„Co się zmieniło dla użytkownika” w każdym PR.** Te same cele puszczone na produkcji i na nowej wersji, porównanie wyników, krótki film i opis w stylu „przycisk Apply nazywa się teraz Redeem”. Rozwiązuje też problem z 2.1.
7. **Zgłoszenie błędu od klienta → automatyczne odtworzenie.** Agent próbuje odtworzyć opisany problem, nagrywa film i jeśli błąd się potwierdzi, zostawia test, który pilnuje, żeby nie wrócił.
8. **Persony ze słabościami.** Niecierpliwy użytkownik klikający dwa razy, wolny internet w pociągu, tekst od prawej do lewej, senior z powiększoną czcionką.

Wybór trzech: **2, 1 i 3**. Dostępność ma za sobą prawo, wskaźnik wysiłku wyróżnia produkt na tle Playwrighta i Cypressa, monitoring produkcji daje pieniądze bez zamykania kodu.

---

## 4. Czy e2e już to ma i dlaczego nie

Sprawdzono 112 stron dokumentacji i bloga oraz zgłoszenia na GitHubie. Dotyczy pomysłów 1, 4, 5, 7 i 8 z sekcji 3.

Kontekst strategii: w listopadzie zebrali 8 mln dolarów i budują „warstwę weryfikacji dla agentów, które piszą kod”. Na 2027 rok zapowiadają płatną chmurę, e2e cloud.

| Pomysł | Czy mają | Dlaczego nie | Czy im pomoże |
|---|---|---|---|
| 5. Mapa aplikacji | Nie | Świadoma decyzja, odłożone | Tak, bardzo |
| 7. Błąd od klienta → odtworzenie | W 70% | Mają klocki, brakuje gotowej funkcji | Tak, najtaniej zrobić |
| 8. Persony ze słabościami | W połowie | Część przeoczona | Tak |
| 1. Wskaźnik wysiłku | Nie | Poza ich kierunkiem | Średnio |
| 4. Testy z sesji użytkowników | Nie | Nikt o tym nie wspomina | Później, w chmurze |

**5. Mapa aplikacji: świadoma decyzja.** Pomysł opisał współzałożyciel Oskar Kwaśniewski we wrześniu, w zgłoszeniu #535: eksploracja „nie umie powiedzieć, gdzie nie była”. Zgłoszenie zamknięto jako „not planned” z dopiskiem „przeniesione do wewnętrznego trackera”. Jest też otwarte zgłoszenie użytkownika o powiązaniu wymagań z asercjami (#2574), bez decyzji. Pomoże, bo mapa pozwala uruchamiać tylko testy, których dotyczy zmiana, co oszczędza koszt AI.

**7. Błąd od klienta: klocki są, brakuje złożenia.**
- `e2e explore` daje kroki do odtworzenia każdego znalezionego błędu.
- Tryb „bug bash” potwierdza każdy błąd testem, który się wywala.
- Na blogu pokazali „fabrykę oprogramowania”: zgłoszenie z GitHuba zamienia się w poprawkę z testami.
- Brakuje jednego polecenia „oto zgłoszenie klienta, odtwórz je” i połączenia z Zendeskiem czy Intercomem. To raczej filozofia (e2e jako klej) niż przeoczenie.

**8. Persony: zachowanie jest, warunków brakuje.**
- Persony istnieją tylko jako opis w poleceniu dla AI.
- Z warunków mają: offline, język, ciemny motyw, ograniczone animacje, lokalizację, rozmiary ekranu.
- Brakuje spowolnienia sieci (jest tylko pełne offline), powiększonej czcionki i czytnika ekranu.
- We własnym benchmarku mają „chaos” (opóźnienia API 150–1200 ms, wyskakujące okienka, przesuwające się banery), ale nie dali go użytkownikom.

**1. Wskaźnik wysiłku: dane są, pomysłu nie ma.** Raport pokazuje liczbę akcji, wywołań modelu i czas na krok (np. „7 actions”), ale nikt nie używa tego do oceny UX. Wynik zależy od modelu, a kroki z zapisu mają zero wysiłku, więc trzeba by mierzyć osobno na stałym modelu.

**4. Testy z sesji użytkowników: brak śladu.** Zero zgłoszeń o PostHogu, Sentry czy nagraniach sesji (choć sami wysyłają statystyki do PostHoga). Framework działa lokalnie, a nagrania sesji zawierają dane osobowe. Ma sens dopiero w chmurze.

Proponowana kolejność: **7, potem 8, potem 5.** Sprawdzanie dostępności (pomysł 2) mają już na liście „planowane”.

---

## 5. Dostępność: co mają, czego brakuje

Funkcji sprawdzających dostępność nie ma, choć podstawy są dobre. Wygląda to na niski priorytet, nie odrzucenie pomysłu.

**Co już mają**
- Szukają elementów jak czytnik ekranu: po roli i nazwie. Działanie sprawdzają na przypadkach testowych z axe-core.
- Asercje przydatne przy dostępności: nazwa elementu, rola, fokus klawiatury.
- Część ustawień systemu: ciemny motyw, ograniczone animacje, tryb offline.
- Powiększona czcionka na telefonie tylko przez niestabilne `unstable_raw`.

**Czego brakuje**
- Automatycznego audytu. Stara platforma TesterArmy miała go jednym przełącznikiem (`accessibilityAuditEnabled`). W e2e jest „planowany” bez daty. TesterArmy działa do 15 stycznia 2027, więc migrujący klienci tracą tę funkcję.
- axe-core tylko ręcznie, obejściem z poradnika migracji z Playwrighta.
- Trybu wysokiego kontrastu. Zewnętrzny współtwórca zgłosił gotową zmianę 30 listopada (#2561), nikt jej nie włączył. Kontrast jest w kategorii „Not yet”.
- Przechodzenia samą klawiaturą i symulacji czytnika ekranu.
- Na GitHubie nie ma ani jednego zgłoszenia proszącego o dostępność.

**Dlaczego nie mają.** Klientem jest w praktyce agent piszący kod, dla którego liczy się „działa albo nie działa”. W tym samym czasie zespół przyjął trzy zmiany do animacji licznika gwiazdek na swojej stronie. Błędy dostępności już wykrywają, tylko nazywają je inaczej: gdy przycisk nie ma nazwy, zapis kroku się nie udaje, a dokumentacja radzi „nadaj kontrolkom bez nazwy etykiety”.

**Czy im to pomoże.** Tak: jest popyt z prawa (EAA od czerwca 2025), audyt nie wymaga AI i działa w trybie bez modelu, a raporty zgodności dobrze się sprzedadzą w płatnej chmurze.

**Propozycje**
1. Jedno sprawdzenie w stylu `expect(screen).toBeAccessible()` z wbudowanym axe-core, bez AI.
2. Zgłaszanie elementów bez nazwy jako błędów dostępności.
3. Persona „tylko klawiatura”: agent używa wyłącznie Tab i Enter.
4. Jeden przełącznik na zestaw warunków: duża czcionka, wysoki kontrast, ograniczone animacje, ciemny motyw naraz.

---

## 6. Weryfikacja propozycji dostępności w kodzie

Sprawdzono kod źródłowy z gałęzi `main`.

| Propozycja | Stan w kodzie |
|---|---|
| 1. `toBeAccessible()` z axe-core | Nie ma |
| 2. Elementy bez nazwy jako błędy dostępności | Wykrywają, ale zgłaszają jako problem z zapisem |
| 3. Persona „tylko klawiatura” | Nie ma, można zbudować samemu |
| 4. Jeden przełącznik na zestaw warunków | Częściowo, ręcznie |

1. **axe-core:** pojawia się tylko w testach samego e2e (`packages/web/tests/conformance`). Brak asercji `toBeAccessible` i wbudowanego audytu.
2. **Elementy bez nazwy:** w `packages/core/src/cache/recorder.ts`, gdy agent kliknie element, którego nie da się opisać, kod ustawia `truncated = true`. Użytkownik widzi tylko „not replayed: truncated”, bez wskazania elementu. Elementy bez nazwy rozróżnialne po pozycji są po cichu odtwarzane i nie trafiają do raportu.
3. **Tylko klawiatura:** brak opcji ograniczającej agenta. Agent ma zawsze dotknięcie, pisanie, klawisze, przewijanie i przeciąganie. Persona „używaj tylko klawiatury” to prośba bez egzekwowania. Da się to zrobić własnym wykonawcą (custom executor) z samymi narzędziami klawiaturowymi.
4. **Zestaw warunków:** w przeglądarce działa ciemny motyw i ograniczone animacje oraz deklarowanie wariantów strony (każdy test idzie na każdym). Brakuje wysokiego kontrastu i powiększonej czcionki w przeglądarce. #2561 czeka od 30 listopada, autor dwa razy pisał, że gotowe, bez odpowiedzi zespołu. Na telefonie czcionka tylko przez `unstable_raw`.

Wśród otwartych zgłoszeń nie ma nic o dostępności poza trybem kontrastu, więc wszystkie cztery propozycje są aktualne.

---

## 7. Pomysły według rodzaju niepełnosprawności

Przy każdym sprawdzono w kodzie, czy coś takiego istnieje. Nie ma żadnego: brak symulacji daltonizmu, czytnika ekranu, sprawdzania rozmiaru przycisków, napisów w filmach i wykrywania migotania.

**Osoby niewidome**
- Tryb „agent niewidomy”: odmówić agentowi zrzutów ekranu. Jeśli nie dojdzie do celu samym opisem interfejsu, osoba niewidoma też nie dojdzie. Najtańszy i najbardziej unikalny pomysł.
- Podstawy przez axe-core: opisy obrazków, struktura nagłówków, etykiety formularzy.

**Osoby słabowidzące**
- Powiększenie tekstu do 200% w przeglądarce (na telefonie okrężnie, w przeglądarce wcale).
- Wysoki kontrast (#2561).
- Kontrast kolorów tekstu (axe-core).

**Daltoniści**
- Symulacja daltonizmu (wbudowana w Chrome DevTools).
- Wykrywanie informacji przekazywanej samym kolorem: porównanie zrzutu w kolorze i w symulacji.

**Niepełnosprawność ruchowa**
- Tylko klawiatura (Tab i Enter).
- Rozmiar przycisków: WCAG 2.2 wymaga co najmniej 24×24 px. e2e zna położenie i rozmiar elementów, więc to proste sprawdzenie bez AI.
- Limity czasu: przewinąć zegar strony i sprawdzić, czy sesja wygasa bez ostrzeżenia.

**Osoby głuche i niedosłyszące**
- Napisy w filmach.
- Tekstowy odpowiednik każdego dźwięku ostrzegawczego.

**Trudności poznawcze**
- Wskaźnik wysiłku agenta.
- Persona „czyta dosłownie”: nie domyśla się znaczeń ikon bez podpisu.

**Padaczka światłoczuła**
- Analiza klatek nagrań testów pod kątem migania częściej niż 3 razy na sekundę (zakaz WCAG).

Od czego zacząć: **tryb niewidomy, rozmiar przycisków, symulacja daltonizmu z porównaniem zrzutów.**

---

## 8. Wymogi prawne (EAA, WCAG) a e2e

e2e w ogóle nie sprawdza, czy interfejs spełnia wymogi prawne.

**Co mówi prawo**
- **Kogo dotyczy:** w Polsce od 28 czerwca 2025 obowiązuje ustawa o zapewnianiu spełniania wymagań dostępności niektórych produktów i usług (Dz.U. 2024 poz. 731), polska wersja Europejskiego Aktu o Dostępności. Obejmuje m.in. sklepy internetowe, bankowość i usługi transportowe.
- **Kto jest zwolniony:** mikrofirmy świadczące usługi (poniżej 10 osób i do 2 mln euro obrotu). Zwolnienie nie dotyczy produktów.
- **Kara:** według komentarzy prawnych do dziesięciokrotności przeciętnego wynagrodzenia, co media liczą na około 81 tys. zł; nie więcej niż 10% rocznego obrotu. Płacą też importerzy i dystrybutorzy. **Kwot nie sprawdzano w tekście ustawy, tylko w artykułach.**
- **Standard:** norma EN 301 549, która wymaga WCAG 2.1 na poziomie AA, czyli około 50 kryteriów (kontrast, klawiatura, kolejność fokusu, opisy obrazków itd.).

**Co z tego sprawdza e2e:** bezpośrednio nic. Brak audytu, raportu według kryteriów WCAG i dokumentu jako dowodu starań. Pośrednio tylko jedno: szuka elementów po nazwach, które czyta czytnik ekranu.

**Gdzie e2e mógłby wygrać.** Według Deque (autor axe-core, dane producenta) automaty wykrywają około 57% problemów, ale tylko w 16 z 50 kryteriów WCAG 2.1 AA. Obsługa klawiaturą i kolejność fokusu są sprawdzane prawie wyłącznie ręcznie. Agent przechodzący cały zakup samą klawiaturą sprawdza właśnie tę część. Połączenie axe (tani automat) i agenta dałoby wyższe pokrycie.

**Czego potrzeba, żeby sprzedawać to jako zgodność z prawem**
- Raportu według kryteriów WCAG, np. „1.4.3 kontrast: spełnione, 2.1.1 klawiatura: niespełnione na stronie płatności”.
- Historii z datami jako dowodu należytej staranności.
- Skupienia na ścieżkach objętych ustawą: zakup, płatność, logowanie, kontakt.
- Uczciwej informacji, czego automat nie sprawdził.

To dobry produkt do płatnej chmury planowanej na 2027 rok.

---

## 9. Źródła

Lista w takiej postaci, w jakiej podano ją w rozmowie (bez adresów URL, które nie zostały skopiowane):

- Ustawa, Dz.U. 2024 poz. 731 (eli.gov.pl)
- Infor.pl: grzywna 81 tys. zł lub 10% obrotu
- Prawo.pl o nowej ustawie
- xyz.pl: czy polski biznes zdał egzamin z dostępności
- PARP o nowych przepisach
- CCPC: wytyczne dla mikrofirm
- Deque o EAA
- Deque: badanie o 57% wykrywanych problemów
- Deque: raport o pokryciu automatycznych testów

Źródła dotyczące samego e2e: repozytorium https://github.com/e2e-inc/e2e (kod z gałęzi `main`, zgłoszenia #535, #1324, #1657, #1682, #2060, #2327, #2561, #2574), dokumentacja i blog na e2e.com.
