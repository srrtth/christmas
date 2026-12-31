import { APP_CONFIG, isApiConfigured } from '../config/appConfig';

const REQUEST_TIMEOUT_MS = 30000;
const IDEMPOTENT_ACTIONS = new Set([
  'meta.time',
  'user.getState',
  'photo.get',
  'rsvp.startOrResume',
  'rsvp.answerYes',
  'rsvp.answerNo',
  'rsvp.retryAct',
  'rsvp.changeAnswer',
  'game.getState',
  'game.savePreferences',
  'game.startRun',
  'game.finishRun',
  'game.getLeaderboard',
  'game.getLeaderboardPhotos',
  'game.getAnnouncements',
  'drinks.getState',
  'drinks.save',
  'music.getRequests',
  'admin.getDashboard',
  'admin.getDrinksOverview',
  'admin.getProjectorStats',
  'admin.getProjectorLeaderboard',
  'admin.getPartyState',
  'admin.getProjectorSnapshot',
  'admin.updatePartyGame',
  'admin.loadPlannerLineup',
  'admin.saveGameResult',
  'admin.updateProjectorState',
  'admin.updateMusicRequest',
  'admin.getGameOverview',
  'admin.getGuests',
  'admin.getEmailLogs',
  'auth.checkAvailability',
]);

export class ApiError extends Error {
  constructor(message, code = 'API_ERROR', retryable = false, details = null) {
    super(message);
    this.name = 'ApiError';
    this.code = code;
    this.retryable = retryable;
    this.details = details;
  }
}

export function getGuestToken() {
  try {
    return window.localStorage.getItem(APP_CONFIG.storageKeys.guestSession) || '';
  } catch {
    return '';
  }
}

export function setGuestToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(APP_CONFIG.storageKeys.guestSession, token);
    } else {
      window.localStorage.removeItem(APP_CONFIG.storageKeys.guestSession);
    }
  } catch {
    // Safari private mode fallback
  }
}

export function getAdminToken() {
  try {
    return window.localStorage.getItem(APP_CONFIG.storageKeys.adminSession) || '';
  } catch {
    return '';
  }
}

export function setAdminToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(APP_CONFIG.storageKeys.adminSession, token);
    } else {
      window.localStorage.removeItem(APP_CONFIG.storageKeys.adminSession);
    }
  } catch {
    // Ignore storage error
  }
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

export async function apiCall(action, payload = {}, options = {}) {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL is not configured. Set VITE_API_URL in frontend-ny/.env.local.',
      'CONFIG_MISSING',
      false
    );
  }

  const scope = options.scope || (action.startsWith('admin.') ? 'admin' : 'guest');
  const token =
    options.token !== undefined
      ? options.token
      : scope === 'admin'
        ? getAdminToken()
        : getGuestToken();

  const maxAttempts = IDEMPOTENT_ACTIONS.has(action) ? 4 : 2;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const response = await fetch(APP_CONFIG.apiUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'text/plain;charset=utf-8' },
        body: JSON.stringify({ action, token, payload }),
        redirect: 'follow',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new ApiError(`Network error (${response.status}). Please retry.`, 'HTTP_ERROR', true);
      }

      const json = await response.json();
      if (!json || typeof json !== 'object') {
        throw new ApiError('Unexpected server response.', 'INVALID_RESPONSE', true);
      }

      if (!json.ok) {
        const err = json.error || {};
        const apiErr = new ApiError(
          err.message || 'Request failed.',
          err.code || 'API_ERROR',
          Boolean(err.retryable),
          err.details || null
        );
        // Automatic jittered backoff retry on LOCK_TIMEOUT under parallel user bursts!
        const shouldRetry =
          apiErr.code === 'LOCK_TIMEOUT' || (apiErr.retryable && IDEMPOTENT_ACTIONS.has(action));
        if (shouldRetry && attempt < maxAttempts) {
          const jitter = Math.floor(Math.random() * 360);
          await delay(420 * attempt + jitter);
          continue;
        }
        throw apiErr;
      }

      return json.data;
    } catch (err) {
      if (err instanceof ApiError) {
        const shouldRetry =
          err.code === 'LOCK_TIMEOUT' || (err.retryable && IDEMPOTENT_ACTIONS.has(action));
        if (shouldRetry && attempt < maxAttempts) {
          const jitter = Math.floor(Math.random() * 360);
          await delay(420 * attempt + jitter);
          continue;
        }
        throw err;
      }
      const isTimeout = err && err.name === 'AbortError';
      const wrapped = new ApiError(
        isTimeout
          ? 'The server took too long to respond. Please retry.'
          : 'Could not reach the party server. Check your connection.',
        isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        true
      );
      if (IDEMPOTENT_ACTIONS.has(action) && attempt < maxAttempts) {
        await delay(500 * attempt + Math.floor(Math.random() * 320));
        continue;
      }
      throw wrapped;
    } finally {
      window.clearTimeout(timer);
    }
  }

  throw new ApiError('Request failed after retries.', 'NETWORK_ERROR', true);
}
