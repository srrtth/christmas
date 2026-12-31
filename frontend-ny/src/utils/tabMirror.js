/**
 * Local zero-server Chrome tab mirror using getDisplayMedia() + WebRTC loopback
 * over BroadcastChannel('ny_party_tab_mirror_v1').
 *
 * Allows mirroring ANY real Chrome tab (youtube.com, YouTube Music, playlists,
 * embed-blocked videos, etc.) live into the center of `#/projector` on the same laptop.
 * - Zero API keys, zero STUN/TURN, zero backend changes, works even offline.
 * - Audio plays directly from the source Chrome tab; mirrored <video> stays muted to prevent echo.
 */

const SIGNAL_CHANNEL = 'ny_party_tab_mirror_v1';

class TabMirrorSender {
  constructor() {
    this.channel = null;
    this.stream = null;
    this.pc = null;
    this.visible = true;
    this.onStateChange = null;
    this.handleSignal = this.handleSignal.bind(this);
  }

  ensureChannel() {
    if (!('BroadcastChannel' in window)) {
      throw new Error('This browser does not support BroadcastChannel. Use Chrome or Edge.');
    }
    if (!this.channel) {
      this.channel = new BroadcastChannel(SIGNAL_CHANNEL);
      this.channel.addEventListener('message', this.handleSignal);
    }
    return this.channel;
  }

  isActive() {
    return Boolean(this.stream && this.stream.getVideoTracks().some((t) => t.readyState === 'live'));
  }

  async start(onStateChange) {
    if (!navigator.mediaDevices?.getDisplayMedia) {
      throw new Error('Screen/tab sharing is not supported in this browser. Use desktop Chrome.');
    }
    this.onStateChange = onStateChange || null;
    this.stop();

    const stream = await navigator.mediaDevices.getDisplayMedia({
      video: {
        frameRate: { ideal: 30, max: 60 },
        width: { max: 1920 },
        height: { max: 1080 },
      },
      audio: false, // Keep audio solely in the source YouTube tab to prevent double echo
      preferCurrentTab: false,
    });

    this.stream = stream;
    const videoTrack = stream.getVideoTracks()[0];
    if (videoTrack) {
      videoTrack.onended = () => {
        this.stop();
      };
    }

    this.ensureChannel();
    this.visible = true;
    await this.negotiate();
    this.channel?.postMessage({ type: 'VISIBILITY', visible: true });
    this.onStateChange?.(true, videoTrack?.label || 'Chrome tab', true);
    return videoTrack?.label || 'Chrome tab';
  }

  setVisible(nextVisible) {
    this.visible = Boolean(nextVisible);
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'VISIBILITY', visible: this.visible });
      } catch {}
    }
    this.onStateChange?.(this.isActive(), this.stream?.getVideoTracks()[0]?.label || '', this.visible);
    return this.visible;
  }

  isVisible() {
    return this.visible;
  }

  async negotiate() {
    if (!this.stream || !this.isActive()) return;
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }

    const ch = this.ensureChannel();
    const pc = new RTCPeerConnection({ iceServers: [] });
    this.pc = pc;

    pc.onicecandidate = (ev) => {
      if (ev.candidate) {
        ch.postMessage({ type: 'ICE', from: 'sender', candidate: ev.candidate.toJSON() });
      }
    };

    this.stream.getTracks().forEach((track) => pc.addTrack(track, this.stream));

    const offer = await pc.createOffer();
    await pc.setLocalDescription(offer);
    ch.postMessage({
      type: 'OFFER',
      sdp: pc.localDescription.toJSON(),
      label: this.stream.getVideoTracks()[0]?.label || 'Chrome tab',
      visible: this.visible,
    });
  }

  async handleSignal(ev) {
    const msg = ev?.data;
    if (!msg) return;
    if (msg.type === 'READY' && this.isActive()) {
      // Projector window opened or refreshed while mirroring — reconnect seamlessly!
      try {
        await this.negotiate();
      } catch {}
      return;
    }
    if (msg.type === 'ANSWER' && this.pc && msg.sdp) {
      try {
        await this.pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
      } catch {}
      return;
    }
    if (msg.type === 'ICE' && msg.from === 'receiver' && this.pc && msg.candidate) {
      try {
        await this.pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      } catch {}
    }
  }

  stop() {
    if (this.pc) {
      try {
        this.pc.close();
      } catch {}
      this.pc = null;
    }
    if (this.stream) {
      this.stream.getTracks().forEach((t) => {
        try {
          t.onended = null;
          t.stop();
        } catch {}
      });
      this.stream = null;
    }
    if (this.channel) {
      try {
        this.channel.postMessage({ type: 'STOP' });
      } catch {}
    }
    this.onStateChange?.(false, '', false);
  }
}

export const tabMirrorSender = new TabMirrorSender();

/**
 * Receiver subscription for `#/projector` window.
 * Calls `onStream(mediaStream | null, label, visible)` whenever mirroring starts, toggles visibility, or stops.
 */
export function subscribeTabMirror(onStream) {
  if (typeof window === 'undefined' || !('BroadcastChannel' in window) || !('RTCPeerConnection' in window)) {
    return () => {};
  }

  const ch = new BroadcastChannel(SIGNAL_CHANNEL);
  let pc = null;
  let currentLabel = '';
  let currentStream = null;
  let currentVisible = true;

  function cleanupPc() {
    if (pc) {
      try {
        pc.close();
      } catch {}
      pc = null;
    }
  }

  async function onMessage(ev) {
    const msg = ev?.data;
    if (!msg) return;

    if (msg.type === 'STOP') {
      cleanupPc();
      currentLabel = '';
      currentStream = null;
      currentVisible = false;
      onStream(null, '', false);
      return;
    }

    if (msg.type === 'VISIBILITY') {
      currentVisible = Boolean(msg.visible);
      if (currentStream) {
        onStream(currentStream, currentLabel, currentVisible);
      }
      return;
    }

    if (msg.type === 'OFFER' && msg.sdp) {
      cleanupPc();
      currentLabel = msg.label || 'Chrome tab';
      currentVisible = msg.visible !== false;
      pc = new RTCPeerConnection({ iceServers: [] });

      pc.onicecandidate = (iceEv) => {
        if (iceEv.candidate) {
          ch.postMessage({ type: 'ICE', from: 'receiver', candidate: iceEv.candidate.toJSON() });
        }
      };

      pc.ontrack = (trackEv) => {
        const stream = trackEv.streams?.[0] || new MediaStream([trackEv.track]);
        currentStream = stream;
        onStream(stream, currentLabel, currentVisible);
      };

      pc.onconnectionstatechange = () => {
        if (pc && (pc.connectionState === 'failed' || pc.connectionState === 'closed')) {
          currentStream = null;
          onStream(null, '', false);
        }
      };

      try {
        await pc.setRemoteDescription(new RTCSessionDescription(msg.sdp));
        const answer = await pc.createAnswer();
        await pc.setLocalDescription(answer);
        ch.postMessage({ type: 'ANSWER', sdp: pc.localDescription.toJSON() });
      } catch {
        cleanupPc();
        currentStream = null;
        onStream(null, '', false);
      }
      return;
    }

    if (msg.type === 'ICE' && msg.from === 'sender' && pc && msg.candidate) {
      try {
        await pc.addIceCandidate(new RTCIceCandidate(msg.candidate));
      } catch {}
    }
  }

  ch.addEventListener('message', onMessage);
  // Announce readiness so an already-active share in /admin immediately connects!
  ch.postMessage({ type: 'READY' });

  return () => {
    ch.removeEventListener('message', onMessage);
    try {
      ch.close();
    } catch {}
    cleanupPc();
  };
}
