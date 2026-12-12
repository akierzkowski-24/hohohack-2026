# Live status (Seat 4 overview, updated about every 20 min)

**Last update: 16:14** · Hand-in tag target 19:10–19:15 · Feature freeze 18:30 · Hard stop 19:30

## In one line
`main` (`7a24484`): merged since 15:55: `task-1-wiring` (Seat 4, `npm test` 28/28), README restructure (3 headline Sev-5 rules + founder's bonus), and **`ui-designs` merged by Kuba** (16:10; `npm test` 28/28, `test:sites` 24/24, `test:flows` 40/40, `test:wiring` 12/12, see `notes/ui-designs-merged.md`).

## Waiting to merge (each: on latest `main`, `npm test` green, Adam's go)
- `task-3-hardening2` (`aca2ac2`, Seat 3: CSRF/Host guard, EIP-3009 expiry + nonce replay, Unicode/taint, body guard, `test:core`, 32/32): pushed, based on `9b3cccc`, **merges clean onto `main`**. Merge it first.
- `task-1-ui` (Seat 1: live audit log, budget bar, merchant bait-and-switch button): origin `f84ef52` still contains the pre-merge `ui-designs`; local rebase `2567b5d` + uncommitted `server.mjs` edits in the main checkout. **Seat 1: rebase onto `7a24484` (Kuba's merge), not onto your own `ui-designs` copy.** Known conflict with hardening2: one line in `/reset` (`auditLog = []` vs `reservedNonces.clear()`), keep both.
- `task-2-a11y-final` (Kuba: label-in-name 2.5.3, `contrib/` EN summary): not pushed. Due 17:30.
- Rule: anything not green by 17:30 stays out.

## Scope watch
- **Two people now push to `main`** (Seat 4 and Kuba). Fine while each merge runs the tests, but tell Seat 4 before merging so status/README don't drift.
- Seat 3 (uncommitted on `task-3-hardening2`): `esc()` added in `app/shop.mjs` (Seat 1's file, but a real stored-XSS fix, no overlap with `task-1-ui`), `evals/verify-handin.mjs` (zero-AI hand-in checker: links, scripts, JSON, tracked secrets; useful for the 18:30 check), open-gaps edit. OK to include.
- Seat 1 (uncommitted in main checkout): `evals/eu-lang.mjs` + `evals/results/eu-lang.json` (24-language sweep, the "tested properly" item for the language work). Optional; README claims only what's in that file.
- Demo note after hardening2: state-changing requests only work from `localhost` / `127.0.0.1`. The juror's 30 s try must run on our laptop, not a phone via LAN IP.

## Still open on the scored side
- Final 5× `--no-cache` proof of the full suite on frozen `main` (Seat 3, 18:00), incl. `OFF=injection`, after hardening2 + task-1-ui are in.
- Single ≤ 2 min red-run video `docs/videos/red-run-demo.webm` (Seat 3, 18:00).
- `docs/submission.md` field 7: EAA fine figure not backed by a repo file. Check or drop.
- Adam: keep `demo-app/` (now described as the `contrib/` test bed); `lang-extras` / `e2e-demo` branches.

## Time
2h15m to the 18:30 freeze, ~2h55m to the 19:10 tag.

## API key spend
Coding agents run on personal subscriptions. Seat 4: ~$0.35 today (one `npm test` at 15:58), no calls this tick.
