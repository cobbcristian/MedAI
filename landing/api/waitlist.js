// POST /api/waitlist  -> stores one JSON record per email in a PRIVATE Vercel Blob store.
// Free-tier friendly, no database needed. Records are keyed by sha256(email) so repeat
// signups update the same record instead of duplicating.
const crypto = require('crypto');
const { put } = require('@vercel/blob');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TIERS = ['not-sure', 'basic', 'plus', 'complete', 'premier'];

function clean(v, max) {
  return String(v == null ? '' : v).replace(/[\u0000-\u001f\u007f]/g, ' ').trim().slice(0, max);
}

module.exports = async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'POST') {
    res.setHeader('Allow', 'POST');
    return res.status(405).json({ ok: false, error: 'Method not allowed' });
  }

  let body = req.body;
  if (typeof body === 'string') {
    try { body = JSON.parse(body); } catch (e) { body = {}; }
  }
  body = body || {};

  // Honeypot: real users never fill this hidden field. Pretend success to bots.
  if (clean(body.website, 200)) return res.status(200).json({ ok: true });

  const email = clean(body.email, 254).toLowerCase();
  if (!EMAIL_RE.test(email)) {
    return res.status(400).json({ ok: false, error: 'Please enter a valid email address.' });
  }
  if (body.consent !== true) {
    return res.status(400).json({ ok: false, error: 'Please confirm you agree to receive launch updates.' });
  }

  const tier = TIERS.includes(body.tier) ? body.tier : 'not-sure';
  const record = {
    email,
    firstName: clean(body.firstName, 60),
    state: clean(body.state, 2).toUpperCase(),
    interestedTier: tier,
    consent: true,
    consentText: 'Agreed to receive MedAI launch updates; may unsubscribe at any time.',
    source: clean(body.source, 80) || 'landing',
    createdAt: new Date().toISOString(),
    userAgent: clean(req.headers['user-agent'], 200),
  };

  try {
    const key = crypto.createHash('sha256').update(email).digest('hex').slice(0, 32);
    await put(`waitlist/${key}.json`, JSON.stringify(record), {
      access: 'private',
      contentType: 'application/json',
      addRandomSuffix: false,
      allowOverwrite: true,
    });
    return res.status(200).json({ ok: true });
  } catch (err) {
    console.error('waitlist store error', err && err.message);
    return res.status(500).json({ ok: false, error: 'Something went wrong. Please try again in a minute.' });
  }
};
