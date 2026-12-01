const MAX_BODY = 200 * 1024;
const hits = new Map();
const FREE_FALLBACK = process.env.FREE_FALLBACK !== 'false';

function fallbackText(prompt) {
  const match = prompt.match(/judul[^:]*:\s*([^\n]+)/i);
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
Topik ini dapat dianalisis melalui landasan teori, penerapan, dan evaluasi. Lengkapi bagian ini dengan sumber ilmiah, data, dan contoh yang relevan dengan tugas Anda.

## Penutup
### Kesimpulan
${title} relevan dipelajari karena menghubungkan teori dengan praktik pembelajaran.

### Saran
Lengkapi tulisan dengan sumber ilmiah dan contoh sesuai instruksi dosen.

## Daftar Pustaka
Tambahkan sumber ilmiah sesuai format sitasi yang diminta dosen.`;
}

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((time) => now - time < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > (Number(process.env.REQUESTS_PER_MINUTE) || 20);
}

function send(res, text, fallback = false) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  res.write('data: ' + JSON.stringify({ d: text, fallback }) + '\\n\\n');
  res.write('data: ' + JSON.stringify({ done: true, fallback }) + '\\n\\n');
  res.end();
}

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metode tidak didukung.' });
  if (limited(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'x')) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  }
  const prompt = req.body && typeof req.body.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_BODY) return res.status(400).json({ error: 'Prompt tidak valid atau terlalu panjang.' });

  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return res.status(503).json({ config: true, error: 'GEMINI_API_KEY belum diatur di Vercel.' });

  const model = process.env.GEMINI_MODEL || 'gemini-3.8-flash';
  const endpoint = 'https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent';
  let lastStatus = 502;
  let lastMessage = 'Gemini sedang sibuk.';

  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const upstream = await fetch(endpoint, {
        method: 'POST',
        headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
        body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] })
      });
      const data = await upstream.json();
      if (upstream.ok) {
        const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
        const output = parts.map((part) => part.text || '').join('').trim();
        if (output) return send(res, output, false);
        lastMessage = 'Gemini tidak mengembalikan teks.';
        lastStatus = 502;
        break;
      }
      lastStatus = upstream.status;
      lastMessage = data && data.error && data.error.message ? data.error.message : 'Gemini menolak permintaan.';
      if (![429, 500, 502, 503, 504].includes(upstream.status)) break;
      if (attempt < 2) await wait(800 * (attempt + 1));
    } catch (error) {
      lastMessage = 'Gagal terhubung ke Gemini.';
      if (attempt < 2) await wait(800 * (attempt + 1));
    }
  }

  if (FREE_FALLBACK && [429, 500, 502, 503, 504].includes(lastStatus)) return send(res, fallbackText(prompt), true);
  return res.status(lastStatus === 429 ? 429 : 502).json({ error: lastMessage });
};
