import { GAME_CONTENT } from '../config/gameContent';

function toIcsUtc(iso) {
  const d = new Date(iso);
  return d.toISOString().replace(/[-:]/g, '').replace(/\.\d{3}Z$/, 'Z');
}

function escapeIcs(text) {
  return String(text || '')
    .replace(/\\/g, '\\\\')
    .replace(/;/g, '\\;')
    .replace(/,/g, '\\,')
    .replace(/\n/g, '\\n');
}

export function downloadPartyIcs() {
  const inv = GAME_CONTENT.invite;
  const ics = [
    'BEGIN:VCALENDAR',
    'VERSION:2.0',
    'PRODID:-//New Year 2027//Sree Eshwara Nilayam//EN',
    'BEGIN:VEVENT',
    `UID:nye-2027-sree-eshwara-nilayam@party`,
    `DTSTAMP:${toIcsUtc(new Date().toISOString())}`,
    `DTSTART:${toIcsUtc(inv.calendarStartIso)}`,
    `DTEND:${toIcsUtc(inv.calendarEndIso)}`,
    `SUMMARY:${escapeIcs(inv.calendarTitle)}`,
    `LOCATION:${escapeIcs(inv.calendarLocation)}`,
    `DESCRIPTION:${escapeIcs(inv.calendarDescription)}`,
    'END:VEVENT',
    'END:VCALENDAR',
  ].join('\r\n');

  const blob = new Blob([ics], { type: 'text/calendar;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = 'nye-2027-sree-eshwara-nilayam.ics';
  document.body.appendChild(a);
  a.click();
  a.remove();
  window.setTimeout(() => URL.revokeObjectURL(url), 4000);
}

export function getGoogleCalendarUrl() {
  const inv = GAME_CONTENT.invite;
  const dates = `${toIcsUtc(inv.calendarStartIso)}/${toIcsUtc(inv.calendarEndIso)}`;
  const params = new URLSearchParams({
    action: 'TEMPLATE',
    text: inv.calendarTitle,
    dates,
    location: inv.calendarLocation,
    details: inv.calendarDescription,
  });
  return `https://calendar.google.com/calendar/render?${params.toString()}`;
}
