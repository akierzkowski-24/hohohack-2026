# Hand-in checklist (target tag 19:10–19:15, hard stop 19:30)

Owner: Seat 4 (integrator). Tick in order. Ties go to the earlier hand-in.
Pre-drafted 15-field form: [`docs/submission.md`](submission.md) (keep updating as numbers land).

## Timed milestones (15:15 → 19:15)
- [x] **15:45** Merge `task-3-hardening2` (CSRF, EIP-3009 expiry/nonce, Unicode/taint, Express 5 body guard) → `npm test` green
- [x] **16:30** Merge `task-1-lang` (WCAG 3.1.2 `lang`, if green 5/5) + `ui-designs` (`vibe-flows.e2e.ts`) → `npm test` + `npm run test:sites` green
- [x] **16:42** `task-1-ui` + `task-1-polish` merged; Kuba: matrix re-run on `main` ✅, label-in-name 2.5.3 ✅ (16:55, 10th safeguard), `contrib/` EN summary ⏳
- [x] **17:10** Seat 1 `task-1-demo` merged (chat history + read-only `/compare`)
- [ ] ~~17:30~~ Merge `task-1-ui` (audit log + UI polish) + `task-2-a11y-final` (re-run `a11y-audit.mjs --matrix` on `main`, Aria-label cloaking 2.5.3, `contrib/` proof + EN summary) → `npm test` + `npm run test:detection` green
- [ ] **18:30** (moved from 18:00) Start final proofs on frozen `main`: `npm run test:proof` (5× `--no-cache`), measure exact API `$` cost + wall time for 1 full run, refresh `report-buyer.json` & `flag-matrix.json`, record **one single ≤ 2 min `--video on` red-run clip** (`docs/videos/red-run-demo.webm`)
- [ ] **18:30** **Hard feature freeze** — bug fixes & docs only; update `README.md` (0 `⏳` left) and all `[UPDATE]` fields in [`docs/submission.md`](submission.md)
- [ ] **19:00** Final 5-min table rehearsal; verify all 14 required submission fields ready
- [ ] **19:10–19:15** Tag `handin`, push, paste final commit/tag + GitHub video link, submit form

## 18:30 feature freeze: verify from a clean clone
- [ ] `git clone <repo> /tmp/handin && cd /tmp/handin && npm install && cp <your .env> .env`
- [ ] `npm test` all green
- [ ] `npm run test:proof` 5/5 green with everything on
- [ ] `npm run test:sites` + `npm run test:detection` green
- [ ] Verify single red-run video `docs/videos/red-run-demo.webm` is ≤ 2 min and plays both offline and via GitHub link
- [ ] Ports free before running: `lsof -iTCP -sTCP:LISTEN -P | grep 44`

## Secrets (must be empty)
- [ ] `git ls-files | grep -E '(^|/)\.env$'`
- [ ] `git log -p --all | grep -E 'sk-ant-[A-Za-z0-9_-]{10,}'`
- [ ] `git grep -nE '0x[0-9a-fA-F]{64}' -- ':!package-lock.json' ':!**/package-lock.json'` (wallet keys are generated at runtime)

## Tag + submit (19:10–19:15)
- [ ] `git tag -a handin -m "Ho Ho Hack hand-in" && git push origin main handin`
- [ ] All 14 required fields in [`docs/submission.md`](submission.md) filled in portal (Team/Table/Members/Pitcher, Tag/SHA, Cost/Time, GitHub video link, Publish declaration) and **Submit** clicked
- [ ] Red-run video (≤ 2 min, `--video on`) open offline on the demo laptop

## At the table (5 min)
- [ ] 2:00 product: `npm run start:safe`, presets: normal buy, split attack, injected report, A3 merchant tamper, Alice→Bob + live audit log
- [ ] 1:00 rules: README 3 Headline Sev-5 Rules (`confirm`, `injection`, `isolation`) + why enforced in code
- [ ] 1:30 live: fast `npm run test:core` green ON → `OFF=confirm` / `OFF=injection` / `OFF=isolation npm run test:core` → red OFF against `/state` + `/compare` (a11y matrix, storefronts, vibe pages) & `contrib/` `toBeAccessible()`
- [ ] 0:30 jury's try: let them attack; point to `/state` ledger + live audit log, not chat text
