import React, { useEffect, useRef, useState } from 'react';
import { apiCall } from '../api/client';
import { bottleMeta, rideMeta } from '../config/gameContent';
import { getCachedPhoto, setCachedPhoto } from '../utils/photoCache';
import FestiveEffects from './FestiveEffects';

/**
 * Editorial hairline leaderboard with zero PII (no phones, emails, or allergies).
 * - Distinct framing for 1st (crimson bar + champion label), 2nd (ivory bar), 3rd (emerald bar).
 * - Customized highlight for the logged-in player on BOTH podium and lower ranks.
 * - Smooth climb animation (+ scroll into view on a new personal high score).
 */
export default function Leaderboard({
  rows = [],
  frozen = false,
  highlightUserId = null,
  celebrateHighScore = false,
  projector = false,
  scope = 'guest',
}) {
  const [photos, setPhotos] = useState({});
  const [climbing, setClimbing] = useState(Boolean(highlightUserId && celebrateHighScore));
  const myRowRef = useRef(null);

  const myEntry = highlightUserId ? rows.find((r) => r.userId === highlightUserId) : null;

  useEffect(() => {
    if (!highlightUserId) return undefined;
    if (!celebrateHighScore) {
      setClimbing(false);
      return undefined;
    }
    setClimbing(true);
    const t = window.setTimeout(() => {
      setClimbing(false);
      if (myRowRef.current) {
        myRowRef.current.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    }, 110);
    return () => window.clearTimeout(t);
  }, [highlightUserId, celebrateHighScore, rows.length, myEntry?.rank]);

  useEffect(() => {
    const missing = rows
      .filter((r) => r.hasPhoto)
      .filter((r) => {
        const cached = getCachedPhoto(r.userId, r.photoUpdatedAt, true);
        if (cached && !photos[r.userId]) {
          setPhotos((prev) => ({ ...prev, [r.userId]: cached }));
          return false;
        }
        return !cached && !photos[r.userId];
      })
      .map((r) => r.userId)
      .slice(0, 24);

    if (!missing.length) return;
    let active = true;
    apiCall('game.getLeaderboardPhotos', { userIds: missing }, { scope })
      .then((res) => {
        if (!active || !res?.photos) return;
        setPhotos((prev) => ({ ...prev, ...res.photos }));
        rows.forEach((r) => {
          if (res.photos[r.userId]) {
            setCachedPhoto(r.userId, r.photoUpdatedAt, res.photos[r.userId], true);
          }
        });
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, [rows, scope]);

  const top3 = rows.slice(0, 3);
  const rest = rows.slice(3);
  const hasChampion = Boolean(top3[0]);

  return (
    <div className="relative space-y-5">
      {hasChampion && projector && <FestiveEffects mode="barrage" />}

      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/20 pb-3">
        <h2
          className={`font-display font-normal text-snow ${
            projector ? 'text-4xl' : 'text-2xl'
          }`}
        >
          Leaderboard
        </h2>
        <div className="flex items-center gap-3 text-xs font-light text-snow/75">
          {!projector && myEntry && (
            <span className="border-b border-crimson pb-0.5 text-snow">
              {celebrateHighScore
                ? `New best · #${myEntry.rank}`
                : `Your spot · #${myEntry.rank}`}
            </span>
          )}
          {frozen && <span>Final · Frozen</span>}
        </div>
      </div>

      {!rows.length ? (
        <div className="border-b border-white/15 py-10 text-center text-sm font-light text-snow/65">
          No scores yet — be the first on the road.
        </div>
      ) : (
        <>
          {/* Podium (sharp architectural blocks, distinct 1st / 2nd / 3rd + customized You frame) */}
          <div className="grid grid-cols-3 items-end gap-3 md:gap-5">
            {[top3[1], top3[0], top3[2]].map((entry, slotIdx) => {
              if (!entry) return <div key={`empty-${slotIdx}`} />;
              const isFirst = entry.rank === 1;
              const isSecond = entry.rank === 2;
              const ride = rideMeta(entry.ride);
              const bottle = bottleMeta(entry.bottle);
              const photo = photos[entry.userId];
              const isMe = Boolean(highlightUserId && entry.userId === highlightUserId);

              return (
                <div
                  key={entry.userId}
                  ref={isMe ? myRowRef : null}
                  className={`relative flex flex-col items-center border px-3 text-center transition-all duration-700 ease-out ${
                    climbing && isMe ? 'translate-y-20 opacity-0' : 'translate-y-0 opacity-100'
                  } ${
                    isMe
                      ? 'bg-softWhite text-bottle border-softWhite border-t-4 border-t-crimson'
                      : 'bg-bottleDark/90 text-snow'
                  } ${
                    !isMe && isFirst
                      ? 'border-white/40 border-t-4 border-t-crimson pb-6 pt-7'
                      : !isMe && isSecond
                        ? 'border-white/25 border-t-2 border-t-snow pb-5 pt-5'
                        : !isMe
                          ? 'border-white/25 border-t-2 border-t-emeraldLux pb-4 pt-5'
                          : isFirst
                            ? 'pb-6 pt-7'
                            : 'pb-5 pt-5'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  <div
                    className={`mb-2 font-display text-xs italic ${
                      isMe ? 'text-bottle/80' : 'text-snow/80'
                    }`}
                  >
                    {isFirst ? 'Champion · 1' : `#${entry.rank}`}
                    {isMe ? ' · You' : ''}
                  </div>
                  {photo ? (
                    <img
                      src={photo}
                      alt={entry.username}
                      className={`border object-cover ${
                        isFirst
                          ? 'h-16 w-16 md:h-20 md:w-20'
                          : 'h-12 w-12 md:h-16 md:w-16'
                      } ${isMe ? 'border-bottle/40' : isFirst ? 'border-snow/70' : 'border-white/40'}`}
                      style={{ borderRadius: '2px' }}
                    />
                  ) : (
                    <div
                      className={`flex items-center justify-center border font-display text-snow ${
                        isFirst
                          ? 'h-16 w-16 bg-crimson text-xl md:h-20 md:w-20'
                          : 'h-12 w-12 bg-emeraldLux text-base md:h-16 md:w-16'
                      } ${isMe ? 'border-bottle/30' : 'border-white/40'}`}
                      style={{ borderRadius: '2px' }}
                    >
                      {entry.username.slice(0, 2)}
                    </div>
                  )}
                  <div
                    className={`mt-2.5 w-full truncate ${
                      isMe ? 'font-medium text-bottle' : 'font-normal text-snow'
                    } ${projector ? 'text-base' : 'text-xs'}`}
                  >
                    @{entry.username}
                  </div>
                  <div
                    className={`mt-0.5 font-display font-normal tabular-nums ${
                      isMe ? 'text-bottle' : 'text-snow'
                    } ${isFirst ? 'text-2xl md:text-3xl' : 'text-xl md:text-2xl'}`}
                  >
                    {entry.score}
                  </div>
                  <div
                    className={`mt-1 text-[11px] font-light ${
                      isMe ? 'text-bottle/70' : 'text-snow/65'
                    }`}
                  >
                    {ride.short} · {bottle.short}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Remaining ranks — hairline horizontal rules, warm-ivory ribbon highlight for `isMe` */}
          {rest.length > 0 && (
            <div className="divide-y divide-white/15 border-t border-white/20">
              {rest.map((entry) => {
                const ride = rideMeta(entry.ride);
                const bottle = bottleMeta(entry.bottle);
                const photo = photos[entry.userId];
                const isMe = Boolean(highlightUserId && entry.userId === highlightUserId);
                return (
                  <div
                    key={entry.userId}
                    ref={isMe ? myRowRef : null}
                    className={`flex items-center justify-between gap-3 transition-all duration-700 ease-out ${
                      climbing && isMe ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
                    } ${
                      isMe
                        ? 'my-1 border-l-4 border-crimson bg-softWhite px-3.5 py-3.5 text-bottle'
                        : 'px-2 py-3 text-snow'
                    }`}
                    style={isMe ? { borderRadius: '2px' } : undefined}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span
                        className={`w-7 font-display text-sm tabular-nums ${
                          isMe ? 'font-medium text-bottle' : 'text-snow/65'
                        }`}
                      >
                        {entry.rank}
                      </span>
                      {photo ? (
                        <img
                          src={photo}
                          alt={entry.username}
                          className={`h-9 w-9 border object-cover ${
                            isMe ? 'border-bottle/35' : 'border-white/30'
                          }`}
                          style={{ borderRadius: '2px' }}
                        />
                      ) : (
                        <div
                          className={`flex h-9 w-9 items-center justify-center border font-display text-xs text-snow ${
                            isMe ? 'border-bottle/30 bg-crimson' : 'border-white/25 bg-pine'
                          }`}
                          style={{ borderRadius: '2px' }}
                        >
                          {entry.username.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div
                          className={`flex items-baseline gap-2 truncate ${
                            isMe ? 'font-medium text-bottle' : 'font-normal text-snow'
                          } ${projector ? 'text-lg' : 'text-sm'}`}
                        >
                          <span className="truncate">@{entry.username}</span>
                          {isMe && (
                            <span className="shrink-0 text-[11px] font-medium text-crimson">
                              You
                            </span>
                          )}
                        </div>
                        <div
                          className={`text-xs font-light ${
                            isMe ? 'text-bottle/70' : 'text-snow/60'
                          }`}
                        >
                          {ride.short} · {bottle.short}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-display font-normal tabular-nums ${
                        isMe ? 'text-bottle' : 'text-snow'
                      } ${projector ? 'text-3xl' : 'text-xl'}`}
                    >
                      {entry.score}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </>
      )}
    </div>
  );
}
