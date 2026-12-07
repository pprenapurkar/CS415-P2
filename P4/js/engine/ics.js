// Reminders: an .ics file that a phone or desktop calendar can import, with alarms.
const esc = (s) => String(s).replace(/\\/g, '\\\\').replace(/;/g, '\\;').replace(/,/g, '\\,').replace(/\n/g, '\\n');
const day = (d) => d.replace(/-/g, '');
const clock = (t) => `${t.replace(':', '')}00`;

function nextDay(d) {
  const [y, m, dd] = d.split('-').map(Number);
  const x = new Date(y, m - 1, dd + 1);
  return `${x.getFullYear()}${String(x.getMonth() + 1).padStart(2, '0')}${String(x.getDate()).padStart(2, '0')}`;
}

/** Long lines must be folded at 75 characters. */
const fold = (line) => (line.length <= 74 ? line : `${line.slice(0, 74)}\r\n ${fold(line.slice(74))}`);

export function toICS(items, now = new Date()) {
  const stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
  const out = ['BEGIN:VCALENDAR', 'VERSION:2.0', 'PRODID:-//dual track//EN', 'CALSCALE:GREGORIAN'];
  for (const i of items) {
    if (!i.date || i.done) continue;
    out.push('BEGIN:VEVENT', `UID:${i.id}@dualtrack`, `DTSTAMP:${stamp}`, `SUMMARY:${esc(i.title || 'Untitled')}`);
    if (i.time) {
      out.push(`DTSTART:${day(i.date)}T${clock(i.time)}`);
      if (i.endTime && i.endTime > i.time) out.push(`DTEND:${day(i.date)}T${clock(i.endTime)}`);
    } else {
      out.push(`DTSTART;VALUE=DATE:${day(i.date)}`, `DTEND;VALUE=DATE:${nextDay(i.date)}`);
    }
    // A real time: one hour before. All day or end of day by default: 9 AM the day before.
    let trigger = i.time ? '-PT1H' : '-PT15H';
    if (i.time && i.timeDefault) {
      const [hh, mm] = i.time.split(':').map(Number);
      trigger = `-PT${15 * 60 + hh * 60 + mm}M`;
    }
    out.push('BEGIN:VALARM', 'ACTION:DISPLAY', `DESCRIPTION:${esc(i.title || 'Reminder')}`, `TRIGGER:${trigger}`, 'END:VALARM', 'END:VEVENT');
  }
  out.push('END:VCALENDAR');
  return `${out.map(fold).join('\r\n')}\r\n`;
}
