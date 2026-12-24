# What people say stops them

121 first-hand complaints about website design, collected on 24.12.2026 and compared with what the audit finds. In 23 of them the person gave up, in 9 they needed help, in 78 it was slow or painful.

**Where they come from.** The Accessibility Rules podcast ([a11yrules.com](https://a11yrules.com/), about half), Hacker News comments, [rblind.com](https://rblind.com) (the r/Blind community's own forum) and a few blogs. Reddit itself does not let us read it, so it is not in here.

**How far to trust it.** This shows *what* people name, not how common it is: the sample is small, half of it is one podcast, some posts are over ten years old, and one helper sorted them. By need: blind 27, low vision 23, attention/reading/cognitive 23, motor 13, colour vision 12, motion/migraine 11, deaf 7, older people 5. Deaf and older people are thin; Parkinson's, MS and photosensitive epilepsy are almost missing. No names are kept here, and podcast episodes are not linked one by one because their addresses carry names.

| Complaint | Times | Who | Examples | Does the audit find it? |
|---|--:|---|---|---|
| Thin, tiny or decorative fonts | 8 | attention/reading/cognitive, low vision, older people | [1](https://news.ycombinator.com/item?id=19396643) [2](https://news.ycombinator.com/item?id=28401352) [3](https://news.ycombinator.com/item?id=33500210) | New: `--strict` lists running text under 14 px or in a thin weight (`small-text`) |
| Links marked by colour only (not underlined) | 8 | attention/reading/cognitive, colour vision | [1](https://news.ycombinator.com/item?id=2765215) [2](https://news.ycombinator.com/item?id=29900604) [3](https://news.ycombinator.com/item?id=50795527) | Yes (1.4.1). Now also links after a word or two, to check by hand |
| CAPTCHA or image puzzle with no usable alternative | 7 | attention/reading/cognitive, blind, motor | [1](https://news.ycombinator.com/item?id=10103791) [2](https://news.ycombinator.com/item?id=12144819) [3](https://news.ycombinator.com/item?id=44744698) | New: named, to check by hand (`captcha`, 1.1.1 and 3.3.8) |
| Dense, cluttered or confusing layout and instructions | 7 | attention/reading/cognitive, blind, older people | [1](https://news.ycombinator.com/item?id=26519073) [2](https://news.ycombinator.com/item?id=39717282) [3](https://news.ycombinator.com/item?id=7349473) | No. Needs judgement; nothing here measures it |
| Layout breaks, clips or overlaps when zoomed or enlarged | 7 | low vision | [1](https://news.ycombinator.com/item?id=2809306) [2](https://news.ycombinator.com/item?id=29615775) [3](https://rblind.com/post/1306) | Yes: 320 px width and wider text spacing (1.4.10, 1.4.12) |
| Video or audio with no captions or transcript, or only auto captions | 7 | deaf, motion/migraine | [1](https://news.ycombinator.com/item?id=19482316) [2](https://news.ycombinator.com/item?id=3739347) | Missing captions, to check by hand (1.2.2). Bad automatic captions, no |
| Buttons, links or fields have no accessible name | 6 | blind, motor | [1](https://news.ycombinator.com/item?id=31131882) [2](https://news.ycombinator.com/item?id=35236681) [3](https://news.ycombinator.com/item?id=8258998) | Yes (4.1.2) |
| Glaring white page or no respect for dark or contrast preference | 6 | attention/reading/cognitive, low vision, motion/migraine | [1](https://news.ycombinator.com/item?id=31002015) [2](https://news.ycombinator.com/item?id=33950942) [3](https://news.ycombinator.com/item?id=44162708) | No. WCAG does not ask for a dark version |
| Control or menu works only with a mouse | 5 | blind, motor | [1](https://news.ycombinator.com/item?id=24429841) [2](https://news.ycombinator.com/item?id=35463806) | Yes (2.1.1), but some menus are still missed |
| No headings or landmarks, content buried under repeated links | 5 | blind | [1](https://news.ycombinator.com/item?id=35236681) [2](https://rblind.com/post/2962462) | Yes: no main landmark; text that only looks like a heading, to check by hand (1.3.1) |
| Pinch or text zoom disabled, or text ignores zoom | 5 | low vision | [1](https://news.ycombinator.com/item?id=23331974) [2](https://news.ycombinator.com/item?id=23516389) [3](https://news.ycombinator.com/item?id=8726870) | Disabled zoom, yes. Text that ignores the browser's own text size, no |
| Parallax, scroll-triggered or large transition animation | 5 | low vision, motion/migraine | [1](https://news.ycombinator.com/item?id=38655958) [2](https://news.ycombinator.com/item?id=47669128) | Partly: `--strict` finds movement that ignores the "less motion" setting, tied to scrolling too (`scroll-motion`, about the first 6,000 px) |
| State, error or chart data shown by colour only | 5 | colour vision | [1](https://news.ycombinator.com/item?id=30753527) [2](https://news.ycombinator.com/item?id=35179252) [3](https://news.ycombinator.com/item?id=38426186) | Partly: chosen tabs and filters. Not charts |
| Autoplaying video, carousel, GIF or looping animation | 5 | attention/reading/cognitive, motion/migraine | podcast or blog | Yes (2.2.2). Now also sliders that hide their waiting slides |
| Time limits and sessions that expire | 4 | attention/reading/cognitive, blind, motor, older people | [1](https://news.ycombinator.com/item?id=39186789) [2](https://rblind.com/post/2962462) | Partly: timers on the page. Not sessions that end behind a login |
| Low-contrast or grey text | 3 | low vision, older people | [1](https://news.ycombinator.com/item?id=2809306) | Yes (1.4.3) |
| Tight line spacing, long lines or unadjustable text | 3 | attention/reading/cognitive, low vision | [1](https://news.ycombinator.com/item?id=5084495) [2](https://rblind.com/post/1306) | Yes, in `--strict` (1.4.8) |
| Audio or video starts by itself | 2 | blind | [1](https://news.ycombinator.com/item?id=8258998) | Yes (1.4.2) |
| Inaccessible PDF or PDF form | 2 | blind | [1](https://news.ycombinator.com/item?id=43278513) [2](https://news.ycombinator.com/item?id=43768286) | Partly: `--deep` reports linked PDFs without tags or with pictures of pages only (`pdf-tags`); forms in PDFs are not checked |
| Hover or timeout menu that closes or needs a precise pointer | 2 | motor | podcast or blog | Partly: hover content that cannot be dismissed or reached (1.4.13) |
| Targets too small or too close together | 2 | motor | podcast or blog | Yes (2.5.8; `--strict` asks for 44 px) |
| Infinite scroll | 2 | attention/reading/cognitive, motor | [1](https://news.ycombinator.com/item?id=30585425) | New: `--strict` lists a footer that keeps running away (`endless-page`) |
| Ads or clutter that bury or imitate content | 2 | attention/reading/cognitive, older people | [1](https://news.ycombinator.com/item?id=43812976) | No |
| Instructions vanish or must be remembered | 2 | attention/reading/cognitive | podcast or blog | A placeholder as the only label, yes (1.3.1). Instructions that must be remembered, no |
| Sticky bars or floating widgets cover content when zoomed | 1 | low vision | podcast or blog | New: `--strict` lists bars that take a third of the window at 400% zoom (`bars-when-zoomed`) |
| Masked password with no show option, or hard login codes | 1 | motor | podcast or blog | New: password and code fields that refuse a paste (`no-paste`, 3.3.8). A missing "show password" button, no |

**What this changed (24.12).** Six new rules (`captcha`, `no-paste`, `state-lies` in `rules/content.mjs`; `small-text`, `bars-when-zoomed`, `endless-page` in `rules/strict.mjs`) and two repaired ones (colour-only links, sliders). `state-lies`, a control that says it is open when nothing shows, comes from the hand-checked pages, not from the forums.

**Still open, most named first.** Dense or confusing layout; glaring pages; charts told apart by colour; adverts that bury the content.
