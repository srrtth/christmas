import React, { useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import FestiveEffects from '../components/FestiveEffects';
import MusicRequestCard from '../components/MusicRequestCard';

const PARTY_CODE_KEY = 'ny_party_unlocked_code_v1';
const PENDING_PARTY_CODE_KEY = 'ny_party_pending_code';

function extractCodeFromQr() {
  try {
    const h = window.location.hash || '';
    const qIdx = h.indexOf('?');
    if (qIdx >= 0) {
      const c = (new URLSearchParams(h.slice(qIdx + 1)).get('code') || '').replace(/\D+/g, '').slice(0, 4);
      if (c.length === 4) return c;
    }
    const pending = (window.sessionStorage.getItem(PENDING_PARTY_CODE_KEY) || '').replace(/\D+/g, '').slice(0, 4);
    if (pending.length === 4) return pending;
  } catch {}
  return '';
}

function readSavedCode() {
  try {
    return window.localStorage.getItem(PARTY_CODE_KEY) || '';
  } catch {
    return '';
  }
}

function saveCode(code) {
  try {
    if (code) window.localStorage.setItem(PARTY_CODE_KEY, code);
    else window.localStorage.removeItem(PARTY_CODE_KEY);
  } catch {}
}

export default function PartyLiveScreen({ state, onExitHome, onToast }) {
  const [savedCode, setSavedCode] = useState(readSavedCode);
  const [codeInput, setCodeInput] = useState(() => extractCodeFromQr());
  const [verifying, setVerifying] = useState(false);
  const [requestingDrink, setRequestingDrink] = useState(false);
  const [cooldownEndMs, setCooldownEndMs] = useState(0);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [error, setError] = useState('');

  // Auto-verify & enter party seamlessly when guest opens via QR scan (`#/party?code=XXXX`)!
  useEffect(() => {
    const qrCode = extractCodeFromQr();
    if (!qrCode) return;
    if (qrCode === savedCode) {
      try {
        window.sessionStorage.removeItem(PENDING_PARTY_CODE_KEY);
      } catch {}
      return;
    }
    let active = true;
    setVerifying(true);
    setError('');
    setCodeInput(qrCode);
    apiCall('party.verifyCode', { code: qrCode })
      .then((res) => {
        if (!active) return;
        saveCode(res.partyCode);
        setSavedCode(res.partyCode);
        setCodeInput('');
        try {
          window.sessionStorage.removeItem(PENDING_PARTY_CODE_KEY);
        } catch {}
        onToast?.({ type: 'success', message: 'QR verified — you’re in the party!' });
      })
      .catch((err) => {
        if (!active) return;
        setError(err.message);
      })
      .finally(() => {
        if (active) setVerifying(false);
      });
    return () => {
      active = false;
    };
  }, [savedCode, onToast]);

  useEffect(() => {
    if (!cooldownEndMs || cooldownEndMs <= Date.now()) return undefined;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t >= cooldownEndMs) setCooldownEndMs(0);
    }, 500);
    return () => window.clearInterval(id);
  }, [cooldownEndMs]);

  const waitSec = cooldownEndMs > nowMs ? Math.ceil((cooldownEndMs - nowMs) / 1000) : 0;

  async function handleVerifyCode(e) {
    e.preventDefault();
    const clean = codeInput.replace(/\D+/g, '').slice(0, 4);
    if (clean.length !== 4) {
      setError('Enter the 4-digit code shown on the projector.');
      return;
    }
    setError('');
    setVerifying(true);
    try {
      const res = await apiCall('party.verifyCode', { code: clean });
      saveCode(res.partyCode);
      setSavedCode(res.partyCode);
      setCodeInput('');
      onToast?.({ type: 'success', message: 'You’re in the live party room!' });
    } catch (err) {
      setError(err.message);
    } finally {
      setVerifying(false);
    }
  }

  async function handleAskForDrink() {
    if (waitSec > 0 || requestingDrink) return;
    setError('');
    setRequestingDrink(true);
    try {
      const res = await apiCall('party.requestDrink', { code: savedCode });
      const cd = (res?.cooldownSec || 20) * 1000;
      setCooldownEndMs(Date.now() + cd);
      setNowMs(Date.now());
      onToast?.({ type: 'success', message: 'Sent to the projector! Look up! 🍻' });
    } catch (err) {
      if (err?.code === 'INVALID_PARTY_CODE') {
        saveCode('');
        setSavedCode('');
        setError('Party code changed — enter the new code from the projector.');
      } else if (err?.code === 'DRINK_COOLDOWN' && err?.details?.retryAfterSec) {
        setCooldownEndMs(Date.now() + err.details.retryAfterSec * 1000);
        setNowMs(Date.now());
      } else {
        setError(err.message);
      }
      onToast?.({ type: 'error', message: err.message });
    } finally {
      setRequestingDrink(false);
    }
  }

  const displayName = state?.me?.username
    ? state.me.username.charAt(0).toUpperCase() + state.me.username.slice(1)
    : 'friend';

  return (
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white safe-top safe-bottom">
      <FestiveEffects mode={savedCode ? 'rich' : 'subtle'} />

      <header className="relative z-10 mx-auto flex max-w-2xl items-center justify-between border-b border-white/20 px-5 py-4">
        <button
          type="button"
          onClick={onExitHome}
          className="border-b border-white/40 pb-0.5 text-sm font-light text-white hover:border-white"
        >
          Home
        </button>
        <span className="font-display text-base text-white">Live party room</span>
        {savedCode ? (
          <span className="text-xs font-light text-white/70">Code {savedCode}</span>
        ) : (
          <span className="text-xs font-light text-white/50">Locked</span>
        )}
      </header>

      <main className="relative z-10 mx-auto max-w-2xl px-5 pb-14 pt-8">
        {!savedCode ? (
          <form onSubmit={handleVerifyCode} className="lux-light mx-auto max-w-sm space-y-6 p-7 text-center">
            <div>
              <p className="text-xs font-medium text-emeraldLux">Enter party</p>
              <h1 className="mt-1 font-display text-3xl font-normal text-bottle">
                Enter projector code
              </h1>
              <p className="mt-2 text-xs font-light text-bottle/70">
                Look at the big screen for the 4-digit code to unlock live drink alerts &amp; DJ requests.
              </p>
            </div>
            {error && (
              <div className="border-l-2 border-crimson bg-crimson/10 px-3 py-2 text-left text-xs text-bottle">
                {error}
              </div>
            )}
            <input
              type="text"
              inputMode="numeric"
              pattern="\d{4}"
              maxLength={4}
              autoFocus
              required
              placeholder="0000"
              value={codeInput}
              onChange={(e) => setCodeInput(e.target.value.replace(/\D+/g, '').slice(0, 4))}
              className="input-light text-center font-display text-4xl tracking-[0.35em]"
            />
            <button type="submit" disabled={verifying || codeInput.length !== 4} className="btn-primary w-full py-3.5">
              {verifying ? 'Checking…' : 'Enter party'}
            </button>
          </form>
        ) : (
          <div className="space-y-8">
            <div className="border-b border-white/20 pb-5">
              <p className="text-xs font-medium text-emeraldLux">Connected live</p>
              <h1 className="mt-1 font-display text-4xl font-normal text-white">
                Party time, {displayName}
              </h1>
              <p className="mt-1 text-sm font-light text-white/80">
                Tap below to flash the projector screen or drop a song for the DJ.
              </p>
            </div>

            {error && (
              <div className="border-l-2 border-crimson bg-bottleDark px-4 py-3 text-xs text-white">
                {error}
              </div>
            )}

            {/* Big Ask-for-a-drink button */}
            <section className="space-y-3 border border-white/25 bg-bottleDark/90 p-6 text-center">
              <p className="text-xs font-light text-white/75">
                Thirsty? Alert the hosts on the big screen
              </p>
              <button
                type="button"
                disabled={waitSec > 0 || requestingDrink}
                onClick={handleAskForDrink}
                className="w-full bg-crimson py-6 font-display text-3xl font-normal text-white transition-opacity hover:opacity-90 disabled:opacity-50"
                style={{ borderRadius: '2px' }}
              >
                {waitSec > 0
                  ? `Wait ${waitSec}s…`
                  : requestingDrink
                    ? 'Sending…'
                    : 'Ask for a drink 🍻'}
              </button>
              <p className="text-[11px] font-light text-white/55">
                Shows your name live on the projector with a sound cue (20 s cooldown).
              </p>
            </section>

            {/* DJ Song Request Queue (3/hr limit + live countdown) */}
            <MusicRequestCard onToast={onToast} />

            {/* Quick shortcuts */}
            <div className="grid grid-cols-2 gap-3 border-t border-white/20 pt-6">
              <button
                type="button"
                onClick={() => {
                  window.location.hash = '#/games';
                }}
                className="btn-ghost py-3 text-xs"
              >
                Play game &amp; leaderboard
              </button>
              <button
                type="button"
                onClick={() => {
                  window.location.hash = '#/drinks';
                }}
                className="btn-ghost py-3 text-xs"
              >
                My drinks check
              </button>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
