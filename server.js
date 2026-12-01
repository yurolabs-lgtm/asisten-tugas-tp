const http = require('http');
const fs = require('fs');
const path = require('path');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml'};
function draft(prompt) {
        const title = ((prompt.match(/(?:^|\n)Judul atau topik:\s*([^\n]+)/i) || [])[1] || 'Topik tugas Anda').trim();
  return '# ' + title + '\n\n## Pendahuluan\n\nPembahasan mengenai ' + title + ' dalam konteks pembelajaran.\n\n## Pembahasan\n\nTopik ini dapat dianalisis melalui landasan teori, penerapan, dan evaluasi.\n\n## Penutup\n\nKesimpulan dan saran perlu dilengkapi dengan sumber ilmiah yang relevan.\n\n## Daftar Pustaka\nTambahkan sumber ilmiah sesuai format sitasi dosen.'
}
function readBody(req) {
  return new Promise((resolve) => {
    const chunks = [];
    req.on('data', (chunk) => chunks.push(chunk));
    req.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
  });
}
http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://localhost');
  if (req.method === 'GET' && url.pathname === '/api/info') {
    res.writeHead(200, {'Content-Type':'application/json'});
    return res.end(JSON.stringify({ready:true, fallback:true}));
  }
  if (req.method === 'POST' && url.pathname === '/api/generate') {
    let prompt = '';
    try { prompt = JSON.parse(await readBody(req)).prompt || ''; } catch (e) {}
    if (!prompt.trim()) {
      res.writeHead(400, {'Content-Type':'application/json'});
      return res.end(JSON.stringify({error:'Prompt kosong.'}));
    }
    res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-cache'});
        res.write('data: ' + JSON.stringify({d:draft(prompt), fallback:true}) + String.fromCharCode(10,10));
        res.write('data: ' + JSON.stringify({done:true, fallback:true}) + String.fromCharCode(10,10));
    return res.end();
  }
  if (req.method !== 'GET') {
    res.writeHead(405, {'Content-Type':'application/json'});
    return res.end(JSON.stringify({error:'Metode tidak didukung.'}));
  }
  const name = url.pathname === '/' ? 'index.html' : url.pathname.slice(1);
  const file = path.join(__dirname, 'public', name);
  if (!file.startsWith(path.join(__dirname, 'public') + path.sep)) {
    res.writeHead(403);
    return res.end('Dilarang.');
  }
  fs.readFile(file, (error, data) => {
    if (error) {
      res.writeHead(404);
      return res.end('Tidak ditemukan.');
    }
    res.writeHead(200, {'Content-Type':types[path.extname(file)] || 'application/octet-stream'});
    res.end(data);
  });
}).listen(port, host);
