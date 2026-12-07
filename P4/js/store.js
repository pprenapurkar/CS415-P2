// Everything the app knows lives here and is saved in this browser only.
import { DEFAULT_AREAS, DEFAULT_TYPES, classify, memoryKey, findCourse } from './engine/classify.js';
import { iso, diffDays, addDays, fmtDate, fmtTime, todayISO as nowISO } from './engine/dates.js';

const PART_OF_DAY = ['morning', 'afternoon', 'evening', 'lunchtime'];

const KEY = 'dualtrack.v1';
export const clone = (o) => JSON.parse(JSON.stringify(o));
export const uid = () => `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;

export const SOURCES = [
  { id: 'canvas', name: 'Canvas', kind: 'lms', area: 'school', cadence: 'daily' },
  { id: 'outlook', name: 'Outlook calendar', kind: 'calendar', area: null, cadence: 'weekly' },
  { id: 'gcal', name: 'Google Calendar', kind: 'calendar', area: null, cadence: 'weekly' },
  { id: 'workcal', name: 'Work calendar', kind: 'calendar', area: 'work', cadence: 'weekly' },
  { id: 'chat', name: 'Teams or Slack', kind: 'chat', area: null, cadence: 'daily' },
  { id: 'keep', name: 'Google Keep', kind: 'keep', area: null, cadence: 'weekly' },
  { id: 'notes', name: 'Notes or paper', kind: 'notes', area: null, cadence: 'weekly' },
  { id: 'syllabus', name: 'Course syllabus', kind: 'syllabus', area: 'school', cadence: 'rarely' },
];

function blank() {
  return {
    setupDone: false,
    sources: SOURCES.map((s) => ({ ...s, used: false, lastAdded: null, partial: false, failed: false })),
    config: { areas: clone(DEFAULT_AREAS), types: clone(DEFAULT_TYPES), courses: [], labels: [], memory: {} },
    items: [],
    draft: null,
    syllabus: [],
    // What your Canvas calendar last said. The link itself is kept apart (see canvasLink).
    canvas: { seen: {}, pending: [], gone: [], count: 0, error: null, checkedAt: null, how: null },
    version: 2,
    prefs: { groupBy: 'deadline', range: 'week', filter: 'all', quietWeek: true, source: '', eod: '17:00' },
  };
}

let state = blank();
export let storageWorks = true;
const listeners = new Set();

export function load() {
  try {
    const saved = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (saved?.config) {
      state = { ...blank(), ...saved, prefs: { ...blank().prefs, ...saved.prefs }, canvas: { ...blank().canvas, ...saved.canvas } };
      addNewSources();
      if (saved.version !== 2) upgrade();
    }
  } catch { storageWorks = false; }
}
/** Places added in a newer version also appear in a plan saved by an older one. */
function addNewSources() {
  for (const s of SOURCES) {
    if (state.sources.some((x) => x.id === s.id)) continue;
    const at = state.sources.findIndex((x) => x.id === 'notes');
    state.sources.splice(at < 0 ? state.sources.length : at, 0, { ...s, used: false, lastAdded: null, partial: false, failed: false });
  }
}

/**
 * No time given means end of day. Said "morning" or "afternoon"? Then we ask instead.
 * The time is marked as assumed, so it never counts as a clash or a "change".
 */
export function applyDefaultTime(item) {
  if (item.timeDefault && (!item.date || item.noTime)) { item.time = null; item.timeDefault = false; }
  if (item.date && !item.time && !item.noTime && !PART_OF_DAY.includes(item.vague)) {
    item.time = state.prefs.eod;
    item.timeDefault = true;
  }
  return item;
}

export function setEndOfDay(time) {
  if (!time) return;
  update((s) => {
    s.prefs.eod = time;
    for (const item of [...s.items, ...(s.draft?.items || [])]) if (item.timeDefault) item.time = time;
  });
}

/** Plans saved by the first version get the new grouping words and end-of-day times. */
function upgrade() {
  for (const item of [...state.items, ...(state.draft?.items || [])]) {
    if (!item.area && !item.userArea) {
      const c = classify(item, state.config, contextFor(item.source, null, item));
      Object.assign(item, { area: c.area, areaReason: c.areaReason, conflict: c.conflict });
    }
    applyDefaultTime(item);
  }
  state.version = 2;
  save();
}

export function save() {
  try { localStorage.setItem(KEY, JSON.stringify(state)); storageWorks = true; } catch { storageWorks = false; }
}
export const get = () => state;
export const subscribe = (fn) => listeners.add(fn);
export function update(fn) {
  fn(state);
  save();
  listeners.forEach((l) => l());
}
export function reset() { setCanvasLink(''); state = blank(); save(); listeners.forEach((l) => l()); }

// The link is as private as a password, so it lives outside the plan:
// it is never part of "Download a copy", and never part of the app's files.
const LINK_KEY = 'dualtrack.canvasLink';
export function canvasLink() {
  try { return localStorage.getItem(LINK_KEY) || ''; } catch { return ''; }
}
export function setCanvasLink(url) {
  try { if (url) localStorage.setItem(LINK_KEY, url); else localStorage.removeItem(LINK_KEY); } catch { storageWorks = false; }
}
/** Canvas things still waiting for your OK, leaving out ones already on the review screen. */
export function canvasWaiting() {
  const inReview = new Set((state.draft?.items || []).filter((d) => d.feedUid).map((d) => d.feedSig + d.feedUid));
  return state.canvas.pending.filter((e) => !inReview.has(e.sig + e.uid));
}

export const today = () => nowISO();
export const sourceById = (id) => state.sources.find((s) => s.id === id) || null;
export const sourceName = (id) => sourceById(id)?.name || 'Added by you';
export const areaName = (id) => state.config.areas.find((a) => a.id === id)?.name || 'Not sure';
export const typeName = (id) => state.config.types.find((t) => t.id === id)?.name || 'To-do';
export const labelName = (id) => state.config.labels.find((l) => l.id === id)?.name || '';

export function checkedText(now = today()) {
  const at = state.canvas.checkedAt;
  if (!at) return 'not yet';
  const d = new Date(at);
  const day = iso(d);
  const time = fmtTime(`${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`);
  return day === now ? `today at ${time}` : `${fmtDate(day, now, { relative: false })} at ${time}`;
}

export const CADENCE_DAYS = { daily: 1, weekly: 7, rarely: 30 };
/** Where each source stands. There is no live connection, so this only says when you last added it. */
export function sourceStatus(s, now = today()) {
  if (s.id === 'canvas' && canvasLink() && state.canvas.checkedAt) {
    if (state.canvas.error) return { code: 'failed', text: 'Last refresh failed' };
    if (state.canvas.pending.length) return { code: 'waiting', text: `Needs review: ${state.canvas.pending.length} from Canvas` };
    return { code: 'ok', text: `Connected, checked ${checkedText()}` };
  }
  if (s.failed) return { code: 'failed', text: 'Last read failed' };
  if (s.id === 'syllabus' && state.syllabus.length && !s.lastAdded) return { code: 'ok', text: 'Updated' };
  if (!s.lastAdded) return { code: 'none', text: 'Not added' };
  const age = diffDays(now, s.lastAdded);
  const when = age <= 0 ? 'today' : age === 1 ? 'yesterday' : `${age} days ago`;
  if (age > CADENCE_DAYS[s.cadence]) return { code: 'stale', text: `Out of date, updated ${when}` };
  if (s.partial) return { code: 'partial', text: `Partial, updated ${when}` };
  return { code: 'ok', text: `Updated ${when}` };
}

/* ---------- turning captured things into drafts ---------- */

export function contextFor(sourceId, layout, item) {
  const s = sourceById(sourceId);
  let sourceKind = s?.kind;
  if (!sourceKind && (layout === 'month' || layout === 'week') && item?.time) sourceKind = 'calendar';
  // A Canvas calendar event (office hours, a class) is not a deadline.
  if (item?.feedKind === 'event') sourceKind = 'calendar';
  return { sourceKind, sourceArea: s?.area || null, sourceName: s?.name };
}

export function classifyDraft(d, layout) {
  const ctx = contextFor(d.source, layout, d);
  if (ctx.sourceKind === 'lms' || d.method === 'syllabus') d.deadline = true;
  // An assumed time says nothing about what kind of thing this is.
  const c = classify(d.timeDefault ? { ...d, time: null } : d, state.config, ctx);
  if (!d.userArea) { d.area = c.area; d.areaReason = c.areaReason; d.conflict = c.conflict; }
  if (!d.userType) { d.type = c.type; d.typeReason = c.typeReason; }
  if (!d.userLabels) d.labels = c.labels;
  if (!d.userCourse) d.course = d.feedCourse ? findCourse(d.feedCourse, state.config.courses)?.name || d.feedCourse : c.course;
  if (d.feedKind === 'assignment' && !d.userType && state.config.types.some((t) => t.id === 'assignment')) {
    Object.assign(d, { type: 'assignment', typeReason: 'a Canvas assignment', deadline: true });
  }
  return d;
}

export function makeDraft(fields, method, source, layout) {
  const d = {
    id: uid(), title: '', date: null, time: null, endTime: null, noTime: false, vague: null, priority: 'normal',
    note: '', raw: '', issues: [], deadline: false, confirmed: [], choice: null, removed: false,
    ...fields, method, source: source || '',
  };
  if (!d.raw) d.raw = d.title;
  if (method !== 'voice' && method !== 'text') d.deadline = d.deadline || /\b(?:due|deadline|submit)\b/i.test(d.title);
  classifyDraft(d, layout);
  // Keep your own spelling of course names: "hci" becomes "HCI".
  for (const c of state.config.courses) {
    for (const name of [c.name, ...(c.keywords || [])]) {
      if (name) d.title = d.title.replace(new RegExp(`\\b${name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'gi'), name);
    }
  }
  d.title = d.title.replace(/\b(hw|cs|csp|itm|ece|p)(?=\s?\d)/gi, (m) => m.toUpperCase());
  // "EOD" said out loud uses your end-of-day time too.
  const eod = d.issues.find((i) => i.code === 'assumed_time' && i.msg.startsWith('"End of day"'));
  if (eod) {
    d.time = state.prefs.eod;
    d.issues = d.issues.map((i) => (i === eod ? { ...i, msg: `"End of day" read as ${fmtTime(d.time)}. Change it if you meant another time.` } : i));
  }
  return applyDefaultTime(d);
}

export function reclassifyAll(draft) {
  for (const d of draft.items) classifyDraft(d, draft.layout);
}

/* ---------- saving to the plan ---------- */

const KEEP = ['id', 'title', 'date', 'time', 'timeDefault', 'endTime', 'noTime', 'vague', 'priority', 'note', 'raw', 'issues', 'deadline', 'confirmed', 'method', 'source', 'area', 'areaReason', 'conflict', 'type', 'typeReason', 'course', 'labels', 'truncated', 'lowConfidence', 'feedUid', 'feedKind', 'feedCourse'];
const toItem = (d) => {
  const item = Object.fromEntries(KEEP.map((k) => [k, d[k] ?? null]));
  item.issues = d.issues || [];
  item.confirmed = d.confirmed || [];
  item.labels = d.labels || [];
  item.conflict = d.conflict || [];
  const now = new Date().toISOString();
  return { ...item, done: false, createdAt: now, updatedAt: now, history: [] };
};

export function remember(item) {
  const key = memoryKey(item.title);
  if (key) state.config.memory[key] = { area: item.area, type: item.type, labels: item.labels || [], title: item.title };
}

/** matches[i] is the plan item each draft was matched to (from analyse). */
export function commitDraft(matches) {
  const counts = { added: 0, replaced: 0, kept: 0 };
  update((s) => {
    const draft = s.draft;
    if (!draft) return;
    draft.items.forEach((d, i) => {
      // Whatever you decide about a Canvas entry, it is not offered again until Canvas changes it.
      if (d.feedUid) {
        s.canvas.seen[d.feedUid] = d.feedSig;
        s.canvas.pending = s.canvas.pending.filter((e) => !(e.uid === d.feedUid && e.sig === d.feedSig));
      }
      if (d.removed) return;
      const match = matches[i]?.match;
      const target = match && s.items.find((p) => p.id === match.id);
      if (d.choice === 'keep') {
        if (target && d.feedUid && !target.feedUid) target.feedUid = d.feedUid;
        counts.kept += 1;
        return;
      }
      if (d.userArea || d.userType || d.userLabels) remember(d);
      if (d.choice === 'replace' && target) {
        const fresh = toItem(d);
        target.history.push({ at: fresh.updatedAt, was: describeWhen(target) });
        // An assumed end-of-day time never overwrites a real one.
        const keepTime = fresh.timeDefault && target.time && !target.timeDefault;
        const old = { time: target.time, endTime: target.endTime };
        for (const k of ['date', 'time', 'timeDefault', 'endTime', 'noTime', 'issues', 'confirmed', 'source', 'method', 'raw']) target[k] = fresh[k];
        if (keepTime) Object.assign(target, old, { timeDefault: false });
        // A cut-off screenshot title never overwrites a complete one.
        if (fresh.title && !d.truncated) target.title = fresh.title;
        if (d.userArea) target.area = fresh.area;
        if (d.userType) target.type = fresh.type;
        if (d.feedUid) Object.assign(target, { feedUid: fresh.feedUid, feedKind: fresh.feedKind, feedCourse: fresh.feedCourse });
        target.updatedAt = fresh.updatedAt;
        counts.replaced += 1;
        return;
      }
      // Keeping both: the new copy is the one that follows Canvas from now on.
      if (d.feedUid) for (const other of s.items) if (other.feedUid === d.feedUid) other.feedUid = null;
      s.items.push(toItem(d));
      counts.added += 1;
    });
    // A review can hold pictures from more than one place; each one counts as added.
    const ids = new Set([draft.source, ...draft.items.filter((d) => !d.removed).map((d) => d.source)]);
    for (const source of s.sources.filter((x) => ids.has(x.id))) {
      source.used = true;
      source.lastAdded = today();
      if (source.id === draft.source) source.partial = Boolean(draft.partial);
      source.failed = false;
    }
    s.draft = null;
  });
  return counts;
}

export const describeWhen = (i) => `${fmtDate(i.date, today(), { relative: false })}${i.timeDefault ? ', EOD' : i.time ? `, ${fmtTime(i.time)}` : ''}`;

export function markSourceFailed(id) {
  update((s) => { const src = s.sources.find((x) => x.id === id); if (src) { src.failed = true; src.used = true; } });
}

/* ---------- sample data for demos ---------- */

export function loadSampleWeek() {
  const t = today();
  const items = [
    { title: 'Reading response', date: addDays(t, -1), time: '23:59', source: 'canvas', method: 'screenshot', deadline: true },
    { title: 'Study group', date: addDays(t, 1), time: '09:00', endTime: '09:30', source: 'gcal', method: 'screenshot' },
    // Last week's work meeting, so Work looks quiet for the week ahead.
    { title: 'Team retro', date: addDays(t, -5), time: '15:00', endTime: '16:00', source: 'workcal', method: 'screenshot' },
    { title: 'Advisor meeting', date: addDays(t, 1), time: '09:15', endTime: '10:00', source: 'gcal', method: 'screenshot' },
    { title: 'CS 425 lecture', date: addDays(t, 2), time: '13:50', endTime: '15:05', source: 'gcal', method: 'screenshot' },
    { title: 'Pay rent', date: addDays(t, 3), source: '', method: 'manual', noTime: true },
    { title: 'Lab 7: Query Optimization', date: addDays(t, 4), time: '23:59', source: 'canvas', method: 'screenshot', deadline: true },
    { title: 'Dentist appointment', date: addDays(t, 6), time: '16:00', source: '', method: 'manual' },
    { title: 'Update portfolio wireframes', date: null, source: '', method: 'text' },
  ];
  update((s) => {
    for (const fields of items) {
      const d = makeDraft(fields, fields.method, fields.source);
      s.items.push({ ...toItem(d), sample: true });
    }
    const set = (id, daysAgo, partial = false) => {
      const src = s.sources.find((x) => x.id === id);
      Object.assign(src, { used: true, lastAdded: addDays(t, -daysAgo), partial, failed: false });
    };
    set('canvas', 3);
    set('gcal', 0);
    set('workcal', 1, true);
    s.sources.find((x) => x.id === 'outlook').used = true;
    for (const e of [{ title: 'Quiz 6', date: addDays(t, 5), time: null, course: 'Sample course' }, { title: 'Lab 7', date: addDays(t, 4), time: null, course: 'Sample course' }]) {
      s.syllabus.push({ id: uid(), ...e, sample: true, dismissed: false });
    }
    s.setupDone = true;
  });
}

export function removeSample() {
  update((s) => {
    s.items = s.items.filter((i) => !i.sample);
    s.syllabus = s.syllabus.filter((i) => !i.sample);
  });
}

export function addCourse(name, area = 'school') {
  const clean = name.trim();
  if (!clean || state.config.courses.some((c) => c.name.toLowerCase() === clean.toLowerCase())) return;
  state.config.courses.push({ id: uid(), name: clean, keywords: [], area });
}
export { findCourse };
