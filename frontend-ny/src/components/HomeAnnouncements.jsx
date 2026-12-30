import React, { useEffect, useState } from 'react';
import { apiCall } from '../api/client';

const ANNS_CACHE_KEY = 'ny_party_cached_anns_v1';

function readAnnsCache() {
  try {
    const raw = window.localStorage.getItem(ANNS_CACHE_KEY);
    const parsed = raw ? JSON.parse(raw) : null;
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAnnsCache(list) {
  try {
    if (Array.isArray(list)) {
      window.localStorage.setItem(ANNS_CACHE_KEY, JSON.stringify(list));
    }
  } catch {}
}

function formatIstShort(iso) {
  if (!iso) return '';
  const d = new Date(iso);
  if (isNaN(d.getTime())) return '';
  return d.toLocaleString('en-IN', {
    timeZone: 'Asia/Kolkata',
    month: 'short',
    day: 'numeric',
    hour: 'numeric',
    minute: '2-digit',
  });
}

export default function HomeAnnouncements() {
  const [announcements, setAnnouncements] = useState(() => readAnnsCache());
  const [showOlder, setShowOlder] = useState(false);

  useEffect(() => {
    let active = true;
    apiCall('game.getAnnouncements')
      .then((res) => {
        if (!active || !Array.isArray(res?.announcements)) return;
        setAnnouncements(res.announcements);
        writeAnnsCache(res.announcements);
      })
      .catch(() => {});
    return () => {
      active = false;
    };
  }, []);

  if (!announcements.length) return null;

  const latest = announcements[0];
  const older = announcements.slice(1);

  return (
    <section className="mt-8 space-y-4">
      {/* Latest pinned update */}
      <div className="border-l-4 border-crimson bg-bottleDark px-5 py-4">
        <div className="flex flex-wrap items-baseline justify-between gap-2">
          <span className="text-xs font-medium text-crimson">Latest update</span>
          {latest.createdAt && (
            <span className="text-[11px] font-light text-white/55">
              {formatIstShort(latest.createdAt)} IST
            </span>
          )}
        </div>
        <h2 className="mt-1 font-display text-2xl font-normal text-white md:text-3xl">
          {latest.title}
        </h2>
        <p className="mt-1.5 whitespace-pre-line text-sm font-light leading-relaxed text-white/85">
          {latest.body}
        </p>
      </div>

      {/* Older announcements */}
      {older.length > 0 && (
        <div className="border-t border-white/15 pt-3">
          <button
            type="button"
            onClick={() => setShowOlder((v) => !v)}
            className="border-b border-white/30 pb-0.5 text-xs font-light text-white/75 hover:border-white hover:text-white"
          >
            {showOlder
              ? 'Hide earlier updates'
              : `View ${older.length} earlier update${older.length === 1 ? '' : 's'}`}
          </button>
          {showOlder && (
            <div className="mt-3 divide-y divide-white/12">
              {older.map((a) => (
                <div key={a.id} className="py-3">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h3 className="text-sm font-medium text-white">{a.title}</h3>
                    {a.createdAt && (
                      <span className="text-[11px] font-light text-white/50">
                        {formatIstShort(a.createdAt)} IST
                      </span>
                    )}
                  </div>
                  <p className="mt-1 whitespace-pre-line text-xs font-light leading-relaxed text-white/75">
                    {a.body}
                  </p>
                </div>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
