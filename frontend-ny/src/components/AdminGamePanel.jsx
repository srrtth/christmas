import React, { useCallback, useEffect, useState } from 'react';
import {
  Download,
  Lock,
  Megaphone,
  Pencil,
  RotateCcw,
  Trash2,
  Unlock,
} from 'lucide-react';
import { apiCall } from '../api/client';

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

export default function AdminGamePanel({ onToast, onAuthError }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);

  // Announcement form
  const [editingId, setEditingId] = useState(null);
  const [annTitle, setAnnTitle] = useState('');
  const [annBody, setAnnBody] = useState('');
  const [annSendEmail, setAnnSendEmail] = useState(false);
  const [annAudience, setAnnAudience] = useState('confirmed');

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await apiCall('admin.getGameOverview', {}, { scope: 'admin' });
      setData(res);
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }, [onAuthError]);

  useEffect(() => {
    load();
  }, [load]);

  async function toggleConfig(patch) {
    setBusy(true);
    try {
      await apiCall('admin.updateGameConfig', patch, { scope: 'admin' });
      onToast({ type: 'success', message: 'Game settings updated.' });
      await load();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleResetTries(userId, username) {
    const ok = window.confirm(`Reset ALL game tries and score for @${username}? (Food & allergies stay saved.)`);
    if (!ok) return;
    setBusy(true);
    try {
      await apiCall('admin.resetGuestTries', { userId, reason: 'Admin manual reset' }, { scope: 'admin' });
      onToast({ type: 'success', message: `Reset tries for @${username}.` });
      await load();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleExportAllergies(format) {
    try {
      const res = await apiCall('admin.exportAllergies', { format }, { scope: 'admin' });
      if (format === 'csv') downloadText(res.filename, res.content, 'text/csv;charset=utf-8');
      else downloadText(res.filename, JSON.stringify(res, null, 2), 'application/json');
      onToast({ type: 'success', message: `Exported ${res.filename}` });
    } catch (err) {
      onAuthError?.(err);
    }
  }

  async function handleSaveAnnouncement(e) {
    e.preventDefault();
    setBusy(true);
    try {
      if (editingId) {
        await apiCall(
          'admin.updateAnnouncement',
          { id: editingId, title: annTitle.trim(), body: annBody.trim() },
          { scope: 'admin' }
        );
        onToast({ type: 'success', message: 'Announcement updated.' });
      } else {
        const res = await apiCall(
          'admin.createAnnouncement',
          {
            title: annTitle.trim(),
            body: annBody.trim(),
            sendEmail: annSendEmail,
            audience: annAudience,
          },
          { scope: 'admin' }
        );
        onToast({
          type: 'success',
          message: annSendEmail
            ? `Posted & emailed ${res.emailedCount} guest(s).`
            : 'Announcement posted.',
        });
      }
      setEditingId(null);
      setAnnTitle('');
      setAnnBody('');
      setAnnSendEmail(false);
      await load();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDeleteAnnouncement(id) {
    if (!window.confirm('Delete this announcement?')) return;
    setBusy(true);
    try {
      await apiCall('admin.deleteAnnouncement', { id }, { scope: 'admin' });
      onToast({ type: 'info', message: 'Announcement deleted.' });
      await load();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  if (!data) {
    return <div className="glass rounded-[28px] p-6 text-center text-sm text-white/60">Loading game overview…</div>;
  }

  const { gameConfig, analytics, leaderboard, announcements } = data;

  return (
    <div className="space-y-5">
      {/* Controls + Totals */}
      <div className="glass rounded-[28px] p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="font-display text-xl font-bold text-white">Road to the Party Controls</h2>
            <p className="text-xs text-white/60">
              {analytics.playersCount} started • {analytics.finishedCount} finished all 3 tries
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleConfig({ isOpen: !gameConfig.isOpen })}
              className={gameConfig.isOpen ? 'btn-red px-4 py-2 text-xs' : 'btn-green px-4 py-2 text-xs'}
            >
              {gameConfig.isOpen ? <Lock className="h-3.5 w-3.5" /> : <Unlock className="h-3.5 w-3.5" />}
              {gameConfig.isOpen ? 'Close Game' : 'Open Game'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleConfig({ leaderboardFrozen: !gameConfig.leaderboardFrozen })}
              className="btn-ghost px-4 py-2 text-xs"
            >
              {gameConfig.leaderboardFrozen ? 'Unfreeze Leaderboard' : 'Freeze Final Leaderboard'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-3 text-center text-xs md:grid-cols-7">
          {[
            { label: 'Cab', v: analytics.rides.cab },
            { label: 'Bike', v: analytics.rides.bike },
            { label: 'Auto', v: analytics.rides.auto },
            { label: 'Alcohol', v: analytics.bottles.alcohol },
            { label: 'Water', v: analytics.bottles.water },
            { label: 'Veg', v: analytics.foods.veg },
            { label: 'Non-veg', v: analytics.foods.non_veg },
          ].map((s) => (
            <div key={s.label} className="rounded-2xl border border-white/15 bg-black/35 py-2.5">
              <div className="font-mono text-xl font-bold text-white">{s.v}</div>
              <div className="text-[10px] uppercase tracking-wider text-white/55">{s.label}</div>
            </div>
          ))}
        </div>
      </div>

      {/* Announcements CRUD */}
      <div className="grid gap-5 lg:grid-cols-2">
        <form onSubmit={handleSaveAnnouncement} className="glass space-y-3 rounded-[28px] p-5">
          <div className="flex items-center gap-2 font-display text-lg font-bold text-white">
            <Megaphone className="h-5 w-5 text-red-300" />
            {editingId ? 'Edit announcement' : 'Post announcement'}
          </div>
          <input
            type="text"
            required
            maxLength={120}
            placeholder="Title (e.g., Parking info)"
            value={annTitle}
            onChange={(e) => setAnnTitle(e.target.value)}
            className="input-festive py-2 text-sm"
          />
          <textarea
            required
            rows={3}
            maxLength={2000}
            placeholder="Message…"
            value={annBody}
            onChange={(e) => setAnnBody(e.target.value)}
            className="input-festive py-2 text-sm"
          />
          {!editingId && (
            <div className="flex flex-wrap items-center gap-3 text-xs text-white/80">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={annSendEmail}
                  onChange={(e) => setAnnSendEmail(e.target.checked)}
                />
                Also send by email
              </label>
              {annSendEmail && (
                <select
                  value={annAudience}
                  onChange={(e) => setAnnAudience(e.target.value)}
                  className="input-festive w-auto py-1 text-xs"
                >
                  <option value="confirmed">Confirmed guests</option>
                  <option value="all">All guests</option>
                </select>
              )}
            </div>
          )}
          <div className="flex gap-2">
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setAnnTitle('');
                  setAnnBody('');
                }}
                className="btn-ghost flex-1 py-2 text-xs"
              >
                Cancel
              </button>
            )}
            <button type="submit" disabled={busy} className="btn-green flex-1 py-2.5 text-sm">
              {editingId ? 'Save changes' : 'Post update'}
            </button>
          </div>
        </form>

        <div className="glass space-y-2.5 rounded-[28px] p-5">
          <h3 className="font-display text-lg font-bold text-white">Posted announcements</h3>
          {!announcements.length ? (
            <p className="text-xs text-white/50">No announcements posted yet.</p>
          ) : (
            <div className="max-h-72 space-y-2 overflow-y-auto pr-1">
              {announcements.map((a) => (
                <div key={a.id} className="rounded-2xl border border-white/15 bg-black/35 p-3 text-xs">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="font-bold text-white">{a.title}</div>
                      <p className="mt-0.5 text-white/75">{a.body}</p>
                    </div>
                    <div className="flex shrink-0 gap-1">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(a.id);
                          setAnnTitle(a.title);
                          setAnnBody(a.body);
                        }}
                        className="rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white"
                        aria-label="Edit"
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(a.id)}
                        className="rounded-lg p-1.5 text-white/60 hover:bg-festiveRed/30 hover:text-red-200"
                        aria-label="Delete"
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>

      {/* Private Allergy List (Admin-only, never on projector/leaderboard!) */}
      <div className="glass space-y-3 rounded-[28px] p-5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h3 className="font-display text-lg font-bold text-white">Private Food &amp; Allergy List</h3>
            <p className="text-[11px] text-white/55">Admin only — never shown on the leaderboard or projector.</p>
          </div>
          <div className="flex gap-2">
            <button type="button" onClick={() => handleExportAllergies('csv')} className="btn-ghost px-3 py-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> CSV
            </button>
            <button type="button" onClick={() => handleExportAllergies('json')} className="btn-ghost px-3 py-1.5 text-xs">
              <Download className="h-3.5 w-3.5" /> JSON
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-white/15 font-mono uppercase text-white/55">
              <tr>
                <th className="py-2 pr-3">Guest</th>
                <th className="py-2 pr-3">Food</th>
                <th className="py-2 pr-3">Allergies</th>
                <th className="py-2 pr-3">Score / Tries</th>
                <th className="py-2">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {analytics.allergyList.map((row) => (
                <tr key={row.userId}>
                  <td className="py-2.5 pr-3 font-bold text-white">
                    @{row.username}
                    {row.playerType && <div className="font-normal text-[10px] text-mint">{row.playerType}</div>}
                  </td>
                  <td className="py-2.5 pr-3 uppercase text-white/85">{row.food}</td>
                  <td className="py-2.5 pr-3 text-white/90">
                    {row.none
                      ? 'None'
                      : [...(row.presets || []), row.otherText].filter(Boolean).join(', ') || 'None'}
                  </td>
                  <td className="py-2.5 pr-3 font-mono text-white/80">
                    {row.bestScore} ({row.triesUsed}/3)
                  </td>
                  <td className="py-2.5">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResetTries(row.userId, row.username)}
                      className="inline-flex items-center gap-1 rounded-lg bg-festiveRed/30 px-2.5 py-1 font-mono text-[10px] font-bold text-white hover:bg-festiveRed/50"
                    >
                      <RotateCcw className="h-3 w-3" /> Reset tries
                    </button>
                  </td>
                </tr>
              ))}
              {!analytics.allergyList.length && (
                <tr>
                  <td colSpan={5} className="py-6 text-center text-white/50">
                    No food/allergy entries saved yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Quick Leaderboard Snapshot */}
      {leaderboard.length > 0 && (
        <div className="glass rounded-[28px] p-5">
          <h3 className="mb-2 font-display text-lg font-bold text-white">Leaderboard Summary</h3>
          <div className="space-y-1.5 text-xs">
            {leaderboard.slice(0, 15).map((r) => (
              <div key={r.userId} className="flex items-center justify-between rounded-xl bg-black/30 px-3 py-2">
                <span className="font-mono text-white">
                  #{r.rank} <strong>@{r.username}</strong> • {r.ride} / {r.bottle}
                </span>
                <span className="font-mono font-bold text-mint">{r.score}</span>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
