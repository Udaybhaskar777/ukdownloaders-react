import { useState, useEffect } from 'react';
import { convertUrlToRealMp3 } from './utils/audioToMp3';

export default function App() {
  const [darkMode, setDarkMode] = useState(() => localStorage.getItem('theme') === 'dark');
  const [videoUrl, setVideoUrl] = useState('');
  const [loading, setLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');
  const [result, setResult] = useState(null);
  const [activeTab, setActiveTab] = useState('videoTab');
  const [history, setHistory] = useState(() => JSON.parse(localStorage.getItem('uk_history')) || []);
  const [downloadingIdx, setDownloadingIdx] = useState(null);
  const [audioStatus, setAudioStatus] = useState('Converting MP3...');
  const [showPrivacy, setShowPrivacy] = useState(false);

  useEffect(() => {
    if (darkMode) {
      document.body.classList.add('dark-mode');
      localStorage.setItem('theme', 'dark');
    } else {
      document.body.classList.remove('dark-mode');
      localStorage.setItem('theme', 'light');
    }
  }, [darkMode]);

  const detectPlatform = (url) => {
    const lower = url.toLowerCase();
    if (lower.includes('youtube.com') || lower.includes('youtu.be')) {
      return { name: 'YouTube', icon: 'fab fa-youtube' };
    }
    if (lower.includes('instagram.com')) {
      if (lower.includes('/highlights/') || lower.includes('/s/')) {
        return { name: 'Instagram Highlight', icon: 'fab fa-instagram' };
      }
      if (lower.includes('/stories/')) {
        return { name: 'Instagram Story', icon: 'fab fa-instagram' };
      }
      if (lower.includes('/p/')) {
        return { name: 'Instagram Post', icon: 'fab fa-instagram' };
      }
      if (lower.includes('/reel/') || lower.includes('/reels/')) {
        return { name: 'Instagram Reel', icon: 'fab fa-instagram' };
      }
      return { name: 'Instagram', icon: 'fab fa-instagram' };
    }
    if (lower.includes('twitter.com') || lower.includes('x.com')) {
      return { name: 'Twitter / X', icon: 'fab fa-twitter' };
    }
    if (lower.includes('tiktok.com')) {
      return { name: 'TikTok', icon: 'fab fa-tiktok' };
    }
    if (lower.includes('facebook.com') || lower.includes('fb.watch')) {
      return { name: 'Facebook', icon: 'fab fa-facebook' };
    }
    return { name: 'Web Media', icon: 'fas fa-globe' };
  };

  const saveToHistory = (url, title, thumbnail) => {
    setHistory((prev) => {
      const updated = [{ url, title, thumbnail }, ...prev.filter((item) => item.url !== url)].slice(0, 10);
      localStorage.setItem('uk_history', JSON.stringify(updated));
      return updated;
    });
  };

  // Parse Videos, Photos/Carousels & Audios cleanly
  const parseMedias = (dataObj = result) => {
    const videos = [];
    const images = [];
    const audios = [];
    const seenUrls = new Set();

    if (dataObj?.medias && Array.isArray(dataObj.medias)) {
      dataObj.medias.forEach((m, index) => {
        const url = m.url || '';
        const ext = (m.extension || '').toLowerCase();
        const quality = m.quality || `Slide ${index + 1}`;
        const type = (m.type || '').toLowerCase();
        const size = m.formattedSize || 'HD';
        const thumb = m.thumbnail || m.cover || '';

        if (!url || ext === 'webm' || seenUrls.has(url)) return;
        seenUrls.add(url);

        const isImageUrl = /\.(jpg|jpeg|png|webp)(\?|$)/i.test(url);
        const isImage =
          type === 'image' ||
          type === 'photo' ||
          ['jpg', 'jpeg', 'png', 'webp'].includes(ext) ||
          isImageUrl;
        const isAudio = type === 'audio' || ext === 'm4a' || ext === 'mp3';

        if (isImage) {
          images.push({
            url,
            thumb: url, // Direct slide image URL so every carousel/story card shows its own real photo
            label: `Slide ${images.length + 1} (${m.quality || 'HD'})`,
            size,
          });
        } else if (isAudio) {
          audios.push({ url, label: 'Audio (MP3)', size });
        } else {
          let noAudio = false;
          if (m.audio === false || m.hasAudio === false) noAudio = true;
          if (url.toLowerCase().includes('av01') || url.toLowerCase().includes('avc1')) noAudio = true;
          if (quality === '360p') noAudio = false;

          const isHd = /720|1080|hd|mp4/i.test(quality);
          let btnClass = 'dl-sd';
          let icon = 'fa-video';
          let label = quality === 'Standard' ? `Video ${videos.length + 1}` : quality;

          if (noAudio) {
            btnClass = 'dl-mute';
            label += ' 🔇';
            icon = 'fa-video-slash';
          } else if (isHd) {
            btnClass = 'dl-hd';
            icon = 'fa-film';
          }

          videos.push({
            url,
            thumb: thumb || dataObj.thumbnail || '',
            label,
            size,
            btnClass,
            icon,
          });
        }
      });
    }

    if (images.length === 0 && videos.length === 0 && dataObj?.thumbnail) {
      images.push({
        url: dataObj.thumbnail,
        thumb: dataObj.thumbnail,
        label: 'HD Photo',
        size: 'Original',
      });
    }

    return { videos, images, audios };
  };

    // Fallback if Instagram single photo post returned only thumbnail and empty medias
    if (images.length === 0 && videos.length === 0 && dataObj?.thumbnail) {
      images.push({
        url: dataObj.thumbnail,
        thumb: dataObj.thumbnail,
        label: 'HD Photo',
        size: 'Original',
      });
    }

    return { videos, images, audios };
  };

  const handleExtract = async (e, overrideUrl = null) => {
    if (e) e.preventDefault();
    const targetUrl = (overrideUrl || videoUrl).trim();
    if (!targetUrl) return;

    setLoading(true);
    setErrorMsg('');
    setResult(null);

    try {
      const res = await fetch('/api/extract', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ url: targetUrl }),
      });

      const data = await res.json();
      if (!res.ok || data.error) {
        setErrorMsg(data.error || 'Could not process link.');
      } else {
        setResult(data);
        const parsed = parseMedias(data);
        // Auto-select Photo tab if link is an Instagram photo post with no video
        if (parsed.videos.length === 0 && parsed.images.length > 0) {
          setActiveTab('imageTab');
        } else {
          setActiveTab('videoTab');
        }
        saveToHistory(targetUrl, data.title || 'Instagram / Web Media', data.thumbnail || parsed.images[0]?.thumb || '');
      }
    } catch (err) {
      setErrorMsg('Network Error: ' + err.message);
    } finally {
      setLoading(false);
    }
  };

  // Android Share Target & URL Param Auto-Extract
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const sharedText = params.get('url') || params.get('text') || params.get('title') || '';
    if (sharedText) {
      const urlMatch = sharedText.match(/https?:\/\/[^\s]+/);
      if (urlMatch?.[0]) {
        setVideoUrl(urlMatch[0]);
        window.history.replaceState({}, document.title, '/');
        handleExtract(null, urlMatch[0]);
      }
    }
  }, []);

  const handleSmartButton = async () => {
    if (videoUrl.trim() !== '') {
      setVideoUrl('');
    } else {
      try {
        const text = await navigator.clipboard.readText();
        if (text) setVideoUrl(text);
      } catch {
        alert('Please allow clipboard access or paste manually.');
      }
    }
  };

  const handleForceDownload = async (url, mediaType, idx) => {
    setDownloadingIdx(idx);

    // 1. AUDIO -> REAL MP3
    if (mediaType === 'audio') {
      try {
        await convertUrlToRealMp3(url, (msg) => setAudioStatus(msg));
      } catch (err) {
        alert('Could not convert to MP3 directly: ' + err.message);
      } finally {
        setDownloadingIdx(null);
        setAudioStatus('Converting MP3...');
      }
      return;
    }

    // 2. PHOTO / CAROUSEL IMAGE -> PROXY DOWNLOAD AS .JPG
    if (mediaType === 'image') {
      try {
        const proxyUrl = `/api/thumbnail?url=${encodeURIComponent(url)}`;
        const response = await fetch(proxyUrl);
        if (!response.ok) throw new Error('Proxy fallback');
        const blob = await response.blob();
        const blobUrl = window.URL.createObjectURL(blob);

        const a = document.createElement('a');
        a.href = blobUrl;
        a.download = `ukdownloaders_${Date.now()}.jpg`;
        document.body.appendChild(a);
        a.click();
        a.remove();
        setTimeout(() => window.URL.revokeObjectURL(blobUrl), 150);
      } catch {
        window.open(`/api/thumbnail?url=${encodeURIComponent(url)}`, '_blank');
      } finally {
        setDownloadingIdx(null);
      }
      return;
    }

    // 3. VIDEO (MP4)
    try {
      const response = await fetch(url, { mode: 'cors' });
      const buffer = await response.arrayBuffer();
      const blob = new Blob([buffer], { type: 'video/mp4' });
      const blobUrl = window.URL.createObjectURL(blob);

      const a = document.createElement('a');
      a.href = blobUrl;
      a.download = `ukdownloaders_${Date.now()}.mp4`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => window.URL.revokeObjectURL(blobUrl), 150);
    } catch {
      const a = document.createElement('a');
      a.href = url;
      a.download = `ukdownloaders_${Date.now()}.mp4`;
      a.target = '_blank';
      document.body.appendChild(a);
      a.click();
      a.remove();
    } finally {
      setDownloadingIdx(null);
    }
  };

  const { videos, images, audios } = parseMedias();
  const platform = detectPlatform(videoUrl);

  return (
    <div className="app-wrapper">
      <header>
        <a href="/" className="logo">
          <span className="u-text">U</span>
          <span className="k-text">K</span>
          <span className="downloaders-text">Downloaders</span>
        </a>
        <button className="theme-btn" onClick={() => setDarkMode(!darkMode)} aria-label="Toggle theme">
          <i className={`fas ${darkMode ? 'fa-sun' : 'fa-moon'}`}></i>
        </button>
      </header>

      <div className="container">
        <a href="/dabbulu.jpeg" target="_blank" rel="noreferrer" className="promo-btn">
          <i className="fas fa-fire"></i> Unlock Free Cash Here
        </a>

        <div className="tool-box">
          <h1>Universal Media Downloader</h1>
          <p className="subtitle">
            Download Instagram Reels, Posts, Carousels, Stories, Highlights, YouTube, X &amp; TikTok.
          </p>

          <form onSubmit={handleExtract}>
            <div className="input-group">
              <button
                type="button"
                className="smart-btn"
                onClick={handleSmartButton}
                title={videoUrl.trim() ? 'Clear input' : 'Paste from clipboard'}
              >
                <i className={`fas ${videoUrl.trim() ? 'fa-times' : 'fa-clipboard'}`}></i>
              </button>
              <input
                type="url"
                placeholder="Paste Reel, Post, Story, Highlight or Video link..."
                required
                value={videoUrl}
                onChange={(e) => setVideoUrl(e.target.value)}
              />
              <button type="submit" className="download-btn" disabled={loading}>
                <span>{loading ? 'Extracting...' : 'Download'}</span>
                <i
                  className={`fas ${loading ? 'fa-spinner fa-spin' : 'fa-arrow-right'}`}
                  style={{ marginLeft: '6px' }}
                ></i>
              </button>
            </div>
          </form>

          {errorMsg && (
            <div className="error-msg">
              <i className="fas fa-exclamation-triangle"></i> {errorMsg}
            </div>
          )}

          {/* Skeleton Shimmer */}
          {loading && (
            <div className="skeleton-wrapper">
              <div className="skeleton skel-badge"></div>
              <div className="skel-preview">
                <div className="skeleton skel-thumb"></div>
                <div className="skel-title-container">
                  <div className="skeleton skel-title-line"></div>
                  <div className="skeleton skel-title-line"></div>
                  <div className="skeleton skel-title-line short"></div>
                </div>
              </div>
              <div className="skel-grid">
                <div className="skeleton skel-btn"></div>
                <div className="skeleton skel-btn"></div>
                <div className="skeleton skel-btn"></div>
                <div className="skeleton skel-btn"></div>
              </div>
            </div>
          )}

          {/* Results */}
          {result && !loading && (
            <div className="result-area">
              <div className="platform-badge">
                <i className={platform.icon}></i> {platform.name} Detected
              </div>

              <div className="preview-box">
                {(result.thumbnail || images[0]?.thumb) && (
                  <img src={result.thumbnail || images[0]?.thumb} alt="Thumbnail" loading="lazy" />
                )}
                <div className="video-title">{result.title || 'Media Found Successfully'}</div>
              </div>

              <div className="tabs">
                {videos.length > 0 && (
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'videoTab' ? 'active' : ''}`}
                    onClick={() => setActiveTab('videoTab')}
                  >
                    Videos ({videos.length})
                  </button>
                )}
                {images.length > 0 && (
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'imageTab' ? 'active' : ''}`}
                    onClick={() => setActiveTab('imageTab')}
                  >
                    Photos / Slides ({images.length})
                  </button>
                )}
                {audios.length > 0 && (
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'audioTab' ? 'active' : ''}`}
                    onClick={() => setActiveTab('audioTab')}
                  >
                    Audio
                  </button>
                )}
                {result.thumbnail && (
                  <button
                    type="button"
                    className={`tab-btn ${activeTab === 'thumbTab' ? 'active' : ''}`}
                    onClick={() => setActiveTab('thumbTab')}
                  >
                    Cover
                  </button>
                )}
              </div>

              {/* VIDEOS / STORY VIDEO SLIDES */}
              {activeTab === 'videoTab' && (
                <div className="link-grid">
                  {videos.length > 0 ? (
                    videos.map((v, i) => (
                      <button
                        key={i}
                        type="button"
                        onClick={() => handleForceDownload(v.url, 'video', `v-${i}`)}
                        className={`dl-link ${v.btnClass}`}
                      >
                        <span>
                          <i className={`fas ${downloadingIdx === `v-${i}` ? 'fa-bolt fa-spin' : v.icon}`}></i>{' '}
                          {downloadingIdx === `v-${i}` ? 'Downloading...' : v.label}
                        </span>
                        <span className="size-badge">{v.size}</span>
                      </button>
                    ))
                  ) : (
                    <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem' }}>
                      No video streams found — check the Photos / Slides tab!
                    </p>
                  )}
                </div>
              )}

              {/* PHOTOS / CAROUSELS / STORY PHOTO SLIDES */}
              {activeTab === 'imageTab' && (
                <div className="link-grid">
                  {images.map((img, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleForceDownload(img.url, 'image', `img-${i}`)}
                      className="dl-link dl-hd"
                      style={{ flexDirection: 'column', alignItems: 'stretch', gap: '8px', padding: '10px' }}
                    >
                      <img
                        src={`/api/thumbnail?url=${encodeURIComponent(img.thumb)}`}
                        alt={img.label}
                        loading="lazy"
                        style={{
                          width: '100%',
                          height: '135px',
                          objectFit: 'cover',
                          borderRadius: '8px',
                        }}
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <span>
                          <i className={`fas ${downloadingIdx === `img-${i}` ? 'fa-bolt fa-spin' : 'fa-image'}`}></i>{' '}
                          {downloadingIdx === `img-${i}` ? 'Saving JPG...' : img.label}
                        </span>
                        <span className="size-badge">JPG</span>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* AUDIO */}
              {activeTab === 'audioTab' && (
                <div className="link-grid">
                  {audios.map((a, i) => (
                    <button
                      key={i}
                      type="button"
                      onClick={() => handleForceDownload(a.url, 'audio', `a-${i}`)}
                      className="dl-link dl-audio"
                    >
                      <span>
                        <i className={`fas ${downloadingIdx === `a-${i}` ? 'fa-bolt fa-spin' : 'fa-music'}`}></i>{' '}
                        {downloadingIdx === `a-${i}` ? audioStatus : a.label}
                      </span>
                      <span className="size-badge">{a.size}</span>
                    </button>
                  ))}
                </div>
              )}

              {/* COVER THUMBNAIL */}
              {activeTab === 'thumbTab' && result.thumbnail && (
                <div className="link-grid">
                  <a href={`/api/thumbnail?url=${encodeURIComponent(result.thumbnail)}`} className="dl-link dl-thumb">
                    <span>
                      <i className="fas fa-image"></i> Save Cover Image
                    </span>
                  </a>
                </div>
              )}
            </div>
          )}
        </div>

        {/* Recent History */}
        {history.length > 0 && (
          <div className="history-container">
            <div className="history-header">
              <h3>Recent Downloads</h3>
              <button
                type="button"
                className="clear-history-btn"
                onClick={() => {
                  if (window.confirm('Clear recent downloads?')) {
                    setHistory([]);
                    localStorage.removeItem('uk_history');
                  }
                }}
              >
                Clear All
              </button>
            </div>
            <div className="history-slider">
              {history.map((item, idx) => (
                <div
                  key={idx}
                  className="history-card"
                  onClick={() => {
                    setVideoUrl(item.url);
                    handleExtract(null, item.url);
                  }}
                >
                  <img
                    src={item.thumbnail || 'https://via.placeholder.com/150x85?text=Media'}
                    className="history-thumb"
                    alt="thumb"
                  />
                  <div className="history-title" title={item.title}>
                    {item.title}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>

      <footer>
        <p>
          <span className="status-dot"></span> System Status: Operational
        </p>
        <p style={{ marginTop: '6px' }}>
          &copy; 2026 UK Downloaders. Made with <i className="fas fa-heart" style={{ color: '#ff4757' }}></i> by{' '}
          <a
            href="#privacy"
            onClick={(e) => {
              e.preventDefault();
              setShowPrivacy(!showPrivacy);
            }}
            className="author-name"
          >
            Uday Bhaskar N
          </a>{' '}
          •{' '}
          <a
            href="#privacy"
            onClick={(e) => {
              e.preventDefault();
              setShowPrivacy(!showPrivacy);
            }}
            style={{ color: 'var(--primary)' }}
          >
            Privacy Policy
          </a>
        </p>

        {showPrivacy && (
          <div
            style={{
              maxWidth: '650px',
              margin: '18px auto 0',
              textAlign: 'left',
              padding: '16px',
              background: 'var(--bg-color)',
              borderRadius: '12px',
              fontSize: '0.82rem',
            }}
          >
            <strong>Privacy Policy:</strong> UK Downloaders does not store any downloaded videos or user search history on
            our servers. All recent download history is saved locally on your own browser device.
          </div>
        )}
      </footer>
    </div>
  );
}