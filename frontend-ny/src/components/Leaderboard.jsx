import React, { useEffect, useState } from 'react';
import { Crown, Trophy } from 'lucide-react';
import { apiCall } from '../api/client';
import { bottleMeta, rideMeta } from '../config/gameContent';
import { getCachedPhoto, setCachedPhoto } from '../utils/photoCache';
import FestiveEffects from './FestiveEffects';

/**
 * Live leaderboard with zero PII (no phones, emails, or allergies).
 * - Distinct animations for 1st (crown + fireworks), 2nd (silver shimmer), 3rd (bronze glow).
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
    <div className="relative space-y-4">
      {hasChampion && projector && <FestiveEffects mode="finale" />}

      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Trophy className={projector ? 'h-7 w-7 text-amber-300' : 'h-5 w-5 text-mint'} />
          <h2 className={`font-display font-extrabold text-white ${projector ? 'text-3xl' : 'text-xl'}`}>
            Leaderboard
          </h2>
        </div>
        {frozen && (
          <span className="rounded-full border border-white/30 bg-white/15 px-3 py-0.5 font-mono text-[10px] font-bold uppercase tracking-wider text-white">
            Final • Frozen
          </span>
        )}
      </div>

      {!rows.length ? (
        <div className="glass rounded-3xl p-8 text-center text-sm text-white/65">
          No scores yet — be the first on the road!
        </div>
      ) : (
        <>
          {/* Podium (distinct 1st / 2nd / 3rd styling & animation) */}
          <div className="grid grid-cols-3 items-end gap-2 md:gap-4">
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
                  className={`relative flex flex-col items-center rounded-3xl border p-3 text-center transition-all duration-700 ${
                    climbing && isMe ? 'translate-y-24 opacity-0' : 'translate-y-0 opacity-100'
                  } ${
                    isFirst
                      ? 'border-amber-300/80 bg-gradient-to-b from-amber-400/25 via-festiveRed/25 to-pine/95 pb-5 pt-6 shadow-[0_0_38px_rgba(250,204,21,0.45)]'
                      : isSecond
                        ? 'border-slate-200/70 bg-gradient-to-b from-slate-200/20 to-pine/90 pb-4 pt-4 shadow-[0_0_24px_rgba(226,232,240,0.3)]'
                        : 'border-orange-400/60 bg-gradient-to-b from-orange-500/20 to-pine/90 pb-3 pt-4 shadow-[0_0_20px_rgba(251,146,60,0.28)]'
                  }`}
                >
                  {isFirst && (
                    <Crown className="mb-1 h-7 w-7 animate-float-slow text-amber-300 drop-shadow-[0_0_10px_rgba(251,191,36,0.9)]" />
                  )}
                  <div className="mb-1 font-mono text-[11px] font-extrabold text-white/90">
                    #{entry.rank}
                  </div>
                  {photo ? (
                    <img
                      src={photo}
                      alt={entry.username}
                      className={`rounded-full object-cover ${
                        isFirst
                          ? 'h-16 w-16 border-2 border-amber-300 md:h-20 md:w-20'
                          : 'h-12 w-12 border-2 border-white/60 md:h-16 md:w-16'
                      }`}
                    />
                  ) : (
                    <div
                      className={`flex items-center justify-center rounded-full bg-white/15 font-display font-extrabold text-white ${
                        isFirst ? 'h-16 w-16 text-xl md:h-20 md:w-20' : 'h-12 w-12 text-base md:h-16 md:w-16'
                      }`}
                    >
                      {entry.username.slice(0, 2).toUpperCase()}
                    </div>
                  )}
                  <div className={`mt-2 w-full truncate font-bold text-white ${projector ? 'text-base' : 'text-xs'}`}>
                    @{entry.username}
                  </div>
                  <div className={`font-mono font-extrabold text-mint ${isFirst ? 'text-xl md:text-2xl' : 'text-base md:text-xl'}`}>
                    {entry.score}
                  </div>
                  <div className="mt-1 text-xs opacity-90">
                    {ride.emoji} {bottle.emoji}
                  </div>
                </div>
              );
            })}
          </div>

          {/* Remaining ranks */}
          {rest.length > 0 && (
            <div className="space-y-2">
              {rest.map((entry) => {
                const ride = rideMeta(entry.ride);
                const bottle = bottleMeta(entry.bottle);
                const photo = photos[entry.userId];
                const isMe = highlightUserId && entry.userId === highlightUserId;
                return (
                  <div
                    key={entry.userId}
                    className={`flex items-center justify-between gap-3 rounded-2xl border px-3.5 py-2.5 transition-all duration-700 ${
                      climbing && isMe ? 'translate-y-28 opacity-0' : 'translate-y-0 opacity-100'
                    } ${
                      isMe
                        ? 'border-mint bg-festiveGreen/25 shadow-glowGreen'
                        : 'border-white/15 bg-pine/75'
                    }`}
                  >
                    <div className="flex min-w-0 items-center gap-3">
                      <span className="w-7 font-mono text-sm font-extrabold text-white/75">
                        #{entry.rank}
                      </span>
                      {photo ? (
                        <img
                          src={photo}
                          alt={entry.username}
                          className="h-9 w-9 rounded-full border border-white/25 object-cover"
                        />
                      ) : (
                        <div className="flex h-9 w-9 items-center justify-center rounded-full bg-white/10 font-sans text-xs font-bold text-white">
                          {entry.username.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className={`truncate font-bold text-white ${projector ? 'text-lg' : 'text-sm'}`}>
                          @{entry.username}
                        </div>
                        <div className="font-mono text-[10px] text-white/60">
                          {ride.emoji} {ride.short} • {bottle.emoji} {bottle.short}
                        </div>
                      </div>
                    </div>
                    <div className={`font-mono font-extrabold text-mint ${projector ? 'text-2xl' : 'text-lg'}`}>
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
