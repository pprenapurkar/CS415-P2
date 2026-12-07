// Pasted syllabus text -> the dated things a course says to expect.
import { findDate, findTime, todayISO } from './dates.js';

const tidy = (s) => s.replace(/\u0001/g, ' ')
  .replace(/\b(?:due(?: date)?|deadline)\b:?/gi, ' ')
  .replace(/^\s*(?:week|wk)\s*\d+\b/i, ' ')
  .replace(/\(\s*\)/g, ' ')
  .replace(/\s+/g, ' ')
  .replace(/^[\s\-–—:|,.()•*]+|[\s\-–—:|,.(•*]+$/g, '')
  .replace(/\s+(?:at|on|by)$/i, '')
  .trim();

function without(line, spans) {
  const chars = [...line];
  for (const [a, b] of spans) for (let i = a; i < b; i += 1) chars[i] = '\u0001';
  return chars.join('');
}

export function parseSyllabus(text, today = todayISO()) {
  const expected = [];
  let heading = null;
  let skipped = 0;
  for (const raw of String(text).split(/\n+/)) {
    const line = raw.trim();
    if (!line) continue;
    const date = findDate(line, today);
    const time = findTime(date.masked);
    let title = tidy(without(line, [...date.spans, ...time.spans]));
    const hasText = (title.match(/[A-Za-z]/g) || []).length >= 2;
    if (date.found && !hasText) { heading = date.date; continue; }
    const looksLikeWork = /\b(?:hw|homework|quiz|exam|midterm|final|project|assignment|lab|paper|report|reading|presentation|proposal|milestone|p\d)\b/i.test(title);
    const when = date.found ? date.date : looksLikeWork ? heading : null;
    if (!when || !hasText) { skipped += 1; continue; }
    expected.push({ title: title.charAt(0).toUpperCase() + title.slice(1), date: when, time: time.time });
  }
  return { expected, skipped };
}
