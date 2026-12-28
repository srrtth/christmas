import React, { useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import { bottleMeta, rideMeta } from '../config/gameContent';
import { getCachedPhoto, setCachedPhoto } from '../utils/photoCache';
import FestiveEffects from './FestiveEffects';

/**
 * Editorial hairline leaderboard with zero PII (no phones, emails, or allergies).
 * - Distinct framing for 1st (crimson bar + crown line), 2nd (soft white bar), 3rd (emerald bar).
 * - Smooth climb animation when `highlightUserId` is set after a try.
 */
export default function Leaderboard({
  rows = [],
  frozen = false,
  highlightUserId = null,
  projector = false,
  scope = 'guest',
}) {
  const [photos, setPhotos] = useState({});
  const [climbing, setClimbing] = useState(Boolean(highlightUserId));

  useEffect(() => {
    if (!highlightUserId) return undefined;
    setClimbing(true);
    const t = window.setTimeout(() => setClimbing(false), 90);
    return () => window.clearTimeout(t);
  }, [highlightUserId, rows.length]);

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
    <div className="relative space-y-6">
      {hasChampion && projector && <FestiveEffects mode="barrage" />}

      <div className="flex items-baseline justify-between border-b border-white/20 pb-3">
        <h2
          className={`font-display font-normal text-white ${
            projector ? 'text-4xl' : 'text-2xl'
          }`}
        >
          Leaderboard
        </h2>
        {frozen && (
          <span className="text-xs font-light text-white/75">Final · Frozen</span>
        )}
      </div>

      {!rows.length ? (
        <div className="border-b border-white/15 py-10 text-center text-sm font-light text-white/65">
          No scores yet — be the first on the road.
        </div>
      ) : (
        <>
          {/* Podium (sharp architectural blocks, distinct 1st / 2nd / 3rd rules) */}
          <div className="grid grid-cols-3 items-end gap-3 md:gap-5">
            {[top3[1], top3[0], top3[2]].map((entry, slotIdx) => {
              if (!entry) return <div key={`empty-${slotIdx}`} />;
              const isFirst = entry.rank === 1;
              const isSecond = entry.rank === 2;
              const ride = rideMeta(entry.ride);
              const bottle = bottleMeta(entry.bottle);
              const photo = photos[entry.userId];
              const isMe = highlightUserId && entry.userId === highlightUserId;

              return (
                <div
                  key={entry.userId}
                  className={`relative flex flex-col items-center border bg-bottleDark/90 px-3 text-center transition-all duration-700 ${
                    climbing && isMe ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
                  } ${
                    isFirst
                      ? 'border-white/40 border-t-4 border-t-crimson pb-6 pt-7'
                      : isSecond
                        ? 'border-white/25 border-t-2 border-t-white pb-5 pt-5'
                        : 'border-white/25 border-t-2 border-t-emeraldLux pb-4 pt-5'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  <div className="mb-2 font-display text-xs italic text-white/80">
                    {isFirst ? 'Champion · 1' : `#${entry.rank}`}
                  </div>
                  {photo ? (
                    <img
                      src={photo}
                      alt={entry.username}
                      className={`border object-cover ${
                        isFirst
                          ? 'h-16 w-16 border-white/70 md:h-20 md:w-20'
                          : 'h-12 w-12 border-white/40 md:h-16 md:w-16'
                      }`}
                      style={{ borderRadius: '2px' }}
                    />
                  ) : (
                    <div
                      className={`flex items-center justify-center border font-display text-white ${
                        isFirst
                          ? 'h-16 w-16 border-white/70 bg-crimson text-xl md:h-20 md:w-20'
                          : 'h-12 w-12 border-white/40 bg-emeraldLux text-base md:h-16 md:w-16'
                      }`}
                      style={{ borderRadius: '2px' }}
                    >
                      {entry.username.slice(0, 2)}
                    </div>
                  )}
                  <div
                    className={`mt-2.5 w-full truncate font-normal text-white ${
                      projector ? 'text-base' : 'text-xs'
                    }`}
                  >
                    @{entry.username}
                  </div>
                  <div
                    className={`mt-0.5 font-display font-normal tabular-nums text-white ${
                      isFirst ? 'text-2xl md:text-3xl' : 'text-xl md:text-2xl'
                    }`}
                  >
                    {entry.score}
                  </div>
                  <div className="mt-1 text-[11px] font-light text-white/65">
                    {ride.short} · {bottle.short}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Remaining ranks — hairline horizontal rules */}
          {rest.length > 0 && (
            <div className="divide-y divide-white/15 border-t border-white/20">
              {rest.map((entry) => {
                const ride = rideMeta(entry.ride);
                const bottle = bottleMeta(entry.bottle);
                const photo = photos[entry.userId];
                const isMe = highlightUserId && entry.userId === highlightUserId;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 px-2 py-3 transition-all duration-700 ${
                      climbing && isMe ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
                    } ${isMe ? 'border-l-2 border-crimson bg-bottleDark/90 pl-3' : ''}`}
                  >
                    <div className="flex min-w-0 items-center gap-3.5">
                      <span className="w-7 font-display text-sm tabular-nums text-white/65">
                        {entry.rank}
                      </span>
                      {photo ? (
                        <img
                          src={photo}
                          alt={entry.username}
                          className="h-9 w-9 border border-white/30 object-cover"
                          style={{ borderRadius: '2px' }}
                        />
                      ) : (
                        <div
                          className="flex h-9 w-9 items-center justify-center border border-white/25 bg-pine font-display text-xs text-white"
                          style={{ borderRadius: '2px' }}
                        >
                          {entry.username.slice(0, 2)}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div
                          className={`truncate font-normal text-white ${
                            projector ? 'text-lg' : 'text-sm'
                          }`}
                        >
                          @{entry.username}
                        </div>
                        <div className="text-xs font-light text-white/60">
                          {ride.short} · {bottle.short}
                        </div>
                      </div>
                    </div>
                    <div
                      className={`font-display font-normal tabular-nums text-white ${
                        projector ? 'text-3xl' : 'text-xl'
                      }`}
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
