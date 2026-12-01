const MAX_BODY = 200 * 1024;
const hits = new Map();
function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((time) => now - time < 60000);
  list.push(now); hits.set(ip, list);
  return list.length > (Number(process.env.REQUESTS_PER_MINUTE) || 20);
}
function send(res, text) {
  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform' });
  res.write('data: ' + JSON.stringify({ d: text, fallback: false }) + '\n\n');
  res.write('data: ' + JSON.stringify({ done: true, fallback: false }) + '\n\n');
  res.end();
}
module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'Metode tidak didukung.' });
  if (limited(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'x')) return res.status(429).json({ error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  const prompt = req.body && typeof req.body.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_BODY) return res.status(400).json({ error: 'Prompt tidak valid atau terlalu panjang.' });
  const key = (process.env.GEMINI_API_KEY || '').trim();
  if (!key) return res.status(503).json({ config: true, error: 'GEMINI_API_KEY belum diatur di Vercel.' });
  const model = process.env.GEMINI_MODEL || 'gemini-2.5-flash';
  try {
    const upstream = await fetch('https://generativelanguage.googleapis.com/v1beta/models/' + encodeURIComponent(model) + ':generateContent', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify({ contents: [{ role: 'user', parts: [{ text: prompt }] }] })
    });
    const data = await upstream.json();
    if (!upstream.ok) {
      const detail = data && data.error && data.error.message ? data.error.message : 'Gemini menolak permintaan.';
      return res.status(upstream.status === 429 ? 429 : 502).json({ config: upstream.status === 400 || upstream.status === 401, error: detail });
    }
    const parts = (((data.candidates || [])[0] || {}).content || {}).parts || [];
    const output = parts.map((part) => part.text || '').join('').trim();
    if (!output) return res.status(502).json({ error: 'Gemini tidak mengembalikan teks.' });
    return send(res, output);
  } catch (error) {
    return res.status(502).json({ error: 'Gagal terhubung ke Gemini.' });
  }
};
