function normalizeUrl(rawUrl) {
  let clean = rawUrl.trim();
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.includes('instagram.com')) {
      // Remove tracking params like ?igsh= or ?utm_source= that break autolink on posts/stories
      parsed.search = '';
      clean = parsed.toString().replace(/\/$/, '');
    }
  } catch {
    // Keep original if URL parsing fails
  }
  return clean;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'Media URL is required' });
  }

  const envKeys = process.env.RAPIDAPI_KEYS
    ? process.env.RAPIDAPI_KEYS.split(',').map((k) => k.trim()).filter(Boolean)
    : [
        '924045c884msh0d662604466b4cfp1efc32jsn85195d2d7f4a',
        'd9e480d16amsh68a8d05b9bee6dap12fa52jsndc95d9598956',
        '8509bd0262msh8fb734abef7f8f9p14d644jsn5e96d851f2ef',
        '411f70fe4bmsh20016b35e839f9dp108774jsn0984f2fdb533',
        '8ce8e83701msh89349c116a381d2p119731jsn3d24def90155',
      ];

  const cleanUrl = normalizeUrl(url);
  const shuffledKeys = [...envKeys].sort(() => Math.random() - 0.5);

  let lastError = 'Could not process link. Ensure the Instagram account/post is public.';

  for (const selectedKey of shuffledKeys.slice(0, 3)) {
    try {
      const apiRes = await fetch(
        'https://social-download-all-in-one.p.rapidapi.com/v1/social/autolink',
        {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-rapidapi-host': 'social-download-all-in-one.p.rapidapi.com',
            'x-rapidapi-key': selectedKey,
          },
          body: JSON.stringify({ url: cleanUrl }),
        }
      );

      const data = await apiRes.json();

      if (data.error === true) {
        lastError =
          data.message ||
          'Private account or expired story. Only public Posts, Reels, Stories & Highlights are supported.';
        continue;
      }

      if (data.message && (!data.medias || data.medias.length === 0)) {
        lastError = `API Busy: ${data.message}`;
        continue;
      }

      return res.status(200).json(data);
    } catch (err) {
      lastError = 'Connection Error: ' + err.message;
    }
  }

  return res.status(400).json({ error: lastError });
}