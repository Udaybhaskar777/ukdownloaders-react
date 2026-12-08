function normalizeUrl(rawUrl) {
  let clean = rawUrl.trim();
  try {
    const parsed = new URL(clean);
    if (parsed.hostname.includes('instagram.com')) {
      parsed.search = '';
      clean = parsed.toString().replace(/\/$/, '');
    }
  } catch {
    // Keep original
  }
  return clean;
}

// Zero-key direct fallback for single public Instagram posts/reels
async function tryDirectInstaEmbed(cleanUrl) {
  const match = cleanUrl.match(/instagram\.com\/(?:p|reel|reels)\/([A-Za-z0-9_-]+)/i);
  if (!match) return null;

  try {
    const embedUrl = `https://www.instagram.com/p/${match[1]}/embed/captioned/`;
    const res = await fetch(embedUrl, {
      headers: {
        'User-Agent':
          'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/124.0.0.0 Safari/537.36',
      },
    });
    if (!res.ok) return null;
    const html = await res.text();

    // Skip if it's a carousel (let RapidAPI fetch all slides)
    if (html.includes('Sidecar') || html.includes('is_sidecar":true')) return null;

    const videoMatch = html.match(/"video_url":"([^"]+)"/);
    const imgMatch = html.match(/class="EmbeddedMediaImage"[^>]+src="([^"]+)"/);

    if (videoMatch?.[1]) {
      const videoUrl = JSON.parse(`"${videoMatch[1]}"`);
      const thumbUrl = imgMatch?.[1] ? imgMatch[1].replace(/&amp;/g, '&') : '';
      return {
        title: 'Instagram Reel / Video',
        thumbnail: thumbUrl,
        medias: [{ url: videoUrl, quality: 'HD MP4', extension: 'mp4', type: 'video' }],
      };
    }

    if (imgMatch?.[1]) {
      const photoUrl = imgMatch[1].replace(/&amp;/g, '&');
      return {
        title: 'Instagram Photo Post',
        thumbnail: photoUrl,
        medias: [{ url: photoUrl, quality: 'Original JPG', extension: 'jpg', type: 'image' }],
      };
    }
  } catch {
    return null;
  }
  return null;
}

export default async function handler(req, res) {
  if (req.method !== 'POST') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  const { url } = req.body;
  if (!url) {
    return res.status(400).json({ error: 'Media URL is required' });
  }

  const cleanUrl = normalizeUrl(url);

  // 1. Try zero-key extraction first for single public IG posts/reels
  if (cleanUrl.includes('instagram.com')) {
    const freeResult = await tryDirectInstaEmbed(cleanUrl);
    if (freeResult) {
      return res.status(200).json(freeResult);
    }
  }

  // 2. Use rotated RapidAPI keys for Carousels, Stories, Highlights, YouTube, X, etc.
  const envKeys = process.env.RAPIDAPI_KEYS
    ? process.env.RAPIDAPI_KEYS.split(',').map((k) => k.trim()).filter(Boolean)
    : [
        '924045c884msh0d662604466b4cfp1efc32jsn85195d2d7f4a',
        'd9e480d16amsh68a8d05b9bee6dap12fa52jsndc95d9598956',
        '8509bd0262msh8fb734abef7f8f9p14d644jsn5e96d851f2ef',
        '411f70fe4bmsh20016b35e839f9dp108774jsn0984f2fdb533',
        '8ce8e83701msh89349c116a381d2p119731jsn3d24def90155',
      ];

  const shuffledKeys = [...envKeys].sort(() => Math.random() - 0.5);
  let lastError = 'Could not process link. Ensure the account/post is public.';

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