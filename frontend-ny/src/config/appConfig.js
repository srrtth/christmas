/**
 * Central environment & branding configuration.
 * Rename URL, app name, event date, or storage keys from env vars or here.
 */
const env = import.meta.env || {};

const STORAGE_PREFIX = (env.VITE_STORAGE_PREFIX || 'ny_party_').trim();

export const APP_CONFIG = {
  apiUrl: (env.VITE_API_URL || '').trim(),
  appName: (env.VITE_APP_NAME || 'New Year 2027').trim(),
  appShortName: (env.VITE_APP_SHORT_NAME || 'NYE 2027').trim(),
  basePath: (env.VITE_BASE_PATH || './').trim(),
  eventDateIso: (env.VITE_EVENT_DATE_ISO || '2026-12-31T20:00:00+05:30').trim(),
  countdownTargetIso: (env.VITE_COUNTDOWN_TARGET_ISO || '2027-01-01T00:00:00+05:30').trim(),
  eventTimezone: 'Asia/Kolkata',
  senderDisplayName: (env.VITE_SENDER_DISPLAY_NAME || 'Eshwara Nilayam NYE').trim(),
  storageKeys: {
    guestSession: `${STORAGE_PREFIX}guest_session`,
    adminSession: `${STORAGE_PREFIX}admin_session`,
    photoCachePrefix: `${STORAGE_PREFIX}photo_`,
    rsvpMode: `${STORAGE_PREFIX}rsvp_view_mode`, // '3d' | '2d'
    skipAnimations: `${STORAGE_PREFIX}skip_anim`,
  },
  pin: {
    minLength: 4,
    maxLength: 6,
  },
  photo: {
    maxDimension: 640,
    jpegQuality: 0.78,
    thumbDimension: 144,
    thumbQuality: 0.7,
    maxUploadBytes: 600 * 1024,
  },
  features: {
    countdown: true,
    games: true, // Part 2: Road to the Party
  },
};

export function isApiConfigured() {
  return Boolean(APP_CONFIG.apiUrl && /^https?:\/\//i.test(APP_CONFIG.apiUrl));
}
