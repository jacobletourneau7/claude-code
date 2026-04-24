# AI Project Scoper

Turn a rough project idea into AI-ready scaffold files in minutes. The app conducts a short interview about your project, then generates 4 files using Claude:

- `CLAUDE.md` — project context for AI coding agents (Claude Code, Codex, etc.)
- `tasks/todo.md` — prioritized task list grouped by phase
- `docs/deployment.md` — deployment guide tailored to your stack
- `docs/wiki.md` — full project reference document

Runs locally via a tiny Node.js proxy. No backend, no subscription, no data stored anywhere except your own browser.

## How to run locally

**Requirements:** Node.js (no npm install needed)

1. Set your Anthropic API key (the same one Claude Code uses):
   ```
   export ANTHROPIC_API_KEY=sk-ant-...
   ```

2. Start the proxy server:
   ```
   node ai-project-scoper/server.js
   ```

3. Open `ai-project-scoper/index.html` in your browser

4. Fill in your project name, pick a target agent, and click **Start Interview**

5. Answer the AI's questions, then click **Generate Scaffold**

6. View, copy, or **Download ZIP** from the Results screen

Your session is saved in `localStorage` — if you close the tab, you can resume from where you left off.

## How it works

The proxy server (`server.js`) reads `ANTHROPIC_API_KEY` from your environment and forwards browser requests to `api.anthropic.com`. The API key never touches the browser.

- Interview: `claude-sonnet-4-5` (fast, conversational)
- Generation: `claude-opus-4-5` (4 sequential calls, one per file)

## Cost

Roughly $0.05–$0.50 per session in API credits depending on conversation length.
