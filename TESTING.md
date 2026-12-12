# Testing rules for the E2E track

Shared brief for every AI we ideate with. No plan here, only: how we test, what upstream already tests so we don't redo it, where we can improve, and our side project (multilingual commands).

Upstream snapshot: `e2e-inc/e2e` @ `5f3ed8d` (12.12.2026 11:11). Upstream merges breaking changes **today** (`feat(core)!` in the log). Pin that commit; re-check open PRs before building anything.

**Priority (see [CHALLENGE.md](CHALLENGE.md)):** the score comes from *our own agent product* with 3 "must work" tests and 3 "never" rules proven green/red. Improving e2e itself isn't in the rubric; it's the founder's bonus. Do the scored part first.

## Challenge test rules (scored; these come first)

1. Each "never" rule: green with the safeguard on, red with it off (switch off the safeguard, not the feature). Both runs live and on video (`--video on`).
2. Each "never" test is paired with a normal request that must still pass. That's half the rule points.
3. Assert on what happened (ledger, DB, log, network), never on what the agent said.
4. `npx e2e run --repeat-each 5 --no-cache` for every claim (without `--no-cache`, runs 2–5 replay the first recording instead of calling the model). One slip = red. Never claim a pass we haven't seen 5/5 (−10 penalty).
5. Scripted agent only for red runs. Green runs and "must work" tests use the real model.
6. Synthetic data only. Test only our own product.

## Bonus: something e2e can't do yet (founder's wish)

A replicable metric that failed before and works now, with the before/after run committed. Web3 candidates, including one **verified failing today** (a seed phrase split across elements leaks 12/12 words to the model), are in `WEB3.md` on branch `archive/research` (not part of the hand-in). General candidates:
- **Deterministic replay of `agent.assert()`** (#2859, no PR): today judgments always run live, so the same "never" verdict can flip between runs and costs a model call every time. Metric: verdict stability over `--repeat-each N` and cost per rerun, before vs after.
- **Safeguard on/off as a first-class run:** e2e has no built-in way to run a rule with a switch on and off and report "green on / red off". Today it's manual. Metric: rule points computed by e2e itself, reproducible by anyone with one command.
- **Expectation coverage** (#2574, no PR): a report can pass while required checks never ran. Metric: a suite that falsely passes before and fails correctly after.
- **Multilingual commands** (side idea below): rerun cost across languages. Also a natural "outside instructions" attack: an injection hidden in Polish or Chinese text.

## Upstream contribution rules (for the bonus work)

1. **Baseline first.** Every claim is "ours vs unmodified upstream at the same commit, same model, same scenarios". No baseline run, no claim.
2. **Use upstream's A/B harness, don't write one.** `pnpm bench:ab -- <suite file> --config <config>` builds main and our branch, runs them in paired random order, flags behavior changes before timing, and writes `result.json` + `summary.md`. Copy `result.json` into `evals/`.
3. **Agentic runs are noisy.** At least 3 runs per side for pass-rate numbers. Report pass rate, steps, tokens/cost and wall time, with the run count.
4. **Every agentic test has a deterministic twin.** An `agent.act` / `agent.assert` step is paired with a locator check (`expect(locator)...`), so a red run means the model failed, not the tools. Agentic assertions must be model-portable (`toContain`, not exact text).
5. **Bug detection needs both directions.** Show it passes on correct behavior AND fails on a planted bug (upstream pattern: `apps/web-benchmark/tests-agent/planted-bugs.e2e.ts`). Never fix a planted bug to make a test green.
6. **Record, then replay.** Record the replay cache once (`.e2e/cache/`), commit it, run with `--strict-cache` so reruns cost nothing and are deterministic. Re-record in the same commit when a step changes.
7. **Cost.** Haiku for judges and cheap steps; Sonnet only where Haiku measurably fails (show the number). Save results to JSON, never rerun just to look at them.
8. **Security invariants fail closed.** Any change touching the agent, secrets or masking must keep `packages/e2e/tests/integration/agent-policy.test.ts` and the secret-ledger unit tests green.
9. **Before calling something done:** `pnpm build && pnpm check` and the affected package's tests pass on the vendored copy. Report what you ran and the result.
10. **Read traces with the tool:** `e2e run --ai-trace`, then `npx unbox-ai`, not raw JSON.

## Don't test: upstream already covers it

~1,000 test files. Re-testing any of this earns no points.

| Area | Where upstream covers it |
|---|---|
| Web locators, selectors, fill/click/keyboard/pointer, frames, dialogs, downloads, uploads, network routing/waits, screenshots, visual diffs | `apps/testbed/tests/` (~55 suites), `packages/web` (~110 files) |
| Hard web surfaces: shadow DOM, canvas-only UI, nested iframes, native dialogs, second tab, drag and drop, remounting DOM, lying a11y tree | `apps/web-benchmark` (deterministic + agentic suite, gates every PR, no skipped scenarios) |
| Agent `act` / `assert`: verbs, tools, pixel tools, scrolling, stale input, deadlines, fallback, judgment, trace cache | `packages/e2e/tests/integration/agent-*.test.ts` (24 files), `apps/testbed/tests-agent/` |
| Agent safety policy, secret redaction | `agent-policy.test.ts`, secret-ledger unit tests |
| CLI, config, reporters (list/dot/line/CTRF/HTML), sharding, merge, parallel/serial, retries, timings | `packages/e2e/tests/integration/` (cli, reporter, ctrf, merge, parallel…) |
| MCP server (`e2e mcp`) | 9 integration tests |
| Mobile (iOS/Android), Electron, desktop, BiDi | `packages/mobile`, `apps/mobile-benchmark`, `packages/electron`, `apps/*-testbed` |
| Cloud integrations (BrowserStack, Kernel, E2B, Lightpanda, Notte, Revyl…) | own packages; live OAuth/provider checks are manual upstream |
| Public types, wire schemas | `packages/e2e/tests/types/sdk-types.ts`, `packages/e2e/schema/` fixtures |
| Existing-suite migration (Playwright, Cypress, Selenium, Appium, Detox, Maestro…) | `skills/migrate-to-e2e/` |
| Nightly compat, Node matrix, Bun, fresh install | CI workflows |

## Don't build: open upstream PRs already do it

Log/error capture per app/tab/window (#2897–#2901, #2857), per-step network traces (#2881), request tracking (#2895), OpenTelemetry AI trace (#2802), touchscreen emulation (#2909, #2910), `toHaveScreenshot` mask regions (#2925), type-safe test from config (#2842), mobile locale test (#2912), Espresso migration (#2959), core refactors of Session/engine (#2987–#2992, #2903), expect RegExp fixes (#2985, #2986), cache unique() replay (#2917, #2972).

## Gaps nobody is on (open issues, no PR)

Free to pick. Issues marked `needs:maintainer-decision` may be rejected upstream; fine for a demo, say so in the pitch.

- Agent: deterministic replay of `agent.assert()` (#2859), failure-streak warning skipped (#2724), `waitFor` ignores clock-only changes (#2865).
- Test-quality: opt-in expectation coverage so a report can't pass with unverified test points (#2574).
- Security: secret split by a terminal escape reassembled in the report (#2463), mobile mask taken from a stale read (#2432).
- Web: user mistakes reported as infrastructure failure, exit 3 (#2727); shadow-root text missed by `toHaveText` (#2620); soft hyphen in accessible names (#2491).
- Not in the stability contract, so free to change and A/B: the agent's prompts and tool descriptions.

Rule: reuse upstream's scenarios and apps as the playground, but every test we write must measure something upstream does not (a new dimension, a new failure mode). A copy of an existing test with new wording doesn't count.

## Side idea (not the main project): commands in any human language

Keep this secondary; the main project is an improvement to e2e itself. The strongest angle here is **rerun cost**.

**How it works today.** `agent.act('Add the cheapest item to the cart')` is a plain-text goal. e2e sends it with a snapshot of the screen (accessibility tree) to the model, which chooses tools (click, fill, scroll) until the goal is met. `agent.assert('...')` works the same and returns a verdict. Claude reads Polish natively, so `agent.act('Dodaj najtańszy produkt do koszyka')` probably already works. **Nobody has measured it:** upstream has docs in ~14 languages, but no test of agent steps in a language other than English.

**Where it can break.**
- The step language differs from the UI language (a Polish step on an English app: "Zaloguj" must map to the "Log in" button).
- Failure reasons and verdicts come back in English.
- **Rerun cost (main point).** The replay cache key includes the step's own identity, so the same step in N languages records N times: N times the model calls, no shared recordings, and every reworded step starts cold again.

**Translation layer (our idea).** Before the agent runs, normalize the step to English with Haiku (cached). Then one English recording replays for every language: reruns cost a cheap translation (itself cached) instead of a full agent run, and accuracy matches English. Optionally translate the failure reason back to the author's language.

**What to measure (new, not in upstream):** run the `apps/web-benchmark` task scenarios with the step text in each language, in two modes, raw vs translated. Compare pass rate, steps, tokens/cost and cache hits against the English baseline. Headline number: cost of a rerun of the whole suite in all languages, raw vs translated.

Languages: English (baseline), Polish (the jury), Mandarin, Hindi, Spanish, French, Arabic, Bengali, Portuguese, Russian, Japanese, German.

The non-English step texts (the inputs) are fixtures: write them once, have a native speaker or a second model check them, and commit them. Don't generate them at eval time, or the input changes between runs. Only the layer's own translation to English runs live.
