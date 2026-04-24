# AI Project Scoper

Turn a rough project idea into AI-ready scaffold files in minutes. The app conducts a short interview about your project, then generates 4 files using Claude:

- `CLAUDE.md` — project context for AI coding agents (Claude Code, Codex, etc.)
- `tasks/todo.md` — prioritized task list grouped by phase
- `docs/deployment.md` — deployment guide tailored to your stack
- `docs/wiki.md` — full project reference document

Runs locally via a tiny Node.js proxy. No backend, no subscription, no data stored anywhere except your own browser.

## How to run

**Requirements:** Node.js (no npm install needed)

1. Set your Anthropic API key (the same one Claude Code uses):
   ```
   export ANTHROPIC_API_KEY=sk-ant-...
   ```

2. Start the server:
   ```
   node ai-project-scoper/server.js
   ```

3. Open `http://localhost:3000` in your browser
   (In GitHub Codespaces, open the forwarded port 3000 URL from the Ports tab.)

4. Fill in your project name, pick a target agent, and click **Start Interview**

5. Answer the AI's questions, then click **Generate Scaffold**

6. View, copy, or **Download ZIP** from the Results screen

Your session is saved in `localStorage` — if you close the tab, you can resume from where you left off.

## How it works

`server.js` serves `index.html` and proxies `POST /v1/messages` to `api.anthropic.com`, injecting the API key from your environment. The key never touches the browser, and the app and API share the same origin so there are no CORS issues.

- Interview: `claude-sonnet-4-5` (fast, conversational)
- Generation: `claude-opus-4-5` (4 sequential calls, one per file)

## Cost

Roughly $0.05–$0.50 per session in API credits depending on conversation length.
