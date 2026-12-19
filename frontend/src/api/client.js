const API_URL = (import.meta.env.VITE_API_URL || '').trim();
const SESSION_KEY = 'santa_en_session_token';
const REQUEST_TIMEOUT_MS = 20000;
const IDEMPOTENT_ACTIONS = new Set([
  'user.getState',
  'wheel.spin',
  'meta.sync',
  'admin.getDashboard',
  'admin.exportJson',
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

export function isApiConfigured() {
  return Boolean(API_URL && /^https?:\/\//i.test(API_URL));
}

export function getStoredSessionToken() {
  try {
    return window.localStorage.getItem(SESSION_KEY) || '';
  } catch {
    return '';
  }
}

export function setStoredSessionToken(token) {
  try {
    if (token) {
      window.localStorage.setItem(SESSION_KEY, token);
    } else {
      window.localStorage.removeItem(SESSION_KEY);
    }
  } catch {
    // Safari private mode fallback: session remains in memory for current tab.
  }
}

function delay(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Calls the Google Apps Script Web App using `text/plain;charset=utf-8`
 * so browsers send a CORS simple request without OPTIONS preflight.
 */
export async function apiCall(action, payload = {}, options = {}) {
  if (!isApiConfigured()) {
    throw new ApiError(
      'Backend API URL is not configured. Set VITE_API_URL in frontend/.env.production.',
      'CONFIG_MISSING',
      false
    );
  }

  const token =
    options.token !== undefined ? options.token : getStoredSessionToken();
  const maxAttempts = IDEMPOTENT_ACTIONS.has(action) ? 2 : 1;

  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);

    try {
      const response = await fetch(API_URL, {
        method: 'POST',
        headers: {
          'Content-Type': 'text/plain;charset=utf-8',
        },
        body: JSON.stringify({
          action,
          token,
          payload,
        }),
        redirect: 'follow',
        signal: controller.signal,
      });

      if (!response.ok) {
        throw new ApiError(
          `Network error (${response.status}). Please retry.`,
          'HTTP_ERROR',
          true
        );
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
        if (apiErr.retryable && attempt < maxAttempts) {
          await delay(450 * attempt);
          continue;
        }
        throw apiErr;
      }

      return json.data;
    } catch (err) {
      if (err instanceof ApiError) {
        if (err.retryable && attempt < maxAttempts) {
          await delay(450 * attempt);
          continue;
        }
        throw err;
      }

      const isTimeout = err && err.name === 'AbortError';
      const wrapped = new ApiError(
        isTimeout
          ? 'The Elf server took too long to reply. Please retry.'
          : 'Could not reach the Secret Santa server. Check your internet.',
        isTimeout ? 'TIMEOUT' : 'NETWORK_ERROR',
        true
      );
      if (attempt < maxAttempts) {
        await delay(500 * attempt);
        continue;
      }
      throw wrapped;
    } finally {
      window.clearTimeout(timer);
    }
  }

  throw new ApiError('Request failed after retries.', 'NETWORK_ERROR', true);
}
