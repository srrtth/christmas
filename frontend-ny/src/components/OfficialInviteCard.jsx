import React from 'react';
import { CalendarPlus, ExternalLink, MapPin } from 'lucide-react';
import { GAME_CONTENT } from '../config/gameContent';
import { downloadPartyIcs, getGoogleCalendarUrl } from '../utils/calendar';

export default function OfficialInviteCard({ playerType = null, bestScore = null, rank = null }) {
  const inv = GAME_CONTENT.invite;

  return (
    <div className="glass overflow-hidden rounded-[28px] border border-green-400/45 bg-gradient-to-b from-festiveGreen/20 via-pine/90 to-pine p-5 shadow-glowGreen">
      <h2 className="font-display text-2xl font-extrabold leading-snug text-white">
        {inv.heading}
      </h2>

      {(playerType || bestScore !== null) && (
        <div className="mt-3 flex flex-wrap gap-2">
          {playerType && (
            <span className="rounded-full border border-white/25 bg-festiveRed/35 px-3 py-1 font-sans text-xs font-bold text-white">
              {playerType}
            </span>
          )}
          {rank && (
            <span className="rounded-full border border-white/25 bg-black/40 px-3 py-1 font-mono text-xs font-bold text-mint">
              Rank #{rank}
            </span>
          )}
          {bestScore !== null && (
            <span className="rounded-full border border-white/25 bg-black/40 px-3 py-1 font-mono text-xs font-bold text-white">
              Best: {bestScore}
            </span>
          )}
        </div>
      )}

      <div className="mt-4 space-y-2 rounded-2xl border border-white/15 bg-black/35 p-4 text-sm text-white">
        <div>
          <span className="mr-1.5">🗓</span>
          <strong className="text-mint">Date:</strong> {inv.date}
        </div>
        <div>
          <span className="mr-1.5">⏰</span>
          <strong className="text-mint">Time:</strong> {inv.time}
        </div>
        <div>
          <span className="mr-1.5">📍</span>
          <strong className="text-mint">Venue:</strong> {inv.venue}
        </div>
      </div>

      <div className="mt-4 grid grid-cols-2 gap-2.5">
        <a
          href={GAME_CONTENT.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-green py-2.5 text-xs"
        >
          <MapPin className="h-4 w-4" />
          Open Map
        </a>
        <button
          type="button"
          onClick={downloadPartyIcs}
          className="btn-white py-2.5 text-xs"
        >
          <CalendarPlus className="h-4 w-4" />
          Add to Calendar
        </button>
      </div>

      <a
        href={getGoogleCalendarUrl()}
        target="_blank"
        rel="noopener noreferrer"
        className="mt-2 flex items-center justify-center gap-1 text-[11px] text-white/70 hover:text-white"
      >
        <ExternalLink className="h-3 w-3" />
        Or add to Google Calendar
      </a>

      <div className="mt-3 rounded-xl border border-white/10 bg-black/25 px-3 py-2 text-center text-[11px] text-white/75">
        Same invite has been sent to your email.
      </div>
    </div>
  );
}
