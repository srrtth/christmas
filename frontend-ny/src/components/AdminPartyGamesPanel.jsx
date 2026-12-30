import React, { useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';

export default function AdminPartyGamesPanel({ partyState, onPartyUpdate, onToast, onAuthError }) {
  const [editingId, setEditingId] = useState(null);
  const [draft, setDraft] = useState(null);
  const [busy, setBusy] = useState(false);

  const games = partyState?.partyNight?.games || [];
  const proj = partyState?.partyNight?.projector || {};
  const players = partyState?.players || [];

  function startEdit(g) {
    setEditingId(g.id);
    setDraft({
      gameId: g.id,
      name: g.name,
      rules: g.rules,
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

  async function saveDraft(e) {
    e.preventDefault();
    if (!draft) return;
    setBusy(true);
    try {
      const res = await apiCall('admin.updatePartyGame', draft, { scope: 'admin' });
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

  async function showGameOnProjector(game) {
    setBusy(true);
    try {
      await apiCall('admin.updatePartyGame', { gameId: game.id, status: 'live' }, { scope: 'admin' });
      const res = await apiCall(
        'admin.updateProjectorState',
        {
          centerMode: 'game',
          activeGameId: game.id,
          overlay: null,
          timerAction: { action: 'reset', durationSec: game.timerSeconds || 0 },
        },
        { scope: 'admin' }
      );
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: {
                ...prev.partyNight,
                games: prev.partyNight.games.map((x) =>
                  x.id === game.id ? { ...x, status: 'live' } : x
                ),
                projector: res.projector,
              },
              snapshot: res.snapshot || prev.snapshot,
            }
          : prev
      );
      onToast?.({ type: 'success', message: `${game.name} is live on projector!` });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function endProjectorGame() {
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.updateProjectorState',
        { centerMode: 'countdown', overlay: null, timerAction: { action: 'pause' } },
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
      onToast?.({ type: 'success', message: 'Returned projector to countdown.' });
    } catch (err) {
      onAuthError?.(err);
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
      {activeGame && (
        <div className="flex flex-wrap items-center justify-between gap-4 border-l-4 border-crimson bg-bottleDark p-4">
          <div>
            <p className="text-xs font-medium text-crimson">Live on projector</p>
            <h3 className="font-display text-2xl text-white">
              {activeGame.order}. {activeGame.name}
            </h3>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => timerAction('start', activeGame.timerSeconds || 60)}
              className="btn-secondary px-4 py-2 text-xs"
            >
              Start timer
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => timerAction('pause')}
              className="btn-ghost px-4 py-2 text-xs"
            >
              Pause timer
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => timerAction('reset', activeGame.timerSeconds || 0)}
              className="btn-ghost px-4 py-2 text-xs"
            >
              Reset timer
            </button>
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
      )}

      <div className="divide-y divide-white/20 border-y border-white/20">
        {games.map((g) => {
          const isEditing = editingId === g.id && draft;
          const isShowing = proj.centerMode === 'game' && proj.activeGameId === g.id;
          return (
            <div key={g.id} className="py-5">
              {isEditing ? (
                <form onSubmit={saveDraft} className="lux-light space-y-4 p-5">
                  <div className="grid gap-4 sm:grid-cols-4">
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
                  <div className="flex flex-wrap gap-2">
                    {['upcoming', 'live', 'done'].map((st) => (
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
                <div className="flex flex-wrap items-center justify-between gap-4">
                  <div className="min-w-0">
                    <div className="flex items-center gap-3">
                      <span className="font-display text-xl text-white/65">#{g.order}</span>
                      <h3 className="font-display text-2xl font-normal text-white">{g.name}</h3>
                      <span
                        className={`text-xs capitalize ${
                          g.status === 'live'
                            ? 'font-medium text-crimson'
                            : g.status === 'done'
                              ? 'text-emeraldLux'
                              : 'text-white/55'
                        }`}
                      >
                        {g.status}
                      </span>
                    </div>
                    <p className="mt-1 text-xs font-light text-white/75">{g.rules}</p>
                    {g.timerSeconds > 0 && (
                      <p className="mt-1 text-[11px] font-light text-white/55">
                        Timer: {g.timerSeconds}s · Players: {g.currentPlayers?.length || 0}
                      </p>
                    )}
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
                      onClick={() => startEdit(g)}
                      className="btn-ghost px-4 py-2 text-xs"
                    >
                      Edit
                    </button>
                  </div>
                </div>
              )}
            </div>
          );
        })}
      </div>
    </div>
  );
}
