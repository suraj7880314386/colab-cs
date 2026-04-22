// /api/config.js
// Vercel serverless function that returns Firebase Web SDK config
// from environment variables. This keeps secrets out of the Git repo.
//
// Environment variables to set in Vercel dashboard:
//   FIREBASE_API_KEY
//   FIREBASE_AUTH_DOMAIN
//   FIREBASE_DATABASE_URL       (required — the Realtime DB URL)
//   FIREBASE_PROJECT_ID
//   FIREBASE_STORAGE_BUCKET
//   FIREBASE_MESSAGING_SENDER_ID
//   FIREBASE_APP_ID
//
// Note: Firebase Web SDK config is *not* secret — it's designed to be
// public and embedded in client code. Real security comes from Firebase
// Security Rules. But we still load it from env so you don't have to
// edit source code to change projects, and so the same repo can power
// multiple deployments.

module.exports = (req, res) => {
  // Light CORS so you can also fetch from other origins if needed
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Cache-Control', 'public, max-age=300'); // 5 min edge cache

  const cfg = {
    apiKey:            process.env.FIREBASE_API_KEY            || '',
    authDomain:        process.env.FIREBASE_AUTH_DOMAIN        || '',
    databaseURL:       process.env.FIREBASE_DATABASE_URL       || '',
    projectId:         process.env.FIREBASE_PROJECT_ID         || '',
    storageBucket:     process.env.FIREBASE_STORAGE_BUCKET     || '',
    messagingSenderId: process.env.FIREBASE_MESSAGING_SENDER_ID || '',
    appId:             process.env.FIREBASE_APP_ID             || '',
  };

  // If critical values missing, return empty object — client falls back to mock mode.
  if (!cfg.apiKey || !cfg.databaseURL) {
    return res.status(200).json({});
  }

  res.status(200).json(cfg);
};
