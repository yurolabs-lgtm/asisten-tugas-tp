module.exports = function handler(req, res) {
  const key = (process.env.GEMINI_API_KEY || '').trim();
  res.status(200).json({
    needsCode: Boolean(process.env.ACCESS_CODE),
    ready: Boolean(key),
    gemini: Boolean(key),
    fallback: !key,
    model: process.env.GEMINI_MODEL || 'gemini-2.5-flash'
  });
};
