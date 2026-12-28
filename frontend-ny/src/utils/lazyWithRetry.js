import React from 'react';

const RELOAD_GUARD_KEY = 'ny_party_chunk_reload_at';
const RELOAD_COOLDOWN_MS = 30000;

export function isChunkLoadError(err) {
  const msg = String((err && (err.message || err)) || '');
  return (
    /failed to fetch dynamically imported module/i.test(msg) ||
    /importing a module script failed/i.test(msg) ||
    /loading chunk [\d\w-]+ failed/i.test(msg) ||
    /unable to preload css/i.test(msg) ||
    /error loading dynamically imported module/i.test(msg)
  );
}

export function reloadOnceForStaleBuild() {
  try {
    const last = Number(window.sessionStorage.getItem(RELOAD_GUARD_KEY) || 0);
    const now = Date.now();
    if (now - last < RELOAD_COOLDOWN_MS) {
      return false;
    }
    window.sessionStorage.setItem(RELOAD_GUARD_KEY, String(now));
    window.location.reload();
    return true;
  } catch {
    return false;
  }
}

function wait(ms) {
  return new Promise((resolve) => window.setTimeout(resolve, ms));
}

/**
 * Wraps React.lazy() so dynamic import failures caused by transient mobile drops
 * or stale cached index.html after a deploy retry automatically and reload once safely.
 */
export function lazyWithRetry(factory) {
  return React.lazy(async () => {
    let lastError = null;
    for (let attempt = 1; attempt <= 2; attempt++) {
      try {
        return await factory();
      } catch (err) {
        lastError = err;
        if (attempt < 2) {
          await wait(350);
        }
      }
    }
    if (isChunkLoadError(lastError)) {
      const reloaded = reloadOnceForStaleBuild();
      if (reloaded) {
        // Keep Suspense fallback visible while browser reloads cleanly
        return new Promise(() => {});
      }
    }
    throw lastError;
  });
}
