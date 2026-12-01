const http = require('http');
const fs = require('fs');
const path = require('path');

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const key = (process.env.GEMINI_API_KEY || '').trim();
const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
const nl = String.fromCharCode(10);
const types = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function json(res, status, value) {
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8' });
  res.end(JSON.stringify(value));
}

function body(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
    req.on('error', reject);
  });
}

function fallbackText(prompt) {
  const match = prompt.match(/Judul atau topik:\s*([^\n]+)/i);
  const title = (match && match[1] ? match[1] : 'Topik tugas Anda').trim();
  return `# ${title}

## Pendahuluan
### Latar Belakang
Pembahasan ini menguraikan konsep, penerapan, dan manfaat ${title} dalam konteks pembelajaran.

### Rumusan Masalah
1. Apa konsep utama yang berkaitan dengan topik tersebut?
2. Bagaimana penerapannya dalam pembelajaran?
3. Apa manfaat dan kendala yang perlu diperhatikan?

### Tujuan
Tulisan ini bertujuan menjelaskan konsep utama, penerapan, serta manfaat topik yang dibahas.

## Pembahasan
Topik ini dapat dianalisis melalui landasan teori, penerapan, dan evaluasi. Lengkapi dengan sumber ilmiah, data, dan contoh yang sesuai dengan tugas Anda.

## Penutup
### Kesimpulan
${title} relevan dipelajari karena menghubungkan teori dengan praktik pembelajaran.

### Saran
Lengkapi tulisan dengan sumber ilmiah dan contoh sesuai instruksi dosen.

## Daftar Pustaka
Tambahkan sumber ilmiah sesuai format sitasi yang diminta dosen.`;
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function generateText(prompt) {
  if (!key) return { text: fallbackText(prompt), fallback: true };
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  let lastError = 'Gemini sedang sibuk.';
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({
          contents: [{ role: 'user', parts: [{ text: prompt }] }],
          generationConfig: { temperature: 0.7, maxOutputTokens: 8192 }
        })
      });
      const data = await upstream.json();
      if (upstream.ok) {
        const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        const text = parts.map((part) => part.text || '').join('').trim();
        if (text) return { text, fallback: false };
        lastError = 'Gemini mengembalikan jawaban kosong.';
      } else {
        lastError = data && data.error && data.error.message ? data.error.message : 'Gemini menolak permintaan.';
      }
    } catch (error) {
      lastError = error.message || 'Gagal terhubung ke Gemini.';
    }
    if (attempt < 2) await wait(800 * (attempt + 1));
  }
  return { text: fallbackText(prompt), fallback: true, reason: lastError };
}

http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');

  if (req.method === 'GET' && url.pathname === '/api/info') {
    return json(res, 200, { ready: true, gemini: Boolean(key), fallback: !key, model });
  }

  if (req.method === 'POST' && url.pathname === '/api/generate') {
    let prompt = '';
    try {
      prompt = JSON.parse(await body(req)).prompt || '';
    } catch (error) {
      return json(res, 400, { error: 'Permintaan tidak valid.' });
    }
    if (!prompt.trim()) return json(res, 400, { error: 'Prompt kosong.' });
    const result = await generateText(prompt);
    res.writeHead(200, {
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform'
    });
    res.write('data: ' + JSON.stringify({ d: result.text, fallback: result.fallback }) + nl + nl);
    res.write('data: ' + JSON.stringify({ done: true, fallback: result.fallback }) + nl + nl);
    return res.end();
  }

  if (req.method !== 'GET') return json(res, 405, { error: 'Metode tidak didukung.' });

  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const publicRoot = path.join(__dirname, 'public');
  const file = path.join(publicRoot, name);
  if (!file.startsWith(publicRoot + path.sep)) return res.end('Dilarang.');
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404);
      return res.end('Tidak ditemukan.');
    }
    res.writeHead(200, { 'Content-Type': types[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(port, host);
