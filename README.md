# Ho Ho Hack 2026 (Warsaw, 12.12)

AI Safety & Agentic AI hackathon. Project: TODO (filled in at 10:30).

## Joining the team (5 minutes)
1. Accept the GitHub invite to this repo (public: it is the hand-in), then `git clone <this repo>` and `cd` into it.
2. `cp .env.example .env` and add the hackathon Claude API key (from platform.claude.com). Never commit `.env`.
3. Open it with your AI tool (Claude Code, Antigravity, Gemini CLI, Codex, Cursor, Copilot, anything). Each tool's instruction file points to AGENTS.md.
   - Claude Code: run `claude` in the repo and trust the folder; it offers to install the team plugins from `.claude/settings.json`. Sign in with your own account (`/login`, check with `/status`).
   - Antigravity (app or `agy` CLI): reads AGENTS.md and GEMINI.md by itself. To get the same plugins as Claude Code (ponytail and the rest), install them in Claude Code first, then run `sh scripts/setup-antigravity.sh`.
   - Personal, machine-only agent rules go in `.agents/rules/local-<name>.md` (gitignored).
4. Tell it: "Read AGENTS.md and PLAN.md." Then claim a task in PLAN.md (see "Claiming a task").
5. Copy prompts from PROMPTS.md.

## Claiming a task
Edit only your row in PLAN.md, on main, and push right away:
```
git pull --rebase && git commit -am "claim task 3" && git push
```
Then work on your own branch: `git switch -c task-3`.

## Two agents on one laptop
Give each agent its own folder so they never touch the same files:
```
git worktree add ../wt-task-5 -b task-5
```
Remove it when merged: `git worktree remove ../wt-task-5`.

## Handoffs
Each task has its own notes file: `notes/task-N.md`. Format in NOTES.md.
