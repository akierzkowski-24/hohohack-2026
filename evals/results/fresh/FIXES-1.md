# FIXES-1: false alarms of the 25 rules and of the axe-core part

> These lists are a record of 24.12. On 31.12 repairs that had helped a single site were taken out again ([why](../../competition/RESULTS.md#the-rules-made-simpler-3112)).

One line per cause. Every fix has a harmless case that must pass and a similar bad case that must still be caught.

Where the cases are:
- T1 to T4 are new tests in the patch's `accessibility.test.ts`. T1 "takes the title of a card for its label, and the name a browser finds for the name". T2 "finds the keyboard way to what a mouse-only element does, and only where there is one". T3 "knows an exception and a passing moment from a defect". T4 "reads headings, panels, and tables the way a person meets them".
- S is the list of pairs in `audit.mjs --self-test`.
- "Older test" is a test that was there and was changed, because it expected what is now an exception.

## Fixed

| Rule | Cause | How | Cases |
|---|---|---|---|
| label-in-name, label-content-name-mismatch | whole card counted as label | the name is word for word one shown line of the card: the rest describes it, unless a text drawn as a button below the title is missing | T1, S |
| label-in-name, label-content-name-mismatch | value or price taken for a label | an amount is no label | T1 |
| name, svg-img-alt, role-img-alt | icon in a control that has a name | an icon needs no name there, nor beside the few words of a plain box that takes focus | T1, S |
| name | control that is `inert` | skipped, unless a dialog holds back the whole page | T1 |
| name, link-name | `aria-owns`, `aria-label` on the label, text in an `article` in a link | counted as a name | T1, S (aria-owns) |
| keyboard | wrapper that listens for a control inside it | the control is the keyboard way | T2 |
| keyboard | `role=button` on a box that only holds links | nothing of its own to click | T2 |
| keyboard | drawn face of a native select or checkbox | the unseen native control under or beside it takes focus | T2 |
| keyboard | element clipped to 1x1 px | nobody can click it | T2 |
| keyboard | arrow of a row whose items all take focus | Tab scrolls the row | T2 |
| keyboard | click opens the address of a link in the same card | the address is read from the handler | T2 |
| focus-obscured | own face over the control | a face of the same size with words or a value belongs to it; focus-visible then says nothing, as there is nothing to picture | T2 |
| focus-obscured | link stretched by a pseudo-element | only when the pseudo-element carries the focus ring | T2 |
| focus-obscured | a strip still shows | looked at 1.5 px from the edge, was 2 px | T2 |
| target-size (ours and axe) | second link to the same address | excepted when that link is large enough or has room | T3, S |
| target-size (ours) | drawn box inside a label | the label is the target | T3 |
| target-size (axe) | links side by side with room | spacing worked out again as WCAG 2.5.8 says | S |
| target-size (axe) | half covered only where the page was scrolled to | looked at again in the middle | S |
| contrast, color-contrast | text dimmed until scrolled to, or in mid-fade | looked at up to three times in view; axe's own finding on faded text is left to our rule | T3, S |
| contrast | initial in a badge beside the full name | stands for the name | T3 |
| contrast | background of a field under a label laid over it | the field counts as a layer | T3 |
| motion | moving part in opacity 0, off screen, or below a locked page | nobody sees it | T3 |
| motion | loading sign that goes once in view | looked at again in view | T3 |
| motion | pause button in another language | more words for "pause" | T3 |
| focus-order | tabindex on an open modal, or Tab order the same as page order | no harm to the order | T3 |
| landmarks | no main landmark, but headings from the start of the content | WCAG technique H69 | older test |
| landmarks | bold lead-in, tagline under the h1, clickable label taken for a heading | skipped; a section title with one "see all" link is still caught | T4 |
| link-purpose | heading of the same card | WCAG technique H80, only with one heading and one such link | T4, older test |
| text-spacing | teaser whose full text is behind its link | the link may be laid over the card | T4 |
| state | target clipped by a parent of no size; panel hidden from screen readers | not "shown" | T4 |
| structure | layout table with hidden rows | only shown rows count | T4 |
| nested-interactive | summary with a link | both work | S |
| html-has-lang | empty frame | nothing to read | S |

## Sent to review (printed under "To check by hand", not counted, also without --deep)

The report says: "breaks the ARIA specification, but Chromium still tells the right role, name, and state; check it in the other browsers you support". Cases: S.

| Rule | Goes to review | Still counted |
|---|---|---|
| aria-required-parent | list item with a stray tree or option role; tab under a plain list item; a listitem that stands alone | focusable treeitem outside a tree; tab inside a heading; several listitems with no list |
| aria-required-children | tab list, table, or row group whose parts are reached through plain boxes | tree and menubar without items; other content in a row group |
| list | list of items with a stray role | any other child |
| listitem | item in a tab list or in a list with a landmark role; an item that stands alone | item in a tree or menubar; several items with no list |
| aria-allowed-attr | state on a plain box whose control tells its own; `aria-multiselectable` false | state that no control in the box tells (flixbus) |
| aria-valid-attr-value | `aria-controls` that names nothing | a tab whose neighbours do name a panel |
| aria-required-attr | missing `aria-controls` | any other missing attribute |

## Left

| Rule | Cause | Why |
|---|---|---|
| keyboard | click that is only counted (flixbus) | cannot be told from a real action without clicking |
| keyboard | heading or banner that repeats a link (bankmillennium, otto, thomann) | the address is only in the script |
| keyboard | `role=button` magnifier without a function; breadcrumb wrapper with words of its own (smyk) | looks the same as a dead button |
| keyboard | scroller moved by its tabs (jetbrains) | Safari does not let Tab in |
| name | field named by its placeholder beside a search button; text beside a field (smyk, otto, elpais) | no named button to rely on, or no tie between text and field |
| name | svg beside a word in a plain box (tvn24, 1) | looks the same as a badge with a meaning of its own |
| label-in-name | abbreviation read in full; name that is a technical word (smyk) | needs knowledge of the language; the second is close to a real defect |
| target-size | second link is in a closed menu (tvn24, 10) | nobody can hit it without opening the menu |
| focus-obscured | 5 px strip (elpais), chat window with clear corners (morele) | elpais (3): still reported after the change to the edge, cause not found, as the site then answered HTTP 403; morele (1): the clear corners of a frame cannot be read from outside |
| focus-order | search field of python.org | no clear rule covers it |
| character-keys | page changed by itself during the probe (npr) | not repeatable |
| landmarks | tagline above the title's text (gitlab) | the title is not the element right before it |
| aria-valid-attr-value | wrong value of `aria-hidden` (npr) | the value is wrong and has an effect |

## Judged real, no longer reported

- tvn24, 3 icons (`Szukaj`, `Menu`, login): the words now show beside the icon and Chromium names both buttons by them. The same icons were judged false on tvnmeteo. The login box still has no role, which this finding never said.
- tvnmeteo 10 and smyk plush toys 1 ("Page 2"), `target-size`: a second link to the same address is large enough. Same exception as on tvn24.
- morele cart button showing "0,00 zł": judged false on the home page and real on the category page. The rule now treats it as an amount on both.
- Findings on otto, stackoverflow, morele, npr, service-public, administracion, tfl, and wise that changed with the content of the page: the old rules, run at the same time, did not report them either, or the element is gone.
- elpais, about 28 `focus-obscured`: a first version of the stretched-link fix silenced them wrongly. The focus ring condition was added for that, and T2 has the same markup as its bad case. Not run again on the site, which answered HTTP 403.
