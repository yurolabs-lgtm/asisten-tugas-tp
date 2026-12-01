const http = require('http');
const fs = require('fs');
const path = require('path');

const PORT = Number(process.env.PORT) || 3000;
const HOST = process.env.HOST || '0.0.0.0';
const KEY = (process.env.ANTHROPIC_API_KEY || '').trim();
const MODEL = process.env.MODEL || 'claude-sonnet-5';
const BASE = (process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '');
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((t) => now - t < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > 20;
}
function json(res, code, value) {
  res.writeHead(code, {'Content-Type':'application/json; charset=utf-8'});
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
  const match = prompt.match(/judul[^:]*:\s*([^\\n]+)/i);
  const title = (match && match[1] || 'Topik tugas Anda').trim();
  return '# ' + title + '\n\n## Pendahuluan\n\n### Latar Belakang\nPembahasan ini menguraikan konsep, penerapan, dan manfaat ' + title + ' dalam konteks pembelajaran. Topik ini penting dikaji karena menghubungkan teori dengan praktik secara sistematis.\n\n### Rumusan Masalah\n1. Apa konsep utama yang berkaitan dengan topik tersebut?\n2. Bagaimana penerapannya dalam pembelajaran?\n3. Apa manfaat dan kendalanya?\n\n### Tujuan\nTulisan ini bertujuan menjelaskan konsep, contoh penerapan, manfaat, dan kendala yang berkaitan dengan topik yang dibahas.\n\n## Pembahasan\nTopik ini dapat dipahami melalui landasan teori, penerapan, dan evaluasi. Langkah yang dapat dilakukan adalah menganalisis kebutuhan, merancang kegiatan, melaksanakan strategi, lalu mengevaluasi hasil. Pendekatan tersebut perlu disesuaikan dengan tujuan, karakteristik peserta didik, sumber daya, dan konteks pembelajaran.\n\n## Penutup\n\n### Kesimpulan\n' + title + ' relevan dipelajari karena menghubungkan konsep teoritis dengan kebutuhan praktik. Penerapan yang baik memerlukan perencanaan, pelaksanaan, dan evaluasi berkelanjutan.\n\n### Saran\nLengkapi tulisan ini dengan sumber ilmiah, data lapangan, dan contoh yang sesuai dengan konteks tugas.\n\n## Daftar Pustaka\nTambahkan minimal tiga sumber ilmiah terbaru sesuai format sitasi dosen.';
}
function fallback(res, prompt) {
  res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-cache'});
  res.write('data: ' + JSON.stringify({d:fallbackText(prompt), fallback:true}) + '\\n\\n');
  res.write('data: ' + JSON.stringify({done:true, fallback:true}) + '\\n\\n');
  res.end();
}
async function generate(req, res) {
  if (limited(req.socket.remoteAddress || 'x')) return json(res, 429, {error:'Terlalu banyak permintaan. Coba lagi sebentar.'});
  let prompt = '';
  try { prompt = JSON.parse(await body(req)).prompt || ''; } catch (e) {}
  if (!prompt.trim()) return json(res, 400, {error:'Prompt kosong.'});
  if (!KEY) return fallback(res, prompt);

  const headers = KEY.startsWith('sk-ant-usr-')
    ? {Authorization:'Bearer ' + KEY}
    : {'x-api-key':KEY};
  let up;
  try {
    up = await fetch(BASE + '/v1/messages', {
      method:'POST',
      headers:{'content-type':'application/json', 'anthropic-version':'2023-06-01', ...headers},
      body:JSON.stringify({model:MODEL, max_tokens:12000, stream:true, messages:[{role:'user',content:prompt}]})
    });
  } catch (e) { return fallback(res, prompt); }
  if (!up.ok) return fallback(res, prompt);

  res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-cache'});
  const send = (value) => res.write('data: ' + JSON.stringify(value) + '\\n\\n');
  const decoder = new TextDecoder();
  let buffer = '';
  try {
    for await (const chunk of up.body) {
      buffer += decoder.decode(chunk, {stream:true});
      const events = buffer.split('\\n\\n');
      buffer = events.pop();
      for (const event of events) {
        const line = event.split('\\n').find((item) => item.startsWith('data: '));
        if (!line) continue;
        let item;
        try { item = JSON.parse(line.slice(6)); } catch (e) { continue; }
        if (item.type === 'content_block_delta' && item.delta && item.delta.type === 'text_delta') send({d:item.delta.text});
      }
    }
    send({done:true});
  } catch (e) {
    send({error:'Aliran terputus.'});
  }
  res.end();
}
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml'};
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'POST' && url.pathname === '/api/generate') return generate(req, res);
  if (req.method === 'GET' && url.pathname === '/api/info') return json(res, 200, {ready:true, fallback:true});
  if (req.method !== 'GET') return json(res, 405, {error:'Metode tidak didukung.'});
  const rel = url.pathname === '/' ? 'index.html' : decodeURIComponent(url.pathname).replace(/^\\/+/, '');
  const file = path.join(__dirname, 'public', rel);
  if (!file.startsWith(path.join(__dirname, 'public') + path.sep)) return json(res, 403, {error:'Dilarang.'});
  fs.readFile(file, (err, data) => {
    if (err) return json(res, 404, {error:'Tidak ditemukan.'});
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  });
}).listen(PORT, HOST);
