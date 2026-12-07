// Reads a calendar feed (.ics), written with Canvas's feed in mind, and says what is new or changed.
// Canvas facts used here, from its open-source code:
//   summary is "Title [COURSE]"; uid is "event-assignment-123" or "event-calendar-event-456";
//   an assignment due at exactly 11:59 PM is written as a date with no time.
import { iso } from './dates.js';

const pad = (n) => String(n).padStart(2, '0');
const unescape = (s) => s.replace(/\\([\;,nN])/g, (m, c) => (c === 'n' || c === 'N' ? ' ' : c));

/** Long lines are folded: a line starting with a space continues the one before. */
const unfold = (text) => String(text).replace(/\r\n?/g, '\n').replace(/\n[ \t]/g, '').split('\n');

function property(line) {
  // NAME;PARAM=x;PARAM="a:b":VALUE
  const m = line.match(/^([A-Za-z0-9-]+)((?:;[^=;:]+=(?:"[^"]*"|[^;:]*))*):(.*)$/);
  if (!m) return null;
  const params = Object.fromEntries([...m[2].matchAll(/;([^=;:]+)=("[^"]*"|[^;:]*)/g)].map((p) => [p[1].toUpperCase(), p[2].replace(/"/g, '')]));
  return { name: m[1].toUpperCase(), params, value: m[3] };
}

/** A wall-clock time in a named zone, as a moment. Unknown zone names are read as local time. */
function inZone(y, mo, d, h, mi, zone) {
  const guess = Date.UTC(y, mo - 1, d, h, mi);
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat('en-US', { timeZone: zone, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .formatToParts(new Date(guess)).map((p) => [p.type, Number(p.value)]));
    const offset = Date.UTC(parts.year, parts.month - 1, parts.day, parts.hour, parts.minute) - guess;
    return new Date(guess - offset);
  } catch {
    return new Date(y, mo - 1, d, h, mi);
  }
}

/** -> { date, time|null } in this computer's time zone. */
function when(prop) {
  if (!prop) return null;
  const m = prop.value.trim().match(/^(\d{4})(\d{2})(\d{2})(?:T(\d{2})(\d{2})\d{2}(Z)?)?$/);
  if (!m) return null;
  const [, y, mo, d, h, mi, z] = m;
  if (h === undefined) return { date: `${y}-${mo}-${d}`, time: null };
  const zone = prop.params.TZID;
  const moment = z || /^(utc|gmt|etc\/utc)$/i.test(zone || '') ? new Date(Date.UTC(+y, mo - 1, +d, +h, +mi))
    : zone ? inZone(+y, +mo, +d, +h, +mi, zone) : new Date(+y, mo - 1, +d, +h, +mi);
  return { date: iso(moment), time: `${pad(moment.getHours())}:${pad(moment.getMinutes())}` };
}

/** "[2026F-CS-415-01]" -> "CS 415" */
function courseName(code) {
  const m = code.match(/(?<![A-Za-z])([A-Za-z]{2,5})[ _-]?(\d{3})(?!\d)/);
  return m ? `${m[1].toUpperCase()} ${m[2]}` : code.trim();
}

export const signature = (e) => `${e.title}|${e.date}|${e.time || ''}`;

/** -> { events: [{uid, kind, title, course, date, time, endTime, repeats, sig}], skipped } */
export function parseICS(text) {
  if (!/BEGIN:VCALENDAR/i.test(String(text).slice(0, 2000))) throw new Error('That is not a calendar file.');
  const events = new Map();
  let current = null;
  let depth = 0;
  let skipped = 0;
  for (const line of unfold(text)) {
    if (/^BEGIN:VEVENT\s*$/i.test(line)) { current = {}; depth = 0; continue; }
    if (!current) continue;
    // Alarms inside an event have their own fields; ignore them.
    if (/^BEGIN:/i.test(line)) { depth += 1; continue; }
    if (/^END:VEVENT\s*$/i.test(line)) {
      const start = when(current.DTSTART);
      const summary = unescape(current.SUMMARY?.value || '').replace(/\s+/g, ' ').trim();
      const cancelled = /cancelled/i.test(current.STATUS?.value || '');
      if (start && summary && !cancelled) {
        const code = summary.match(/\s*\[([^[\]]+)\]$/);
        const title = (code ? summary.slice(0, code.index) : summary).trim() || summary;
        const raw = current.UID?.value.trim() || `${summary}|${start.date}`;
        const uid = current['RECURRENCE-ID'] ? `${raw}#${current['RECURRENCE-ID'].value}` : raw;
        const kind = /^event-(?:sub-)?assignment|^event-quiz/i.test(raw) ? 'assignment' : 'event';
        const end = when(current.DTEND);
        let { time } = start;
        // Canvas writes "due 11:59 PM" as a bare date.
        if (!time && kind === 'assignment') time = '23:59';
        const endTime = kind === 'event' && time && end?.time && end.date === start.date && end.time > time ? end.time : null;
        const event = { uid, kind, title, course: code ? courseName(code[1]) : null, date: start.date, time, endTime, repeats: Boolean(current.RRULE) };
        events.set(uid, { ...event, sig: signature(event) });
      } else if (!cancelled) skipped += 1;
      current = null;
      continue;
    }
    if (/^END:/i.test(line)) { depth -= 1; continue; }
    if (depth) continue;
    const p = property(line);
    if (p) current[p.name] = p;
  }
  return { events: [...events.values()], skipped };
}

/**
 * What needs your OK. Only today onwards. `seen` holds what you already decided about,
 * so something you added, edited, removed or kept is not offered again until Canvas changes it.
 */
export function diffFeed(events, { items = [], seen = {}, today }) {
  const upcoming = events.filter((e) => e.date >= today).sort((a, b) => `${a.date}${a.time || '99'}`.localeCompare(`${b.date}${b.time || '99'}`));
  const pending = upcoming.filter((e) => seen[e.uid] !== e.sig)
    .map((e) => ({ ...e, change: seen[e.uid] || items.some((i) => i.feedUid === e.uid) ? 'changed' : 'new' }));
  const inFeed = new Set(events.map((e) => e.uid));
  const gone = items.filter((i) => i.feedUid && !i.done && i.date >= today && !inFeed.has(i.feedUid)).map((i) => i.id);
  return { pending, gone, upcoming: upcoming.length };
}
