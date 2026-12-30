import React, { useEffect, useState } from 'react';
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
import HomeAnnouncements from '../components/HomeAnnouncements';
import MusicRequestCard from '../components/MusicRequestCard';
import { gameAudio } from '../utils/gameAudio';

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

  // Preload RSVP scene backdrops and lazy-load Three.js chunk only if guest still has RSVP steps left
  useEffect(() => {
    if (isConfirmed) {
      preloadImages([PARTY_CONTENT.welcome.image]);
      return undefined;
    }
    preloadImages([
      PARTY_CONTENT.welcome.image,
      PARTY_CONTENT.acts[1].backdrop,
      PARTY_CONTENT.acts[2].backdrop,
      PARTY_CONTENT.acts[3].backdrop,
      PARTY_CONTENT.finale.image,
    ]);
    const idleTimer = window.setTimeout(() => {
      import('../components/RsvpScene3D').catch(() => {});
    }, 500);
    return () => window.clearTimeout(idleTimer);
  }, [isConfirmed]);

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
    <div className="relative min-h-screen w-full overflow-x-clip bg-bottle text-white safe-top safe-bottom">
      <FestiveEffects mode={bigFireworks || isConfirmed ? 'barrage' : 'rich'} />

      {/* Minimal hairline navigation */}
      <header className="relative z-10 mx-auto flex max-w-6xl items-center justify-between border-b border-white/20 px-6 py-5 md:px-12">
        <span className="font-display text-lg text-white">Sree Eshwara Nilayam</span>
        <div className="flex items-center gap-6 text-sm font-light text-white/85">
          <span>@{state.me.username}</span>
          <button
            type="button"
            onClick={onLogout}
            className="border-b border-white/40 pb-0.5 text-white hover:border-white"
            aria-label="Sign out"
          >
            Sign out
          </button>
        </div>
      </header>

      {/* Editorial full-width hero + single main focus */}
      <main className="relative z-10 mx-auto max-w-6xl px-5 pb-12 pt-6 md:px-12 md:pb-16 md:pt-14">
        <div className="md:grid md:grid-cols-12 md:items-center md:gap-14">
          {/* Architectural frame */}
          <div className="md:col-span-6">
            <div
              className="relative aspect-[16/9] w-full overflow-hidden border border-white/25 bg-pine md:aspect-square"
              style={{ borderRadius: '2px' }}
            >
              {!heroLoaded && <div className="absolute inset-0 bg-pine" />}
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
              <div className="absolute bottom-0 left-0 right-0 h-1 bg-emeraldLux" />
            </div>
          </div>

          {/* Right column: Guest identity + single primary button */}
          <div className="mt-6 md:col-span-6 md:mt-0">
            <div className="mb-5 flex items-center gap-4 border-b border-white/20 pb-5 md:mb-8 md:gap-5 md:pb-6">
              {photoState === 'ready' && photoUrl ? (
                <img
                  src={photoUrl}
                  alt={displayName}
                  onError={() => setPhoto(null, 'error')}
                  className="h-16 w-16 shrink-0 border border-white/50 object-cover"
                  style={{ borderRadius: '2px' }}
                />
              ) : photoState === 'loading' ? (
                <div
                  className="h-16 w-16 shrink-0 border border-white/25 bg-pine"
                  style={{ borderRadius: '2px' }}
                />
              ) : (
                <div
                  className="flex h-16 w-16 shrink-0 items-center justify-center border border-white/50 bg-emeraldLux font-display text-lg text-white"
                  style={{ borderRadius: '2px' }}
                >
                  {displayName.slice(0, 2)}
                </div>
              )}

              <div className="min-w-0">
                <p className="text-sm font-light text-white/75">
                  {isConfirmed ? copy.confirmedBadge : copy.badge}
                </p>
                <p className="truncate text-sm font-normal text-white">{state.me.email}</p>
                {state.me.phone && (
                  <p className="text-xs font-light text-white/70">+{state.me.phone}</p>
                )}
              </div>
            </div>

            <h1 className="font-display text-[42px] font-normal leading-[1.03] tracking-[-0.02em] text-white md:text-[68px]">
              {isConfirmed ? `See you, ${displayName}` : `Hey, ${displayName}`}
            </h1>

            <p className="mt-3 max-w-md text-[15px] font-light leading-relaxed text-white/85 md:mt-4 md:text-lg">
              {isConfirmed
                ? state.drinks?.hasResponse
                  ? copy.confirmedDrinksDoneSubtitle
                  : copy.confirmedSubtitle
                : hasProgress
                  ? copy.inProgressSubtitle
                  : copy.subtitle}
            </p>

            {state.rsvp.status === 'declined' && (
              <div className="mt-4 border-l-2 border-crimson pl-3 text-sm font-light text-white/90">
                Paused at step {state.rsvp.declinedAtAct} — pick up right there.
              </div>
            )}

            <div className="mt-6 flex flex-col gap-3 md:mt-9">
              {isConfirmed ? (
                <>
                  <div className="flex flex-col gap-3 sm:flex-row sm:flex-wrap sm:items-center sm:gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        window.location.hash = '#/party';
                      }}
                      className="btn-primary w-full px-8 py-4 sm:w-auto"
                    >
                      Enter party
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        gameAudio.preloadMain();
                        gameAudio.playIntro();
                        window.location.hash = '#/games';
                      }}
                      className="btn-secondary w-full px-6 py-4 sm:w-auto"
                    >
                      Play the game &amp; leaderboard
                    </button>
                    {state.drinks?.enabled !== false && (
                      <button
                        type="button"
                        onClick={() => {
                          window.location.hash = '#/drinks';
                        }}
                        className="btn-ghost w-full px-5 py-4 sm:w-auto"
                      >
                        {state.drinks?.hasResponse ? 'Edit my drinks' : 'Drinks check 🍻'}
                      </button>
                    )}
                  </div>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleChangeClick}
                    className="self-start border-b border-white/40 pb-0.5 text-sm font-light text-white/85 hover:border-white hover:text-white disabled:opacity-45"
                  >
                    {copy.changeRsvpCta}
                  </button>
                </>
              ) : (
                <div className="flex flex-col gap-3 sm:flex-row sm:items-center md:gap-5">
                  <button
                    type="button"
                    disabled={busy}
                    onClick={handleStartClick}
                    className="btn-primary w-full px-8 py-4 sm:w-auto"
                  >
                    {hasProgress ? copy.resumeCta : copy.startCta}
                  </button>
                  <span className="text-xs font-light text-white/65">
                    Takes less than a minute
                  </span>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Contrast soft-white #F4F6F3 strip: live countdown + games line */}
        <section className="lux-light mt-14 grid gap-6 px-6 py-7 md:mt-20 md:grid-cols-12 md:items-center md:px-10 md:py-8">
          <div className="md:col-span-4">
            <p className="text-xs font-medium text-emeraldLux">Countdown to midnight</p>
            <p className="mt-1 font-display text-2xl font-normal text-bottle">
              1 January 2027
            </p>
          </div>
          <div className="border-t border-bottle/15 pt-5 md:col-span-5 md:border-l md:border-t-0 md:pl-8 md:pt-0">
            <NewYearCountdown
              serverNowIso={state.config.serverNowIso}
              targetIso={state.config.countdownTargetIso}
              variant="light"
              onZero={() => setBigFireworks(true)}
            />
          </div>
          <div className="border-t border-bottle/15 pt-4 text-xs text-bottle/70 md:col-span-3 md:border-l md:border-t-0 md:pl-8 md:pt-0">
            <p className="font-medium text-bottle">Party games</p>
            <p className="mt-0.5 font-light">
              {isConfirmed ? 'Unlocked — play now' : 'Unlocks after you confirm'}
            </p>
          </div>
        </section>

        {/* Live Updates & Admin Announcements */}
        <HomeAnnouncements />

        {/* Guest Music Request Queue (3 per rolling hour, live countdown) */}
        <MusicRequestCard onToast={onToast} />
      </main>
    </div>
  );
}
