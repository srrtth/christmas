import React, { useEffect, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Gamepad2,
  LogOut,
  Mail,
  Phone,
  RotateCcw,
  Sparkles,
} from 'lucide-react';
import { apiCall } from '../api/client';
import { PARTY_CONTENT } from '../config/partyContent';
import {
  generateThumbFromDataUrl,
  getCachedPhoto,
  preloadImages,
  setCachedPhoto,
} from '../utils/photoCache';
import FestiveEffects from '../components/FestiveEffects';
import NewYearCountdown from '../components/NewYearCountdown';

function formatDisplayName(username) {
  if (!username) return 'friend';
  return username.charAt(0).toUpperCase() + username.slice(1);
}

export default function WelcomeScreen({
  state,
  photoUrl: sharedPhotoUrl,
  photoState: sharedPhotoState,
  onPhotoUpdate,
  onStartOrResumeRsvp,
  onChangeRsvp,
  onLogout,
  onToast,
}) {
  const cachedInitial = getCachedPhoto(state.me.id, state.me.photoUpdatedAt, true);
  const [localPhotoUrl, setLocalPhotoUrl] = useState(sharedPhotoUrl || cachedInitial);
  const [localPhotoState, setLocalPhotoState] = useState(
    !state.me.hasPhoto
      ? 'none'
      : sharedPhotoUrl || cachedInitial
        ? 'ready'
        : sharedPhotoState === 'error'
          ? 'error'
          : 'loading'
  );
  const [heroLoaded, setHeroLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [bigFireworks, setBigFireworks] = useState(false);

  const photoUrl = localPhotoUrl || sharedPhotoUrl;
  const photoState = localPhotoState;
  const displayName = formatDisplayName(state.me.username);
  const isConfirmed = state.rsvp.status === 'confirmed';
  const hasProgress = state.rsvp.status === 'in_progress' || state.rsvp.status === 'declined';

  const setPhoto = (url, status) => {
    setLocalPhotoUrl(url);
    setLocalPhotoState(status);
    onPhotoUpdate?.(url, status);
  };

  // Preload RSVP scene backdrops and lazy-load Three.js chunk while user is on Welcome
  useEffect(() => {
    preloadImages([
      PARTY_CONTENT.welcome.image,
      PARTY_CONTENT.acts[1].backdrop,
      PARTY_CONTENT.acts[2].backdrop,
      PARTY_CONTENT.acts[3].backdrop,
      PARTY_CONTENT.finale.image,
    ]);
    const idleTimer = window.setTimeout(() => {
      import('../components/RsvpScene3D').catch(() => {});
    }, 350);
    return () => window.clearTimeout(idleTimer);
  }, []);

  // Load small thumbnail with instant localStorage cache + lazy backfill for older photos
  useEffect(() => {
    let active = true;
    async function loadPhoto() {
      if (!state.me.hasPhoto) {
        setPhoto(null, 'none');
        return;
      }
      const cached = getCachedPhoto(state.me.id, state.me.photoUpdatedAt, true);
      if (cached) {
        setPhoto(cached, 'ready');
        return;
      }
      setPhoto(null, 'loading');
      try {
        const res = await apiCall('photo.get', { thumb: true });
        if (!active) return;
        if (!res.dataUrl) {
          setPhoto(null, 'error');
          return;
        }
        setPhoto(res.dataUrl, 'ready');
        setCachedPhoto(state.me.id, res.updatedAt || state.me.photoUpdatedAt, res.dataUrl, true);

        if (res.hasSeparateThumb === false && res.dataUrl.length > 45000) {
          generateThumbFromDataUrl(res.dataUrl, 144, 0.7)
            .then((thumbUrl) => {
              setCachedPhoto(state.me.id, res.updatedAt || state.me.photoUpdatedAt, thumbUrl, true);
              return apiCall('photo.uploadThumb', { thumbDataUrl: thumbUrl });
            })
            .catch(() => {});
        }
      } catch {
        if (active) setPhoto(null, 'error');
      }
    }
    loadPhoto();
    return () => {
      active = false;
    };
  }, [state.me.id, state.me.hasPhoto, state.me.photoUpdatedAt]);

  async function handleStartClick() {
    setBusy(true);
    try {
      await onStartOrResumeRsvp();
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  async function handleChangeClick() {
    const ok = window.confirm('Change your RSVP?');
    if (!ok) return;
    setBusy(true);
    try {
      await onChangeRsvp();
    } catch (err) {
      onToast({ type: 'error', message: err.message });
    } finally {
      setBusy(false);
    }
  }

  const copy = PARTY_CONTENT.welcome;

  return (
    <div className="relative mx-auto flex min-h-screen w-full max-w-md flex-col px-4 py-6 safe-top safe-bottom">
      <FestiveEffects mode={bigFireworks || isConfirmed ? 'finale' : 'start'} />

      {/* Top mini bar */}
      <div className="relative z-10 mb-3 flex items-center justify-between">
        <span className="font-mono text-[11px] font-bold uppercase tracking-[0.16em] text-mint">
          @{state.me.username}
        </span>
        <button
          type="button"
          onClick={onLogout}
          className="btn-ghost px-3 py-1.5 text-xs"
          aria-label="Sign out"
        >
          <LogOut className="h-3.5 w-3.5" />
          Sign out
        </button>
      </div>

      {/* Personalized Welcome Card with Hero + Big Avatar */}
      <div className="glass animate-pop-in relative z-10 overflow-hidden rounded-[28px] shadow-2xl">
        <div className="relative aspect-[16/8] w-full overflow-hidden bg-pine">
          {!heroLoaded && <div className="absolute inset-0 animate-pulse bg-white/10" />}
          <img
            src={copy.image}
            alt={copy.imageAlt}
            loading="eager"
            decoding="async"
            onLoad={() => setHeroLoaded(true)}
            onError={() => setHeroLoaded(true)}
            className={`h-full w-full object-cover transition-opacity duration-200 ${
              heroLoaded ? 'opacity-100' : 'opacity-0'
            }`}
          />
          <div className="absolute inset-x-0 bottom-0 h-20 bg-gradient-to-t from-pine to-transparent" />
          <div className="absolute right-4 top-3">
            <span
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 font-mono text-[10px] font-bold uppercase tracking-[0.14em] text-white ${
                isConfirmed
                  ? 'border-green-300/60 bg-festiveGreen/90'
                  : 'border-white/30 bg-festiveRed/90'
              }`}
            >
              {isConfirmed ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Sparkles className="h-3.5 w-3.5" />}
              {isConfirmed ? copy.confirmedBadge : copy.badge}
            </span>
          </div>
        </div>

        {/* Overlapping personal avatar */}
        <div className="relative -mt-14 flex flex-col items-center px-5 text-center">
          {photoState === 'ready' && photoUrl ? (
            <img
              src={photoUrl}
              alt={displayName}
              onError={() => setPhoto(null, 'error')}
              className="h-24 w-24 rounded-full border-4 border-pine object-cover ring-2 ring-mint shadow-glowGreen"
            />
          ) : photoState === 'loading' ? (
            <div className="h-24 w-24 animate-pulse rounded-full border-4 border-pine bg-white/20 ring-2 ring-white/30" />
          ) : (
            <div className="flex h-24 w-24 items-center justify-center rounded-full border-4 border-pine bg-festiveRed/80 font-display text-3xl font-extrabold text-white ring-2 ring-white/50 shadow-glowRed">
              {displayName.slice(0, 2).toUpperCase()}
            </div>
          )}

          <h1 className="mt-3 font-display text-3xl font-extrabold leading-tight text-white">
            {isConfirmed ? `See you, ${displayName}!` : `Hey, ${displayName}!`}
          </h1>
          <p className="mt-1 text-sm text-white/80">
            {isConfirmed
              ? copy.confirmedSubtitle
              : hasProgress
                ? copy.inProgressSubtitle
                : copy.subtitle}
          </p>

          {/* Personal details strip */}
          <div className="mt-3.5 flex flex-wrap items-center justify-center gap-2 text-[11px]">
            <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/35 px-3 py-1 font-mono text-white/85">
              <Mail className="h-3 w-3 text-mint" />
              {state.me.email}
            </span>
            {state.me.phone && (
              <span className="inline-flex items-center gap-1 rounded-full border border-white/15 bg-black/35 px-3 py-1 font-mono text-white/85">
                <Phone className="h-3 w-3 text-red-300" />
                +{state.me.phone}
              </span>
            )}
          </div>
        </div>

        <div className="space-y-3 p-5 pt-4">
          {state.rsvp.status === 'declined' && (
            <div className="rounded-2xl border border-red-400/50 bg-festiveRed/20 px-3.5 py-2.5 text-center text-xs text-white">
              Paused at step <strong>{state.rsvp.declinedAtAct}</strong> — pick up right there.
            </div>
          )}

          {isConfirmed ? (
            <div className="space-y-2.5">
              <button
                type="button"
                onClick={() => {
                  window.location.hash = '#/games';
                }}
                className="btn-red w-full"
              >
                <Gamepad2 className="h-4 w-4" />
                Play the game &amp; leaderboard
              </button>
              <button type="button" disabled={busy} onClick={handleChangeClick} className="btn-ghost w-full">
                <RotateCcw className="h-4 w-4 text-mint" />
                {copy.changeRsvpCta}
              </button>
            </div>
          ) : (
            <button type="button" disabled={busy} onClick={handleStartClick} className="btn-green w-full">
              {hasProgress ? copy.resumeCta : copy.startCta}
              <ArrowRight className="h-4 w-4" />
            </button>
          )}
        </div>
      </div>

      {/* Live IST Countdown */}
      <div className="relative z-10 mt-4">
        <NewYearCountdown
          serverNowIso={state.config.serverNowIso}
          targetIso={state.config.countdownTargetIso}
          variant="compact"
          onZero={() => setBigFireworks(true)}
        />
      </div>

      {/* Reserved games slot */}
      <div className="relative z-10 mt-4">
        {copy.comingSoonSlots.map((slot) => (
          <div key={slot.id} className="glass flex items-center justify-between rounded-2xl px-4 py-3 opacity-80">
            <div className="flex items-center gap-2.5">
              <Gamepad2 className="h-4 w-4 text-mint" />
              <span className="text-sm font-bold text-white">{slot.label}</span>
            </div>
            <span className="font-mono text-[10px] uppercase tracking-wider text-white/60">
              {slot.note}
            </span>
          </div>
        ))}
      </div>
    </div>
  );
}
