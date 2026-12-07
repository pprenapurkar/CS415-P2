// Same commitment, changed commitment, or a different one? Ported from the P3 proof of concept (dedupe.py).
// Number-aware (Quiz 5 is not Quiz 7), course-aware, and date-aware (next week's standup is new, not moved).
import { diffDays, fmtDate, fmtTime } from './dates.js';

const STOP = new Set(['with', 'the', 'a', 'an', 'of', 'my', 'for', 'to', 'and', 'in', 'on', 'at', 'our', 'w']);
const COURSE = /\b(cs|itm|ece|csp|math|mas|bus)\s*(\d{3})\b/gi;
export const UPDATE_WINDOW_DAYS = 3;

function normTitle(title) {
  let t = String(title).toLowerCase().replace(/1:1/g, ' oneonone ').replace(/w\//g, ' with ').replace(/stand-up/g, 'standup').replace(/write-up/g, 'writeup');
  const courses = new Set([...t.matchAll(COURSE)].map((m) => m[1] + m[2]));
  t = t.replace(COURSE, ' ');
  const toks = t.match(/[a-z0-9]+/g) || [];
  const nums = new Set(toks.filter((x) => /^\d+$/.test(x)));
  const words = new Set(toks.filter((x) => !/^\d+$/.test(x) && !STOP.has(x)));
  return { words, nums, courses };
}

const intersect = (a, b) => [...a].filter((x) => b.has(x));
const subset = (a, b) => [...a].every((x) => b.has(x));

/** -> 'strong' | 'partial' | null */
export function titleMatch(a, b, courseA, courseB) {
  const A = normTitle(a);
  const B = normTitle(b);
  // A course code stored beside the title counts the same as one written in it.
  for (const [side, c] of [[A, courseA], [B, courseB]]) {
    const m = c && String(c).match(/^(cs|itm|ece|csp|math|mas|bus)\s*(\d{3})$/i);
    if (m) side.courses.add((m[1] + m[2]).toLowerCase());
  }
  if (A.courses.size && B.courses.size && !intersect(A.courses, B.courses).length) return null;
  if (A.nums.size && B.nums.size && [...A.nums].sort().join() !== [...B.nums].sort().join()) return null;
  if (!A.words.size || !B.words.size) return null;
  const wa = new Set([...A.words, ...A.nums]);
  const wb = new Set([...B.words, ...B.nums]);
  const inter = intersect(wa, wb);
  if (!inter.some((x) => !A.nums.has(x) && !B.nums.has(x))) return null;
  const jac = inter.length / new Set([...wa, ...wb]).size;
  if (jac >= 0.75) return 'strong';
  if ((subset(wa, wb) || subset(wb, wa)) && jac >= 0.4) return 'partial';
  return null;
}

// An assumed end-of-day time is treated as no time at all.
const timeOf = (x) => (x.timeDefault ? null : x.time);

const when = (d, t) => `${fmtDate(d, d, { relative: false })}${t ? ` ${fmtTime(t)}` : ''}`;

/**
 * check(item, existing) -> { verdict: 'DUPLICATE'|'UPDATE'|'NEW', match, changes:[{field,was,now}], reason, unsure }
 * `moved` on the item (you said "pushed to") widens the window.
 */
export function check(item, existing) {
  const none = { verdict: 'NEW', match: null, changes: [], reason: 'Nothing similar in your plan.' };
  if (!item.title) return none;
  if (!item.date) {
    const near = existing.find((e) => titleMatch(item.title, e.title, item.course, e.course));
    return near
      ? { verdict: 'MAYBE', match: near, changes: [], reason: `No date given, and it looks like "${near.title}".` }
      : none;
  }
  const window = item.moved ? 14 : UPDATE_WINDOW_DAYS;
  let best = null;
  for (const e of existing) {
    const tm = titleMatch(item.title, e.title, item.course, e.course);
    if (!tm) continue;
    const gap = e.date ? Math.abs(diffDays(item.date, e.date)) : 0;
    const sameTime = !timeOf(item) || (timeOf(item) === timeOf(e));
    const rank = [tm === 'strong' ? 1 : 0, -gap, sameTime ? 1 : 0];
    if (!best || rank.join() !== best.rank.join() && (rank[0] - best.rank[0] || rank[1] - best.rank[1] || rank[2] - best.rank[2]) > 0) best = { rank, e, tm, gap, sameTime };
  }
  if (!best) return none;
  const { e, tm, gap, sameTime } = best;
  const changes = [];
  if (!e.date) changes.push({ field: 'date', was: 'no date', now: when(item.date) });
  else if (gap) changes.push({ field: 'date', was: when(e.date), now: when(item.date) });
  if (timeOf(item) && !sameTime) changes.push({ field: 'time', was: timeOf(e) ? fmtTime(e.time) : 'no time given', now: fmtTime(item.time) });
  if (tm === 'strong') {
    if (!changes.length) return { verdict: 'DUPLICATE', match: e, changes, reason: `Already in your plan as "${e.title}".` };
    if (gap <= window) return { verdict: 'UPDATE', match: e, changes, reason: `Looks like "${e.title}" changed.` };
    return { ...none, reason: `Similar to "${e.title}" but ${gap} days apart, so treated as new.` };
  }
  if (gap === 0 && sameTime) return { verdict: 'DUPLICATE', match: e, changes: [], reason: `Probably the same as "${e.title}": same date and part of the title.`, unsure: true };
  if (gap === 0) return { verdict: 'UPDATE', match: e, changes, reason: `Probably "${e.title}" at a different time.`, unsure: true };
  return { ...none, reason: `Partly like "${e.title}" but on a different date.` };
}
