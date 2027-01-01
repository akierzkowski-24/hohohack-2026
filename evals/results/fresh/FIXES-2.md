# FIXES-2: false alarms of the `--deep` modules, and what `--deep` covers

> These lists are a record of 24.12. On 31.12 repairs that had helped a single site were taken out again ([why](../../competition/RESULTS.md#the-rules-made-simpler-3112)).

Written in two steps. Part 1 is `rules/{behaviour,visual,content}.mjs`.

The task gave the counts per rule the wrong way round ("focus-contrast 8 real / 42 false"). `blind-score.json` says 42 real and 8 false, and the reasons agree with it. This work follows the data. The totals, 187 real and 116 false, are right.

Where the cases are: V = `visual.test.mjs`, B = `behaviour.test.mjs`, C = `content.test.mjs`. Every fix has a harmless page that must pass and a similar bad one that must be caught. The harmless ones were run on the old modules too, and those failed them (two exceptions are named at the end of Part 1).

## Part 1. Fixed

| Rule | Cause | How | Cases |
|---|---|---|---|
| contrast-painted | word under an open window, read through the window's letters or its shadow | a word with something solid over a corner or its middle is not measured | V |
| contrast-painted | text passing under a see-through bar that stays on screen (seen on slack.com only after the longer time limit) | such text is read once it is clear of the bar; a see-through layer that stays on its text still counts | V |
| contrast-painted, focus-contrast | page dimmed by the sheet of an open dialog | the sheet may be placed inside a fixed box; fields under one that stays are skipped, as text was | V |
| contrast-painted | soft edge over a list that scrolls, or over a slide that peeps in | the faint word is brought to the middle of its box and measured again | V |
| contrast-painted | fade that began after our own freeze was held half way by it | paused fades are finished too | V |
| focus-contrast | ring of two colours | passes when the two colours stand 3:1 apart side by side | V |
| focus-contrast | ring round a dialog's own box | a box that only holds controls is no control | V |
| reflow-loss | page some px too wide with nothing there | a finding needs text, a picture, or a control past the edge | V |
| reflow-loss | link gone, same address still there; slogan swapped for a shorter one | compared by address; a new wording made of the same words counts as its place taken | V |
| reflow-loss, resize-text, text-overlap | next slide cut by the edge | not lost when the row has arrows that can be used; without them still a failure | V |
| focus-unseen | inline link of no size round a block | what is painted in it counts | B |
| focus-moves | open modal takes focus back; tab that Tab reaches by way of its panel; suggestions under a field | modal known by role or by its sheet; a control that keeps focus reached another way passes; a field that keeps focus and is not covered passes | B |
| keyboard-trap | cookie box with no dialog role | a box over a sheet that covers the window, with a button in it, may hold focus | B |
| popup-keyboard, dialog-focus | tried behind an open dialog that takes every Tab | not judged when an older dialog took the focus | B |
| popup-keyboard | next card of a carousel | one of a row side by side is no popup | B |
| hover-content | bar that sticks once the page scrolls | scrolled to first; a fixed bar must go when the pointer leaves | B |
| hover-content | pointer moved onto a cookie banner instead of the content | another point is taken, or none | B |
| hover-only | menu of links that all stand elsewhere on the page | compared by address with links Tab gets to | B |
| names-apart | heading of the same block; title in the same slide | W3C technique H80, only with one heading and one such link | C |
| names-apart | "SVG", "ICON" in plain sight | skipped when these are the words shown | C |
| media | button on the video | a pause button on it, or a play button while it stands still | C |
| form-errors | message of a form with one field to fill; message that uses the words of the placeholder | a list with a value chosen is not counted; the placeholder counts as the field's words | C |

## Part 1. Sent to review (listed, not counted)

| Rule | Goes to review | Still counted |
|---|---|---|
| hover-only | most links stand elsewhere, and the item leads to a page of its own | the same with an item that leads nowhere, or fewer than half elsewhere |
| non-text-contrast | pale field with words in it and an icon in or beside it | pale field with only words, or nothing, in it |
| reflow-loss, resize-text, contrast-painted | text cut or faint in a box with a button right after it | the same without the button |
| reflow-loss | arrow gone from a row that Tab still moves, but that does not scroll | the same with later items inert |
| contrast-painted | blurred text; text that could not be brought clear of a banner | |
| alt-quality | "Bild" on a page that is not German | "Bild" on a German page |

Rules that stopped short after 4 s now have 9 s (visual), hover 9 instead of 7. What could not be looked at twice in that time goes to review instead of being dropped.

Exceptions to "failed on the old modules": the harmless page "header gone further down the page" (B) also passes on the old module, and the pair for blurred text (V) was not run on it.

## Part 1. Left

| Page | Findings | Why |
|---|---|---|
| smyk.com home, focus-unseen | 5 | True as far as I can tell: after scrolling with the wheel, a real Tab puts focus on header controls at y -781. The same barrier was judged real on the plush page of the same site. |
| slack.com, focus-unseen | 1 | True as far as I can tell: with the cookie banner open the skip link is moved off the screen, yet Tab still stops on it. |

## Part 1. Judged real, no longer reported

| Page | Finding | Why |
|---|---|---|
| python.org #132 | contrast-painted, a quote at 4.22:1 | It was read through the shadow of a banner. Clear of it the text has 4.43:1; at that scroll position it is covered, so it is not measured. A real but tiny miss (limit 4.5:1). |
| smyk.com plush toys #541 | search field with a pale edge | Now review. The same field was judged a false alarm on the home page. |

## Live comparison

20 pages of 11 sites, whole `--deep --benchmark` runs, against `blind-score.json` (24 December). Two audits ran at a time.

| | Judged | Now |
|---|---|---|
| False alarms | 90 | 54 gone, 30 to review, 6 still counted (the table "Left") |
| Real | 113 | 107 still counted, 1 to review, 5 not reported |

The 5: python.org #132 (above); eobuwie #21, hostelworld #54, elpais #337 and #347, which the old modules do not find today either.

Some matches are by element name only, as selectors changed: 18 of the 30 in review and 1 of the 107. The two `media` findings on wise.com that match by name are the third, real one, so they count as gone.

9 findings are new and nobody has judged them: python.org 7 (4 footer texts at 3.1:1, 1 on hover, 2 menus), morele 1, elpais 1.

The see-through bar and the consent rule came after these runs. Slack (2 pages) and spiegel were run whole again after them, and contrast-painted alone on 8 more pages: no real finding was lost by them.

The other 26 false alarms are on pages outside these 20. Part of them were checked rule by rule in Part 1, not in a whole run. morele #335, on a page in the table, no longer counts.

## Part 2. What `--deep` covers now

**Shadow DOM.** All rules of the three modules go through open shadow roots: finding elements, going up to a parent or a label, what lies on top at a point, style sheets, live regions. Selectors are printed with ` >> `. Closed roots stay out: no script can enter them.

**Iframes.** `rules/frame.mjs` (new) gives a shown iframe the shape of a page, so the same rules run in it, also when it is of another origin or inside another iframe (`outer >>> inner`). Findings carry `frame` and `frameUrl`. An element is reported once per frame and criterion.

Left on the main page, and why:

| Rule | Why not in an iframe |
|---|---|
| page-title | the title of a framed page is not shown; the name of the iframe itself is checked by the basic audit |
| timing | loads the page again with a clock of its own |
| flashing | its pictures of the window show the iframes too |
| reflow-loss, resize-text, contrast-dark | they change the size or theme of the whole window |

Limits:
- Every shown iframe is read. Only the first 3 that hold controls are also *used* (keyboard, mouse, forms), as every such rule loads the page again. The rest are named as "using iframe ..." under "not finished".
- A consent notice (an iframe with cookie, consent, gdpr or cmp in its id, name, title, class or address) is read but never used, and this is not named as unfinished.
- Something that lies on an iframe, such as a cookie banner, is never pressed. Rules that read pixels skip such a frame and are named as not finished.
- An iframe scaled or turned by CSS gets wrong positions (`shortcut:` comment in `frame.mjs`).

**Pages of one site.** With `--deep` and two or more addresses of one host (`www.` ignored) the site rules (menu order, names, place of help, titles, ways to find a page) run over them. They get a section "the N pages of X compared" and `sites` in the JSON. Hosts are never compared with each other, so `shop.x.com` and `www.x.com` count as two sites. Pages not audited are left out. The page the reading rules had open is used, so nothing is loaded for it.

**Not finished.** A rule that runs out of time, fails, or stops short is named: "0 findings so far / not finished, so not clean: ...", and `unfinished` in the JSON. The same goes for an iframe that could not be read and a page that did not load again. In the table of several sites such a total has a `+`. The basic audit only says *that* it ran out of time, so all of its rules that wait, press Tab or type are named then. **The exit code is now 1 when something did not finish, also with 0 findings**; before it was 0.

Rules are named by their group where several run together: `controls`, `moving-around`, `messages` (behaviour), `other-screens` (visual).

Cases: `--self-test` has a page with the same dead button in a shadow root, an iframe, one of another origin, and one inside that; its harmless twin; two sites of two pages, one that agrees and one that does not; rules that hang, throw and stop short with a limit of 0.3 s. `rules/frame.test.mjs` (new) has three rules on a barrier and its twin in all three kinds of iframe, and a covered iframe. Once, in scratch, I also ran the older pairs inside an iframe (content 134 pages, visual 73, behaviour 103) and inside a shadow root (content 111, visual 90): all as expected. The behaviour pairs were not run inside a shadow root; only the dead button of `--self-test` was. On live pages only spiegel (consent notice) and morele (chat) had findings in an iframe.

## Tests on the final code

`--self-test` OK (149 s; most of it the pages with iframes). visual 100/100, behaviour 107/107, content 158 pages, frame 19 pages.

## To know

- 17 of the 20 live pages name at least one rule that did not finish, mostly `messages`, `controls` and `moving-around`, which stop at their own limit of a few seconds. That was so before too, but only as "ran out of time". Longer limits would fix it and cost time per page.
- With two audits side by side a page took about 35 to 110 s. The README of the contrib folder still says 20-35 s a site.
- The rules now press things in iframes of other companies too. On morele.net they opened the chat window of its chat iframe. The keyboard rules hold back every request that is not a GET, but not what a page sends over a WebSocket. `form-errors` types made-up values into forms, as it did before on the main page, and holds back everything the form sends, WebSocket included.
