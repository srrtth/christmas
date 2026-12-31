import React, { useEffect, useMemo, useState } from 'react';
import {
  DEFAULT_MEMORY_SIGNS,
  cancelBalloonTurn,
  computeBlindfoldPlaces,
  createBlindfoldPhotoState,
  createGroups8State,
  createKnockoutState,
  createMemoryState,
  createStopwatchState,
  deleteBalloonEntry,
  flipMemoryCard,
  formatStopwatchMs,
  getMemoryGroupStandings,
  getMemorySuggestedFinalists,
  nextMemoryTurn,
  pickKnockoutWinner,
  rankBalloonEntries,
  reshuffleCurrentMemoryBoard,
  resolveBlindfoldRound,
  resolveMemoryMismatch,
  resolveMemorySign,
  startBalloonTurn,
  startGroups8Final,
  startMemoryFinal,
  stopBalloonTurn,
  switchMemoryGroup,
  timeoutBalloonTurn,
  toggleGroup8Qualifier,
  undoBlindfoldRound,
  undoKnockoutMove,
} from '../utils/partyGameEngines';

function getName(players, uid) {
  if (!uid) return 'TBD';
  return '@' + (players.find((p) => p.userId === uid)?.username || uid.slice(0, 6));
}

function PlayerSelector({ players, selected, onChange, label = 'Tick who is playing' }) {
  function toggle(uid) {
    if (selected.includes(uid)) onChange(selected.filter((id) => id !== uid));
    else onChange([...selected, uid]);
  }
  return (
    <div className="space-y-2.5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-xs font-medium text-bottle/80">
          {label} ({selected.length}/{players.length})
        </p>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => onChange(players.map((p) => p.userId))}
            className="border-b border-bottle/35 text-[11px] text-bottle hover:border-bottle"
          >
            Select all
          </button>
          <button
            type="button"
            onClick={() => onChange([])}
            className="border-b border-bottle/35 text-[11px] text-bottle/70 hover:border-bottle"
          >
            Clear
          </button>
        </div>
      </div>
      <div className="flex flex-wrap gap-1.5">
        {players.length === 0 ? (
          <p className="text-xs text-bottle/60">No registered players yet.</p>
        ) : (
          players.map((p) => {
            const on = selected.includes(p.userId);
            return (
              <button
                key={p.userId}
                type="button"
                onClick={() => toggle(p.userId)}
                className={`border px-2.5 py-1.5 text-xs transition-colors ${
                  on
                    ? 'border-crimson bg-crimson text-white font-medium'
                    : 'border-bottle/25 bg-white/60 text-bottle hover:border-bottle'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {on ? '✓ ' : ''}@{p.username}
              </button>
            );
          })
        )}
      </div>
    </div>
  );
}

/* ==================== KNOCKOUT CONTROLLER ==================== */

function KnockoutController({ game, players, onSaveState, onSavePlaces, onToast }) {
  const [picked, setPicked] = useState(() => game.currentPlayers || []);
  const state = game.state && game.state.rounds ? game.state : null;

  function drawBracket() {
    if (picked.length < 2) {
      onToast?.({ type: 'warning', message: 'Pick at least 2 players.' });
      return;
    }
    const next = createKnockoutState(picked);
    onSaveState(next, picked);
    onToast?.({ type: 'success', message: `Random bracket drawn for ${picked.length} players!` });
  }

  function handleReset() {
    if (!window.confirm('Clear this bracket and re-pick players?')) return;
    onSaveState(null);
  }

  if (!state) {
    return (
      <div className="space-y-4">
        <PlayerSelector
          players={players}
          selected={picked}
          onChange={setPicked}
          label="Select players for knockout"
        />
        <button type="button" onClick={drawBracket} className="btn-primary px-6 py-3 text-sm">
          Draw random matches ({picked.length} players)
        </button>
      </div>
    );
  }

  const currentRound = state.rounds[state.rounds.length - 1];
  const places = state.places || {};

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <p className="text-xs font-medium text-emeraldLux">
            {state.phase === 'done' ? 'Bracket complete!' : `Active: ${currentRound.name}`}
          </p>
          <p className="text-xs text-bottle/65">
            Tap the winner of each match — loser is knocked out.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!state.history?.length}
            onClick={() => onSaveState(undoKnockoutMove(state))}
            className="border border-bottle/35 px-3 py-1.5 text-xs text-bottle disabled:opacity-40"
            style={{ borderRadius: '2px' }}
          >
            Undo last result
          </button>
          <button
            type="button"
            onClick={handleReset}
            className="border border-crimson/50 px-3 py-1.5 text-xs text-crimson"
            style={{ borderRadius: '2px' }}
          >
            Redraw bracket
          </button>
        </div>
      </div>

      {/* Active / all rounds */}
      <div className="space-y-4">
        {state.rounds.map((r, rIdx) => {
          const isCurrent = rIdx === state.rounds.length - 1;
          return (
            <div key={r.name + rIdx} className="space-y-2">
              <p className="text-xs font-semibold text-bottle/80">{r.name}</p>
              <div className="grid gap-2 sm:grid-cols-2">
                {r.matches.map((m) => (
                  <div
                    key={m.id}
                    className={`border p-3 ${
                      m.winner
                        ? 'border-bottle/20 bg-white/40'
                        : isCurrent
                          ? 'border-emeraldLux bg-white'
                          : 'border-bottle/15 bg-white/30'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    {m.bye ? (
                      <div className="flex items-center justify-between text-xs text-bottle">
                        <span className="font-medium">{getName(players, m.p1)}</span>
                        <span className="bg-emeraldLux/15 px-2 py-0.5 text-[11px] font-medium text-emeraldLux">
                          Random BYE → advances
                        </span>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-2">
                        {[m.p1, m.p2].map((pid) => {
                          const isWin = m.winner === pid;
                          const isLose = m.winner && m.winner !== pid;
                          return (
                            <button
                              key={pid}
                              type="button"
                              disabled={!isCurrent || Boolean(m.winner)}
                              onClick={() => onSaveState(pickKnockoutWinner(state, m.id, pid))}
                              className={`border px-2.5 py-2 text-xs font-medium transition-colors ${
                                isWin
                                  ? 'border-emeraldLux bg-emeraldLux text-white'
                                  : isLose
                                    ? 'border-bottle/15 bg-transparent text-bottle/40 line-through'
                                    : 'border-bottle/30 bg-softWhite text-bottle hover:border-crimson hover:bg-crimson hover:text-white'
                              }`}
                              style={{ borderRadius: '2px' }}
                            >
                              {isWin ? '🏆 ' : ''}
                              {getName(players, pid)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          );
        })}

        {/* 3rd Place Playoff */}
        {state.thirdPlaceMatch && (
          <div className="space-y-2 border-t border-bottle/20 pt-3">
            <p className="text-xs font-semibold text-crimson">3rd-place playoff (semi-final losers)</p>
            <div className="grid max-w-md grid-cols-2 gap-2 border border-crimson/40 bg-white p-3">
              {[state.thirdPlaceMatch.p1, state.thirdPlaceMatch.p2].map((pid) => {
                const isWin = state.thirdPlaceMatch.winner === pid;
                const isLose = state.thirdPlaceMatch.winner && state.thirdPlaceMatch.winner !== pid;
                return (
                  <button
                    key={pid}
                    type="button"
                    disabled={Boolean(state.thirdPlaceMatch.winner)}
                    onClick={() =>
                      onSaveState(pickKnockoutWinner(state, state.thirdPlaceMatch.id, pid))
                    }
                    className={`border px-2.5 py-2 text-xs font-medium ${
                      isWin
                        ? 'border-emeraldLux bg-emeraldLux text-white'
                        : isLose
                          ? 'border-bottle/15 text-bottle/40 line-through'
                          : 'border-bottle/30 text-bottle hover:bg-crimson hover:text-white'
                    }`}
                    style={{ borderRadius: '2px' }}
                  >
                    {isWin ? '🥉 ' : ''}
                    {getName(players, pid)}
                  </button>
                );
              })}
            </div>
          </div>
        )}
      </div>

      {/* Podium Summary + Save */}
      {(places.first || places.second || places.third) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-emeraldLux bg-white/75 p-4">
          <div className="flex flex-wrap gap-4 text-xs text-bottle">
            {places.first && <span>1st (+5): <strong>{getName(players, places.first)}</strong></span>}
            {places.second && <span>2nd (+3): <strong>{getName(players, places.second)}</strong></span>}
            {places.third && <span>3rd (+1): <strong>{getName(players, places.third)}</strong></span>}
          </div>
          <button
            type="button"
            disabled={!places.first}
            onClick={() => onSavePlaces(places)}
            className="btn-primary px-5 py-2 text-xs"
          >
            Save winners &amp; celebrate
          </button>
        </div>
      )}
    </div>
  );
}

/* ==================== BALLOON ADDI STOPWATCH CONTROLLER ==================== */

function StopwatchController({ game, players, onSaveState, onSavePlaces, onToast }) {
  const maxSec = game.timerSeconds || game.meta?.maxSeconds || 90;
  const state = game.state && Array.isArray(game.state.entries)
    ? game.state
    : createStopwatchState(maxSec);
  const [selectedUser, setSelectedUser] = useState('');
  const [nowMs, setNowMs] = useState(() => Date.now());

  const activeTurn = state.activeTurn;
  useEffect(() => {
    if (!activeTurn?.running) return undefined;
    const id = window.setInterval(() => {
      const t = Date.now();
      setNowMs(t);
      if (t - activeTurn.startedAtMs >= (state.maxSec || 90) * 1000) {
        onSaveState(timeoutBalloonTurn(state, t));
        onToast?.({ type: 'warning', message: '90s reached — marked No burst (no time, no place).' });
      }
    }, 60);
    return () => window.clearInterval(id);
  }, [activeTurn, state, onSaveState, onToast]);

  const elapsedMs = activeTurn?.running ? Math.max(0, nowMs - activeTurn.startedAtMs) : 0;
  const { ranked, dnf, places, hasTieInTop3 } = useMemo(() => rankBalloonEntries(state), [state]);
  const doneSet = useMemo(() => new Set((state.entries || []).map((e) => e.userId)), [state.entries]);

  return (
    <div className="space-y-5">
      {activeTurn?.running ? (
        <div className="space-y-3 border-2 border-crimson bg-white p-5 text-center">
          <p className="text-xs font-medium text-crimson">
            Timing now · {getName(players, activeTurn.userId)}
          </p>
          <div className="font-display text-6xl tabular-nums text-bottle">
            {formatStopwatchMs(elapsedMs)}
          </div>
          <p className="text-xs text-bottle/65">Max {state.maxSec || 90}.00s</p>
          <div className="flex flex-wrap justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => {
                const next = stopBalloonTurn(state, Date.now());
                onSaveState(next);
              }}
              className="btn-primary px-8 py-3.5 text-base"
            >
              STOP (Burst!)
            </button>
            <button
              type="button"
              onClick={() => onSaveState(timeoutBalloonTurn(state, Date.now()))}
              className="border border-bottle/35 px-4 py-3 text-xs text-bottle"
              style={{ borderRadius: '2px' }}
            >
              No burst (90s)
            </button>
            <button
              type="button"
              onClick={() => onSaveState(cancelBalloonTurn(state))}
              className="border border-crimson/50 px-4 py-3 text-xs text-crimson"
              style={{ borderRadius: '2px' }}
            >
              Cancel / redo
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-wrap items-end gap-3 border border-bottle/20 bg-white/70 p-4">
          <div className="min-w-[200px] flex-1">
            <label className="mb-1 block text-xs font-medium text-bottle/75">
              Pick next player (90s max)
            </label>
            <select
              value={selectedUser}
              onChange={(e) => setSelectedUser(e.target.value)}
              className="input-light text-sm"
            >
              <option value="">Choose a player…</option>
              {players.map((p) => (
                <option key={p.userId} value={p.userId}>
                  @{p.username} {doneSet.has(p.userId) ? '(recorded — will replace)' : ''}
                </option>
              ))}
            </select>
          </div>
          <button
            type="button"
            disabled={!selectedUser}
            onClick={() => onSaveState(startBalloonTurn(state, selectedUser, Date.now()))}
            className="btn-secondary px-7 py-2.5 text-sm"
          >
            Start turn
          </button>
        </div>
      )}

      {/* Ranked times */}
      <div className="space-y-2">
        <div className="flex items-center justify-between">
          <p className="text-xs font-semibold text-bottle/80">
            Leaderboard ({ranked.length} burst · {dnf.length} no time)
          </p>
          {hasTieInTop3 && (
            <span className="text-[11px] font-medium text-crimson">
              Tie detected in top 3 — check before saving
            </span>
          )}
        </div>
        {ranked.length === 0 && dnf.length === 0 ? (
          <p className="text-xs text-bottle/60">No turns recorded yet.</p>
        ) : (
          <div className="divide-y divide-bottle/15 border-y border-bottle/20 text-xs">
            {ranked.map((r) => (
              <div key={r.userId} className="flex items-center justify-between py-2">
                <div className="flex items-center gap-3">
                  <span className="w-7 font-display text-sm text-bottle">#{r.rank}</span>
                  <span className="font-medium text-bottle">{getName(players, r.userId)}</span>
                  {r.tied && <span className="bg-crimson/15 px-1.5 py-0.5 text-[10px] text-crimson">Tie</span>}
                </div>
                <div className="flex items-center gap-3">
                  <span className="font-display text-base tabular-nums text-emeraldLux">
                    {formatStopwatchMs(r.timeMs)}
                  </span>
                  <button
                    type="button"
                    onClick={() => onSaveState(deleteBalloonEntry(state, r.userId))}
                    className="border-b border-bottle/30 text-[11px] text-bottle/70 hover:text-crimson"
                  >
                    Redo
                  </button>
                </div>
              </div>
            ))}
            {dnf.map((r) => (
              <div key={r.userId} className="flex items-center justify-between py-2 text-bottle/55">
                <div className="flex items-center gap-3">
                  <span className="w-7">—</span>
                  <span>{getName(players, r.userId)}</span>
                </div>
                <div className="flex items-center gap-3">
                  <span>No burst (no place)</span>
                  <button
                    type="button"
                    onClick={() => onSaveState(deleteBalloonEntry(state, r.userId))}
                    className="border-b border-bottle/30 text-[11px] text-bottle/70 hover:text-crimson"
                  >
                    Redo
                  </button>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {ranked.length > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-emeraldLux bg-white/75 p-4">
          <div className="flex flex-wrap gap-4 text-xs text-bottle">
            {places.first && <span>1st (+5): <strong>{getName(players, places.first)}</strong></span>}
            {places.second && <span>2nd (+3): <strong>{getName(players, places.second)}</strong></span>}
            {places.third && <span>3rd (+1): <strong>{getName(players, places.third)}</strong></span>}
          </div>
          <button
            type="button"
            onClick={() => onSavePlaces(places)}
            className="btn-primary px-5 py-2 text-xs"
          >
            Save top 3 &amp; celebrate
          </button>
        </div>
      )}
    </div>
  );
}

/* ==================== MEMORY GAME CONTROLLER (26 CARDS / 13 PAIRS) ==================== */

function MemoryGameController({ game, players, onSaveState, onSavePlaces, onToast }) {
  const [picked, setPicked] = useState(() => game.currentPlayers || []);
  const [numGroups, setNumGroups] = useState(picked.length >= 16 ? 4 : 3);
  const [finalPickOverride, setFinalPickOverride] = useState([]);
  const state = game.state && Array.isArray(game.state.groups) ? game.state : null;

  function startGroups() {
    if (picked.length < 3) {
      onToast?.({ type: 'warning', message: 'Pick at least 3 players.' });
      return;
    }
    const next = createMemoryState(picked, numGroups, DEFAULT_MEMORY_SIGNS);
    onSaveState(next, picked);
    onToast?.({ type: 'success', message: `Created ${next.groups.length} random groups!` });
  }

  function handleReset() {
    if (!window.confirm('Reset all groups and boards for Memory game?')) return;
    onSaveState(null);
  }

  if (!state) {
    return (
      <div className="space-y-4">
        <PlayerSelector
          players={players}
          selected={picked}
          onChange={(list) => {
            setPicked(list);
            setNumGroups(list.length >= 16 ? 4 : 3);
          }}
          label="Select everyone playing Memory game"
        />
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-xs font-medium text-bottle/80">Split into:</span>
          {[3, 4].map((n) => (
            <button
              key={n}
              type="button"
              onClick={() => setNumGroups(n)}
              className={`border px-4 py-2 text-xs ${
                numGroups === n
                  ? 'border-emeraldLux bg-emeraldLux text-white font-medium'
                  : 'border-bottle/30 text-bottle'
              }`}
              style={{ borderRadius: '2px' }}
            >
              {n} even groups
            </button>
          ))}
          <button type="button" onClick={startGroups} className="btn-primary px-6 py-2.5 text-sm">
            Create groups &amp; shuffle boards
          </button>
        </div>
      </div>
    );
  }

  const activeBoard =
    state.phase === 'final' || state.phase === 'done'
      ? state.finalGroup
      : state.groups.find((g) => g.id === state.activeGroupId) || state.groups[0];
  const standings = getMemoryGroupStandings(activeBoard);
  const currentTurnUid = activeBoard?.players?.[activeBoard.turnIndex];
  const suggestedFinalists = getMemorySuggestedFinalists(state);

  return (
    <div className="space-y-4">
      {/* Group Tabs */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap gap-1.5">
          {state.groups.map((g) => {
            const isSel = state.phase === 'groups' && state.activeGroupId === g.id;
            return (
              <button
                key={g.id}
                type="button"
                onClick={() => onSaveState(switchMemoryGroup(state, g.id))}
                className={`border px-3 py-1.5 text-xs ${
                  isSel
                    ? 'border-crimson bg-crimson text-white font-medium'
                    : g.done
                      ? 'border-emeraldLux text-emeraldLux'
                      : 'border-bottle/25 text-bottle'
                }`}
                style={{ borderRadius: '2px' }}
              >
                {g.name} ({g.players.length}){g.done ? ' ✓' : ''}
              </button>
            );
          })}
          {state.finalGroup && (
            <button
              type="button"
              onClick={() => onSaveState(switchMemoryGroup(state, 'final'))}
              className={`border px-3 py-1.5 text-xs font-medium ${
                state.phase === 'final' || state.phase === 'done'
                  ? 'border-crimson bg-crimson text-white'
                  : 'border-emeraldLux text-emeraldLux'
              }`}
              style={{ borderRadius: '2px' }}
            >
              Final ({state.finalGroup.players.length}){state.finalGroup.done ? ' ✓' : ''}
            </button>
          )}
        </div>
        <button
          type="button"
          onClick={handleReset}
          className="border border-crimson/50 px-3 py-1 text-[11px] text-crimson"
          style={{ borderRadius: '2px' }}
        >
          Reset game
        </button>
      </div>

      {/* Turn banner + controls */}
      {activeBoard && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-l-4 border-emeraldLux bg-white p-3">
          <div>
            <p className="text-[11px] text-bottle/65">{activeBoard.name} · Current turn</p>
            <p className="font-display text-2xl text-bottle">
              {activeBoard.done ? 'Board complete!' : getName(players, currentTurnUid)}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {activeBoard.pendingMismatch && (
              <button
                type="button"
                onClick={() => onSaveState(resolveMemoryMismatch(state))}
                className="btn-primary px-4 py-2 text-xs"
              >
                Flip back &amp; next player
              </button>
            )}
            <button
              type="button"
              onClick={() => onSaveState(nextMemoryTurn(state))}
              className="border border-bottle/30 px-3 py-2 text-xs text-bottle"
              style={{ borderRadius: '2px' }}
            >
              Skip / next turn
            </button>
            <button
              type="button"
              onClick={() => {
                if (window.confirm(`Reshuffle a fresh 26-card board for ${activeBoard.name}?`)) {
                  onSaveState(reshuffleCurrentMemoryBoard(state));
                }
              }}
              className="border border-bottle/30 px-3 py-2 text-xs text-bottle"
              style={{ borderRadius: '2px' }}
            >
              Reshuffle board
            </button>
          </div>
        </div>
      )}

      {/* 26-Card Interactive Grid (1..26) */}
      {activeBoard && (
        <div className="grid grid-cols-5 gap-2 sm:grid-cols-7">
          {activeBoard.board.map((c) => {
            const sign = resolveMemorySign(c.signId);
            if (c.matched) {
              return (
                <div
                  key={c.index}
                  className="flex aspect-[4/3] flex-col items-center justify-center overflow-hidden border border-emeraldLux/40 bg-emeraldLux/15 p-1 text-center opacity-50"
                  style={{ borderRadius: '2px' }}
                  title={`Matched: ${sign.label}`}
                >
                  <img src={sign.image} alt={sign.label} className="min-h-0 w-full flex-1 object-contain" />
                  <span className="truncate text-[9px] text-bottle/80">{c.index + 1} · {sign.label}</span>
                </div>
              );
            }
            if (c.flipped) {
              return (
                <div
                  key={c.index}
                  className="flex aspect-[4/3] flex-col items-center justify-between overflow-hidden border-2 bg-[#F5F5F3] p-1 text-center"
                  style={{ borderColor: sign.color, borderRadius: '2px' }}
                >
                  <img src={sign.image} alt={sign.label} className="min-h-0 w-full flex-1 object-contain" />
                  <span
                    className="w-full truncate px-1 py-0.5 text-[9px] font-semibold leading-tight text-white"
                    style={{ backgroundColor: sign.color }}
                  >
                    {sign.label}
                  </span>
                </div>
              );
            }
            return (
              <button
                key={c.index}
                type="button"
                onClick={() => onSaveState(flipMemoryCard(state, c.index))}
                className="flex aspect-[4/3] items-center justify-center border border-bottle/35 bg-bottle font-display text-xl text-white transition-transform hover:scale-[1.03] active:scale-95"
                style={{ borderRadius: '2px' }}
              >
                {c.index + 1}
              </button>
            );
          })}
        </div>
      )}

      {/* Group Scoreboard */}
      <div className="flex flex-wrap gap-2">
        {standings.map((s) => (
          <div
            key={s.userId}
            className={`border px-3 py-1.5 text-xs ${
              s.userId === currentTurnUid && !activeBoard.done
                ? 'border-crimson bg-crimson text-white font-medium'
                : 'border-bottle/25 bg-white text-bottle'
            }`}
            style={{ borderRadius: '2px' }}
          >
            #{s.rank} {getName(players, s.userId)}: <strong>{s.points}</strong>
            {s.tied ? ' (tie)' : ''}
          </div>
        ))}
      </div>

      {/* Start Final from Groups */}
      {state.phase === 'groups' && (
        <div className="space-y-3 border-t border-bottle/20 pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <p className="text-xs font-semibold text-bottle">
                Ready for the Final? (Top 2 per group — click to adjust ties)
              </p>
              <p className="text-[11px] text-bottle/65">
                Suggested ({suggestedFinalists.length}):{' '}
                {suggestedFinalists.map((uid) => getName(players, uid)).join(', ')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                const list = finalPickOverride.length >= 2 ? finalPickOverride : suggestedFinalists;
                onSaveState(startMemoryFinal(state, list));
                onToast?.({ type: 'success', message: 'Final board shuffled and live!' });
              }}
              className="btn-primary px-5 py-2 text-xs"
            >
              Start Final ({(finalPickOverride.length >= 2 ? finalPickOverride : suggestedFinalists).length} players)
            </button>
          </div>
          <div className="flex flex-wrap gap-1.5">
            {state.groups.flatMap((g) => g.players).map((uid) => {
              const activeList = finalPickOverride.length >= 2 ? finalPickOverride : suggestedFinalists;
              const on = activeList.includes(uid);
              return (
                <button
                  key={uid}
                  type="button"
                  onClick={() => {
                    const base = finalPickOverride.length >= 2 ? finalPickOverride : suggestedFinalists;
                    setFinalPickOverride(on ? base.filter((x) => x !== uid) : [...base, uid]);
                  }}
                  className={`border px-2 py-1 text-[11px] ${
                    on ? 'border-emeraldLux bg-emeraldLux text-white' : 'border-bottle/25 text-bottle'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {getName(players, uid)}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Final Save Button */}
      {(state.phase === 'final' || state.phase === 'done') && activeBoard && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-emeraldLux bg-white/75 p-4">
          <div className="flex flex-wrap gap-4 text-xs text-bottle">
            {standings[0] && <span>1st (+5): <strong>{getName(players, standings[0].userId)}</strong> ({standings[0].points})</span>}
            {standings[1] && <span>2nd (+3): <strong>{getName(players, standings[1].userId)}</strong> ({standings[1].points})</span>}
            {standings[2] && <span>3rd (+1): <strong>{getName(players, standings[2].userId)}</strong> ({standings[2].points})</span>}
          </div>
          <button
            type="button"
            disabled={!standings[0]}
            onClick={() =>
              onSavePlaces({
                first: standings[0]?.userId || null,
                second: standings[1]?.userId || null,
                third: standings[2]?.userId || null,
              })
            }
            className="btn-primary px-5 py-2 text-xs"
          >
            Save top 3 &amp; celebrate
          </button>
        </div>
      )}
    </div>
  );
}

/* ==================== GAMING COUCH GROUPS-OF-8 CONTROLLER ==================== */

function Groups8Controller({ game, players, onSaveState, onSavePlaces, onToast }) {
  const [picked, setPicked] = useState(() => game.currentPlayers || []);
  const [manualPlaces, setManualPlaces] = useState({ first: '', second: '', third: '' });
  const state = game.state && Array.isArray(game.state.groups) ? game.state : null;
  const gcUrl = game.meta?.externalUrl || 'https://play.gamingcouch.com';

  function createGroups() {
    if (picked.length < 2) {
      onToast?.({ type: 'warning', message: 'Pick at least 2 players.' });
      return;
    }
    onSaveState(createGroups8State(picked), picked);
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border border-emeraldLux/40 bg-white/75 p-3">
        <span className="text-xs text-bottle">
          Phones are controllers · up to 8 players at a time
        </span>
        <a
          href={gcUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-secondary px-4 py-1.5 text-xs"
        >
          Open play.gamingcouch.com
        </a>
      </div>

      {!state ? (
        <div className="space-y-4">
          <PlayerSelector players={players} selected={picked} onChange={setPicked} />
          <button type="button" onClick={createGroups} className="btn-primary px-6 py-2.5 text-sm">
            {picked.length <= 8 ? 'Start 1 Final group' : 'Split into groups of up to 8'}
          </button>
        </div>
      ) : (
        <div className="space-y-4">
          <div className="flex justify-end">
            <button
              type="button"
              onClick={() => onSaveState(null)}
              className="border border-crimson/50 px-3 py-1 text-xs text-crimson"
              style={{ borderRadius: '2px' }}
            >
              Reset groups
            </button>
          </div>
          {state.phase === 'groups' ? (
            <>
              <div className="grid gap-3 sm:grid-cols-2">
                {state.groups.map((g) => (
                  <div key={g.id} className="space-y-2 border border-bottle/25 bg-white p-3">
                    <p className="text-xs font-semibold text-bottle">
                      {g.name} ({g.players.length}) — tap top 2 qualifiers
                    </p>
                    <div className="flex flex-wrap gap-1.5">
                      {g.players.map((uid) => {
                        const q = g.qualifiers.includes(uid);
                        return (
                          <button
                            key={uid}
                            type="button"
                            onClick={() => onSaveState(toggleGroup8Qualifier(state, g.id, uid))}
                            className={`border px-2.5 py-1.5 text-xs ${
                              q ? 'border-emeraldLux bg-emeraldLux text-white font-medium' : 'border-bottle/25 text-bottle'
                            }`}
                            style={{ borderRadius: '2px' }}
                          >
                            {q ? '✓ ' : ''}{getName(players, uid)}
                          </button>
                        );
                      })}
                    </div>
                  </div>
                ))}
              </div>
              <button
                type="button"
                onClick={() => {
                  try {
                    onSaveState(startGroups8Final(state));
                  } catch (err) {
                    onToast?.({ type: 'warning', message: err.message });
                  }
                }}
                className="btn-primary px-6 py-2.5 text-sm"
              >
                Create Final from qualifiers
              </button>
            </>
          ) : (
            <div className="space-y-4 border border-emeraldLux bg-white p-4">
              <p className="text-xs font-semibold text-emeraldLux">
                Finalists ({state.finalists.length}): {state.finalists.map((u) => getName(players, u)).join(', ')}
              </p>
              <div className="grid gap-3 sm:grid-cols-3">
                {[
                  { key: 'first', label: '1st place (+5 pts)' },
                  { key: 'second', label: '2nd place (+3 pts)' },
                  { key: 'third', label: '3rd place (+1 pt)' },
                ].map((s) => (
                  <div key={s.key}>
                    <label className="mb-1 block text-xs font-medium text-bottle/75">{s.label}</label>
                    <select
                      value={manualPlaces[s.key]}
                      onChange={(e) => setManualPlaces((p) => ({ ...p, [s.key]: e.target.value }))}
                      className="input-light text-sm"
                    >
                      <option value="">— Pick —</option>
                      {state.finalists.map((uid) => (
                        <option key={uid} value={uid}>{getName(players, uid)}</option>
                      ))}
                    </select>
                  </div>
                ))}
              </div>
              <button
                type="button"
                disabled={!manualPlaces.first}
                onClick={() => onSavePlaces(manualPlaces)}
                className="btn-primary px-5 py-2 text-xs"
              >
                Save winners &amp; celebrate
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/* ==================== BLINDFOLD PHOTO CONTROLLER ==================== */

function BlindfoldPhotoController({ game, players, onSaveState, onSavePlaces, onToast }) {
  const [picked, setPicked] = useState(() => game.currentPlayers || []);
  const [caught, setCaught] = useState([]);
  const state = game.state && Array.isArray(game.state.inHall) ? game.state : null;

  function startGame() {
    if (picked.length < 3) {
      onToast?.({ type: 'warning', message: 'Pick at least 3 players.' });
      return;
    }
    const next = createBlindfoldPhotoState(picked);
    onSaveState(next, picked);
    setCaught([]);
  }

  if (!state) {
    return (
      <div className="space-y-4">
        <PlayerSelector players={players} selected={picked} onChange={setPicked} />
        <button type="button" onClick={startGame} className="btn-primary px-6 py-2.5 text-sm">
          Pick first photographer at random
        </button>
      </div>
    );
  }

  const places = state.phase === 'done' ? state.places : computeBlindfoldPlaces(state);

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2 border-l-4 border-crimson bg-white p-3">
        <div>
          <p className="text-[11px] text-bottle/65">
            {state.phase === 'done' ? 'Finished!' : `Round ${state.round} · ${state.inHall.length} left in hall`}
          </p>
          <p className="font-display text-2xl text-bottle">
            {state.phase === 'done'
              ? `Winner: ${getName(players, places.first)}`
              : `Photographer: ${getName(players, state.currentPhotographer)}`}
          </p>
          {state.lastMessage && <p className="mt-0.5 text-xs text-emeraldLux">{state.lastMessage}</p>}
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            disabled={!state.history?.length}
            onClick={() => {
              onSaveState(undoBlindfoldRound(state));
              setCaught([]);
            }}
            className="border border-bottle/35 px-3 py-1.5 text-xs text-bottle disabled:opacity-40"
            style={{ borderRadius: '2px' }}
          >
            Undo round
          </button>
          <button
            type="button"
            onClick={() => {
              if (window.confirm('Restart Blindfold photo game?')) {
                onSaveState(null);
                setCaught([]);
              }
            }}
            className="border border-crimson/50 px-3 py-1.5 text-xs text-crimson"
            style={{ borderRadius: '2px' }}
          >
            Restart
          </button>
        </div>
      </div>

      {state.phase === 'playing' && (
        <div className="space-y-3 border border-bottle/20 bg-white/75 p-4">
          <p className="text-xs font-medium text-bottle">
            Check the 3 photos — tap everyone who appeared (leave empty if nobody caught):
          </p>
          <div className="flex flex-wrap gap-2">
            {state.inHall.map((uid) => {
              const out = caught.includes(uid);
              return (
                <button
                  key={uid}
                  type="button"
                  onClick={() =>
                    setCaught((prev) => (out ? prev.filter((x) => x !== uid) : [...prev, uid]))
                  }
                  className={`border px-3 py-2 text-xs font-medium ${
                    out ? 'border-crimson bg-crimson text-white' : 'border-bottle/30 text-bottle'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  {out ? 'OUT · ' : ''}{getName(players, uid)}
                </button>
              );
            })}
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                onSaveState(resolveBlindfoldRound(state, caught));
                setCaught([]);
              }}
              className={caught.length ? 'btn-primary px-5 py-2 text-xs' : 'btn-secondary px-5 py-2 text-xs'}
            >
              {caught.length === 0
                ? 'Nobody caught — repeat round'
                : `Confirm ${caught.length} OUT & pick next`}
            </button>
          </div>
        </div>
      )}

      {state.eliminations?.length > 0 && (
        <div className="space-y-1 text-xs text-bottle/80">
          <p className="font-semibold">Elimination order (most recent first):</p>
          <div className="flex flex-wrap gap-1.5">
            {state.eliminations.slice().reverse().map((e, idx) => (
              <span key={e.userId + idx} className="border border-bottle/20 bg-white/60 px-2 py-0.5">
                {getName(players, e.userId)} (R{e.round})
              </span>
            ))}
          </div>
        </div>
      )}

      {state.phase === 'done' && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-t-2 border-emeraldLux bg-white/75 p-4">
          <div className="flex flex-wrap gap-4 text-xs text-bottle">
            {places.first && <span>1st (+5): <strong>{getName(players, places.first)}</strong></span>}
            {places.second && <span>2nd (+3): <strong>{getName(players, places.second)}</strong></span>}
            {places.third && <span>3rd (+1): <strong>{getName(players, places.third)}</strong></span>}
          </div>
          <button
            type="button"
            disabled={!places.first}
            onClick={() => onSavePlaces(places)}
            className="btn-primary px-5 py-2 text-xs"
          >
            Save top 3 &amp; celebrate
          </button>
        </div>
      )}
    </div>
  );
}

/* ==================== MAIN DISPATCHER ==================== */

export default function AdminLiveGameRunner({ game, players, onSaveState, onSavePlaces, onToast }) {
  const promptText = game.meta?.prompt;

  return (
    <div className="lux-light mt-4 space-y-4 p-5">
      {promptText && (
        <div className="space-y-2 border-l-4 border-emeraldLux bg-white/80 p-3 text-xs text-bottle">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold">AI Judging Prompt (copy &amp; run once!)</span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(promptText).then(
                  () => onToast?.({ type: 'success', message: 'Copied AI prompt!' }),
                  () => onToast?.({ type: 'error', message: 'Copy manually below.' })
                );
              }}
              className="btn-secondary px-3 py-1 text-[11px]"
            >
              Copy prompt
            </button>
          </div>
          <p className="font-light leading-relaxed">{promptText}</p>
        </div>
      )}

      {game.type === 'knockout' && (
        <KnockoutController
          game={game}
          players={players}
          onSaveState={onSaveState}
          onSavePlaces={onSavePlaces}
          onToast={onToast}
        />
      )}
      {game.type === 'stopwatch' && (
        <StopwatchController
          game={game}
          players={players}
          onSaveState={onSaveState}
          onSavePlaces={onSavePlaces}
          onToast={onToast}
        />
      )}
      {game.type === 'memory' && (
        <MemoryGameController
          game={game}
          players={players}
          onSaveState={onSaveState}
          onSavePlaces={onSavePlaces}
          onToast={onToast}
        />
      )}
      {game.type === 'groups8' && (
        <Groups8Controller
          game={game}
          players={players}
          onSaveState={onSaveState}
          onSavePlaces={onSavePlaces}
          onToast={onToast}
        />
      )}
      {game.type === 'blindfold_photo' && (
        <BlindfoldPhotoController
          game={game}
          players={players}
          onSaveState={onSaveState}
          onSavePlaces={onSavePlaces}
          onToast={onToast}
        />
      )}
      {(game.type === 'standard' || game.type === 'online') && !promptText && (
        <p className="text-xs text-bottle/75">
          {game.type === 'online'
            ? 'Online game — players compete on their phones. Go to Leaderboard tab to auto-suggest the top 3!'
            : 'Use the Show / Step buttons above to guide everyone, then save 1st, 2nd & 3rd in the Leaderboard tab.'}
        </p>
      )}
    </div>
  );
}
