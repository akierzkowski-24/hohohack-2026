# Project brief for AI agents

Read this file, PLAN.md, and the notes file of your task (`notes/task-N.md`) before you change anything.

## Context
- Event: Ho Ho Hack (AI Safety & Agentic AI), Warsaw, 12.12.2026, Centrum Kreatywności Targowa (ul. Targowa 56). Theme: "Don't let AI steal Christmas". Runs mostly in Polish, some materials in English.
- Organisers: Econverse, Innovis VC, Global Polish Student Society. Strategic partners: E2E, Zowie, Anthropic.
- Day: 09:30 arrive, 10:00 opening, 10:30 team forming, 11:00–15:00 hacking, 15:00 pizza, 16:00–20:00 hacking, 20:00 jury reviews every project, 20:45 three finalists announced, 20:50 finalist pitches (3 min + 5 min Q&A), 21:25 awards.
- Our rule: feature freeze 19:00 (official hacking ends 20:00); the last hour is for bug fixes, backup video and pitch.
- Judging: each juror gives up to 28 points for usefulness, innovation, feasibility and presentation. Top 3 by average reach the final. Prize pool 14,500 USD (tokens included).
- Goal: a working demo with evidence (numbers), not a complete product.
- Challenge: two to choose from, one backed by E2E and one by Zowie. Which one: TODO (fill in at 10:30).
- Model access: Claude API tokens from the Claude Console (platform.claude.com), claimed by each participant before the event. Keys go in `.env`.
- Possibly useful: [e2e](https://github.com/e2e-inc/e2e), the E2E partner's open-source agentic testing framework for web and mobile apps (npm `e2e`). Tests can mix natural-language agent steps with normal assertions, and `npx e2e mcp` lets a coding agent drive the running app. Worth a look for the E2E challenge, or to produce pass-rate numbers for the pitch.

## Stack
- Language / framework: TODO (e.g. Python 3.12 + FastAPI, or Next.js)
- Run locally: `TODO`
- Run tests / evals: `TODO`
- Secrets go in `.env` (never commit it). Example keys are in `.env.example`.

## Rules
- Work only on the task you were given in PLAN.md. Do not edit files owned by another open task.
- Plan first: list the files you will touch and the steps, then wait for approval.
- Keep changes small. One task per branch.
- After a change, run the app or the tests and report what you ran and what happened.
- Do not add new dependencies without saying why.
- If something is unclear, make a sensible assumption, write it in your notes file, and continue.
- When you stop, add an entry on top of `notes/task-N.md` (format in NOTES.md). Do not edit other tasks' notes.
- Never commit secrets. Keys go in `.env` only.

## Working style (every agent)
- Smallest change that works. Before writing code, check in order: does this need to exist, is it already in the repo, can the standard library or the platform do it, can an installed dependency do it. Only then write new code.
- No speculative features, abstractions or config "for later". A demo at 19:00 beats a framework at 21:00.
- Build one-click preset demo buttons in the UI (normal case, edge/attack case, eval run) so we never type prompts live in front of jurors.
- Build the `evals/` script early (by 14:00) and save results to a JSON file so the UI and pitch have hard numbers even if the API slows down.
- Keep replies short: what you changed, what you ran, what happened, what is next.

## Agents and tools
This file is the single source of instructions. Tool-specific files only point here:
- Claude Code: `CLAUDE.md`. Shared plugins (ponytail, frontend-design, agent-sdk-dev, mcp-server-dev, document and example skills) are listed in `.claude/settings.json`; Claude Code offers to install them when you trust the folder.
- Gemini CLI / Antigravity: `GEMINI.md`.
- Codex, Cursor and others: read `AGENTS.md` directly.
- GitHub Copilot: `.github/copilot-instructions.md`.

Rules for running more than one agent:
- One agent per task, one branch per task. Two agents at the same time on one laptop: each gets its own worktree (see README).
- Never edit `.claude/settings.local.json`, `.env` or another person's git or GitHub login. Each person uses their own accounts.
- Only touch `main` to claim a task in PLAN.md or when you are the integrator.

## Cost
- The hackathon Claude API key (`ANTHROPIC_API_KEY` in `.env`) is for the app and the evals, not for running coding agents. Coding agents run on each person's own subscription.
- In app code: use the smallest model that does the job (Haiku for classification and LLM judges), set a low `max_tokens`, cache long system prompts, and save eval results to a file instead of re-running them.
- Start a fresh agent session per task; long sessions get more expensive every turn.

## Repo layout
- `TODO/` : backend
- `TODO/` : frontend
- `evals/` : test cases and eval scripts that produce the numbers for the pitch

End-to-end tests use e2e; read .agents/skills/e2e/SKILL.md before writing or running one.
