import React, { useCallback, useEffect, useState } from 'react';
import { apiCall } from '../api/client';
import LuxuryLoader from './LuxuryLoader';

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
    const ok = window.confirm(
      `Reset ALL game tries and score for @${username}? (Food & allergies stay saved.)`
    );
    if (!ok) return;
    setBusy(true);
    try {
      await apiCall(
        'admin.resetGuestTries',
        { userId, reason: 'Admin manual reset' },
        { scope: 'admin' }
      );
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
    return (
      <div className="border-y border-white/20">
        <LuxuryLoader fullScreen={false} size="md" label="Loading game overview" />
      </div>
    );
  }

  const { gameConfig, analytics, leaderboard, announcements } = data;

  return (
    <div className="space-y-10">
      {/* Controls + Totals */}
      <section className="space-y-6 border-b border-white/20 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-normal text-white">
              Road to the party controls
            </h2>
            <p className="mt-1 text-xs font-light text-white/65">
              {analytics.playersCount} started · {analytics.finishedCount} finished all 3 tries
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleConfig({ isOpen: !gameConfig.isOpen })}
              className={
                gameConfig.isOpen ? 'btn-primary px-4 py-2 text-xs' : 'btn-secondary px-4 py-2 text-xs'
              }
            >
              {gameConfig.isOpen ? 'Close game' : 'Open game'}
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => toggleConfig({ leaderboardFrozen: !gameConfig.leaderboardFrozen })}
              className="btn-ghost px-4 py-2 text-xs"
            >
              {gameConfig.leaderboardFrozen ? 'Unfreeze leaderboard' : 'Freeze final leaderboard'}
            </button>
          </div>
        </div>

        <div className="grid grid-cols-3 gap-5 md:grid-cols-7">
          {[
            { label: 'Cab', v: analytics.rides.cab },
            { label: 'Bike', v: analytics.rides.bike },
            { label: 'Auto', v: analytics.rides.auto },
            { label: 'Alcohol', v: analytics.bottles.alcohol },
            { label: 'Water', v: analytics.bottles.water },
            { label: 'Veg', v: analytics.foods.veg },
            { label: 'Non-veg', v: analytics.foods.non_veg },
          ].map((s) => (
            <div key={s.label}>
              <div className="font-display text-3xl font-normal tabular-nums text-white">{s.v}</div>
              <div className="mt-0.5 text-xs font-light text-white/65">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Announcements CRUD */}
      <section className="grid gap-10 lg:grid-cols-2">
        <form onSubmit={handleSaveAnnouncement} className="lux-light space-y-5 p-6 md:p-7">
          <h3 className="font-display text-2xl font-normal text-bottle">
            {editingId ? 'Edit announcement' : 'Post announcement'}
          </h3>
          <div>
            <label className="mb-1 block text-xs font-medium text-bottle/70">Title</label>
            <input
              type="text"
              required
              maxLength={120}
              placeholder="Parking info"
              value={annTitle}
              onChange={(e) => setAnnTitle(e.target.value)}
              className="input-light text-sm"
            />
          </div>
          <div>
            <label className="mb-1 block text-xs font-medium text-bottle/70">Message</label>
            <textarea
              required
              rows={3}
              maxLength={2000}
              placeholder="Write your update…"
              value={annBody}
              onChange={(e) => setAnnBody(e.target.value)}
              className="input-light text-sm"
            />
          </div>
          {!editingId && (
            <div className="flex flex-wrap items-center gap-4 text-xs text-bottle/80">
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
                  className="border-b border-bottle/30 bg-transparent py-1 text-xs text-bottle focus:outline-none"
                >
                  <option value="confirmed">Confirmed guests</option>
                  <option value="all">All guests</option>
                </select>
              )}
            </div>
          )}
          <div className="flex gap-3">
            {editingId && (
              <button
                type="button"
                onClick={() => {
                  setEditingId(null);
                  setAnnTitle('');
                  setAnnBody('');
                }}
                className="flex-1 border border-bottle/30 py-2.5 text-xs text-bottle hover:border-bottle"
                style={{ borderRadius: '2px' }}
              >
                Cancel
              </button>
            )}
            <button type="submit" disabled={busy} className="btn-primary flex-1 py-3 text-sm">
              {editingId ? 'Save changes' : 'Post update'}
            </button>
          </div>
        </form>

        <div className="space-y-4">
          <h3 className="border-b border-white/20 pb-3 font-display text-2xl font-normal text-white">
            Posted announcements
          </h3>
          {!announcements.length ? (
            <p className="text-sm font-light text-white/55">No announcements posted yet.</p>
          ) : (
            <div className="max-h-80 divide-y divide-white/10 overflow-y-auto pr-1">
              {announcements.map((a) => (
                <div key={a.id} className="py-3.5 text-xs">
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <div className="font-normal text-white">{a.title}</div>
                      <p className="mt-1 font-light leading-relaxed text-white/75">{a.body}</p>
                    </div>
                    <div className="flex shrink-0 gap-3">
                      <button
                        type="button"
                        onClick={() => {
                          setEditingId(a.id);
                          setAnnTitle(a.title);
                          setAnnBody(a.body);
                        }}
                        className="border-b border-white/30 pb-0.5 text-white/80 hover:border-white hover:text-white"
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDeleteAnnouncement(a.id)}
                        className="border-b border-crimson/60 pb-0.5 text-crimson hover:border-crimson"
                      >
                        Delete
                      </button>
                    </div>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </section>

      {/* Private Allergy List (Admin-only, never on projector/leaderboard!) */}
      <section className="space-y-4 border-t border-white/20 pt-8">
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h3 className="font-display text-2xl font-normal text-white">
              Private food &amp; allergy list
            </h3>
            <p className="mt-1 text-xs font-light text-white/60">
              Admin only — never shown on the leaderboard or projector.
            </p>
          </div>
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => handleExportAllergies('csv')}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              Export CSV
            </button>
            <button
              type="button"
              onClick={() => handleExportAllergies('json')}
              className="btn-ghost px-3 py-1.5 text-xs"
            >
              Export JSON
            </button>
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[640px] text-left text-xs">
            <thead className="border-b border-white/25 font-light text-white/65">
              <tr>
                <th className="py-2.5 pr-3 font-normal">Guest</th>
                <th className="py-2.5 pr-3 font-normal">Food</th>
                <th className="py-2.5 pr-3 font-normal">Allergies</th>
                <th className="py-2.5 pr-3 font-normal">Score / tries</th>
                <th className="py-2.5 font-normal">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {analytics.allergyList.map((row) => (
                <tr key={row.userId}>
                  <td className="py-3 pr-3 text-white">
                    <div>@{row.username}</div>
                    {row.playerType && (
                      <div className="text-[11px] font-light text-white/60">{row.playerType}</div>
                    )}
                  </td>
                  <td className="py-3 pr-3 font-light text-white/85">
                    {row.food === 'non_veg' ? 'Non-veg' : 'Veg'}
                  </td>
                  <td className="py-3 pr-3 font-light text-white/90">
                    {row.none
                      ? 'None'
                      : [...(row.presets || []), row.otherText].filter(Boolean).join(', ') || 'None'}
                  </td>
                  <td className="py-3 pr-3 font-light tabular-nums text-white/80">
                    {row.bestScore} ({row.triesUsed}/3)
                  </td>
                  <td className="py-3">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => handleResetTries(row.userId, row.username)}
                      className="border-b border-crimson/70 pb-0.5 text-crimson hover:border-crimson"
                    >
                      Reset tries
                    </button>
                  </td>
                </tr>
              ))}
              {!analytics.allergyList.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-light text-white/55">
                    No food or allergy entries saved yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>

      {/* Quick Leaderboard Snapshot */}
      {leaderboard.length > 0 && (
        <section className="border-t border-white/20 pt-8">
          <h3 className="mb-4 font-display text-2xl font-normal text-white">
            Leaderboard summary
          </h3>
          <div className="divide-y divide-white/10 text-xs">
            {leaderboard.slice(0, 15).map((r) => (
              <div key={r.userId} className="flex items-baseline justify-between py-2.5">
                <span className="font-light text-white/90">
                  #{r.rank} <strong className="font-normal text-white">@{r.username}</strong> ·{' '}
                  {r.ride} / {r.bottle}
                </span>
                <span className="font-display text-lg tabular-nums text-white">{r.score}</span>
              </div>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
