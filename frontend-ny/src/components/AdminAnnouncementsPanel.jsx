import React, { useState } from 'react';
import { apiCall } from '../api/client';
import { broadcastProjectorSnapshot } from '../utils/projectorSync';

export default function AdminAnnouncementsPanel({
  partyState,
  onPartyUpdate,
  onReloadParty,
  onToast,
  onAuthError,
}) {
  const [editingId, setEditingId] = useState(null);
  const [title, setTitle] = useState('');
  const [body, setBody] = useState('');
  const [sendEmail, setSendEmail] = useState(false);
  const [audience, setAudience] = useState('confirmed');
  const [busy, setBusy] = useState(false);

  const announcements = partyState?.announcements || [];

  async function handleSubmit(e) {
    e.preventDefault();
    if (!title.trim() || !body.trim()) return;
    setBusy(true);
    try {
      if (editingId) {
        await apiCall(
          'admin.updateAnnouncement',
          { id: editingId, title: title.trim(), body: body.trim() },
          { scope: 'admin' }
        );
        onToast?.({ type: 'success', message: 'Announcement updated.' });
      } else {
        const res = await apiCall(
          'admin.createAnnouncement',
          { title: title.trim(), body: body.trim(), sendEmail, audience },
          { scope: 'admin' }
        );
        onToast?.({
          type: 'success',
          message: sendEmail
            ? `Posted & queued ${res.emailedCount} email(s).`
            : 'Announcement posted.',
        });
      }
      setEditingId(null);
      setTitle('');
      setBody('');
      setSendEmail(false);
      await onReloadParty?.();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleDelete(id) {
    if (!window.confirm('Delete this announcement?')) return;
    setBusy(true);
    try {
      await apiCall('admin.deleteAnnouncement', { id }, { scope: 'admin' });
      onToast?.({ type: 'success', message: 'Deleted announcement.' });
      await onReloadParty?.();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function showOnProjector(id) {
    setBusy(true);
    try {
      const res = await apiCall(
        'admin.updateProjectorState',
        { centerMode: 'announcement', activeAnnouncementId: id, overlay: null },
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
      onToast?.({ type: 'success', message: 'Announcement live on projector!' });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-8">
      <form onSubmit={handleSubmit} className="lux-light space-y-4 p-6">
        <h3 className="font-display text-2xl text-bottle">
          {editingId ? 'Edit announcement' : 'Post announcement'}
        </h3>
        <input
          type="text"
          required
          maxLength={120}
          placeholder="Headline"
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          className="input-light text-sm"
        />
        <textarea
          rows={3}
          required
          maxLength={2000}
          placeholder="Announcement message…"
          value={body}
          onChange={(e) => setBody(e.target.value)}
          className="input-light text-sm"
        />
        {!editingId && (
          <div className="flex flex-wrap items-center gap-4 text-xs text-bottle/80">
            <label className="flex items-center gap-2">
              <input
                type="checkbox"
                checked={sendEmail}
                onChange={(e) => setSendEmail(e.target.checked)}
              />
              Also email guests
            </label>
            {sendEmail && (
              <select
                value={audience}
                onChange={(e) => setAudience(e.target.value)}
                className="border border-bottle/30 bg-ivoryTint px-2 py-1 text-xs text-bottle"
              >
                <option value="confirmed">Confirmed guests</option>
                <option value="all">All guests</option>
              </select>
            )}
          </div>
        )}
        <div className="flex gap-2">
          <button type="submit" disabled={busy} className="btn-primary px-6 py-2.5 text-sm">
            {busy ? 'Saving…' : editingId ? 'Save changes' : 'Post'}
          </button>
          {editingId && (
            <button
              type="button"
              onClick={() => {
                setEditingId(null);
                setTitle('');
                setBody('');
              }}
              className="border border-bottle/30 px-4 py-2.5 text-sm text-bottle"
              style={{ borderRadius: '2px' }}
            >
              Cancel
            </button>
          )}
        </div>
      </form>

      {announcements.length === 0 ? (
        <p className="border-y border-white/20 py-8 text-center text-sm font-light text-white/60">
          No announcements yet.
        </p>
      ) : (
        <div className="divide-y divide-white/20 border-y border-white/20">
          {announcements.map((a) => (
            <div key={a.id} className="flex flex-wrap items-start justify-between gap-4 py-5">
              <div className="min-w-0 max-w-2xl">
                <h4 className="font-display text-2xl text-white">{a.title}</h4>
                <p className="mt-1 whitespace-pre-line text-sm font-light text-white/80">
                  {a.body}
                </p>
                {a.emailedAt && (
                  <p className="mt-1 text-[11px] font-light text-emeraldLux">Emailed to guests</p>
                )}
              </div>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => showOnProjector(a.id)}
                  className="btn-secondary px-3 py-1.5 text-xs"
                >
                  Show on projector
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingId(a.id);
                    setTitle(a.title);
                    setBody(a.body);
                  }}
                  className="btn-ghost px-3 py-1.5 text-xs"
                >
                  Edit
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleDelete(a.id)}
                  className="border border-crimson/60 px-3 py-1.5 text-xs text-white hover:bg-crimson/20"
                  style={{ borderRadius: '2px' }}
                >
                  Delete
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
