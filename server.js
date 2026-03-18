const express = require('express');
const https   = require('https');
const path    = require('path');
const fs      = require('fs');
const crypto  = require('crypto');

const app = express();
app.use(express.json({ limit: '25mb' }));
app.use(express.static(path.join(__dirname, 'public')));

// ── SHARED GUIDE STORE (flat file, survives restarts) ──────────────────────
const STORE_FILE = path.join(__dirname, 'shared_guides.json');
function readStore() {
  try { return JSON.parse(fs.readFileSync(STORE_FILE, 'utf8')); } catch { return {}; }
}
function writeStore(data) {
  fs.writeFileSync(STORE_FILE, JSON.stringify(data), 'utf8');
}

// Share a guide — POST /api/share { guide }  → { id, url }
app.post('/api/share', (req, res) => {
  const { guide } = req.body;
  if (!guide || !guide.title) return res.status(400).json({ error: 'No guide provided.' });
  const id    = crypto.randomBytes(6).toString('hex'); // 12-char URL-safe ID
  const store = readStore();
  store[id]   = { guide, createdAt: Date.now() };
  // Prune store if over 500 entries (oldest first)
  const keys = Object.keys(store).sort((a,b) => store[a].createdAt - store[b].createdAt);
  if (keys.length > 500) keys.slice(0, keys.length - 500).forEach(k => delete store[k]);
  writeStore(store);
  res.json({ id, url: `/share/${id}` });
});

// Retrieve a shared guide — GET /api/share/:id
app.get('/api/share/:id', (req, res) => {
  const store = readStore();
  const entry = store[req.params.id];
  if (!entry) return res.status(404).json({ error: 'Guide not found or expired.' });
  res.json({ guide: entry.guide });
});

const SYSTEM_PROMPT = `You are an expert technical writer. Generate a complete step-by-step guide as a single valid JSON object.
RULES: Output ONLY raw JSON. No markdown, no code fences, no text before or after. Start with { end with }

JSON structure:
{"title":"GUIDE TITLE CAPS","subtitle":"brief subtitle","icon":"emoji","accentColor":"#00e5ff","steps":[{"title":"STEP TITLE","blocks":[{"type":"text","content":"text"},{"type":"warn","content":"warning"},{"type":"info","content":"tip"},{"type":"good","content":"note"},{"type":"checklist","content":"item1\nitem2\nitem3"},{"type":"table","content":"H1|H2|H3\nV1|V2|V3"}]}]}

accentColor: #00e5ff=electric/tech, #ff6b00=mechanical, #00ff88=general, #ffd600=caution, #b060ff=software
4-7 steps. Step 1=tools/materials. Last=testing/verify. Every step needs checklist 4-8 items. Add warn for risks. At least one table. Extract specific specs from description and attached files.`;

// ── GENERATE ───────────────────────────────────────────────────────────────
app.post('/api/generate', (req, res) => {
  const apiKey = req.headers['x-api-key'] || process.env.ANTHROPIC_API_KEY;
  const { prompt, files = [] } = req.body;
  if (!apiKey) return res.status(400).json({ error: 'No API key. Set ANTHROPIC_API_KEY on server.' });
  if (!prompt?.trim()) return res.status(400).json({ error: 'No prompt.' });

  const content = [];
  for (const f of files) {
    try {
      const b64 = f.dataUrl.split(',')[1];
      if (f.isImage) content.push({ type:'image', source:{type:'base64',media_type:f.mime,data:b64} });
      else if (f.mime==='application/pdf') content.push({ type:'document', source:{type:'base64',media_type:'application/pdf',data:b64} });
      else content.push({ type:'text', text:`[File:${f.name}]\n${Buffer.from(b64,'base64').toString('utf8')}` });
    } catch(e) {}
  }
  content.push({ type:'text', text:`Generate a complete guide for: ${prompt}` });

  const payload = JSON.stringify({ model:'claude-opus-4-5', max_tokens:4000, system:SYSTEM_PROMPT, messages:[{role:'user',content}] });
  const opts = { hostname:'api.anthropic.com', path:'/v1/messages', method:'POST',
    headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),'x-api-key':apiKey,'anthropic-version':'2023-06-01'} };

  const r = https.request(opts, apiRes => {
    let data='';
    apiRes.on('data', c => data+=c);
    apiRes.on('end', () => {
      try {
        const parsed = JSON.parse(data);
        if (apiRes.statusCode !== 200) return res.status(apiRes.statusCode).json({ error: parsed.error?.message||`API ${apiRes.statusCode}` });
        let raw='';
        if (Array.isArray(parsed.content)) for (const b of parsed.content) if (b.type==='text') raw+=b.text;
        if (!raw.trim()) return res.status(500).json({ error:'Empty API response.' });
        let js = raw.trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```\s*$/,'').trim();
        const a=js.indexOf('{'), b=js.lastIndexOf('}');
        if (a===-1||b===-1) return res.status(500).json({ error:'No JSON in response.' });
        let guide; try { guide=JSON.parse(js.slice(a,b+1)); } catch(e) { return res.status(500).json({error:`Parse: ${e.message}`}); }
        if (!guide.title||!Array.isArray(guide.steps)||!guide.steps.length) return res.status(500).json({error:'Invalid guide structure.'});
        res.json({ guide });
      } catch(e) { res.status(500).json({error:`Server: ${e.message}`}); }
    });
  });
  r.on('error', e => res.status(500).json({error:`Network: ${e.message}`}));
  r.write(payload); r.end();
});

// ── SUGGEST ────────────────────────────────────────────────────────────────
app.post('/api/suggest', (req, res) => {
  const apiKey = process.env.ANTHROPIC_API_KEY;
  const { topics=[] } = req.body;
  if (!apiKey||!topics.length) return res.json({suggestions:[]});
  const payload = JSON.stringify({ model:'claude-haiku-4-5', max_tokens:120,
    messages:[{role:'user',content:`Past guides: ${topics.join(', ')}. Suggest 5 different related guide ideas not yet done. Reply ONLY with JSON array of 5 short strings max 5 words each.`}] });
  const opts = { hostname:'api.anthropic.com', path:'/v1/messages', method:'POST',
    headers:{'Content-Type':'application/json','Content-Length':Buffer.byteLength(payload),'x-api-key':apiKey,'anthropic-version':'2023-06-01'} };
  const r = https.request(opts, apiRes => {
    let data=''; apiRes.on('data',c=>data+=c);
    apiRes.on('end',()=>{
      try {
        let txt=(JSON.parse(data).content?.[0]?.text||'').trim().replace(/^```(?:json)?\s*/i,'').replace(/\s*```\s*$/,'').trim();
        const a=txt.indexOf('['),b=txt.lastIndexOf(']');
        if(a===-1||b===-1) return res.json({suggestions:[]});
        const s=JSON.parse(txt.slice(a,b+1));
        res.json({suggestions:Array.isArray(s)?s:[]});
      } catch(e){res.json({suggestions:[]});}
    });
  });
  r.on('error',()=>res.json({suggestions:[]})); r.write(payload); r.end();
});

// Share view route — serves the SPA which reads the ID from the URL
app.get('/share/:id', (req, res) => res.sendFile(path.join(__dirname,'public','index.html')));
app.get('/{*path}', (req, res) => res.sendFile(path.join(__dirname,'public','index.html')));

const PORT = process.env.PORT||3000;
app.listen(PORT, ()=>console.log(`Guide Builder v5 running at http://localhost:${PORT}`));
