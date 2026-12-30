import React, { useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';

function downloadText(filename, content, mime) {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export default function AdminOverallLeaderboard({
  partyState,
  onPartyUpdate,
  onToast,
  onAuthError,
}) {
  const [busy, setBusy] = useState(false);
  const [selectedGameId, setSelectedGameId] = useState('g1');
  const [picks, setPicks] = useState({ first: '', second: '', third: '' });

  const games = partyState?.partyNight?.games || [];
  const players = partyState?.players || [];
  const overall = partyState?.overallLeaderboard || [];
  const game1Suggestion = partyState?.game1Suggestion || {};

  const activeGame = games.find((g) => g.id === selectedGameId) || games[0] || null;

  function selectGame(game) {
    setSelectedGameId(game.id);
    setPicks({
      first: game.results?.first || '',
      second: game.results?.second || '',
      third: game.results?.third || '',
    });
  }

  function applyGame1Suggestion() {
    setPicks({
      first: game1Suggestion.first?.userId || '',
      second: game1Suggestion.second?.userId || '',
      third: game1Suggestion.third?.userId || '',
    });
    onToast?.({ type: 'info', message: 'Loaded top 3 from Road to the Party — click Save result to confirm.' });
  }

  async function saveResult(clear = false) {
    if (!activeGame) return;
    if (clear && !window.confirm(`Clear podium results for "${activeGame.name}"? Points will recalculate automatically.`)) {
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.saveGameResult',
        {
          gameId: activeGame.id,
          clear,
          first: picks.first || null,
          second: picks.second || null,
          third: picks.third || null,
        },
        { scope: 'admin' }
      );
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
      if (clear) setPicks({ first: '', second: '', third: '' });
      onToast?.({
        type: 'success',
        message: clear ? 'Result cleared — standings updated!' : 'Result saved — projector updated!',
      });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleExport(format) {
    try {
      const res = await apiCall('admin.exportPartyResults', { format }, { scope: 'admin' });
      if (format === 'csv') downloadText(res.filename, res.content, 'text/csv;charset=utf-8');
      else downloadText(res.filename, JSON.stringify(res, null, 2), 'application/json');
      onToast?.({ type: 'success', message: `Exported ${res.filename}` });
    } catch (err) {
      onAuthError?.(err);
    }
  }

  async function handleResetAllResults() {
    if (
      !window.confirm(
        'Clear ALL 10 games results and reset points to 0? This cannot be undone.'
      )
    ) {
      return;
    }
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.resetPartyNight',
        { clearResults: true, clearMusic: false },
        { scope: 'admin' }
      );
      if (res?.snapshot) broadcastProjectorSnapshot(res.snapshot);
      onPartyUpdate?.((prev) =>
        prev
          ? {
              ...prev,
              partyNight: res.partyNight,
              overallLeaderboard: res.overallLeaderboard,
              snapshot: res.snapshot,
            }
          : prev
      );
      setPicks({ first: '', second: '', third: '' });
      onToast?.({ type: 'success', message: 'All game results cleared.' });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  const nameById = (uid) => players.find((p) => p.userId === uid)?.username || uid;

  return (
    <div className="space-y-8">
      {/* Header + Export */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <p className="text-xs font-light text-white/70">3 pts · 2 pts · 1 pt per game · standard ranking (1, 1, 3)</p>
          <h2 className="font-display text-3xl font-normal text-white">Overall leaderboard</h2>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" onClick={() => handleExport('csv')} className="btn-ghost px-3 py-2 text-xs">
            Export CSV
          </button>
          <button type="button" onClick={() => handleExport('json')} className="btn-ghost px-3 py-2 text-xs">
            Export JSON
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={handleResetAllResults}
            className="border border-crimson/60 px-3 py-2 text-xs text-white hover:bg-crimson/20"
            style={{ borderRadius: '2px' }}
          >
            Reset all results
          </button>
        </div>
      </div>

      {/* Overall Standings Table */}
      {overall.length === 0 ? (
        <div className="border-y border-white/20 py-10 text-center text-sm font-light text-white/65">
          No results recorded yet — pick 1st, 2nd, and 3rd for a game below.
        </div>
      ) : (
        <div className="overflow-x-auto border-y border-white/20">
          <table className="w-full min-w-[520px] text-left text-sm">
            <thead className="border-b border-white/20 text-xs font-light text-white/65">
              <tr>
                <th className="py-3 pr-3">Rank</th>
                <th className="py-3 pr-3">Player</th>
                <th className="py-3 pr-3">Points</th>
                <th className="py-3 pr-3">1st / 2nd / 3rd</th>
                <th className="py-3">Games</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/15">
              {overall.map((r) => (
                <tr key={r.userId} className={r.rank === 1 ? 'bg-crimson/15' : ''}>
                  <td className="py-3 pr-3 font-display text-lg tabular-nums">#{r.rank}</td>
                  <td className="py-3 pr-3 font-medium">@{r.username}</td>
                  <td className="py-3 pr-3 font-display text-xl tabular-nums">{r.points}</td>
                  <td className="py-3 pr-3 text-xs text-white/75">
                    {r.wins} / {r.seconds} / {r.thirds}
                  </td>
                  <td className="py-3 text-xs text-white/65">
                    {r.breakdown.map((b) => `${b.gameName} (+${b.points})`).join(', ')}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Score entry / edit / undo */}
      {activeGame && (
        <section className="lux-light space-y-5 p-6">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <p className="text-xs font-medium text-emeraldLux">Enter / edit / undo result</p>
              <h3 className="font-display text-2xl text-bottle">
                {activeGame.order}. {activeGame.name}
              </h3>
            </div>
            {activeGame.linkedOnlineGame === 'road_to_party' && game1Suggestion.first && (
              <button
                type="button"
                onClick={applyGame1Suggestion}
                className="btn-secondary px-4 py-2 text-xs"
              >
                Suggest top 3 from online scores
              </button>
            )}
          </div>

          <div className="flex flex-wrap gap-2">
            {games.map((g) => (
              <button
                key={g.id}
                type="button"
                onClick={() => selectGame(g)}
                className={`border px-3 py-1.5 text-xs ${
                  g.id === activeGame.id
                    ? 'border-crimson bg-crimson text-white font-medium'
                    : g.results?.first
                      ? 'border-emeraldLux text-emeraldLux'
                      : 'border-bottle/25 text-bottle hover:border-bottle'
                }`}
                style={{ borderRadius: '2px' }}
              >
                G{g.order}
              </button>
            ))}
          </div>

          <div className="grid gap-4 sm:grid-cols-3">
            {[
              { key: 'first', label: '1st place (+3 pts)' },
              { key: 'second', label: '2nd place (+2 pts)' },
              { key: 'third', label: '3rd place (+1 pt)' },
            ].map((slot) => (
              <div key={slot.key}>
                <label className="mb-1 block text-xs font-medium text-bottle/75">
                  {slot.label}
                </label>
                <select
                  value={picks[slot.key]}
                  onChange={(e) => setPicks((p) => ({ ...p, [slot.key]: e.target.value }))}
                  className="input-light text-sm"
                >
                  <option value="">— None —</option>
                  {players.map((p) => (
                    <option key={p.userId} value={p.userId}>
                      @{p.username}
                    </option>
                  ))}
                </select>
              </div>
            ))}
          </div>

          {activeGame.results?.first && (
            <p className="text-xs text-bottle/70">
              Currently saved: 1st @{nameById(activeGame.results.first)}
              {activeGame.results.second ? `, 2nd @${nameById(activeGame.results.second)}` : ''}
              {activeGame.results.third ? `, 3rd @${nameById(activeGame.results.third)}` : ''}
            </p>
          )}

          <div className="flex flex-wrap gap-3">
            <button
              type="button"
              disabled={busy}
              onClick={() => saveResult(false)}
              className="btn-primary px-6 py-2.5 text-sm"
            >
              {busy ? 'Saving…' : 'Save result'}
            </button>
            <button
              type="button"
              disabled={busy || (!activeGame.results?.first && !activeGame.results?.second && !activeGame.results?.third)}
              onClick={() => saveResult(true)}
              className="border border-bottle/35 px-4 py-2.5 text-sm text-bottle hover:border-bottle disabled:opacity-40"
              style={{ borderRadius: '2px' }}
            >
              Undo / clear game
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
