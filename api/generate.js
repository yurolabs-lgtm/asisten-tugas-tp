const MAX_BODY = 200 * 1024;
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((time) => now - time < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > (Number(process.env.REQUESTS_PER_MINUTE) || 20);
}

function draft(prompt) {
  const found = prompt.match(/judul[^:]*:\s*([^\n]+)/i);
  const title = (found && found[1] || 'Topik tugas Anda').trim();
  return '# ' + title + '\n\n## Pendahuluan\n\n### Latar Belakang\nPembahasan ini menguraikan konsep, penerapan, dan manfaat ' + title + ' dalam konteks pembelajaran. Topik ini penting dikaji karena menghubungkan teori dengan praktik secara sistematis.\n\n### Rumusan Masalah\n1. Apa konsep utama yang berkaitan dengan topik tersebut?\n2. Bagaimana penerapannya dalam pembelajaran?\n3. Apa manfaat dan kendalanya?\n\n### Tujuan\nTulisan ini bertujuan menjelaskan konsep, contoh penerapan, manfaat, dan kendala topik yang dibahas.\n\n## Pembahasan\nTopik ini dapat dianalisis melalui landasan teori, penerapan, dan evaluasi. Langkah praktisnya meliputi analisis kebutuhan, perancangan kegiatan, pelaksanaan strategi, dan evaluasi hasil. Pendekatan tersebut membuat proses pembelajaran lebih terarah dan dapat diperbaiki secara berkelanjutan.\n\n## Penutup\n\n### Kesimpulan\n' + title + ' relevan dipelajari karena menghubungkan konsep teoritis dengan kebutuhan praktik. Penerapan yang baik memerlukan perencanaan, pelaksanaan, dan evaluasi berkelanjutan.\n\n### Saran\nLengkapi tulisan ini dengan sumber ilmiah, data lapangan, dan contoh yang sesuai dengan instruksi dosen.\n\n## Daftar Pustaka\nTambahkan minimal tiga sumber ilmiah terbaru sesuai format sitasi dosen.';
}

function send(res, text) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' });
  res.write('data: ' + JSON.stringify({ d: text, fallback: true }) + '\\n\\n');
  res.write('data: ' + JSON.stringify({ done: true, fallback: true }) + '\\n\\n');
  res.end();
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metode tidak didukung.' });
  if (limited(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'x')) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  }
  const prompt = req.body && typeof req.body.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_BODY) return res.status(400).json({ error: 'Prompt tidak valid atau terlalu panjang.' });
  return send(res, draft(prompt));
};
