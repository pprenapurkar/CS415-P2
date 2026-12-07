// Calendar: a month, the selected day, and everything that has no date yet.
import { h, button, iconButton, download } from '../ui.js';
import { MONTHS, addDays, fromISO, iso, fmtDate, weekdayIndex } from '../engine/dates.js';
import { toICS } from '../engine/ics.js';
import { allClashes } from '../engine/review.js';
import { itemRow, needsReview } from './home.js';
import * as store from '../store.js';

let redraw = () => {};
export const setRedraw = (fn) => { redraw = fn; };
let shownMonth = null;
let selected = null;

export function exportReminders() {
  const items = store.get().items.filter((i) => i.date && !i.done && i.date >= store.today());
  if (!items.length) return false;
  download('dual-track-reminders.ics', toICS(items), 'text/calendar');
  return true;
}

export function calendarView() {
  const now = store.today();
  selected ||= now;
  shownMonth ||= selected.slice(0, 7);
  const [year, month] = shownMonth.split('-').map(Number);
  const first = iso(new Date(year, month - 1, 1, 12));
  const start = addDays(first, -weekdayIndex(first));
  const items = store.get().items;
  const open = items.filter((i) => !i.done);
  const clashIds = new Set(allClashes(open).flat().map((i) => i.id));
  const byDay = new Map();
  for (const i of open) if (i.date) byDay.set(i.date, [...(byDay.get(i.date) || []), i]);

  const days = [];
  for (let n = 0; n < 42; n += 1) {
    const d = addDays(start, n);
    if (n >= 35 && fromISO(d).getMonth() !== month - 1 && fromISO(addDays(start, 35)).getMonth() !== month - 1) break;
    const list = (byDay.get(d) || []).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
    const attention = list.some((i) => clashIds.has(i.id) || needsReview(i));
    days.push(h('button.day', {
      type: 'button',
      'data-key': d,
      class: [fromISO(d).getMonth() === month - 1 ? '' : 'other', d === now ? 'today' : '', attention ? 'attention' : ''].join(' ').trim(),
      'aria-pressed': String(d === selected),
      'aria-label': `${fmtDate(d, now, { relative: false })}, ${list.length} item${list.length === 1 ? '' : 's'}`,
      onClick: () => { selected = d; shownMonth = d.slice(0, 7); redraw(); },
    },
    h('span.day-number', {}, String(fromISO(d).getDate())),
    list.length ? h('span.day-count', {}, String(list.length)) : null,
    h('span.day-titles', {}, list.slice(0, 3).map((i) => h('span', { class: clashIds.has(i.id) || needsReview(i) ? 'attention' : '' }, i.title)), list.length > 3 ? h('span', {}, `+${list.length - 3} more`) : null)));
  }

  const move = (step) => {
    const d = new Date(year, month - 1 + step, 1, 12);
    shownMonth = iso(d).slice(0, 7);
    selected = shownMonth === now.slice(0, 7) ? now : iso(d);
    redraw();
  };
  const dayItems = items.filter((i) => i.date === selected).sort((a, b) => (a.time || '99').localeCompare(b.time || '99'));
  const undated = open.filter((i) => !i.date);
  const title = `${MONTHS[month - 1].replace(/^./, (c) => c.toUpperCase())} ${year}`;

  return h('div.page.calendar-page', { 'data-key': 'page-calendar' },
    h('header.page-head', {},
      h('div', {}, h('h1', {}, 'Calendar')),
      button('Export reminders', () => {
        if (!exportReminders()) return;
      }, { iconName: 'download', id: 'export-button', disabled: !open.some((i) => i.date && i.date >= now) })),
    h('div.calendar-columns', {},
      h('div.month', { 'data-key': 'month' },
        h('div.month-bar', {},
          iconButton('left', 'Previous month', () => move(-1), { id: 'prev-month' }),
          h('h2', {}, title),
          iconButton('right', 'Next month', () => move(1), { id: 'next-month' }),
          button('Today', () => { selected = now; shownMonth = now.slice(0, 7); redraw(); }, { kind: 'quiet' })),
        h('div.weekdays', { 'aria-hidden': 'true' }, ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((w) => h('span', {}, w))),
        h('div.days', {}, days)),
      h('div.day-list', { 'data-key': 'day-list' },
        h('section.group', {},
          h('h2', {}, fmtDate(selected, now)),
          dayItems.length ? h('ul.rows', {}, dayItems.map((i) => itemRow(i, { clashing: clashIds.has(i.id) })))
            : h('p.meta', {}, 'Nothing added for this day.')),
        undated.length ? h('section.group', {},
          h('h2', {}, 'No date', h('span.count', {}, String(undated.length))),
          h('ul.rows', {}, undated.map((i) => itemRow(i)))) : null,
        h('p.hint', {}, 'Export reminders makes a file for your phone or computer calendar.'))));
}
