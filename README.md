# Accessibility tests that press the keys

[![ci](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml/badge.svg)](https://github.com/akierzkowski-24/hohohack-2026/actions/workflows/ci.yml)

**Your tests pass. Can everyone use the page?** A test clicks with a mouse, so it never notices a button the keyboard can't reach, or a cookie banner that hides where you are. This repo finds those barriers: it opens the page in a real browser, presses Tab, takes pictures of the focus, measures the layout and shrinks the window to 320 px. No account needed.

**AI is optional.** Rules do the work: they cost nothing and send your page to no one. Add `--ai` and Claude Haiku also looks for what no rule can judge, such as a picture whose description is wrong, for about a tenth of a cent a page.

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
2.1.1 Keyboard (1)
  <div> "Open" takes a click but cannot take keyboard focus
    at body > main > div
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
| `--deep` | Also uses the page: opens dialogs, fills forms, zooms, measures contrast from pixels, reads up to three linked PDFs and reports those without tags. Takes one to two minutes a page. On unseen sites nearly one in five kinds of finding was wrong (last count: 18 of 94) |
| `--ai` | `--deep`, then Claude Haiku reads an outline of the page for what no rule can judge. Adds to the list to check by hand. Needs `ANTHROPIC_API_KEY`; about a tenth of a cent a page at the list price |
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
| 9 more unseen sites, `--deep`, 31 December | 19% wrong (18 of 94; 12% or 28% is possible too), so no better yet. Three causes behind ten of the 18 are repaired since, not measured again ([details](evals/competition/RESULTS.md#measured-again-on-new-sites-3112)) |
| 48 barriers, each on a bad page and a fixed twin, with `--deep` | 31 caught, 1 false alarm. The best of ten other tools caught 7, axe-core 5 |
| The half of those 48 we never tuned on | 11 of 24. This is the number to expect on new barriers of this kind |
| W3C's own examples (225, without `--deep`) | 64 of 110 failures caught, 17 of 115 good pages wrongly failed. axe-core: 57 and 1 |

- **We wrote the 48 barriers ourselves,** and they lean towards what only shows in use.
- **The findings on real pages were judged by AI agents** on the live page, with a sample checked twice. No person has gone through them, and no screen reader was used.
- **A large AI model reading the same 48 pages caught 44.** Rules are for what has to be cheap and give the same answer every time.

Method and full tables: [`docs/real-world.md`](docs/real-world.md), [`evals/competition/RESULTS.md`](evals/competition/RESULTS.md).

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
