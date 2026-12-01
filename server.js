const http = require('http');
const fs = require('fs');
const path = require('path');
const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const types = {'.html':'text/html; charset=utf-8', '.js':'text/javascript; charset=utf-8', '.css':'text/css; charset=utf-8', '.png':'image/png', '.svg':'image/svg+xml'};

function draft(prompt) {
  const title = ((prompt.split('Judul atau topik tugas:')[1] || '').split('\n')[0] || 'Topik tugas Anda').trim();
  return '# ' + title + '\n\n## Pendahuluan\n\n### Latar Belakang\nPembahasan ini menguraikan konsep, penerapan, dan manfaat ' + title + ' dalam konteks pembelajaran. Topik ini penting dikaji karena menghubungkan teori dengan praktik secara sistematis.\n\n### Rumusan Masalah\n1. Apa konsep utama yang berkaitan dengan topik tersebut?\n2. Bagaimana penerapannya dalam pembelajaran?\n3. Apa manfaat dan kendalanya?\n\n### Tujuan\nTulisan ini bertujuan menjelaskan konsep, contoh penerapan, manfaat, dan kendala topik yang dibahas.\n\n## Pembahasan\nTopik ini dapat dianalisis melalui landasan teori, penerapan, dan evaluasi. Langkah praktisnya meliputi analisis kebutuhan, perancangan kegiatan, pelaksanaan strategi, dan evaluasi hasil. Pendekatan tersebut membuat proses pembelajaran lebih terarah dan dapat diperbaiki secara berkelanjutan.\n\n## Penutup\n\n### Kesimpulan\n' + title + ' relevan dipelajari karena menghubungkan konsep teoritis dengan kebutuhan praktik.\n\n### Saran\nLengkapi tulisan ini dengan sumber ilmiah, data lapangan, dan contoh yang sesuai dengan instruksi dosen.\n\n## Daftar Pustaka\nTambahkan minimal tiga sumber ilmiah terbaru sesuai format sitasi dosen.';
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
  if (req.method === 'POST' && url.pathname === '/api/generate') {
    let prompt = '';
    try { prompt = JSON.parse(await readBody(req)).prompt || ''; } catch (e) {}
    if (!prompt.trim()) {
      res.writeHead(400, {'Content-Type':'application/json'});
      return res.end(JSON.stringify({error:'Prompt kosong.'}));
    }
    res.writeHead(200, {'Content-Type':'text/event-stream; charset=utf-8', 'Cache-Control':'no-cache'});
    res.write('data: ' + JSON.stringify({d:draft(prompt), fallback:true}) + '\\n\\n');
    res.write('data: ' + JSON.stringify({done:true, fallback:true}) + '\\n\\n');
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
