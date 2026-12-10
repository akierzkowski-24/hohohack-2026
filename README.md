# Ho Ho Hack 2026 (Warsaw, 12.12)

AI Safety & Agentic AI hackathon. Project: TODO (filled in at 10:30).

## Joining the team (2 minutes)
1. `git clone <this repo>` and `cd` into it.
2. Open it with your AI tool (Claude Code, Antigravity, Gemini CLI, Cursor, anything).
3. Tell it: "Read AGENTS.md and PLAN.md." Then claim a task in PLAN.md (see "Claiming a task").
4. Copy prompts from PROMPTS.md.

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
