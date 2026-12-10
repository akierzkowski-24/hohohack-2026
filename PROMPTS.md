# Prompts to copy

## Start a task
Read AGENTS.md, PLAN.md and notes/task-N.md. Take task #N. Give me a plan: files you will touch and steps. Do not write code until I approve.

## Continue after a handoff or account switch
Read AGENTS.md, PLAN.md and the newest entry in notes/task-N.md. Continue task #N from the "Next step". Tell me in one paragraph what you understood before you change anything.

## End a session
Stop here. Add an entry on top of notes/task-N.md in the format from NOTES.md. Commit your work on this branch.

## Cross-review (give to the other model)
Review the diff of branch <branch> against main. Look for bugs, missing error handling and anything that breaks the API contract in PLAN.md. List problems by severity. Do not rewrite the code.

## Eval numbers for the pitch
Write 20 realistic test cases for <feature> in evals/, including attacks and normal inputs. Write a script that runs them and prints a results table (passed, failed, false positives).
