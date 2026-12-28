export function detectInAppBrowser() {
  const ua = navigator.userAgent || '';
  if (/WhatsApp/i.test(ua)) return { isInApp: true, app: 'WhatsApp' };
  if (/Instagram/i.test(ua)) return { isInApp: true, app: 'Instagram' };
  if (/FBAN|FBAV/i.test(ua)) return { isInApp: true, app: 'Facebook' };
  if (/Snapchat|Line\/|MicroMessenger/i.test(ua)) return { isInApp: true, app: 'in-app browser' };
  return { isInApp: false, app: '' };
}

export function prefersReducedMotion() {
  return Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches);
}

export function isIOS() {
  const ua = navigator.userAgent || '';
  if (/iPhone|iPad|iPod/i.test(ua)) return true;
  // iPadOS 13+ reports MacIntel with touch points
  return navigator.platform === 'MacIntel' && (navigator.maxTouchPoints || 0) > 1;
}

export function detectDeviceHint() {
  const ua = navigator.userAgent || '';
  if (isIOS()) return 'iOS';
  if (/Android/i.test(ua)) return 'Android';
  return 'Desktop';
}

export function supportsWebGL() {
  try {
    const canvas = document.createElement('canvas');
    return Boolean(
      window.WebGLRenderingContext &&
        (canvas.getContext('webgl2') || canvas.getContext('webgl') || canvas.getContext('experimental-webgl'))
    );
  } catch {
    return false;
  }
}
