const { getKnowledge } = require('../data/krishiBondhuKnowledge');

// In-app knowledge endpoint. Content is bundled and curated; no third-party scraping/API key.
exports.knowledge = async (req, res) => {
  const result = getKnowledge(req.query.crop || 'all');
  if (!result) return res.status(404).json({ message: 'Crop knowledge not found.' });
  res.set('Cache-Control', 'private, max-age=300');
  return res.json(result);
};
