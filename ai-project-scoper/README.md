# AI Project Scoper

Turn a rough project idea into AI-ready scaffold files in minutes. The app conducts a short interview about your project, then generates 4 files using Claude:

- `CLAUDE.md` — project context for AI coding agents (Claude Code, Codex, etc.)
- `tasks/todo.md` — prioritized task list grouped by phase
- `docs/deployment.md` — deployment guide tailored to your stack
- `docs/wiki.md` — full project reference document

Everything runs in the browser. Your Anthropic API key is used directly — no backend, no subscription, no data stored anywhere except your own browser.

## How to use locally

1. Clone or download this repo
2. Open `ai-project-scoper/index.html` directly in your browser — no server needed
3. Enter your Anthropic API key on the Setup screen
4. Fill in your project name and target agent (Claude Code / Codex / Both)
5. Click **Start Interview** and answer the AI's questions
6. Click **Generate Scaffold** when ready
7. View, copy, or **Download ZIP** from the Results screen

Your session is saved in `localStorage` — if you close the tab, you can resume from where you left off.

## How to deploy

**GitHub Pages**
1. Push this repo to GitHub
2. Go to Settings → Pages
3. Set source to the `ai-project-scoper/` folder on your branch
4. Your app will be live at `https://<username>.github.io/<repo>/ai-project-scoper/`

**Netlify (drag and drop)**
1. Go to netlify.com/drop
2. Drag the `ai-project-scoper/` folder into the browser
3. Done — live URL instantly, no account required

**Any static host**
Just serve `index.html`. There is no build step, no dependencies to install, no server required.

## API key

Your key is stored only in your browser's `localStorage` and sent directly to `api.anthropic.com`. It never passes through any intermediary server.

## Cost

Each session costs roughly $0.05–$0.50 in API credits depending on conversation length, compared to $39/month for the hosted version.
