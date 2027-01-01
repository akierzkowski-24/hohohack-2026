# Accessibility tests that press the keys

[![ci](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml/badge.svg)](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml)

**Your tests pass. Can everyone use the page?** A test clicks with a mouse, so it never notices a button the keyboard can't reach, or a cookie banner that hides where you are. This repo finds those barriers: it opens the page in a real browser, presses Tab, takes pictures of the focus, measures the layout and shrinks the window to 320 px. No account needed.

**AI is optional.** Rules do the work: they cost nothing and send your page to no one. Add `--ai` and Claude Haiku also looks for what no rule can judge, such as a picture whose description is wrong. That is one question a page, for well under a cent ([tested](#does-the-ai-step-need-to-be-that-big)).

It started as a hackathon project at Ho Ho Hack 2026 in Warsaw.

![The end of a shop's checkout: card fields filled in and a red "Place order" button. Under it, the report: steps 12 to 14, the card fields, are ok; step 15, press Place order, is STUCK, because Tab went through all 33 controls and never reached it.](docs/journey.png)

*Our demo shop, bugs planted on purpose: with a mouse the order goes through, with a keyboard it never does. [Walk a task on your own page](#can-someone-finish-it-without-a-mouse).*

```bash
npm install
npx playwright-core install chromium   # the browser it uses, once; on Linux add --with-deps
npm run audit -- https://www.gov.uk https://your-site.example
```

You get one report a site, sorted by [WCAG 2.2](https://www.w3.org/TR/WCAG22/) criterion, with a CSS selector for every finding:

```
2.5.3 Label in name (1)
  button "Submit order" shows "Buy now", which its spoken name does not contain; start the name with the words shown
    at body > main > button:nth-of-type(3)
```

## Three ways to use it

- **On any page:** `npm run audit -- <url>`. It runs axe-core plus 25 rules of our own and looks inside iframes too. A bot check or an error page is reported as "not audited", never as clean.
- **For a whole task:** `npm run journey -- <url> <steps>`. Can someone finish it without a mouse? See below.
- **In your tests:** a [patch](contrib/e2e-to-be-accessible/README.md) that adds one line to the [e2e](https://github.com/e2e-inc/e2e) framework. It is a proposal and not part of e2e yet.

  ```ts
  await expect(context).toBeAccessible();
  ```

| Option | What it does |
|---|---|
| `--deep` | Also uses the page: opens dialogs, fills forms, zooms, measures contrast from pixels, reads up to three linked PDFs and reports those without tags. Takes one to two minutes a page. On unseen sites about one in ten to one in five kinds of finding was wrong (last counts: 12 of 62, then 6 of 66) |
| `--ai` | `--deep`, then Claude Haiku reads an outline of the page with small pictures, for what no rule can judge. Adds to the list to check by hand. Needs `ANTHROPIC_API_KEY`; well under a cent a page at the list price |
| `--strict` | Adds what the law does not ask for: WCAG level AAA (44 px targets, stronger contrast and focus marks, easy reading), the system's setting for less motion, and three things people in forums complain about: small or thin text, fixed bars that fill a zoomed window, pages that never end ([what people say](docs/what-people-say.md)). Listed apart, never counted |
| `PHONE=1` | Audits a phone-sized window |
| `JSON=out.json` | Saves every finding |
| `HTML=report.html` | Saves a web page to pass on to people without a terminal: each kind of problem once, with a picture, who it affects and where it is. With `--deep`, a problem that comes and goes (an open menu, the mouse on a button, a narrow window) is pictured the moment the check sees it. One file, pictures included |
| `--self-test` | Checks the audit itself on small pages with known defects |

## Can someone finish it without a mouse?

Blind shoppers in Poland [told the Ombudsman](https://bip.brpo.gov.pl/pl/content/rpo-internet-sklepy-niepelnosprawnosc-wzroku-potrzeby-ige) where online shops lose them: they can't sign in, fill the basket or pay with the keyboard. A page-by-page check doesn't answer that. A journey does:

```bash
npm run journey -- https://www.intercity.pl 'press Deny' 'press A A A'
```

```
  1  ok     press Deny  (5 keys to get there)
  2  STUCK  press A A A  (91 keys to get there)
              2.1.1 cannot be reached: Tab went through all 70 controls
```

The steps are `press <words>`, `fill <field>=<value>` and `see <words>`, or a file with one a line. When the keyboard fails, the same step is tried with a mouse. If that works, it is a barrier, and the journey goes on to find the next one. On our broken demo shop a keyboard user can fill in the whole checkout and then can't press "Place order"; on the fixed copy the purchase goes through.

The same steps run inside an [e2e](https://github.com/e2e-inc/e2e) test, with the published version and no API key. The test goes red when the keyboard gets stuck:

```ts
test('opens the checkout', async ({ app, keyboard, screen }) => {
  await app.open('/');
  await keyboard.journey(['press Add to cart', 'press Go to checkout']);

  await expect(screen.getByPlaceholder('Card number')).toBeVisible();
});
```

`npm run journey:e2e` shows it on both copies of the demo shop: red at "Place order" on the broken one, green on the fixed one. [How to add it to your tests](contrib/e2e-to-be-accessible/README.md#journeys-in-e2e-tests).

It really does what the steps say, so don't end one on a live shop with "press Pay".

## What it finds on real sites

- **intercity.pl:** the "A A A" switch that enlarges the text, made for people with low vision, can't be reached with the keyboard.
- **ryanair.com, choosing a flight at 400% zoom:** all three "Select" buttons stay off screen, and scrolling sideways stops before it gets to them.
- **ing.pl, ikea.com, github.com:** after the cookie banner's buttons, Tab moves on to links hidden under the banner.
- **zus.pl:** pressing "e" in the language list jumps straight to another site.

Seen on 23.12.2026; sites change. All results, and three claims we had to take back: [`docs/real-world.md`](docs/real-world.md).

## How good is it?

| Test | Result |
|---|---|
| 12 home pages the rules had never seen | **87% of findings were right** (321 real, 46 false alarms, 3 not confirmed) |
| 9 more unseen pages, full `--deep` report, 24 December | 10% false alarms (345 real, 40 false, 30 undecided; [details](evals/results/fresh/RESULTS.md)). Counts every finding, before the newest rules |
| 16 unseen sites, the merged rules with `--deep`, 24 December | 16-18% of the kinds of finding were wrong (12 of 71 after the last repairs; the sample is small, so 10% or 27% is possible too). Repairing 14 causes did not lower it on new sites ([details](evals/competition/RESULTS.md)) |
| 9 more unseen sites, `--deep`, 31 December | 19% wrong (18 of 94; 12% or 28% is possible too), so no better yet ([details](evals/competition/RESULTS.md#measured-again-on-new-sites-3112)) |
| 7 more unseen sites, 31 December, after the rules were made simpler | 19% wrong again (12 of 62; 11% or 31% is possible too). Five causes and four weak rules were dealt with afterwards ([details](evals/competition/RESULTS.md#the-rules-made-simpler-3112)) |
| 10 more unseen sites, 31 December, after that | 9% wrong (6 of 66; 4% or 18% is possible too), so better, but the difference may still be chance. On seven of the ten some rules did not finish ([details](evals/competition/RESULTS.md#ten-more-sites-3112)) |
| 48 barriers, each on a bad page and a fixed twin, with `--deep` | 30 caught, 1 false alarm. The best of ten other tools caught 7, axe-core 5 |
| The half of those 48 we never tuned on | 10 of 24. This is the number to expect on new barriers of this kind |
| W3C's own examples (225, without `--deep`) | 60 of 110 failures caught, 7 of 115 good pages wrongly failed. axe-core: 57 and 1 |

- **We wrote the 48 barriers ourselves,** and they lean towards what only shows in use.
- **The findings on real pages were judged by AI agents** on the live page, with a sample checked twice. No person has gone through them, and no screen reader was used.
- **A large AI model reading the same 48 pages caught 44.** Rules are for what has to be cheap and give the same answer every time.

Method and full tables: [`docs/real-world.md`](docs/real-world.md), [`evals/competition/RESULTS.md`](evals/competition/RESULTS.md).

### Does the AI step need to be that big?

No. It used to send two requests a page: one about every label, one about the page as a whole. On 31 December we tried it with one request, smaller pictures and a clearer question:

| Claude Haiku alone, without the rules | Two requests | One request |
|---|--:|--:|
| Barriers caught, of the 48 | 15 | **17** |
| Of the 24 we never tuned on | 7 | **8** |
| False alarms on the 48 fixed twins | 2 | **1** |
| Claims on eight real home pages: right, petty, wrong | 14, 5, 1 | 13, 5, 1 |
| Tokens read a page (estimate) | 15,700 | **8,600** |

So it is no worse, for a little over half the reading, and the label code is gone. A difference of one or two pages is chance: each was run once, inside Claude Code and not through the paid API, and a second model checked the claims on the live pages ([details](evals/competition/RESULTS.md#one-question-instead-of-two-3112)). `node evals/competition/outline.mjs ask <dir> cases` writes the 96 questions to repeat it with any model.

### Does it need all those exceptions?

No. Two weeks of fixing false alarms had left many exceptions that helped a single page. On 31 December we took out those that did nothing on other sites, and merged rules that asked the same thing twice:

| | Before | After |
|---|--:|--:|
| Findings on six sites it had never seen | 192 | 188 |
| Barriers caught, of the 48 | 31 | 30 |
| False alarms on the 48 fixed twins | 1 | 1 |
| Lines of code and tests | | about 870 fewer |

The share of wrong findings did not move either: exceptions written for one page do not help on the next. Now a rule that cannot be sure says "check by hand" instead ([details](evals/competition/RESULTS.md#the-rules-made-simpler-3112)).

## What it can't tell you

- Whether alt text is true, the wording is clear, or a screen reader makes sense of the page. Test with people, and with VoiceOver or NVDA.
- That a site "is WCAG compliant". No automatic tool can. A clean report means no barrier of the kinds it knows was found.
- That nobody else does this. Evinced and Deque sell keyboard and focus checks too; this one is open and needs no account.

## The examples

- [`app/`](app/README.md), **Hold My Wallet:** an AI agent that asks before it pays. If a blind or keyboard-only user can't reach "Approve" or trust its label, that safeguard does not exist. `npm run check:demo` shows our check against axe-core on five broken versions of that button.
- [`demo-app/`](demo-app/BUGS.md), **Santa's Gift Shop:** a shop with 29 planted accessibility bugs. A purchase test passes on it all the same. `npm run contrib:demo` runs the patched e2e on the broken shop and on a fixed copy.

[Video of the wallet tests, 1:45](https://drive.google.com/file/d/1KbkOhWoa4yT3VtlQANMOiUa-ox74lTXk/view?usp=sharing) · [hackathon pitch deck](docs/pitch.pdf)

## Where things are

| Folder | What is in it |
|---|---|
| [`contrib/e2e-to-be-accessible/`](contrib/e2e-to-be-accessible/README.md) | The audit, its rules, and the patch for e2e |
| [`evals/`](evals/competition/RESULTS.md) | Benchmarks and saved results |
| [`docs/`](docs/real-world.md) | Results on real sites, evidence, open gaps |
| `app/`, `demo-app/` | The two examples |

`npm run verify` checks links, scripts and result files. Nothing above needs an API key except `--ai`; the wallet's own agent and tests do too ([how to run it](app/README.md)).

## Licence

[Apache-2.0](LICENSE). By Adam Kierzkowski and Jakub Kiernozek, started at Ho Ho Hack 2026 in Warsaw. axe-core, which the audit runs, is by Deque Systems under MPL-2.0.
