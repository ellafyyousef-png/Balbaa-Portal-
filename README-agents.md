# How to use the agents

Copy everything in this folder (including the hidden `.claude` and `.agent` folders) to the root of the Balbaa Portal repo.

## Claude Code
- Agents are in `.claude/agents/`. Ask: "use the backend agent to add the Excel upload endpoint".
- Run `/agents` to see them.

## Antigravity
- Rules are in `.agent/rules/` (picked automatically when the task matches) and shared rules in `AGENTS.md`.
- Start a role with its workflow: `/backend`, `/frontend`, `/uiux`, `/data`.

## Order for a new feature
Data → Backend → UI/UX → Frontend.
