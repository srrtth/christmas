/**
 * Ultra-fast extended-display sync layer (< 10 ms between /admin and /projector windows
 * on the same laptop via BroadcastChannel + localStorage mirror) backed by durable
 * Apps Script persistence + automatic reconnect polling for refresh / second device.
 */

const CHANNEL_NAME = 'ny_party_projector_v1';
const STORAGE_KEY = 'ny_party_projector_snapshot_v1';

let channel = null;

function getChannel() {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window)) return null;
  if (!channel) {
    try {
      channel = new BroadcastChannel(CHANNEL_NAME);
    } catch {
      channel = null;
    }
  }
  return channel;
}

export function readCachedProjectorSnapshot() {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' && parsed.projector ? parsed : null;
  } catch {
    return null;
  }
}

export function broadcastProjectorSnapshot(snapshot) {
  if (!snapshot || typeof snapshot !== 'object' || !snapshot.projector) return;
  try {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(snapshot));
  } catch {}
  const ch = getChannel();
  if (ch) {
    try {
      ch.postMessage({ type: 'SNAPSHOT', snapshot });
    } catch {}
  }
}

/**
 * Subscribes to instant same-laptop updates from both BroadcastChannel and localStorage events.
 * Returns an unsubscribe cleanup function.
 */
export function subscribeProjectorSnapshot(onSnapshot) {
  const ch = getChannel();
  const handleMessage = (ev) => {
    const data = ev?.data;
    if (data?.type === 'SNAPSHOT' && data.snapshot?.projector) {
      onSnapshot(data.snapshot);
    }
  };
  const handleStorage = (ev) => {
    if (ev.key === STORAGE_KEY && ev.newValue) {
      try {
        const parsed = JSON.parse(ev.newValue);
        if (parsed?.projector) onSnapshot(parsed);
      } catch {}
    }
  };

  if (ch) {
    try {
      ch.addEventListener('message', handleMessage);
    } catch {}
  }
  window.addEventListener('storage', handleStorage);

  return () => {
    if (ch) {
      try {
        ch.removeEventListener('message', handleMessage);
      } catch {}
    }
    window.removeEventListener('storage', handleStorage);
  };
}
