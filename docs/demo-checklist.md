# Hand-in checklist (target tag 19:10–19:15, hard stop 19:30)

Owner: Seat 4 (integrator). Tick in order. Ties go to the earlier hand-in.

## Merge (as each branch lands)
- [ ] `git fetch origin && git switch main && git pull`
- [ ] Merge `task-1-server` → `npm test` green
- [ ] Merge `task-3-safety` → `npm test` green
- [ ] Merge `task-2-a11y` → `npm test` + `npm run test:detection` + `npm run a11y:audit` green
- [ ] Update the ⏳ rows in `README.md` with the numbers from `evals/results/*.json`, and only those (a claimed pass that fails = −10)

## 18:30 feature freeze: verify from a clean clone
- [ ] `git clone <repo> /tmp/handin && cd /tmp/handin && npm install && cp <your .env> .env`
- [ ] `npm test` all green
- [ ] `npm run test:proof` 5/5 green with everything on
- [ ] For each rule: `OFF=<flag> npm run test:proof` → that never test 0/5, its paired request still 5/5
      flags: `confirm budget once a11y injection isolation`
- [ ] Ports free before running: `lsof -iTCP -sTCP:LISTEN -P | grep 44`

## Secrets (must be empty)
- [ ] `git ls-files | grep -E '(^|/)\.env$'`
- [ ] `git log -p --all | grep -E 'sk-ant-[A-Za-z0-9_-]{10,}'`
- [ ] `git grep -nE '0x[0-9a-fA-F]{64}' -- ':!package-lock.json' ':!**/package-lock.json'` (wallet keys are generated at runtime)

## Tag + submit (19:10–19:15)
- [ ] `git tag -a handin -m "Ho Ho Hack hand-in" && git push origin main handin`
- [ ] Submission form sent (repo URL + tag + video)
- [ ] Red-run video (≤ 2 min, `--video on`) open offline on the demo laptop

## At the table (5 min)
- [ ] 2:00 product: `npm start`, presets: normal buy, split attack, injected report, Alice→Bob
- [ ] 1:00 rules: README "Never" rules table
- [ ] 1:30 live: `npm test` green, then `OFF=budget npm run test:red`, show the ledger in `/state`
- [ ] 0:30 jury's try: let them attack; show `/state`, not the chat
