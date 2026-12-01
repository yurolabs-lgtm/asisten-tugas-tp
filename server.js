// Server kecil untuk Asisten Tugas TP. Tanpa dependensi, butuh Node 18 atau lebih baru.
// Menyajikan public/index.html dan meneruskan permintaan ke API Claude dengan streaming.
const http = require('http');
const fs = require('fs');
const path = require('path');

// Baca .env sederhana (KEY=VALUE per baris)
try {
  fs.readFileSync(path.join(__dirname, '.env'), 'utf8').split(/\r?\n/).forEach((line) => {
    const m = line.match(/^\s*([A-Z_][A-Z0-9_]*)\s*=\s*(.*?)\s*$/);
    if (m && process.env[m[1]] === undefined) process.env[m[1]] = m[2].replace(/^["']|["']$/g, '');
  });
} catch (e) { /* .env tidak wajib bila variabel sudah diset di lingkungan */ }

const PORT = Number(process.env.PORT) || 3000;
// Lokal tetap aman di localhost; Render/hosting mengisi HOST=0.0.0.0 lewat render.yaml.
const HOST = process.env.HOST || '127.0.0.1';
const KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const AUTH_HEADERS = KEY.startsWith('sk-ant-usr-')
  ? { Authorization: `Bearer ${KEY}` }
  : { 'x-api-key': KEY };
const MODEL = process.env.MODEL || 'claude-sonnet-5';
const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const MAX_TOKENS = Number(process.env.MAX_TOKENS) || 12000;
const ACCESS_CODE = process.env.ACCESS_CODE || '';
const MAX_BODY = 200 * 1024;
const PER_MINUTE = Number(process.env.REQUESTS_PER_MINUTE) || 20;

const hits = new Map(); // pembatas laju sederhana per alamat
function limited(ip) {
  const now = Date.now();
  const arr = (hits.get(ip) || []).filter((t) => now - t < 60000);
  arr.push(now); hits.set(ip, arr);
  return arr.length > PER_MINUTE;
}

function json(res, code, obj) {
  res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(obj));
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let size = 0; const chunks = [];
    req.on('data', (c) => { size += c.length; if (size > MAX_BODY) { reject(new Error('too_large')); req.destroy(); } else chunks.push(c); });
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

async function generate(req, res) {
  if (!KEY) return json(res, 500, { config: true, error: 'Kunci API belum diisi. Isi ANTHROPIC_API_KEY di file .env lalu jalankan ulang server.' });
  if (ACCESS_CODE && req.headers['x-access-code'] !== ACCESS_CODE) return json(res, 401, { error: 'Kode akses salah.' });
  if (limited(req.socket.remoteAddress || 'x')) return json(res, 429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });

  let prompt;
  try {
    const body = JSON.parse(await readBody(req));
    prompt = typeof body.prompt === 'string' ? body.prompt : '';
  } catch (e) { return json(res, 400, { error: 'Permintaan tidak valid.' }); }
  if (!prompt.trim()) return json(res, 400, { error: 'Prompt kosong.' });

  const ctl = new AbortController();
  res.on('close', () => ctl.abort()); // tombol Berhenti di browser menghentikan panggilan ke API

  let up;
  try {
    up = await fetch(BASE + '/v1/messages', {
      method: 'POST',
      signal: ctl.signal,
      headers: { 'content-type': 'application/json', ...AUTH_HEADERS, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({ model: MODEL, max_tokens: MAX_TOKENS, stream: true, messages: [{ role: 'user', content: prompt }] })
    });
  } catch (e) {
    if (ctl.signal.aborted) return;
    return json(res, 502, { error: 'Tidak bisa terhubung ke API Claude.' });
  }
  if (!up.ok) {
    let msg = 'API Claude menolak permintaan (' + up.status + ').';
    try { const j = await up.json(); if (j && j.error && j.error.message) msg += ' ' + j.error.message; } catch (e) {}
    const code = up.status === 401 ? 401 : up.status === 429 ? 429 : up.status === 403 ? 403 : 502;
    return json(res, code, { config: up.status === 401 || up.status === 403, error: msg });
  }

  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache', 'X-Accel-Buffering': 'no' });
  const send = (o) => res.write('data: ' + JSON.stringify(o) + '\n\n');
  let truncated = false, buf = '';
  const dec = new TextDecoder();
  try {
    for await (const chunk of up.body) {
      buf += dec.decode(chunk, { stream: true });
      const events = buf.split('\n\n'); buf = events.pop();
      for (const ev of events) {
        const line = ev.split('\n').find((l) => l.startsWith('data: '));
        if (!line) continue;
        let m; try { m = JSON.parse(line.slice(6)); } catch (e) { continue; }
        if (m.type === 'content_block_delta' && m.delta && m.delta.type === 'text_delta') send({ d: m.delta.text });
        else if (m.type === 'message_delta' && m.delta && m.delta.stop_reason === 'max_tokens') truncated = true;
        else if (m.type === 'error') { send({ error: (m.error && m.error.message) || 'Gangguan dari API Claude.' }); }
      }
    }
    send({ done: true, truncated });
  } catch (e) {
    if (!ctl.signal.aborted) send({ error: 'Aliran terputus di tengah proses.' });
  }
  res.end();
}

const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.png': 'image/png', '.svg': 'image/svg+xml' };

const server = http.createServer(async (req, res) => {
  try {
    const url = new URL(req.url, 'http://x');
    if (req.method === 'POST' && url.pathname === '/api/generate') return await generate(req, res);
    if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, { needsCode: !!ACCESS_CODE, ready: !!KEY });
    if (req.method !== 'GET') return json(res, 405, { error: 'Metode tidak didukung.' });
    const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\/+/, '');
    const file = path.join(__dirname, 'public', rel);
    if (!file.startsWith(path.join(__dirname, 'public') + path.sep)) return json(res, 403, { error: 'Dilarang.' });
    fs.readFile(file, (err, data) => {
      if (err) return json(res, 404, { error: 'Tidak ditemukan.' });
      res.writeHead(200, { 'Content-Type': TYPES[path.extname(file)] || 'application/octet-stream' });
      res.end(data);
    });
  } catch (e) {
    if (!res.headersSent) json(res, 500, { error: 'Kesalahan server.' }); else res.end();
  }
});

server.listen(PORT, HOST, () => {
  console.log('Asisten Tugas TP berjalan di http://' + (HOST === '0.0.0.0' ? 'localhost' : HOST) + ':' + PORT);
  if (!KEY) console.log('Peringatan: ANTHROPIC_API_KEY belum diisi. Salin .env.example menjadi .env lalu isi kuncinya.');
});
