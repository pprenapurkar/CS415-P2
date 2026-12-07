// A made-up feed written the way Canvas writes one. Run: node tests/feed.mjs
process.env.TZ = 'America/Chicago';
const { parseICS, diffFeed } = await import('../js/engine/icsread.js');

const event = (lines) => ['BEGIN:VEVENT', ...lines, 'END:VEVENT'];
const feed = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'METHOD:PUBLISH',
  // due 9:59 AM Central, written in UTC
  ...event(['DTSTART:20261207T155900Z', 'DTEND:20261207T155900Z', 'UID:event-assignment-1', 'SUMMARY:P4: Prototype and Test [CS-415-01]']),
  // due 11:59 PM: Canvas writes a bare date
  ...event(['DTSTART;VALUE=DATE;VALUE=DATE:20261207', 'UID:event-assignment-2', 'SUMMARY:P5: Final Presentation\\, slides [CS-', ' 415-01]']),
  ...event(['DTSTART:20261209T190000Z', 'DTEND:20261209T200000Z', 'UID:event-calendar-event-3', 'SUMMARY:Office hours [2026F-CSP-554-02]', 'BEGIN:VALARM', 'SUMMARY:not this', 'END:VALARM']),
  ...event(['DTSTART:20261101T150000Z', 'UID:event-assignment-4', 'SUMMARY:Old homework [CS-415-01]']),
  ...event(['DTSTART;TZID=America/New_York:20261210T100000', 'UID:x5', 'SUMMARY:Advisor chat']),
  ...event(['DTSTART:20261211T100000Z', 'UID:x6', 'SUMMARY:Gone', 'STATUS:CANCELLED']),
  'END:VCALENDAR',
].join('\r\n');

let failed = 0;
const is = (name, got, want) => {
  const ok = JSON.stringify(got) === JSON.stringify(want);
  if (!ok) { failed += 1; console.log('FAIL', name, JSON.stringify(got), 'wanted', JSON.stringify(want)); }
};
const { events } = parseICS(feed);
const by = Object.fromEntries(events.map((e) => [e.uid, e]));
const pick = (e) => [e.kind, e.title, e.course, e.date, e.time, e.endTime];
is('utc assignment', pick(by['event-assignment-1']), ['assignment', 'P4: Prototype and Test', 'CS 415', '2026-12-07', '09:59', null]);
is('bare date is 11:59 PM', pick(by['event-assignment-2']), ['assignment', 'P5: Final Presentation, slides', 'CS 415', '2026-12-07', '23:59', null]);
is('calendar event', pick(by['event-calendar-event-3']), ['event', 'Office hours', 'CSP 554', '2026-12-09', '13:00', '14:00']);
is('other zone', pick(by.x5), ['event', 'Advisor chat', null, '2026-12-10', '09:00', null]);
is('cancelled left out', by.x6, undefined);

const first = diffFeed(events, { today: '2026-12-05' });
is('past left out', first.pending.map((e) => e.uid).sort(), ['event-assignment-1', 'event-assignment-2', 'event-calendar-event-3', 'x5']);
const seen = Object.fromEntries(first.pending.map((e) => [e.uid, e.sig]));
is('nothing new second time', diffFeed(events, { seen, today: '2026-12-05' }).pending, []);
const moved = parseICS(feed.replace(/20261207T155900Z/g, '20261208T155900Z')).events;
const later = diffFeed(moved, { seen, today: '2026-12-05', items: [{ id: 'i9', feedUid: 'removed-one', date: '2026-12-20' }] });
is('a moved date is a change', later.pending.map((e) => [e.uid, e.change, e.date]), [['event-assignment-1', 'changed', '2026-12-08']]);
is('missing from feed is noticed', later.gone, ['i9']);
let threw = false;
try { parseICS('<html>sign in</html>'); } catch { threw = true; }
is('web page rejected', threw, true);
console.log(failed ? `${failed} feed checks failed` : 'feed reading: all checks pass');
process.exit(failed ? 1 : 0);
