import { APP_CONFIG } from '../config/appConfig';

/**
 * Client-side photo sanitizer:
 * 1. Decodes standard images & iPhone HEIC/HEIF (lazy `heic2any` fallback if native decode fails).
 * 2. Fixes EXIF orientation (`createImageBitmap({ imageOrientation: 'from-image' })`).
 * 3. Resizes and compresses JPEG.
 * 4. Re-encodes via `<canvas>` to guarantee ALL EXIF / GPS / location metadata is stripped.
 */

function isHeicFile(file) {
  const name = (file?.name || '').toLowerCase();
  const type = (file?.type || '').toLowerCase();
  return (
    type.includes('heic') ||
    type.includes('heif') ||
    name.endsWith('.heic') ||
    name.endsWith('.heif')
  );
}

async function decodeToDrawable(blob) {
  if (typeof window.createImageBitmap === 'function') {
    try {
      const bitmap = await window.createImageBitmap(blob, {
        imageOrientation: 'from-image',
      });
      return { source: bitmap, width: bitmap.width, height: bitmap.height, close: () => bitmap.close?.() };
    } catch {
      // Fall through to HTMLImageElement
    }
  }

  const url = URL.createObjectURL(blob);
  try {
    const img = await new Promise((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Native image decode failed.'));
      el.src = url;
    });
    return {
      source: img,
      width: img.naturalWidth || img.width,
      height: img.naturalHeight || img.height,
      close: () => {},
    };
  } finally {
    URL.revokeObjectURL(url);
  }
}

async function convertHeicIfNeeded(file) {
  const mod = await import('heic2any');
  const heic2any = mod.default || mod;
  const converted = await heic2any({
    blob: file,
    toType: 'image/jpeg',
    quality: 0.9,
  });
  return Array.isArray(converted) ? converted[0] : converted;
}

function renderResizedJpeg(drawable, maxDim, quality) {
  const scale = Math.min(1, maxDim / Math.max(drawable.width, drawable.height));
  const targetW = Math.max(1, Math.round(drawable.width * scale));
  const targetH = Math.max(1, Math.round(drawable.height * scale));

  const canvas = document.createElement('canvas');
  canvas.width = targetW;
  canvas.height = targetH;
  const ctx = canvas.getContext('2d');
  // Paint solid dark background in case source PNG/WebP had transparency
  ctx.fillStyle = '#0B1020';
  ctx.fillRect(0, 0, targetW, targetH);
  ctx.drawImage(drawable.source, 0, 0, targetW, targetH);

  // Canvas JPEG encoding strictly drops all source EXIF/GPS/location metadata.
  const dataUrl = canvas.toDataURL('image/jpeg', quality);
  return { dataUrl, width: targetW, height: targetH };
}

function estimateBase64Bytes(dataUrl) {
  const idx = dataUrl.indexOf(',');
  const b64 = idx >= 0 ? dataUrl.slice(idx + 1) : dataUrl;
  return Math.floor((b64.length * 3) / 4);
}

export async function processGuestPhoto(file) {
  if (!file) {
    throw new Error('Please choose a photo.');
  }
  if (file.size > 25 * 1024 * 1024) {
    throw new Error('That photo is too large (max 25 MB before compression).');
  }

  let drawable;
  try {
    drawable = await decodeToDrawable(file);
  } catch (err) {
    if (isHeicFile(file)) {
      const jpegBlob = await convertHeicIfNeeded(file);
      drawable = await decodeToDrawable(jpegBlob);
    } else {
      throw err;
    }
  }

  try {
    let quality = APP_CONFIG.photo.jpegQuality;
    let main = renderResizedJpeg(drawable, APP_CONFIG.photo.maxDimension, quality);
    let sizeBytes = estimateBase64Bytes(main.dataUrl);

    // Step down quality if photo is still larger than target cap.
    while (sizeBytes > APP_CONFIG.photo.maxUploadBytes && quality > 0.45) {
      quality -= 0.1;
      main = renderResizedJpeg(drawable, APP_CONFIG.photo.maxDimension, quality);
      sizeBytes = estimateBase64Bytes(main.dataUrl);
    }

    const thumb = renderResizedJpeg(
      drawable,
      APP_CONFIG.photo.thumbDimension,
      APP_CONFIG.photo.thumbQuality
    );

    return {
      dataUrl: main.dataUrl,
      thumbDataUrl: thumb.dataUrl,
      width: main.width,
      height: main.height,
      sizeBytes,
      originalBytes: file.size,
      wasHeic: isHeicFile(file),
    };
  } finally {
    drawable.close();
  }
}
