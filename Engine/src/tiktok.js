// Return only the matching public post. Never copy page state or playback URLs
// into the recipe variable map or step logs.
export function publicPost(text, page) {
  if (new TextEncoder().encode(text).length > 2_000_000) return '';
  try {
    const url = new URL(page);
    const match = url.pathname.match(/^\/@[^/]+\/(?:photo|video)\/(\d+)\/?$/);
    if (url.origin !== 'https://www.tiktok.com' || !match) return '';
    const item = JSON.parse(text)?.__DEFAULT_SCOPE__?.['webapp.video-detail']?.itemInfo?.itemStruct;
    if (item?.id !== match[1] || item.privateItem !== false || item.secret === true) return '';

    const result = {};
    if (typeof item.desc === 'string') result.caption = Array.from(item.desc).slice(0, 500).join('');
    const cover = item.video?.cover;
    if (typeof cover === 'string' && cover.length <= 4096 && URL.canParse(cover)) {
      const image = new URL(cover);
      if (image.protocol === 'https:' && !image.port && !image.username && !image.password &&
          /\.tiktokcdn(?:-eu|-us)?\.com$/.test(image.hostname)) result.cover = cover;
    }
    return JSON.stringify(result);
  } catch {
    return '';
  }
}
