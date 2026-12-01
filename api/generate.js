const MAX_BODY = 200 * 1024;
const hits = new Map();

function limited(ip) {
  const now = Date.now();
  const list = (hits.get(ip) || []).filter((time) => now - time < 60000);
  list.push(now);
  hits.set(ip, list);
  return list.length > (Number(process.env.REQUESTS_PER_MINUTE) || 20);
}

function reply(res, status, body) {
  return res.status(status).json(body);
}

module.exports = async function handler(req, res) {
  if (req.method !== 'POST') return reply(res, 405, { error: 'Metode tidak didukung.' });
  if (!process.env.ANTHROPIC_API_KEY) {
    return reply(res, 500, { config: true, error: 'Kunci API belum diisi di Vercel Environment Variables.' });
  }
  if (process.env.ACCESS_CODE && req.headers['x-access-code'] !== process.env.ACCESS_CODE) {
    return reply(res, 401, { error: 'Kode akses salah.' });
  }
  if (limited(req.headers['x-forwarded-for'] || req.socket.remoteAddress || 'x')) {
    return reply(res, 429, { error: 'Terlalu banyak permintaan. Coba lagi sebentar.' });
  }

  const prompt = req.body && typeof req.body.prompt === 'string' ? req.body.prompt : '';
  if (!prompt.trim() || prompt.length > MAX_BODY) return reply(res, 400, { error: 'Prompt tidak valid atau terlalu panjang.' });

  const controller = new AbortController();
  req.on('close', () => controller.abort());
  const credential = process.env.ANTHROPIC_API_KEY;
  const authHeaders = credential.startsWith('sk-ant-usr-')
    ? { Authorization: `Bearer ${credential}` }
    : { 'x-api-key': credential };
  let upstream;
  try {
    upstream = await fetch((process.env.ANTHROPIC_BASE_URL || 'https://api.anthropic.com').replace(/\/$/, '') + '/v1/messages', {
      method: 'POST',
      signal: controller.signal,
      headers: { 'content-type': 'application/json', ...authHeaders, 'anthropic-version': '2023-06-01' },
      body: JSON.stringify({
        model: process.env.MODEL || 'claude-sonnet-5',
        max_tokens: Number(process.env.MAX_TOKENS) || 12000,
        stream: true,
        messages: [{ role: 'user', content: prompt }]
      })
    });
  } catch (error) {
    if (controller.signal.aborted) return;
    return reply(res, 502, { error: 'Tidak bisa terhubung ke API Claude.' });
  }
  if (!upstream.ok) {
    let message = 'API Claude menolak permintaan (' + upstream.status + ').';
    try { const data = await upstream.json(); if (data?.error?.message) message += ' ' + data.error.message; } catch (_) {}
    const code = upstream.status === 401 ? 401 : (upstream.status === 429 ? 429 : 502);
    return reply(res, code, { error: message });
  }

  res.writeHead(200, { 'Content-Type': 'text/event-stream; charset=utf-8', 'Cache-Control': 'no-cache, no-transform', 'X-Accel-Buffering': 'no' });
  const send = (data) => res.write('data: ' + JSON.stringify(data) + '\n\n');
  const decoder = new TextDecoder();
  let buffer = '';
  let truncated = false;
  try {
    for await (const chunk of upstream.body) {
      buffer += decoder.decode(chunk, { stream: true });
      const events = buffer.split('\n\n');
      buffer = events.pop();
      for (const event of events) {
        const line = event.split('\n').find((item) => item.startsWith('data: '));
        if (!line) continue;
        let data;
        try { data = JSON.parse(line.slice(6)); } catch (_) { continue; }
        if (data.type === 'content_block_delta' && data.delta?.type === 'text_delta') send({ d: data.delta.text });
        else if (data.type === 'message_delta' && data.delta?.stop_reason === 'max_tokens') truncated = true;
        else if (data.type === 'error') send({ error: data.error?.message || 'Gangguan dari API Claude.' });
      }
    }
    send({ done: true, truncated });
  } catch (error) {
    if (!controller.signal.aborted) send({ error: 'Aliran terputus di tengah proses.' });
  }
  res.end();
};
