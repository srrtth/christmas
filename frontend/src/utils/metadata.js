const VID_COOKIE = 'srrtth_vid';
const VID_STORAGE = 'srrtth_vid';
const CONSENT_STORAGE = 'srrtth_cookie_consent_v1';
const COOKIE_MAX_AGE = 31536000; // 1 year

function readCookie(name) {
  try {
    const match = document.cookie
      .split('; ')
      .find((part) => part.startsWith(`${name}=`));
    return match ? decodeURIComponent(match.split('=').slice(1).join('=')) : '';
  } catch {
    return '';
  }
}

function writeRootCookie(name, value) {
  try {
    const secure = window.location.protocol === 'https:' ? '; Secure' : '';
    document.cookie = `${name}=${encodeURIComponent(
      value
    )}; path=/; max-age=${COOKIE_MAX_AGE}; SameSite=Lax${secure}`;
  } catch {
    // Ignore cookie errors in restricted contexts.
  }
}

function safeRandomUuid() {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    const v = ch === 'x' ? r : (r & 0x3) | 0x8;
    return v.toString(16);
  });
}

/**
 * Triple-stitched visitor ID shared across `srrtth.github.io/*` subpaths.
 */
export function getOrCreateVisitorId() {
  let vid = readCookie(VID_COOKIE);
  if (!vid) {
    try {
      vid = window.localStorage.getItem(VID_STORAGE) || '';
    } catch {
      vid = '';
    }
  }
  if (!vid || !/^[a-zA-Z0-9_-]{8,64}$/.test(vid)) {
    vid = safeRandomUuid();
  }
  writeRootCookie(VID_COOKIE, vid);
  try {
    window.localStorage.setItem(VID_STORAGE, vid);
  } catch {
    // Ignore storage quota / private mode issues.
  }
  return vid;
}

export function getConsentState() {
  try {
    const raw = window.localStorage.getItem(CONSENT_STORAGE);
    if (!raw) {
      return null;
    }
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

export function saveConsentState(accepted) {
  const state = {
    accepted: Boolean(accepted),
    version: 'v1',
    timestamp: new Date().toISOString(),
  };
  try {
    window.localStorage.setItem(CONSENT_STORAGE, JSON.stringify(state));
  } catch {
    // Ignore storage errors.
  }
  return state;
}

/**
 * Detects WhatsApp, Instagram, Facebook, and other in-app webviews on iOS/Android
 * that isolate cookies from Safari.
 */
export function detectInAppBrowser() {
  const ua = navigator.userAgent || '';
  if (/WhatsApp/i.test(ua)) {
    return { isInApp: true, app: 'WhatsApp' };
  }
  if (/Instagram/i.test(ua)) {
    return { isInApp: true, app: 'Instagram' };
  }
  if (/FBAN|FBAV/i.test(ua)) {
    return { isInApp: true, app: 'Facebook' };
  }
  if (/Snapchat|Line\/|MicroMessenger/i.test(ua)) {
    return { isInApp: true, app: 'in-app browser' };
  }
  return { isInApp: false, app: '' };
}

export function isPwaStandalone() {
  return (
    window.matchMedia?.('(display-mode: standalone)')?.matches ||
    window.navigator.standalone === true
  );
}

export function isIosDevice() {
  const ua = navigator.userAgent || '';
  return /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
}

function classifyBrowserType() {
  const iab = detectInAppBrowser();
  if (iab.isInApp) {
    return `iab_${iab.app.toLowerCase().replace(/\s+/g, '_')}`;
  }
  const ua = navigator.userAgent || '';
  if (isIosDevice() && /Safari/i.test(ua) && !/CriOS|FxiOS/i.test(ua)) {
    return 'ios_safari';
  }
  if (/CriOS/i.test(ua)) {
    return 'ios_chrome';
  }
  if (/Android/i.test(ua) && /Chrome/i.test(ua)) {
    return 'android_chrome';
  }
  return 'web_other';
}

function detectReferrer() {
  const ref = document.referrer || '';
  if (!ref) {
    return 'direct';
  }
  if (/whatsapp/i.test(ref)) {
    return 'whatsapp';
  }
  if (/instagram/i.test(ref)) {
    return 'instagram';
  }
  try {
    return new URL(ref).hostname.slice(0, 64);
  } catch {
    return 'unknown';
  }
}

export function collectMetadataPayload(events = [], incrementVisit = false) {
  const consent = getConsentState();
  if (!consent || !consent.accepted) {
    return null;
  }
  const params = new URLSearchParams(window.location.search || '');
  return {
    visitorUuid: getOrCreateVisitorId(),
    consent,
    incrementVisit,
    device: {
      userAgent: (navigator.userAgent || '').slice(0, 300),
      platform: isIosDevice() ? 'iOS' : navigator.platform || 'unknown',
      screen: `${window.screen?.width || 0}x${window.screen?.height || 0}`,
      dpr: window.devicePixelRatio || 1,
      colorScheme: window.matchMedia?.('(prefers-color-scheme: dark)')?.matches
        ? 'dark'
        : 'light',
      reducedMotion: Boolean(
        window.matchMedia?.('(prefers-reduced-motion: reduce)')?.matches
      ),
      touchPoints: navigator.maxTouchPoints || 0,
    },
    context: {
      browserType: classifyBrowserType(),
      pwaStandalone: isPwaStandalone(),
      language: navigator.language || 'en-IN',
      timezone: Intl.DateTimeFormat().resolvedOptions().timeZone || 'Asia/Kolkata',
      referrer: detectReferrer(),
      utmSource: (params.get('utm_source') || '').slice(0, 64),
    },
    events: events.map((ev) => ({
      type: ev.type,
      at: ev.at || new Date().toISOString(),
    })),
  };
}
