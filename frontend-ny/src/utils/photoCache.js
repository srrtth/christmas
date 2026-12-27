import { APP_CONFIG } from '../config/appConfig';

const memoryCache = new Map();

function cacheKey(userId, updatedAt, thumb = true) {
  return `${APP_CONFIG.storageKeys.photoCachePrefix}${thumb ? 't_' : 'f_'}${userId}_${updatedAt || 'v1'}`;
}

export function getCachedPhoto(userId, updatedAt, thumb = true) {
  const key = cacheKey(userId, updatedAt, thumb);
  if (memoryCache.has(key)) {
    return memoryCache.get(key);
  }
  try {
    const val = window.localStorage.getItem(key);
    if (val && val.startsWith('data:image/')) {
      memoryCache.set(key, val);
      return val;
    }
  } catch {
    // Ignore storage errors
  }
  return null;
}

export function setCachedPhoto(userId, updatedAt, dataUrl, thumb = true) {
  if (!dataUrl || !dataUrl.startsWith('data:image/')) return;
  const key = cacheKey(userId, updatedAt, thumb);
  memoryCache.set(key, dataUrl);
  // Only persist compact images (< 120 KB) in localStorage so quota never breaks sessions.
  if (dataUrl.length > 120000) return;
  try {
    // Clean older versions for this user
    const prefix = `${APP_CONFIG.storageKeys.photoCachePrefix}${thumb ? 't_' : 'f_'}${userId}_`;
    for (let i = window.localStorage.length - 1; i >= 0; i--) {
      const k = window.localStorage.key(i);
      if (k && k.startsWith(prefix) && k !== key) {
        window.localStorage.removeItem(k);
      }
    }
    window.localStorage.setItem(key, dataUrl);
  } catch {
    // Ignore quota exceeded
  }
}

export function preloadImages(urls) {
  if (!Array.isArray(urls)) return;
  urls.forEach((url) => {
    if (!url) return;
    const img = new Image();
    img.decoding = 'async';
    img.src = url;
  });
}

/**
 * Generates a small 144px JPEG thumbnail from an already-loaded data URL
 * so older full-size-only photos can backfill a thumbnail without losing data.
 */
export async function generateThumbFromDataUrl(dataUrl, maxDim = 144, quality = 0.7) {
  const img = await new Promise((resolve, reject) => {
    const el = new Image();
    el.onload = () => resolve(el);
    el.onerror = () => reject(new Error('Decode failed'));
    el.src = dataUrl;
  });
  const scale = Math.min(1, maxDim / Math.max(img.width, img.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(img.width * scale));
  canvas.height = Math.max(1, Math.round(img.height * scale));
  const ctx = canvas.getContext('2d');
  ctx.fillStyle = '#0B1F17';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  return canvas.toDataURL('image/jpeg', quality);
}
