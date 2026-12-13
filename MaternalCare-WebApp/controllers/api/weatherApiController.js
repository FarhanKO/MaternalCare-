const weatherModel = require('../../models/weatherModel');

/** Current weather for coordinates she chose to share; rounded before they leave the server. */
exports.current = async (req, res, next) => {
  const lat = Number(req.query.lat);
  const lng = Number(req.query.lng);
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) {
    return res.status(400).json({ error: 'lat and lng are required' });
  }
  try {
    const data = await weatherModel.current(lat, lng);
    res.setHeader('Cache-Control', 'private, max-age=600');
    res.json({ data });
  } catch (err) {
    // weather is a nicety: say it is unavailable rather than failing loudly
    if (err.name === 'TimeoutError' || /provider/i.test(err.message)) {
      return res.status(503).json({ error: 'Weather is unavailable right now' });
    }
    next(err);
  }
};
