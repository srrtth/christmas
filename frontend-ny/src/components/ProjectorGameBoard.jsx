import React, { useEffect, useState } from 'react';
import {
  DEFAULT_MEMORY_SIGNS,
  computeBlindfoldPlaces,
  formatStopwatchMs,
  getMemoryGroupStandings,
  rankBalloonEntries,
} from '../utils/partyGameEngines';

function uname(players, uid) {
  if (!uid) return 'TBD';
  const found = (players || []).find((p) => p.userId === uid);
  return '@' + (found?.username || String(uid).slice(0, 6));
}

function StepView({ game, stepIndex }) {
  const stepText = game.steps?.[stepIndex];
  const total = game.steps?.length || 0;
  if (!stepText) return null;
  return (
    <div
      key={`step-${game.id}-${stepIndex}`}
      className="ny-step-enter flex w-full max-w-3xl flex-col items-center gap-6 border-y-2 border-emeraldLux bg-bottleDark/95 px-8 py-12 text-center"
    >
      <p className="text-sm font-medium tracking-widest text-emeraldLux md:text-base">
        {game.name} · Step {stepIndex + 1} of {total}
      </p>
      <p className="font-display text-3xl font-normal leading-snug text-white md:text-6xl">
        {stepText}
      </p>
      <div className="flex items-center gap-2 pt-2">
        {game.steps.map((_, idx) => (
          <span
            key={idx}
            className={`h-1.5 transition-all ${
              idx === stepIndex ? 'w-10 bg-crimson' : idx < stepIndex ? 'w-5 bg-emeraldLux' : 'w-5 bg-white/25'
            }`}
          />
        ))}
      </div>
    </div>
  );
}

function KnockoutView({ game, players }) {
  const st = game.state;
  const curRound = st.rounds[st.rounds.length - 1];
  const places = st.places || {};

  return (
    <div className="w-full max-w-4xl space-y-5 border-y border-white/30 bg-bottle/95 px-6 py-6 text-center">
      <div>
        <p className="text-xs font-medium tracking-widest text-emeraldLux">
          {game.name} · {st.phase === 'done' ? 'Final Results' : curRound.name}
        </p>
        <h2 className="mt-1 font-display text-3xl font-normal text-white md:text-5xl">
          {st.phase === 'done' ? 'Knockout complete' : curRound.name}
        </h2>
      </div>

      {st.phase === 'done' ? (
        <div className="grid gap-4 pt-2 sm:grid-cols-3">
          {[
            { label: '1st · +5 pts', uid: places.first, cls: 'border-crimson bg-crimson/20' },
            { label: '2nd · +3 pts', uid: places.second, cls: 'border-white/40 bg-bottleDark' },
            { label: '3rd · +1 pt', uid: places.third, cls: 'border-emeraldLux bg-emeraldLux/20' },
          ]
            .filter((p) => p.uid)
            .map((p) => (
              <div key={p.label} className={`border px-4 py-5 ${p.cls}`}>
                <p className="text-xs font-light text-white/75">{p.label}</p>
                <p className="mt-1 font-display text-2xl text-white md:text-3xl">
                  {uname(players, p.uid)}
                </p>
              </div>
            ))}
        </div>
      ) : (
        <div className="space-y-4">
          <div className="grid gap-3 sm:grid-cols-2">
            {curRound.matches.map((m) => (
              <div
                key={m.id}
                className={`border px-4 py-3.5 ${
                  m.winner ? 'border-white/20 bg-bottleDark/60' : 'border-emeraldLux bg-bottleDark'
                }`}
              >
                {m.bye ? (
                  <div className="flex items-center justify-between gap-2 text-base md:text-xl">
                    <span className="font-display text-white">{uname(players, m.p1)}</span>
                    <span className="text-xs font-medium text-emeraldLux">BYE → advances</span>
                  </div>
                ) : (
                  <div className="flex items-center justify-center gap-3 text-base md:text-xl">
                    <span
                      className={`font-display ${
                        m.winner === m.p1
                          ? 'text-emeraldLux'
                          : m.winner
                            ? 'text-white/40 line-through'
                            : 'text-white'
                      }`}
                    >
                      {uname(players, m.p1)}
                    </span>
                    <span className="text-xs font-light text-white/50">vs</span>
                    <span
                      className={`font-display ${
                        m.winner === m.p2
                          ? 'text-emeraldLux'
                          : m.winner
                            ? 'text-white/40 line-through'
                            : 'text-white'
                      }`}
                    >
                      {uname(players, m.p2)}
                    </span>
                  </div>
                )}
              </div>
            ))}
          </div>

          {st.thirdPlaceMatch && (
            <div className="mx-auto max-w-md border border-crimson bg-bottleDark px-4 py-3">
              <p className="text-[11px] font-medium text-crimson">3rd-place playoff</p>
              <div className="mt-1 flex items-center justify-center gap-3 text-base md:text-xl">
                <span
                  className={`font-display ${
                    st.thirdPlaceMatch.winner === st.thirdPlaceMatch.p1
                      ? 'text-emeraldLux'
                      : st.thirdPlaceMatch.winner
                        ? 'text-white/40 line-through'
                        : 'text-white'
                  }`}
                >
                  {uname(players, st.thirdPlaceMatch.p1)}
                </span>
                <span className="text-xs text-white/50">vs</span>
                <span
                  className={`font-display ${
                    st.thirdPlaceMatch.winner === st.thirdPlaceMatch.p2
                      ? 'text-emeraldLux'
                      : st.thirdPlaceMatch.winner
                        ? 'text-white/40 line-through'
                        : 'text-white'
                  }`}
                >
                  {uname(players, st.thirdPlaceMatch.p2)}
                </span>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

function StopwatchView({ game, players, serverOffsetMs }) {
  const st = game.state;
  const active = st.activeTurn;
  const maxSec = st.maxSec || 90;
  const [tickMs, setTickMs] = useState(() => Date.now());

  useEffect(() => {
    if (!active?.running) return undefined;
    const id = window.setInterval(() => setTickMs(Date.now()), 55);
    return () => window.clearInterval(id);
  }, [active?.running]);

  const elapsedMs = active?.running
    ? Math.min(maxSec * 1000, Math.max(0, tickMs + serverOffsetMs - active.startedAtMs))
    : 0;
  const pct = Math.min(100, (elapsedMs / (maxSec * 1000)) * 100);
  const { ranked } = rankBalloonEntries(st);

  return (
    <div className="w-full max-w-3xl space-y-5 border-y border-white/30 bg-bottle/95 px-7 py-7 text-center">
      <div>
        <p className="text-xs font-medium tracking-widest text-emeraldLux">Balloon Addi · 90s max</p>
        <h2 className="mt-1 font-display text-3xl font-normal text-white md:text-5xl">
          {active?.running ? uname(players, active.userId) : game.name}
        </h2>
      </div>

      {active?.running ? (
        <div className="space-y-4">
          <div className="font-display text-7xl tabular-nums text-white md:text-9xl">
            {formatStopwatchMs(elapsedMs)}
          </div>
          <div className="mx-auto h-2.5 w-full max-w-lg overflow-hidden bg-white/15">
            <div
              className={`h-full transition-none ${pct > 78 ? 'bg-crimson' : 'bg-emeraldLux'}`}
              style={{ width: `${pct}%` }}
            />
          </div>
        </div>
      ) : (
        <p className="mx-auto max-w-xl text-base font-light text-white/80 md:text-lg">
          {game.rules}
        </p>
      )}

      {ranked.length > 0 && (
        <div className="border-t border-white/20 pt-4">
          <p className="mb-2 text-xs font-light text-white/65">Fastest times</p>
          <div className="flex flex-wrap justify-center gap-4">
            {ranked.slice(0, 5).map((r) => (
              <div
                key={r.userId}
                className={`border px-4 py-2 text-sm md:text-base ${
                  r.rank === 1 ? 'border-crimson bg-crimson/20' : 'border-white/25 bg-bottleDark'
                }`}
              >
                <span className="text-white/70">#{r.rank}</span>{' '}
                <strong className="text-white">{uname(players, r.userId)}</strong>{' '}
                <span className="font-display tabular-nums text-emeraldLux">
                  {formatStopwatchMs(r.timeMs)}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

function MemoryView({ game, players }) {
  const st = game.state;
  const activeBoard =
    st.phase === 'final' || st.phase === 'done'
      ? st.finalGroup
      : st.groups.find((g) => g.id === st.activeGroupId) || st.groups[0];
  if (!activeBoard) return null;

  const signMap = Object.fromEntries((st.signs || DEFAULT_MEMORY_SIGNS).map((s) => [s.id, s]));
  const standings = getMemoryGroupStandings(activeBoard);
  const turnUid = activeBoard.players?.[activeBoard.turnIndex];

  return (
    <div className="w-full max-w-5xl space-y-4 border-y border-white/30 bg-bottle/95 px-5 py-5 text-center">
      <div className="flex flex-wrap items-baseline justify-between gap-2 border-b border-white/15 pb-2">
        <div className="text-left">
          <span className="text-xs font-medium text-emeraldLux">
            Memory game · {activeBoard.name}
          </span>
        </div>
        <div className="text-right">
          <span className="text-xs font-light text-white/70">Turn: </span>
          <span className="font-display text-xl text-white md:text-2xl">
            {activeBoard.done ? 'Board finished!' : uname(players, turnUid)}
          </span>
        </div>
      </div>

      {/* 26 Cards — numbered 1 to 26, crisp high-contrast icons readable across the room */}
      <div className="grid grid-cols-6 gap-2 sm:grid-cols-7 md:grid-cols-[repeat(13,minmax(0,1fr))] md:gap-2.5">
        {activeBoard.board.map((c) => {
          const sign = signMap[c.signId] || DEFAULT_MEMORY_SIGNS[0];
          if (c.matched) {
            return (
              <div
                key={c.index}
                className="flex aspect-[3/4] flex-col items-center justify-center border border-white/10 bg-white/5 opacity-25"
              >
                <span className="text-lg">{sign.symbol}</span>
              </div>
            );
          }
          if (c.flipped) {
            return (
              <div
                key={c.index}
                className="flex aspect-[3/4] flex-col items-center justify-center border-2 text-center"
                style={{ borderColor: sign.color, backgroundColor: sign.bg }}
              >
                <span className="text-2xl leading-none md:text-3xl" style={{ color: sign.color }}>
                  {sign.symbol}
                </span>
                <span className="mt-1 text-[9px] font-medium uppercase tracking-wide text-white/90">
                  {sign.label}
                </span>
              </div>
            );
          }
          return (
            <div
              key={c.index}
              className="flex aspect-[3/4] items-center justify-center border border-white/35 bg-bottleDark font-display text-lg text-white md:text-2xl"
            >
              {c.index + 1}
            </div>
          );
        })}
      </div>

      {/* Group scores */}
      <div className="flex flex-wrap justify-center gap-2 pt-1">
        {standings.map((s) => (
          <div
            key={s.userId}
            className={`border px-3 py-1 text-xs md:text-sm ${
              s.userId === turnUid && !activeBoard.done
                ? 'border-crimson bg-crimson text-white font-medium'
                : 'border-white/25 bg-bottleDark text-white/90'
            }`}
          >
            {uname(players, s.userId)}: <strong className="tabular-nums">{s.points}</strong>
          </div>
        ))}
      </div>
    </div>
  );
}

function Groups8View({ game, players }) {
  const st = game.state;
  return (
    <div className="w-full max-w-4xl space-y-5 border-y border-white/30 bg-bottle/95 px-6 py-7 text-center">
      <div>
        <p className="text-xs font-medium tracking-widest text-emeraldLux">
          play.gamingcouch.com · Phone controllers
        </p>
        <h2 className="mt-1 font-display text-3xl font-normal text-white md:text-5xl">
          {game.name}
        </h2>
      </div>
      {st.phase === 'final' ? (
        <div className="space-y-3">
          <p className="text-sm font-medium text-crimson">FINAL ROUND</p>
          <div className="flex flex-wrap justify-center gap-3">
            {(st.finalists || []).map((uid) => (
              <span key={uid} className="border border-white/40 bg-bottleDark px-4 py-2 font-display text-xl text-white">
                {uname(players, uid)}
              </span>
            ))}
          </div>
        </div>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {st.groups.map((g) => (
            <div key={g.id} className="border border-white/25 bg-bottleDark p-4">
              <p className="mb-2 text-xs font-medium text-emeraldLux">{g.name}</p>
              <div className="flex flex-wrap justify-center gap-2">
                {g.players.map((uid) => (
                  <span
                    key={uid}
                    className={`border px-2.5 py-1 text-xs md:text-sm ${
                      g.qualifiers.includes(uid)
                        ? 'border-emeraldLux bg-emeraldLux text-white'
                        : 'border-white/25 text-white/90'
                    }`}
                  >
                    {uname(players, uid)}
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function BlindfoldPhotoView({ game, players }) {
  const st = game.state;
  const places = st.phase === 'done' ? st.places : computeBlindfoldPlaces(st);

  return (
    <div className="w-full max-w-3xl space-y-5 border-y border-white/30 bg-bottle/95 px-7 py-8 text-center">
      <p className="text-xs font-medium tracking-widest text-emeraldLux">
        {game.name} · {st.phase === 'done' ? 'Finished!' : `Round ${st.round}`}
      </p>
      {st.phase === 'done' ? (
        <div className="space-y-4">
          <h2 className="font-display text-4xl text-white md:text-6xl">
            Last standing: {uname(players, places.first)}
          </h2>
          <div className="flex flex-wrap justify-center gap-4 text-base md:text-lg">
            {places.first && <span className="text-white">1st (+5): <strong>{uname(players, places.first)}</strong></span>}
            {places.second && <span className="text-white/85">2nd (+3): <strong>{uname(players, places.second)}</strong></span>}
            {places.third && <span className="text-white/75">3rd (+1): <strong>{uname(players, places.third)}</strong></span>}
          </div>
        </div>
      ) : (
        <div className="space-y-4">
          <p className="text-sm font-light text-white/75">Photographer (blindfolded · 3 photos)</p>
          <h2 className="font-display text-4xl text-crimson md:text-6xl">
            {uname(players, st.currentPhotographer)}
          </h2>
          <p className="text-sm font-light text-white/80">
            {st.inHall.length} player{st.inHall.length === 1 ? '' : 's'} still in the hall
          </p>
          {st.lastMessage && (
            <p className="border-t border-white/15 pt-3 text-sm text-emeraldLux">{st.lastMessage}</p>
          )}
        </div>
      )}
    </div>
  );
}

export default function ProjectorGameBoard({ game, players, stepIndex, timerSecLeft, timerRunning, serverOffsetMs = 0 }) {
  // 1. Step-by-step huge instruction override
  if (typeof stepIndex === 'number' && game.steps?.[stepIndex]) {
    return <StepView game={game} stepIndex={stepIndex} />;
  }

  // 2. Interactive live game state views
  if (game.type === 'knockout' && game.state?.rounds) {
    return <KnockoutView game={game} players={players} />;
  }
  if (game.type === 'stopwatch' && game.state?.entries) {
    return <StopwatchView game={game} players={players} serverOffsetMs={serverOffsetMs} />;
  }
  if (game.type === 'memory' && game.state?.groups) {
    return <MemoryView game={game} players={players} />;
  }
  if (game.type === 'groups8' && game.state?.groups) {
    return <Groups8View game={game} players={players} />;
  }
  if (game.type === 'blindfold_photo' && game.state?.inHall) {
    return <BlindfoldPhotoView game={game} players={players} />;
  }

  // 3. Default rules card (with 5/3/1 podium + optional timer + Gaming Couch badge)
  const mm = String(Math.floor(Math.max(0, Math.ceil(timerSecLeft)) / 60)).padStart(2, '0');
  const ss = String(Math.max(0, Math.ceil(timerSecLeft)) % 60).padStart(2, '0');

  return (
    <div className="w-full max-w-2xl space-y-5 border-y border-white/30 bg-bottle/95 px-7 py-8 text-center">
      <p className="text-xs font-medium text-emeraldLux">
        Game {game.order} · {game.status === 'live' ? 'Live now' : game.status === 'done' ? 'Finished' : game.status === 'skipped' ? 'Skipped' : 'Up next'}
      </p>
      <h2 className="font-display text-4xl font-normal leading-tight text-white md:text-6xl">
        {game.name}
      </h2>
      {game.meta?.externalUrl && (
        <p className="inline-block border border-emeraldLux px-4 py-1 text-xs font-medium text-emeraldLux md:text-sm">
          Open on phones: play.gamingcouch.com
        </p>
      )}
      {game.rules && (
        <p className="mx-auto max-w-xl text-base font-light leading-relaxed text-white/85 md:text-xl">
          {game.rules}
        </p>
      )}
      {(timerSecLeft > 0 || timerRunning) && (
        <div className="mx-auto inline-block border border-crimson bg-bottleDark px-8 py-3">
          <div className="text-[11px] font-light text-white/70">Timer</div>
          <div className="font-display text-5xl tabular-nums text-white md:text-6xl">
            {mm}:{ss}
          </div>
        </div>
      )}
      {game.currentPlayers?.length > 0 && (
        <div className="border-t border-white/20 pt-4">
          <p className="mb-2 text-xs font-light text-white/65">Playing now</p>
          <div className="flex flex-wrap justify-center gap-3 text-sm md:text-base">
            {game.currentPlayers.map((cp) => (
              <span key={cp.userId} className="border border-white/30 bg-bottleDark px-3 py-1 text-white">
                @{cp.username}
              </span>
            ))}
          </div>
        </div>
      )}
      {(game.results?.first || game.results?.second || game.results?.third) && (
        <div className="flex flex-wrap justify-center gap-5 border-t border-white/20 pt-4 text-sm md:text-base">
          {game.results.first && (
            <span className="text-snow">1st · <strong>@{game.results.first}</strong> (+5)</span>
          )}
          {game.results.second && (
            <span className="text-snow/90">2nd · <strong>@{game.results.second}</strong> (+3)</span>
          )}
          {game.results.third && (
            <span className="text-snow/80">3rd · <strong>@{game.results.third}</strong> (+1)</span>
          )}
        </div>
      )}
    </div>
  );
}
