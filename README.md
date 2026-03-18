# GUIDE BUILDER — AI-Powered Step-by-Step Guide Generator

Dark industrial themed app that takes a plain-English description and generates a complete step-by-step guide with checklists, warnings, tables, and specs using Claude AI.

---

## QUICK START (Local)

### Option A — Static HTML (simplest, no server needed)
1. Open `public/index.html` directly in your browser
2. Enter your Anthropic API key in the field provided
3. Describe your project and hit Generate

> Your API key is sent directly from your browser to Anthropic. It is never stored or logged.

---

### Option B — Node.js Server (recommended for deployment)

**Requirements:** Node.js 16+

**Setup:**
```bash
npm install
```

**Run with API key as environment variable (more secure):**
```bash
ANTHROPIC_API_KEY=sk-ant-api03-... node server.js
```

**Or run without env var** (users enter their own key in the UI):
```bash
node server.js
```

App will be available at: http://localhost:3000

---

## DEPLOYMENT OPTIONS

### Deploy to Railway
1. Push this folder to a GitHub repo
2. Go to railway.app → New Project → Deploy from GitHub
3. Add environment variable: `ANTHROPIC_API_KEY=sk-ant-...`
4. Done — Railway auto-detects Node.js and deploys

### Deploy to Render
1. Push to GitHub
2. render.com → New Web Service → Connect repo
3. Build command: `npm install`
4. Start command: `node server.js`
5. Add env var: `ANTHROPIC_API_KEY`

### Deploy to Fly.io
```bash
fly launch
fly secrets set ANTHROPIC_API_KEY=sk-ant-...
fly deploy
```

### Deploy as Static Site (Netlify, Vercel, GitHub Pages)
Just upload/deploy the `public/` folder. Users will enter their own API key.

---

## HOW IT WORKS

1. User describes their project in plain English
2. The app sends the description to Claude (claude-opus-4-5) with a structured prompt
3. Claude returns a JSON object with title, steps, block types (text/warn/info/checklist/table)
4. The app renders it as an interactive step-by-step guide
5. Users can export a standalone HTML file that works offline

---

## GETTING AN API KEY

1. Go to https://console.anthropic.com
2. Sign up / log in
3. Navigate to API Keys → Create Key
4. Copy the key (starts with `sk-ant-`)

Cost: Claude API charges per token. A typical guide generation costs ~$0.02–0.05.

---

## PROJECT STRUCTURE

```
guidebuilder/
├── server.js          # Express server + API proxy
├── package.json
├── README.md
└── public/
    └── index.html     # Full frontend (self-contained)
```

---

## CUSTOMIZATION

- **Colors/Theme:** Edit CSS variables at the top of `public/index.html`
- **Model:** Change `claude-opus-4-5` in both `server.js` and `index.html` to any Anthropic model
- **System prompt:** Edit the `SYSTEM` constant in `index.html` or `SYSTEM_PROMPT` in `server.js`
- **Examples:** Edit the `EXAMPLES` object in `index.html`
