import React from 'react';
import { GAME_CONTENT } from '../config/gameContent';
import { downloadPartyIcs, getGoogleCalendarUrl } from '../utils/calendar';

export default function OfficialInviteCard({
  playerType = null,
  bestScore = null,
  rank = null,
  hasDrinksResponse = false,
  onOpenDrinks = null,
}) {
  const inv = GAME_CONTENT.invite;

  return (
    <section className="lux-light border-t-4 border-emeraldLux p-6 md:p-8">
      <p className="text-xs font-medium text-emeraldLux">Official invitation</p>
      <h2 className="mt-2 font-display text-3xl font-normal leading-tight text-bottle">
        {inv.heading}
      </h2>

      {(playerType || bestScore !== null) && (
        <div className="mt-4 flex flex-wrap items-baseline gap-x-5 gap-y-1 border-y border-bottle/15 py-3 text-xs text-bottle/80">
          {playerType && <span className="font-medium text-bottle">{playerType}</span>}
          {rank && <span>Rank #{rank}</span>}
          {bestScore !== null && <span>Best {bestScore}</span>}
        </div>
      )}

      <dl className="mt-5 divide-y divide-bottle/12 text-sm text-bottle">
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="font-light text-bottle/65">Date</dt>
          <dd className="font-medium">{inv.date}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="font-light text-bottle/65">Time</dt>
          <dd className="font-medium">{inv.time}</dd>
        </div>
        <div className="flex items-baseline justify-between gap-4 py-2.5">
          <dt className="font-light text-bottle/65">Venue</dt>
          <dd className="text-right font-medium">{inv.venue}</dd>
        </div>
      </dl>

      <div className="mt-6 grid grid-cols-2 gap-3">
        <a
          href={GAME_CONTENT.mapUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="btn-primary py-3 text-sm"
        >
          Open map
        </a>
        <button
          type="button"
          onClick={downloadPartyIcs}
          className="border border-bottle/35 px-4 py-3 text-sm font-medium text-bottle transition-colors hover:border-bottle"
          style={{ borderRadius: '2px' }}
        >
          Add to calendar
        </button>
      </div>

      <button
        type="button"
        onClick={() => {
          if (onOpenDrinks) onOpenDrinks();
          else window.location.hash = '#/drinks';
        }}
        className="mt-3 w-full border border-emeraldLux bg-emeraldLux px-4 py-3.5 text-sm font-medium text-white transition-opacity hover:opacity-90"
        style={{ borderRadius: '2px' }}
      >
        {hasDrinksResponse ? 'Edit my drink details' : 'Next step: Fill out drink details'}
      </button>

      <div className="mt-4 flex flex-wrap items-center justify-between gap-2 text-xs font-light text-bottle/65">
        <a
          href={getGoogleCalendarUrl()}
          target="_blank"
          rel="noopener noreferrer"
          className="border-b border-bottle/30 pb-0.5 hover:border-bottle hover:text-bottle"
        >
          Google Calendar
        </a>
        <span>Same invite sent to your email.</span>
      </div>
    </section>
  );
}
