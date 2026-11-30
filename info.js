module.exports = function handler(req, res) {
  res.status(200).json({
    needsCode: Boolean(process.env.ACCESS_CODE),
    ready: Boolean(process.env.ANTHROPIC_API_KEY)
  });
};
