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

function toLocalInput(iso) {
  if (!iso) return '';
  const m = /^(\d{4}-\d{2}-\d{2}T\d{2}:\d{2})/.exec(iso);
  return m ? m[1] : '';
}

function splitList(text) {
  return String(text || '')
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
}

export default function AdminDrinksPanel({ onToast, onAuthError }) {
  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState('all'); // 'all'|'responded'|'pending'|'drinkers'|'non_drinkers'|'byob'|'host'
  const [showConfig, setShowConfig] = useState(false);
  const [cfgDraft, setCfgDraft] = useState(null);

  const load = useCallback(async () => {
    setBusy(true);
    try {
      const res = await apiCall('admin.getDrinksOverview', {}, { scope: 'admin' });
      setData(res);
      setCfgDraft(res.config);
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }, [onAuthError]);

  useEffect(() => {
    load();
  }, [load]);

  async function handleExport(format) {
    try {
      const res = await apiCall('admin.exportDrinks', { format }, { scope: 'admin' });
      if (format === 'csv') downloadText(res.filename, res.content, 'text/csv;charset=utf-8');
      else downloadText(res.filename, JSON.stringify(res, null, 2), 'application/json');
      onToast?.({ type: 'success', message: `Exported ${res.filename}` });
    } catch (err) {
      onAuthError?.(err);
    }
  }

  async function handleSendEmails(mode, userId = null) {
    const label = userId
      ? 'Send a Drinks check reminder to this guest?'
      : mode === 'invite'
        ? 'Send the one-time Drinks check invite email to all confirmed guests who have not answered yet?'
        : 'Send a Drinks check reminder email to all pending guests?';
    if (!window.confirm(label)) return;

    setBusy(true);
    try {
      const res = await apiCall(
        'admin.sendDrinksReminder',
        { mode, ...(userId ? { userId } : {}) },
        { scope: 'admin' }
      );
      onToast?.({
        type: 'success',
        message: `Queued ${res.queuedCount} email(s) (sent ${res.dispatched?.sent ?? 0}, skipped ${res.skippedCount}).`,
      });
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  async function handleSaveConfig(e) {
    e.preventDefault();
    if (!cfgDraft) return;
    setBusy(true);
    try {
      const res = await apiCall('admin.updateDrinksConfig', cfgDraft, { scope: 'admin' });
      setData((prev) => ({ ...prev, config: res.config }));
      setCfgDraft(res.config);
      setShowConfig(false);
      onToast?.({ type: 'success', message: 'Drinks check settings saved.' });
      await load();
    } catch (err) {
      onAuthError?.(err);
    } finally {
      setBusy(false);
    }
  }

  if (!data || !cfgDraft) {
    return (
      <div className="border-y border-white/20">
        <LuxuryLoader fullScreen={false} size="md" label="Loading drinks overview" />
      </div>
    );
  }

  const { stats, shoppingList, byobSummary, guests, lockedByCutoff } = data;
  const filtered = guests.filter((g) => {
    if (filter === 'responded') return g.responded;
    if (filter === 'pending') return !g.responded;
    if (filter === 'drinkers') return g.response?.isDrinker === true;
    if (filter === 'non_drinkers') return g.responded && g.response?.isDrinker === false;
    if (filter === 'byob') return g.response?.byob === true;
    if (filter === 'host') return g.response?.isDrinker === true && g.response?.byob === false;
    return true;
  });

  return (
    <div className="space-y-10">
      {/* Header KPIs & actions */}
      <section className="space-y-6 border-b border-white/20 pb-8">
        <div className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h2 className="font-display text-2xl font-normal text-snow">Drinks check overview</h2>
            <p className="mt-1 text-xs font-light text-snow/65">
              Private — never shown on the projector or leaderboard.
              {lockedByCutoff ? ' Editing is currently locked by cutoff.' : ''}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSendEmails('invite')}
              className="btn-primary px-3.5 py-2 text-xs"
            >
              Send one-time invite
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => handleSendEmails('reminder')}
              className="btn-secondary px-3.5 py-2 text-xs"
            >
              Remind pending
            </button>
            <button
              type="button"
              onClick={() => setShowConfig((v) => !v)}
              className="btn-ghost px-3.5 py-2 text-xs"
            >
              {showConfig ? 'Close settings' : 'Customise form'}
            </button>
            <button
              type="button"
              onClick={() => handleExport('csv')}
              className="btn-ghost px-3 py-2 text-xs"
            >
              CSV
            </button>
            <button
              type="button"
              onClick={() => handleExport('json')}
              className="btn-ghost px-3 py-2 text-xs"
            >
              JSON
            </button>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-5 md:grid-cols-6">
          {[
            { label: 'Responded', v: stats.responded },
            { label: 'Pending', v: stats.pending },
            { label: 'Drinkers', v: stats.drinkers },
            { label: 'Non-drinkers', v: stats.nonDrinkers },
            { label: 'BYOB', v: stats.byob },
            { label: 'Planned drinks', v: stats.totalPlannedDrinks },
          ].map((k) => (
            <div key={k.label}>
              <div className="font-display text-3xl font-normal tabular-nums text-snow">{k.v}</div>
              <div className="mt-0.5 text-xs font-light text-snow/65">{k.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Admin Customiser (no code changes!) */}
      {showConfig && (
        <form onSubmit={handleSaveConfig} className="lux-light space-y-6 p-6 md:p-8">
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-bottle/15 pb-4">
            <h3 className="font-display text-2xl font-normal text-bottle">Customise Drinks check</h3>
            <label className="flex items-center gap-2 text-xs text-bottle">
              <input
                type="checkbox"
                checked={cfgDraft.enabled}
                onChange={(e) => setCfgDraft({ ...cfgDraft, enabled: e.target.checked })}
              />
              Form enabled
            </label>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <label className="mb-1 block text-xs font-medium text-bottle/75">Slider max</label>
              <input
                type="number"
                min={1}
                max={30}
                value={cfgDraft.sliderMax}
                onChange={(e) => setCfgDraft({ ...cfgDraft, sliderMax: Number(e.target.value) })}
                className="input-light text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-bottle/75">Age limit</label>
              <input
                type="number"
                min={18}
                max={30}
                value={cfgDraft.ageLimit}
                onChange={(e) => setCfgDraft({ ...cfgDraft, ageLimit: Number(e.target.value) })}
                className="input-light text-sm"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-bottle/75">Edit cutoff (IST)</label>
              <input
                type="datetime-local"
                value={toLocalInput(cfgDraft.editCutoffIst)}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    editCutoffIst: e.target.value ? `${e.target.value}:00+05:30` : '',
                  })
                }
                className="input-light text-sm"
              />
            </div>
          </div>

          {/* Per-question toggles */}
          <div className="flex flex-wrap gap-x-6 gap-y-2 border-t border-bottle/15 pt-4 text-xs text-bottle">
            {[
              ['ageCheck', 'Age check'],
              ['byob', 'BYOB step'],
              ['mixer', 'Mixer question'],
              ['nonAlcoholic', 'Non-alcoholic picker'],
              ['plannedDrinks', 'Planned drinks slider'],
            ].map(([key, label]) => (
              <label key={key} className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={cfgDraft.toggles[key] !== false}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      toggles: { ...cfgDraft.toggles, [key]: e.target.checked },
                    })
                  }
                />
                {label}
              </label>
            ))}
          </div>

          {/* Editable copy */}
          <div className="grid gap-4 border-t border-bottle/15 pt-4 md:grid-cols-2">
            {[
              ['drinkerQuestion', 'Drinker question'],
              ['ageQuestion', 'Age question'],
              ['byobQuestion', 'BYOB question'],
              ['byobDrinksQuestion', 'BYOB drinks question'],
              ['hostDrinksQuestion', 'Host-supplied question'],
              ['mixerQuestion', 'Mixer question'],
              ['nonAlcoholicQuestion', 'Non-alcoholic question'],
              ['plannedQuestion', 'Slider question'],
              ['heavyDrinkerLine', 'Heavy drinker line (8+)'],
              ['saveButton', 'Save button label'],
            ].map(([key, label]) => (
              <div key={key}>
                <label className="mb-1 block text-xs font-medium text-bottle/70">{label}</label>
                <input
                  type="text"
                  value={cfgDraft.copy[key] || ''}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      copy: { ...cfgDraft.copy, [key]: e.target.value },
                    })
                  }
                  className="input-light text-xs"
                />
              </div>
            ))}
          </div>

          {/* Editable options */}
          <div className="grid gap-4 border-t border-bottle/15 pt-4 md:grid-cols-2">
            {(cfgDraft.options.drinkTypes || []).map((dt) => (
              <div key={dt.id}>
                <label className="mb-1 block text-xs font-medium text-bottle/70">
                  {dt.label} brands (comma separated)
                </label>
                <input
                  type="text"
                  value={(cfgDraft.options.brandsByType[dt.id] || []).join(', ')}
                  onChange={(e) =>
                    setCfgDraft({
                      ...cfgDraft,
                      options: {
                        ...cfgDraft.options,
                        brandsByType: {
                          ...cfgDraft.options.brandsByType,
                          [dt.id]: splitList(e.target.value),
                        },
                      },
                    })
                  }
                  className="input-light text-xs"
                />
              </div>
            ))}
            <div>
              <label className="mb-1 block text-xs font-medium text-bottle/70">
                Mixers (comma separated)
              </label>
              <input
                type="text"
                value={(cfgDraft.options.mixers || []).join(', ')}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    options: { ...cfgDraft.options, mixers: splitList(e.target.value) },
                  })
                }
                className="input-light text-xs"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-bottle/70">
                Non-alcoholic drinks (comma separated)
              </label>
              <input
                type="text"
                value={(cfgDraft.options.nonAlcoholicDrinks || []).join(', ')}
                onChange={(e) =>
                  setCfgDraft({
                    ...cfgDraft,
                    options: {
                      ...cfgDraft.options,
                      nonAlcoholicDrinks: splitList(e.target.value),
                    },
                  })
                }
                className="input-light text-xs"
              />
            </div>
          </div>

          <button type="submit" disabled={busy} className="btn-primary px-8">
            {busy ? 'Saving…' : 'Save settings'}
          </button>
        </form>
      )}

      {/* Shopping list + BYOB summary */}
      <section className="grid gap-10 lg:grid-cols-2">
        <div className="space-y-4">
          <h3 className="border-b border-white/20 pb-3 font-display text-2xl font-normal text-snow">
            Host shopping list
          </h3>
          {Object.keys(shoppingList.byType).length === 0 ? (
            <p className="text-xs font-light text-snow/60">No host-supplied drink requests yet.</p>
          ) : (
            <div className="divide-y divide-white/10 text-xs">
              {Object.entries(shoppingList.byType).map(([type, info]) => (
                <div key={type} className="py-3">
                  <div className="flex items-baseline justify-between">
                    <span className="font-display text-lg capitalize text-snow">{type}</span>
                    <span className="font-light text-snow/70">
                      {info.guests} guest(s) · {info.plannedSum} planned
                    </span>
                  </div>
                  <div className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 font-light text-snow/85">
                    {Object.entries(info.brands).map(([brand, cnt]) => (
                      <span key={brand}>
                        {brand}: <strong className="font-medium text-snow">{cnt}</strong>
                      </span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          )}

          {Object.keys(shoppingList.mixers).length > 0 && (
            <div className="border-t border-white/15 pt-3 text-xs">
              <p className="mb-1.5 font-light text-snow/65">Mixers</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-snow/90">
                {Object.entries(shoppingList.mixers).map(([m, cnt]) => (
                  <span key={m}>
                    {m}: <strong>{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}

          {Object.keys(shoppingList.nonAlcoholic).length > 0 && (
            <div className="border-t border-white/15 pt-3 text-xs">
              <p className="mb-1.5 font-light text-snow/65">Non-alcoholic</p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 text-snow/90">
                {Object.entries(shoppingList.nonAlcoholic).map(([n, cnt]) => (
                  <span key={n}>
                    {n}: <strong>{cnt}</strong>
                  </span>
                ))}
              </div>
            </div>
          )}
        </div>

        <div className="space-y-4">
          <h3 className="border-b border-white/20 pb-3 font-display text-2xl font-normal text-snow">
            BYOB list
          </h3>
          {Object.keys(byobSummary.totalsByType).length === 0 ? (
            <p className="text-xs font-light text-snow/60">Nobody has signed up for BYOB yet.</p>
          ) : (
            <>
              <div className="flex flex-wrap gap-6 border-b border-white/15 pb-3 text-xs">
                {Object.entries(byobSummary.totalsByType).map(([type, info]) => (
                  <div key={type}>
                    <span className="font-display text-2xl tabular-nums text-snow">
                      {info.bottles}
                    </span>
                    <span className="ml-1.5 font-light capitalize text-snow/70">{type}</span>
                  </div>
                ))}
              </div>
              <div className="divide-y divide-white/10 text-xs">
                {byobSummary.list.map((row) => (
                  <div key={row.userId} className="flex items-baseline justify-between gap-3 py-2.5">
                    <span className="font-medium text-snow">@{row.username}</span>
                    <span className="text-right font-light text-snow/85">
                      {row.drinks.map((d) => `${d.brand} (${d.type}) ×${d.quantity}`).join(', ')}
                    </span>
                  </div>
                ))}
              </div>
            </>
          )}
        </div>
      </section>

      {/* Guest response table + filters + per-guest remind */}
      <section className="space-y-4 border-t border-white/20 pt-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h3 className="font-display text-2xl font-normal text-snow">Guest responses</h3>
          <div className="flex flex-wrap gap-2 text-xs">
            {[
              ['all', 'All'],
              ['responded', 'Responded'],
              ['pending', 'Pending'],
              ['drinkers', 'Drinkers'],
              ['non_drinkers', 'Non-drinkers'],
              ['byob', 'BYOB'],
              ['host', 'Host-supplied'],
            ].map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`border-b pb-0.5 transition-colors ${
                  filter === id
                    ? 'border-crimson font-medium text-snow'
                    : 'border-transparent font-light text-snow/65 hover:text-snow'
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full min-w-[660px] text-left text-xs">
            <thead className="border-b border-white/25 font-light text-snow/65">
              <tr>
                <th className="py-2.5 pr-3 font-normal">Guest</th>
                <th className="py-2.5 pr-3 font-normal">Status</th>
                <th className="py-2.5 pr-3 font-normal">Details</th>
                <th className="py-2.5 pr-3 font-normal">Planned</th>
                <th className="py-2.5 font-normal">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-white/10">
              {filtered.map((g) => {
                const r = g.response;
                return (
                  <tr key={g.userId}>
                    <td className="py-3 pr-3 text-snow">
                      <div>@{g.username}</div>
                      <div className="text-[11px] font-light text-snow/55">{g.email}</div>
                    </td>
                    <td className="py-3 pr-3 font-light">
                      {!g.responded ? (
                        <span className="text-snow/60">Pending</span>
                      ) : !r.isDrinker ? (
                        <span className="text-mint">Non-alcoholic</span>
                      ) : r.byob ? (
                        <span className="text-snow">BYOB</span>
                      ) : (
                        <span className="text-snow">Host-supplied</span>
                      )}
                    </td>
                    <td className="py-3 pr-3 font-light text-snow/85">
                      {!g.responded
                        ? '—'
                        : !r.isDrinker
                          ? r.nonAlcoholicChoice || '—'
                          : [
                              ...(r.drinks || []).map((d) =>
                                r.byob ? `${d.brand} (${d.type}) ×${d.quantity}` : `${d.brand} (${d.type})`
                              ),
                              r.mixer ? `Mixer: ${r.mixer}` : '',
                            ]
                              .filter(Boolean)
                              .join(', ')}
                    </td>
                    <td className="py-3 pr-3 font-display text-base tabular-nums text-snow">
                      {r?.isDrinker ? r.plannedDrinks : '—'}
                    </td>
                    <td className="py-3">
                      {!g.responded && (
                        <button
                          type="button"
                          disabled={busy}
                          onClick={() => handleSendEmails('reminder', g.userId)}
                          className="border-b border-crimson/70 pb-0.5 text-crimson hover:border-crimson"
                        >
                          Remind
                        </button>
                      )}
                    </td>
                  </tr>
                );
              })}
              {!filtered.length && (
                <tr>
                  <td colSpan={5} className="py-8 text-center font-light text-snow/55">
                    No guests match this filter.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
