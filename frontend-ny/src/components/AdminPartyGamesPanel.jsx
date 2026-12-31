import React, { useRef, useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';
import AdminLiveGameRunner from './AdminLiveGameRunner';

const TYPE_LABELS = {
  online: 'Online',
  knockout: 'Knockout',
  stopwatch: '90s Stopwatch',
  memory: 'Memory (26 cards)',
  groups8: 'Groups of 8',
  blindfold_photo: 'Blindfold photo',
  standard: 'Standard',
};

function enrichPublicGame(game, players) {
  const map = Object.fromEntries((players || []).map((p) => [p.userId, p]));
  return {
    id: game.id,
    order: game.order,
    name: game.name,
    type: game.type || 'standard',
    rules: game.rules,
    steps: game.steps || [],
    timerSeconds: game.timerSeconds || 0,
    status: game.status,
    meta: game.meta || {},
    state: game.state || null,
    currentPlayers: (game.currentPlayers || []).map((uid) => map[uid]).filter(Boolean),
    results: {
      first: game.results?.first ? map[game.results.first]?.username || null : null,
      second: game.results?.second ? map[game.results.second]?.username || null : null,
      third: game.results?.third ? map[game.results.third]?.username || null : null,
    },
  };
}

export default function AdminPartyGamesPanel({ partyState, onPartyUpdate, onToast, onAuthError }) {
  const [editingId, setEditingId] = useState(null);
  const [expandedId, setExpandedId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  // Serialize rapid live state saves (memory flips, knockout taps) so latest state always wins!
  const saveQueueRef = useRef({ inFlight: false, pending: null });

  const games = partyState?.partyNight?.games || [];
  const proj = partyState?.partyNight?.projector || {};
  const players = partyState?.players || [];
  const snapshot = partyState?.snapshot || null;

  function startEdit(g) {
    setEditingId(g.id);
    setDraft({
      gameId: g.id,
      name: g.name,
      type: g.type || 'standard',
      rules: g.rules,
      stepsText: (g.steps || []).join('\n'),
      order: g.order,
      timerSeconds: g.timerSeconds || 0,
      status: g.status || 'upcoming',
      currentPlayers: g.currentPlayers || [],
    });
  }

  function toggleCurrentPlayer(uid) {
    setDraft((prev) => {
      if (!prev) return prev;
      const list = prev.currentPlayers || [];
      return {
        ...prev,
        currentPlayers: list.includes(uid) ? list.filter((id) => id !== uid) : [...list, uid],
      };
    });
  }

  function pushOptimisticSnapshot(nextGames, nextProjPatch) {
    if (!snapshot) return;
    const nextProj = nextProjPatch
      ? { ...snapshot.projector, ...nextProjPatch }
      : snapshot.projector;
    const activeG = nextGames.find((x) => x.id === nextProj.activeGameId);
    const celebG = nextProj.celebrateGameId
      ? nextGames.find((x) => x.id === nextProj.celebrateGameId)
      : null;
    const nextSnap = {
      ...snapshot,
      rev: (snapshot.rev || 0) + 1,
      projector: nextProj,
      activeGame:
        nextProj.centerMode === 'game' && activeG
          ? enrichPublicGame(activeG, players)
          : snapshot.activeGame,
      celebrateGame: celebG ? enrichPublicGame(celebG, players) : null,
    };
    broadcastProjectorSnapshot(nextSnap);
    onPartyUpdate?.((prev) =>
      prev
        ? {
            ...prev,
            partyNight: {
              ...prev.partyNight,
              games: nextGames,
              projector: nextProj,
            },
            snapshot: nextSnap,
          }
        : prev
    );
  }

  async function flushSaveQueue() {
    const q = saveQueueRef.current;
    if (q.inFlight || !q.pending) return;
    const payload = q.pending;
    q.pending = null;
    q.inFlight = true;
    try {
      const res = await apiCall('admin.updatePartyGame', payload, { scope: 'admin' });
      if (res?.snapshot && !q.pending) {
        broadcastProjectorSnapshot(res.snapshot);
        onPartyUpdate?.((prev) =>
          prev
            ? {
                ...prev,
                partyNight: { ...prev.partyNight, games: res.games },
                snapshot: res.snapshot,
              }
            : prev
        );
      }
    } catch (err) {
      onAuthError?.(err);
    } finally {
      q.inFlight = false;
      if (q.pending) flushSaveQueue();
    }
  }

  function handleSaveLiveState(gameId, nextState, nextCurrentPlayers = undefined) {
    const nextGames = games.map((g) =>
      g.id === gameId
        ? {
            ...g,
            state: nextState,
            currentPlayers: nextCurrentPlayers !== undefined ? nextCurrentPlayers : g.currentPlayers,
          }
        : g
    );
    // Instant <10ms local projector update!
    pushOptimisticSnapshot(nextGames, null);
    // Queue serialized server persist
    saveQueueRef.current.pending = {
      gameId,
      state: nextState,
      ...(nextCurrentPlayers !== undefined ? { currentPlayers: nextCurrentPlayers } : {}),
    };
    flushSaveQueue();
  }

  async function handleSavePlacesAndCelebrate(game, places) {
    if (!places?.first) return;
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.saveGameResult',
        {
          gameId: game.id,
          first: places.first || null,
          second: places.second || null,
          third: places.third || null,
        },
        { scope: 'admin' }
      );
      const celeb = await apiCall(
        'admin.updateProjectorState',
        { celebrateGameId: game.id, overlay: null },
        { scope: 'admin' }
      );
      if (celeb?.snapshot) broadcastProjectorSnapshot(celeb.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: {
                ...prev.partyNight,
                games: res.games,
                projector: celeb?.projector || prev.partyNight.projector,
              },
              overallLeaderboard: res.overallLeaderboard,
              snapshot: celeb?.snapshot || res.snapshot || prev.snapshot,
            }
          : prev
      );
      onToast?.({ type: 'success', message: `Saved ${game.name} winners (+5/+3/+1) & celebrating!` });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function loadPlannerLineup() {
    if (
      !window.confirm(
        'Load the NYE 2027 planner lineup (all 10 games, rules, steps, timers, AI prompt)? Any already-saved winner scores will be preserved.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall('admin.loadPlannerLineup', {}, { scope: 'admin' });
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, games: res.games },
              overallLeaderboard: res.overallLeaderboard,
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
      onToast?.({ type: 'success', message: 'Loaded all 10 NYE 2027 planner games!' });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function saveDraft(e) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      const payload = {
        gameId: draft.gameId,
        name: draft.name,
        type: draft.type,
        rules: draft.rules,
        steps: draft.stepsText
          .split('\n')
          .map((s) => s.trim())
          .filter(Boolean)
          .slice(0, 8),
        order: draft.order,
        timerSeconds: draft.timerSeconds,
        status: draft.status,
        currentPlayers: draft.currentPlayers,
      };
      const res = await apiCall('admin.updatePartyGame', payload, { scope: 'admin' });
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, games: res.games },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
      setEditingId(null);
      setDraft(null);
      onToast?.({ type: 'success', message: 'Game saved.' });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function flushSaveQueueAndWait() {
    const q = saveQueueRef.current;
    while (q.pending || q.inFlight) {
      if (!q.inFlight && q.pending) {
        await flushSaveQueue();
      } else {
        await new Promise((r) => window.setTimeout(r, 80));
      }
    }
  }

  async function showGameOnProjector(game) {
    setExpandedId(game.id);
    const localGame = games.find((x) => x.id === game.id) || game;
    const introPatch = {
      centerMode: 'game',
      activeGameId: game.id,
      activeStepIndex: null,
      introAtMs: Date.now(),
      celebrateGameId: null,
      overlay: null,
    };
    const nextGames = games.map((x) => (x.id === game.id ? { ...x, status: 'live' } : x));
    pushOptimisticSnapshot(nextGames, introPatch);

    setBusy(true);
    try {
      // Wait for any pending live state write (e.g., Memory Group 1 board!) before switching projector
      await flushSaveQueueAndWait();
      await apiCall('admin.updatePartyGame', { gameId: game.id, status: 'live' }, { scope: 'admin' });
      const res = await apiCall(
        'admin.updateProjectorState',
        {
          centerMode: 'game',
          activeGameId: game.id,
          activeStepIndex: null,
          triggerIntro: true,
          clearCelebration: true,
          overlay: null,
          timerAction: { action: 'reset', durationSec: game.timerSeconds || 0 },
        },
        { scope: 'admin' }
      );
      if (res?.snapshot) {
        // Never let a stale server snapshot wipe out an already-created local live board
        const mergedSnap =
          localGame.state && !res.snapshot.activeGame?.state
            ? {
                ...res.snapshot,
                activeGame: { ...res.snapshot.activeGame, state: localGame.state },
              }
            : res.snapshot;
        broadcastProjectorSnapshot(mergedSnap);
        onPartyUpdate?.((prev) =>
          prev
            ? {
                ...prev,
                partyNight: { ...prev.partyNight, games: nextGames, projector: res.projector },
                snapshot: mergedSnap,
              }
            : prev
        );
      }
      onToast?.({ type: 'success', message: `${game.name} is live with intro!` });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function patchLiveProjector(patch, toastMsg = '') {
    pushOptimisticSnapshot(games, patch);
    try {
      const res = await apiCall('admin.updateProjectorState', patch, { scope: 'admin' });
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, projector: res.projector },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
      if (toastMsg) onToast?.({ type: 'success', message: toastMsg });
    } catch (err) {
      onAuthError?.(err);
    }
  }

  async function endProjectorGame() {
    setBusy(true);
    try {
      await patchLiveProjector(
        {
          centerMode: 'countdown',
          activeStepIndex: null,
          clearCelebration: true,
          overlay: null,
          timerAction: { action: 'pause' },
        },
        'Returned projector to countdown.'
      );
    } finally {
      setBusy(false);
    }
  }

  async function timerAction(action, durationSec) {
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.updateProjectorState',
        { timerAction: { action, durationSec } },
        { scope: 'admin' }
      );
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: { ...prev.partyNight, projector: res.projector },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  const activeGame = games.find((g) => g.id === proj.activeGameId && proj.centerMode === 'game');

  return (
    <div className="space-y-6">
      {/* Header row with one-click planner preset */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-light text-white/70">
            5 pts (1st) · 3 pts (2nd) · 1 pt (3rd) · Live controls sync in &lt;10 ms
          </p>
          <h2 className="font-display text-2xl font-normal text-white">Party games lineup</h2>
        </div>
        <button
          type="button"
          disabled={busy}
          onClick={loadPlannerLineup}
          className="btn-secondary px-4 py-2 text-xs"
        >
          Load NYE 2027 planner lineup
        </button>
      </div>

      {/* Live Game Control Bar */}
      {activeGame && (
        <div className="space-y-4 border-l-4 border-crimson bg-bottleDark p-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-crimson">
                Live on projector · {TYPE_LABELS[activeGame.type] || 'Standard'}
              </p>
              <h3 className="font-display text-2xl text-white">
                {activeGame.order}. {activeGame.name}
              </h3>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={() => patchLiveProjector({ triggerIntro: true, introAtMs: Date.now() }, 'Intro played!')}
                className="btn-ghost px-3 py-2 text-xs"
              >
                Play intro
              </button>
              {activeGame.timerSeconds > 0 && activeGame.type !== 'stopwatch' && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => timerAction('start', activeGame.timerSeconds)}
                    className="btn-secondary px-3 py-2 text-xs"
                  >
                    Start timer
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => timerAction('pause')}
                    className="btn-ghost px-3 py-2 text-xs"
                  >
                    Pause
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => timerAction('reset', activeGame.timerSeconds)}
                    className="btn-ghost px-3 py-2 text-xs"
                  >
                    Reset
                  </button>
                </>
              )}
              {activeGame.results?.first && (
                <button
                  type="button"
                  onClick={() =>
                    patchLiveProjector(
                      { celebrateGameId: activeGame.id },
                      'Celebrating winners on projector!'
                    )
                  }
                  className="bg-emeraldLux px-3 py-2 text-xs font-medium text-white"
                  style={{ borderRadius: '2px' }}
                >
                  Celebrate winners
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={endProjectorGame}
                className="btn-primary px-4 py-2 text-xs"
              >
                End
              </button>
            </div>
          </div>

          {/* Step-by-step big instruction controls */}
          {activeGame.steps?.length > 0 && (
            <div className="flex flex-wrap items-center gap-2 border-t border-white/15 pt-3">
              <span className="text-[11px] font-light text-white/65">Projector instructions:</span>
              <button
                type="button"
                onClick={() => patchLiveProjector({ activeStepIndex: null })}
                className={`border px-3 py-1 text-xs ${
                  proj.activeStepIndex === null || proj.activeStepIndex === undefined
                    ? 'border-white bg-white font-medium text-bottle'
                    : 'border-white/25 text-white/80 hover:border-white'
                }`}
                style={{ borderRadius: '2px' }}
              >
                Live board / rules
              </button>
              {activeGame.steps.map((_, idx) => (
                <button
                  key={idx}
                  type="button"
                  onClick={() => patchLiveProjector({ activeStepIndex: idx })}
                  className={`border px-3 py-1 text-xs ${
                    proj.activeStepIndex === idx
                      ? 'border-crimson bg-crimson font-medium text-white'
                      : 'border-white/25 text-white/80 hover:border-white'
                  }`}
                  style={{ borderRadius: '2px' }}
                >
                  Step {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* Active Celebration Dismissal */}
      {proj.celebrateGameId && (
        <div className="flex flex-wrap items-center justify-between gap-3 border border-emeraldLux bg-emeraldLux/20 px-4 py-2.5 text-xs text-white">
          <span>Winner celebration + fireworks barrage is live on projector!</span>
          <button
            type="button"
            onClick={() => patchLiveProjector({ clearCelebration: true, celebrateGameId: null })}
            className="btn-ghost px-3 py-1 text-xs"
          >
            Hide celebration
          </button>
        </div>
      )}

      {/* Game list */}
      <div className="divide-y divide-white/20 border-y border-white/20">
        {games.map((g) => {
          const isEditing = editingId === g.id && draft;
          const isShowing = proj.centerMode === 'game' && proj.activeGameId === g.id;
          const isExpanded = expandedId === g.id;
          return (
            <div key={g.id} className={`py-5 ${g.status === 'skipped' ? 'opacity-55' : ''}`}>
              {isEditing ? (
                <form onSubmit={saveDraft} className="lux-light space-y-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-5">
                    <div className="sm:col-span-2">
                      <label className="text-xs font-medium text-bottle/75">Game name</label>
                      <input
                        type="text"
                        required
                        maxLength={80}
                        value={draft.name}
                        onChange={(e) => setDraft({ ...draft, name: e.target.value })}
                        className="input-light text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-bottle/75">Type</label>
                      <select
                        value={draft.type}
                        onChange={(e) => setDraft({ ...draft, type: e.target.value })}
                        className="input-light text-sm"
                      >
                        {Object.entries(TYPE_LABELS).map(([k, lbl]) => (
                          <option key={k} value={k}>
                            {lbl}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="text-xs font-medium text-bottle/75">Order</label>
                      <input
                        type="number"
                        min={1}
                        max={99}
                        value={draft.order}
                        onChange={(e) =>
                          setDraft({ ...draft, order: Math.max(1, Number(e.target.value) || 1) })
                        }
                        className="input-light text-sm"
                      />
                    </div>
                    <div>
                      <label className="text-xs font-medium text-bottle/75">Timer (sec)</label>
                      <input
                        type="number"
                        min={0}
                        max={3600}
                        value={draft.timerSeconds}
                        onChange={(e) =>
                          setDraft({
                            ...draft,
                            timerSeconds: Math.max(0, Number(e.target.value) || 0),
                          })
                        }
                        className="input-light text-sm"
                      />
                    </div>
                  </div>
                  <div>
                    <label className="text-xs font-medium text-bottle/75">Rules</label>
                    <textarea
                      rows={2}
                      maxLength={600}
                      value={draft.rules}
                      onChange={(e) => setDraft({ ...draft, rules: e.target.value })}
                      className="input-light text-sm"
                    />
                  </div>
                  <div>
                    <label className="text-xs font-medium text-bottle/75">
                      Step-by-step instructions (one step per line, up to 8)
                    </label>
                    <textarea
                      rows={3}
                      value={draft.stepsText}
                      onChange={(e) => setDraft({ ...draft, stepsText: e.target.value })}
                      placeholder="Step 1 text&#10;Step 2 text&#10;Step 3 text"
                      className="input-light text-sm"
                    />
                  </div>
                  <div className="flex flex-wrap gap-2">
                    {['upcoming', 'live', 'done', 'skipped'].map((st) => (
                      <button
                        key={st}
                        type="button"
                        onClick={() => setDraft({ ...draft, status: st })}
                        className={`border px-3 py-1.5 text-xs capitalize ${
                          draft.status === st
                            ? 'border-emeraldLux bg-emeraldLux text-white'
                            : 'border-bottle/25 text-bottle hover:border-bottle'
                        }`}
                        style={{ borderRadius: '2px' }}
                      >
                        {st}
                      </button>
                    ))}
                  </div>
                  {players.length > 0 && (
                    <div>
                      <p className="mb-1.5 text-xs font-medium text-bottle/75">
                        Current players ({draft.currentPlayers.length} selected)
                      </p>
                      <div className="flex flex-wrap gap-1.5">
                        {players.map((p) => {
                          const selected = draft.currentPlayers.includes(p.userId);
                          return (
                            <button
                              key={p.userId}
                              type="button"
                              onClick={() => toggleCurrentPlayer(p.userId)}
                              className={`border px-2.5 py-1 text-xs ${
                                selected
                                  ? 'border-crimson bg-crimson text-white'
                                  : 'border-bottle/25 text-bottle hover:border-bottle'
                              }`}
                              style={{ borderRadius: '2px' }}
                            >
                              @{p.username}
                            </button>
                          );
                        })}
                      </div>
                    </div>
                  )}
                  <div className="flex gap-2">
                    <button type="submit" disabled={busy} className="btn-primary px-5 py-2 text-xs">
                      Save game
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingId(null);
                        setDraft(null);
                      }}
                      className="border border-bottle/30 px-4 py-2 text-xs text-bottle"
                      style={{ borderRadius: '2px' }}
                    >
                      Cancel
                    </button>
                  </div>
                </form>
              ) : (
                <>
                  <div className="flex flex-wrap items-center justify-between gap-4">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2.5">
                        <span className="font-display text-xl text-white/65">#{g.order}</span>
                        <h3 className="font-display text-2xl font-normal text-white">{g.name}</h3>
                        <span className="border border-white/25 px-2 py-0.5 text-[10px] font-light text-white/80">
                          {TYPE_LABELS[g.type] || 'Standard'}
                        </span>
                        <span
                          className={`text-xs capitalize ${
                            g.status === 'live'
                              ? 'font-medium text-crimson'
                              : g.status === 'done'
                                ? 'text-emeraldLux'
                                : g.status === 'skipped'
                                  ? 'text-white/40 line-through'
                                  : 'text-white/55'
                          }`}
                        >
                          {g.status}
                        </span>
                      </div>
                      <p className="mt-1 text-xs font-light text-white/75">{g.rules}</p>
                      <p className="mt-1 text-[11px] font-light text-white/55">
                        {g.timerSeconds > 0 ? `Timer: ${g.timerSeconds}s · ` : ''}
                        {g.steps?.length ? `${g.steps.length} steps · ` : ''}
                        Players: {g.currentPlayers?.length || 0}
                        {g.results?.first ? ' · Winners saved ✓' : ''}
                      </p>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {isShowing ? (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={endProjectorGame}
                          className="btn-primary px-4 py-2 text-xs"
                        >
                          End
                        </button>
                      ) : (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => showGameOnProjector(g)}
                          className="btn-secondary px-4 py-2 text-xs"
                        >
                          Show
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => setExpandedId(isExpanded ? null : g.id)}
                        className={`border px-3 py-2 text-xs ${
                          isExpanded
                            ? 'border-white bg-white font-medium text-bottle'
                            : 'border-white/35 text-white hover:border-white'
                        }`}
                        style={{ borderRadius: '2px' }}
                      >
                        {isExpanded ? 'Hide controls' : 'Run live'}
                      </button>
                      <button
                        type="button"
                        onClick={() => startEdit(g)}
                        className="btn-ghost px-4 py-2 text-xs"
                      >
                        Edit
                      </button>
                    </div>
                  </div>

                  {isExpanded && (
                    <AdminLiveGameRunner
                      game={g}
                      players={players}
                      onSaveState={(nextState, nextPlayers) =>
                        handleSaveLiveState(g.id, nextState, nextPlayers)
                      }
                      onSavePlaces={(places) => handleSavePlacesAndCelebrate(g, places)}
                      onToast={onToast}
                    />
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
