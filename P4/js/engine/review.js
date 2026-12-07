// What needs your attention: missing or uncertain details, duplicates, changes and clashes.
import { check, titleMatch } from './dedupe.js';
import { addDays, diffDays, fmtDate, fmtTime } from './dates.js';
import { isVagueTitle } from './parse.js';

const FROM_PICTURE = ['screenshot', 'photo'];

/** Flags are recalculated from the item every time, so fixing a field clears its flag. */
export function flagsFor(item, today) {
  const flags = [];
  const seen = new Set(item.confirmed || []);
  const add = (code, field, msg, extra = {}) => { if (!seen.has(code)) flags.push({ code, field, msg, ...extra }); };
  if (isVagueTitle(item.title)) add('missing_title', 'title', 'What is this? Add a title.', { block: true });
  const issues = item.issues || [];
  const has = (c) => issues.find((i) => i.code === c);
  if (!item.date) {
    const v = has('vague_date');
    add('missing_date', 'date', v ? v.msg : 'No date given.', { options: v?.options });
  }
  // A deadline without a clock time is normal, so it is only a quiet hint there.
  const soft = !['meeting', 'appointment'].includes(item.type);
  for (const i of issues) {
    if (i.code === 'vague_date') continue;
    if (i.code === 'vague_time') { if (!item.time && !item.noTime) add('vague_time', 'time', i.msg, { soft }); continue; }
    if (i.code === 'past_date') { if (item.date && diffDays(item.date, today) < 0) add('past_date', 'date', i.msg, { options: i.options }); continue; }
    add(i.code, i.field || (/time/.test(i.code) ? 'time' : 'date'), i.msg, { options: i.options });
  }
  if (item.date && diffDays(item.date, today) < 0 && !has('past_date')) {
    add('past_date', 'date', 'This date has already passed.');
  }
  // Read from somewhere else: a missing time there is not something you left out.
  const fromPicture = FROM_PICTURE.includes(item.method) || ['syllabus', 'canvas'].includes(item.method);
  if (item.date && !item.time && !has('vague_time') && !item.noTime && !fromPicture) add('missing_time', 'time', 'No time given.', { soft });
  // Deadlines at end of day are fine as they are; a meeting at an assumed time needs a look.
  if (item.timeDefault && !soft && !fromPicture) add('default_time', 'time', `No time given, so this ${item.type === 'meeting' ? 'meeting' : 'appointment'} is at end of day for now.`);
  if (!item.area) add('area_unsure', 'area', 'Not sure which group. Pick one.');
  else if (item.conflict?.length) add('area_conflict', 'area', `Also sounds like ${item.conflict.map((c) => `${c.name} ("${c.word}")`).join(', ')}.`);
  if (item.method === 'photo') add('from_photo', 'title', 'From a photo. Check it against the page.');
  if (item.truncated) add('truncated_title', 'title', 'The title is cut off in the screenshot.');
  if (item.lowConfidence) add('low_confidence', 'title', 'Hard to read in the picture. Check the wording.');
  return flags;
}

const minutes = (t) => { const [h, m] = t.split(':').map(Number); return h * 60 + m; };
export const isEvent = (i) => Boolean(i.date && i.time && !i.timeDefault) && !i.done && !i.deadline && ['meeting', 'appointment'].includes(i.type);
export function overlaps(a, b) {
  if (!isEvent(a) || !isEvent(b) || a.date !== b.date) return false;
  const end = (x) => (x.endTime ? minutes(x.endTime) : minutes(x.time) + 60);
  return minutes(a.time) < end(b) && minutes(b.time) < end(a);
}

/** Every pair of events in a list that overlap. */
export function allClashes(items) {
  const events = items.filter(isEvent).sort((a, b) => `${a.date}${a.time}`.localeCompare(`${b.date}${b.time}`));
  const out = [];
  for (let i = 0; i < events.length; i += 1) {
    for (let j = i + 1; j < events.length && events[j].date === events[i].date; j += 1) {
      if (overlaps(events[i], events[j]) && !titleMatch(events[i].title, events[j].title)) out.push([events[i], events[j]]);
    }
  }
  return out;
}

/**
 * Compare each draft with the saved plan and with drafts before it.
 * Mutates nothing; returns [{ flags, match, clashes }] in draft order.
 */
export function analyse(drafts, plan, today) {
  return drafts.map((d, index) => {
    // Two different Canvas entries are never the same thing, however alike their titles.
    const comparable = (p) => !d.feedUid || !p.feedUid || p.feedUid === d.feedUid;
    const earlier = drafts.slice(0, index).filter((e) => !e.removed && comparable(e));
    // Within one capture, the same title on another date is a repeat (a weekly class), not a move.
    const sameDayEarlier = earlier.filter((e) => e.date === d.date);
    // If this capture also has the title on the saved date, the saved one didn't move.
    const stillThere = (p) => drafts.some((o) => o !== d && !o.removed && o.date === p.date && titleMatch(o.title, p.title) === 'strong');
    const candidates = plan.filter((p) => comparable(p) && (p.date === d.date || !stillThere(p)));
    const own = d.feedUid && plan.find((p) => p.feedUid === d.feedUid);
    let match = own ? sameEntry(d, own) : check(d, [...candidates, ...sameDayEarlier]);
    if (match.match && drafts.includes(match.match)) match = { ...match, inThisCapture: true };
    const others = [...plan.filter((p) => p.id !== match.match?.id), ...earlier.filter((e) => e !== match.match)];
    const clashes = others.filter((o) => overlaps(d, o) && !titleMatch(d.title, o.title));
    return { flags: flagsFor(d, today), match, clashes };
  });
}

/** The same Canvas entry as something you saved: only the differences matter. */
function sameEntry(d, saved) {
  const changes = [];
  const day = (x) => fmtDate(x, x, { relative: false });
  if (d.title !== saved.title) changes.push({ field: 'title', was: saved.title, now: d.title });
  if (d.date !== saved.date) changes.push({ field: 'date', was: day(saved.date), now: day(d.date) });
  if (!d.timeDefault && d.time && d.time !== saved.time) changes.push({ field: 'time', was: saved.time && !saved.timeDefault ? fmtTime(saved.time) : 'no time given', now: fmtTime(d.time) });
  return changes.length
    ? { verdict: 'UPDATE', match: saved, changes, reason: `Canvas differs from "${saved.title}" in your plan.` }
    : { verdict: 'DUPLICATE', match: saved, changes, reason: `Already in your plan as "${saved.title}".` };
}

/** Saved items from a source that fall inside a screenshot's range but weren't in it. */
export function notSeenAgain(drafts, plan, sourceId, range) {
  if (!range) return [];
  return plan.filter((p) => p.source === sourceId && p.method === 'screenshot' && !p.done && p.date >= range.from && p.date <= range.to
    && !drafts.some((d) => titleMatch(d.title, p.title)));
}

/** Syllabus lines that have no matching item in the plan. Says "check", never "missing". */
export function syllabusCheck(expected, plan) {
  return expected.filter((e) => !e.dismissed).filter((e) => !plan.some((p) => {
    const tm = titleMatch(e.title, p.title) || sharedKey(e.title, p.title);
    return tm && (!e.date || !p.date || Math.abs(diffDays(e.date, p.date)) <= 7);
  }));
}
// "P4" in a syllabus should match "P4: Prototype and Test / Build It".
function sharedKey(a, b) {
  const key = (s) => (s.toLowerCase().match(/\b(?:hw|quiz|lab|p|homework|project|assignment|exam)\s?\d+[a-z]?\b/g) || []).map((x) => x.replace(/\s/g, '').replace(/^homework/, 'hw'));
  const kb = new Set(key(b));
  return key(a).some((k) => kb.has(k));
}

/** Shortcut: compares this week against a fixed sample history, not your real past weeks. */
export const SAMPLE_HISTORY = { school: 2, work: 3 };
export function quietWeek(plan, today, areas) {
  const end = addDays(today, 7);
  const out = [];
  for (const [area, usual] of Object.entries(SAMPLE_HISTORY)) {
    const name = areas.find((a) => a.id === area)?.name;
    if (!name) continue;
    const any = plan.some((p) => p.area === area && p.date && p.date >= today && p.date < end);
    const everUsed = plan.some((p) => p.area === area);
    if (!any && everUsed) out.push({ area, name, usual });
  }
  return out;
}

/** Flags that mean "please look", as opposed to quiet hints. */
export const firm = (flags) => flags.filter((f) => !f.soft);

export function describe(item) {
  return `${item.title} (${fmtDate(item.date)}${item.time ? `, ${fmtTime(item.time)}` : ''})`;
}
