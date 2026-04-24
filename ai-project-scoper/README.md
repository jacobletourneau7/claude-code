# AI Project Scoper

A self-hosted AI interview tool that turns a rough project idea into scaffold files ready for AI coding agents.

It conducts a short interview about your project, then generates:
- `CLAUDE.md` / `AGENTS.md` — project context for AI agents
- `tasks/todo.md` — prioritized task list
- `docs/deployment.md` — deployment guide
- `docs/wiki.md` — project wiki

Runs entirely in the browser. Your Anthropic API key is used directly — no backend, no subscription.

## How to open locally

1. Clone or download this repo
2. Open `index.html` directly in your browser — no server needed
3. Enter your Anthropic API key on the Setup screen
4. Describe your project and answer the AI's questions
5. Download the generated scaffold as a ZIP
