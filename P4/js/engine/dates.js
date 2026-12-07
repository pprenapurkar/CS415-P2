// Dates and times: formatting, and finding them inside a sentence. No AI model; every rule is here.

export const WEEKDAYS = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
export const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const SHORT_WD = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'];
const SHORT_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

const pad = (n) => String(n).padStart(2, '0');
export const iso = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromISO = (s) => { const [y, m, d] = s.split('-').map(Number); return new Date(y, m - 1, d, 12); };
export const todayISO = () => iso(new Date());
export const addDays = (s, n) => { const d = fromISO(s); d.setDate(d.getDate() + n); return iso(d); };
export const diffDays = (a, b) => Math.round((fromISO(a) - fromISO(b)) / 86400000);
export const weekdayIndex = (s) => (fromISO(s).getDay() + 6) % 7; // Monday = 0

export function fmtDate(s, today = todayISO(), { relative = true } = {}) {
  if (!s) return 'No date';
  const d = fromISO(s);
  const base = `${SHORT_WD[weekdayIndex(s)]}, ${SHORT_MON[d.getMonth()]} ${d.getDate()}`;
  const withYear = d.getFullYear() === fromISO(today).getFullYear() ? base : `${base}, ${d.getFullYear()}`;
  if (!relative) return withYear;
  const gap = diffDays(s, today);
  if (gap === 0) return `Today, ${SHORT_MON[d.getMonth()]} ${d.getDate()}`;
  if (gap === 1) return `Tomorrow, ${SHORT_MON[d.getMonth()]} ${d.getDate()}`;
  return withYear;
}

export function fmtTime(t) {
  if (!t) return '';
  const [h, m] = t.split(':').map(Number);
  return `${h % 12 || 12}:${pad(m)} ${h < 12 ? 'AM' : 'PM'}`;
}

const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12 };
const NUM = `(?:\\d{1,2}|${Object.keys(NUM_WORDS).join('|')})`;
const num = (s) => (/^\d+$/.test(s) ? Number(s) : NUM_WORDS[s]);

const ORD_WORDS = (() => {
  const ones = 'first second third fourth fifth sixth seventh eighth ninth tenth eleventh twelfth thirteenth fourteenth fifteenth sixteenth seventeenth eighteenth nineteenth'.split(' ');
  const map = {};
  ones.forEach((w, i) => { map[w] = i + 1; });
  map.twentieth = 20;
  map.thirtieth = 30;
  ones.slice(0, 9).forEach((w, i) => { map[`twenty[- ]${w}`] = 21 + i; });
  map['thirty[- ]first'] = 31;
  return map;
})();
const ORD_ALT = Object.keys(ORD_WORDS).sort((a, b) => b.length - a.length).join('|');
const ordWord = (s) => {
  for (const [k, v] of Object.entries(ORD_WORDS)) if (new RegExp(`^${k}$`).test(s)) return v;
  return null;
};

const WD = '(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|thurs|tues)';
const wdIndex = (s) => (s === 'thurs' ? 3 : s === 'tues' ? 1 : WEEKDAYS.indexOf(s));
const MON = '(january|february|march|april|may|june|july|august|september|october|november|december|jan|feb|mar|apr|jun|jul|aug|sept|sep|oct|nov|dec)';
const monIndex = (s) => MONTHS.findIndex((m) => m.startsWith(s.slice(0, 3)));

const nthWeekday = (year, month, weekdaySunday0, n) => {
  const first = new Date(year, month, 1, 12);
  const offset = (weekdaySunday0 - first.getDay() + 7) % 7;
  return iso(new Date(year, month, 1 + offset + (n - 1) * 7, 12));
};

const HOLIDAYS = [
  [/\bchristmas eve\b/, (y) => `${y}-12-24`],
  [/\bchristmas\b/, (y) => `${y}-12-25`],
  [/\bnew year'?s eve\b/, (y) => `${y}-12-31`],
  [/\bnew year'?s( day)?\b/, (y) => `${y + 1}-01-01`],
  [/\bthanksgiving\b/, (y) => nthWeekday(y, 10, 4, 4)],
  [/\bhalloween\b/, (y) => `${y}-10-31`],
];

// Words that belong to the date or time phrase and should leave the title with it.
const LEAD = /(?:\b(?:by|before|on|at|due|until|till|this|coming|around|about|approximately|starting|from|any ?time|late|early|sometime|next|for)\s+)+$/;

function matcher(text) {
  let work = text;
  const spans = [];
  return {
    get work() { return work; },
    spans,
    take(re, fn, { keep = false } = {}) {
      const g = new RegExp(re.source, 'g');
      let m;
      while ((m = g.exec(work))) {
        const out = fn(m);
        if (out === false) continue;
        let start = m.index;
        const end = m.index + m[0].length;
        if (!keep) {
          const lead = work.slice(0, start).match(LEAD);
          // "assignment for HCI" keeps its "for"; "for Friday" loses it with the date.
          if (lead) start -= lead[0].length;
          spans.push([start, end]);
        }
        work = work.slice(0, start) + '\u0001'.repeat(end - start) + work.slice(end);
        g.lastIndex = end;
      }
    },
  };
}

/**
 * Find the date in one clause.
 * Returns { date, issues:[{code, msg, options}], spans:[[a,b]], found, preposition }
 */
export function findDate(clause, today = todayISO()) {
  const lower = clause.toLowerCase();
  const m = matcher(lower);
  const found = [];
  const year = fromISO(today).getFullYear();
  const todayWd = weekdayIndex(today);
  const add = (date, at, extra = {}) => found.push({ date, at, issues: [], ...extra });
  const nextWd = (idx) => addDays(today, ((idx - todayWd + 7) % 7) || 7);
  const roll = (month, day, y) => {
    let d = iso(new Date(y || year, month, day, 12));
    if (!y && diffDays(today, d) > 180) d = iso(new Date(year + 1, month, day, 12));
    return d;
  };

  m.take(/\bday after tomorrow\b/, (x) => add(addDays(today, 2), x.index));
  m.take(new RegExp(`\\b(?:a|one) week from (${WD}|today|tomorrow)\\b`), (x) => {
    const base = x[1] === 'today' ? today : x[1] === 'tomorrow' ? addDays(today, 1) : nextWd(wdIndex(x[1]));
    add(addDays(base, 7), x.index);
  });
  m.take(/\b(?:tomorrow|tmrw|tmr)\b/, (x) => add(addDays(today, 1), x.index));
  m.take(/\b(?:today|tonight)\b|\bthis (?:morning|afternoon|evening)\b/, (x) => add(today, x.index, { vagueWord: x[0] }));
  m.take(new RegExp(`\\bin (\\d+|${Object.keys(NUM_WORDS).join('|')}|a) (day|week)s?\\b`), (x) => {
    const n = x[1] === 'a' ? 1 : num(x[1]) ?? Number(x[1]);
    add(addDays(today, n * (x[2] === 'week' ? 7 : 1)), x.index);
  });
  m.take(/\b(?:the )?end of (?:the |this |next )?month\b|\beom\b/, (x) => {
    const base = fromISO(today);
    const next = x[0].includes('next') ? 1 : 0;
    const d = iso(new Date(base.getFullYear(), base.getMonth() + 1 + next, 0, 12));
    add(d, x.index, { issues: [{ code: 'assumed_date', msg: '"End of the month" read as the last day.' }] });
  });
  m.take(/\b(?:the )?end of (?:the |this )?week\b|\beow\b/, (x) => {
    add(addDays(today, (4 - todayWd + 7) % 7), x.index, { issues: [{ code: 'assumed_date', msg: '"End of the week" read as Friday.' }] });
  });
  m.take(/\b(this|next) weekend\b/, (x) => {
    let sat = addDays(today, (5 - todayWd + 7) % 7);
    if (todayWd === 6) sat = addDays(today, -1);
    if (x[1] === 'next') sat = addDays(sat, 7);
    add(sat, x.index, { issues: [{ code: 'ambiguous_date', msg: '"Weekend" could be either day.', options: [sat, addDays(sat, 1)] }] });
  });
  const nextMonday = addDays(today, 7 - todayWd);
  m.take(new RegExp(`\\b(?:next week (?:on )?(${WD})|(${WD}) next week)\\b`), (x) => add(addDays(nextMonday, wdIndex(x[1] || x[2])), x.index));
  let vagueDate = null;
  m.take(/\bnext week\b/, () => { vagueDate = 'next week'; return true; });

  m.take(new RegExp(`\\b${MON}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b(?!:\\d)(?:,?\\s*(20\\d\\d))?`), (x) => {
    if (Number(x[2]) > 31 || Number(x[2]) < 1) return false;
    return add(roll(monIndex(x[1]), Number(x[2]), x[3] && Number(x[3])), x.index);
  });
  m.take(new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MON}\\b\\.?(?:,?\\s*(20\\d\\d))?`), (x) => {
    if (Number(x[1]) > 31 || Number(x[1]) < 1) return false;
    return add(roll(monIndex(x[2]), Number(x[1]), x[3] && Number(x[3])), x.index);
  });
  m.take(new RegExp(`\\b${MON}\\s+(?:the )?(${ORD_ALT})\\b`), (x) => add(roll(monIndex(x[1]), ordWord(x[2])), x.index));
  m.take(/\b(\d{1,2})\/(\d{1,2})(?:\/(\d{2,4}))?\b/, (x) => {
    const mo = Number(x[1]);
    const day = Number(x[2]);
    if (mo < 1 || mo > 12 || day < 1 || day > 31) return false;
    const y = x[3] ? (Number(x[3]) < 100 ? 2000 + Number(x[3]) : Number(x[3])) : null;
    return add(roll(mo - 1, day, y), x.index);
  });
  m.take(new RegExp(`\\bthe (\\d{1,2})(?:st|nd|rd|th)\\b|\\bthe (${ORD_ALT})\\b(?! (?:thing|time|one|draft|week|day|of))`), (x) => {
    const day = x[1] ? Number(x[1]) : ordWord(x[2]);
    if (!day || day > 31) return false;
    const base = fromISO(today);
    const month = day >= base.getDate() ? base.getMonth() : base.getMonth() + 1;
    return add(iso(new Date(base.getFullYear(), month, day, 12)), x.index);
  });
  // "Friday or Saturday": keep both and ask.
  m.take(new RegExp(`\\b(${WD})\\s+(?:or|and|/)\\s+(?:maybe |by |on )?(${WD})\\b`), (x) => {
    const a = nextWd(wdIndex(x[1]));
    const first = wdIndex(x[1]) === todayWd ? today : a;
    const second = addDays(first, ((wdIndex(x[2]) - wdIndex(x[1]) + 7) % 7) || 7);
    add(first, x.index, { issues: [{ code: 'ambiguous_date', msg: `You said ${cap(x[1])} or ${cap(x[2])}.`, options: [first, second] }] });
  });
  m.take(new RegExp(`\\b(?:(next|this|coming) )?(${WD})\\b`), (x) => {
    // "Monday the 23rd": the explicit day number already found wins.
    if (found.length) return true;
    const idx = wdIndex(x[2]);
    const before = lower.slice(Math.max(0, x.index - 12), x.index);
    if (idx === todayWd && x[1] !== 'next') {
      const soon = x[1] === 'this' || /\b(by|before|due)\s*$/.test(before);
      const options = [today, addDays(today, 7)];
      return add(soon ? options[0] : options[1], x.index, {
        issues: [{ code: 'today_weekday', msg: `Today is ${cap(x[2])}. Read as ${soon ? 'today' : 'next week'}.`, options }],
      });
    }
    const d = nextWd(idx);
    if (x[1] === 'next' && diffDays(d, nextMonday) < 0) {
      const later = addDays(d, 7);
      return add(later, x.index, { issues: [{ code: 'ambiguous_date', msg: `"Next ${cap(x[2])}" could be either week.`, options: [later, d] }] });
    }
    return add(d, x.index);
  });
  for (const [re, fn] of HOLIDAYS) {
    m.take(re, (x) => { if (!found.length) add(fn(year), x.index); return true; }, { keep: true });
  }

  found.sort((a, b) => a.at - b.at);
  const first = found[0];
  if (!first) {
    const issues = vagueDate ? [{ code: 'vague_date', msg: 'You said "next week". Pick a day.', options: [nextMonday, addDays(nextMonday, 4)] }] : [];
    return { date: null, issues, spans: m.spans, found: false, masked: m.work };
  }
  const issues = [...first.issues];
  const others = [...new Set(found.map((f) => f.date).filter((d) => d !== first.date))];
  if (others.length && !issues.some((i) => i.options)) {
    issues.push({ code: 'ambiguous_date', msg: 'More than one date was mentioned.', options: [first.date, ...others] });
  }
  if (diffDays(first.date, today) < 0) {
    const nextYear = `${Number(first.date.slice(0, 4)) + 1}${first.date.slice(4)}`;
    issues.push({ code: 'past_date', msg: 'This date has already passed.', options: [first.date, nextYear] });
  }
  return { date: first.date, issues, spans: m.spans, found: true, vagueWord: first.vagueWord, masked: m.work };
}

const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1).replace(/^hurs$/, 'hursday');

/**
 * Find the time in one clause (dates should already be masked out).
 * Returns { time, endTime, vague, issues, spans }
 */
export function findTime(clause, { bare = false } = {}) {
  const lower = clause.toLowerCase();
  const m = matcher(lower);
  const found = [];
  const context = /\bmorning\b/.test(lower) ? 'am' : /\b(afternoon|evening|tonight|night)\b/.test(lower) ? 'pm' : null;
  const guesses = [];

  const to24 = (h, mins, ap) => {
    let hour = h;
    if (ap) hour = (h % 12) + (ap.startsWith('p') ? 12 : 0);
    else if (h <= 12) {
      if (context === 'am') hour = h % 12;
      else if (context === 'pm') hour = h < 12 ? h + 12 : h;
      else {
        hour = h >= 1 && h <= 7 ? h + 12 : h;
        if (h === 6 || h === 7 || h === 8) guesses.push(`Read as ${fmtTime(`${pad(hour)}:${pad(mins)}`)}. AM or PM wasn't said.`);
      }
    }
    return `${pad(hour % 24)}:${pad(mins)}`;
  };
  const add = (time, at, extra = {}) => found.push({ time, at, issues: [], ...extra });

  m.take(/\b(\d{1,2})(?::(\d{2}))?\s*(am|pm)?\s*(?:-|–|to|until|till)\s*(\d{1,2})(?::(\d{2}))?\s*(am|pm)\b/, (x) => {
    const endAp = x[6];
    let start = to24(Number(x[1]), Number(x[2] || 0), x[3] || endAp);
    const end = to24(Number(x[4]), Number(x[5] || 0), endAp);
    if (!x[3] && start > end) start = to24(Number(x[1]), Number(x[2] || 0), 'am');
    add(start, x.index, { endTime: end });
  });
  m.take(/\b(\d{1,2}):(\d{2})\s*(?:-|–|to)\s*(\d{1,2}):(\d{2})\b/, (x) => {
    add(to24(Number(x[1]), Number(x[2])), x.index, { endTime: to24(Number(x[3]), Number(x[4])) });
  });
  m.take(new RegExp(`\\b(half past|quarter past|quarter to)\\s+(${NUM})\\b`), (x) => {
    let h = num(x[2]);
    let mins = x[1] === 'half past' ? 30 : 15;
    if (x[1] === 'quarter to') { h = h - 1 || 12; mins = 45; }
    add(to24(h, mins), x.index);
  });
  m.take(new RegExp(`\\b(?:from )?(${Object.keys(NUM_WORDS).join('|')}) to (${Object.keys(NUM_WORDS).join('|')})\\b`), (x) => {
    add(to24(num(x[1]), 0), x.index, { endTime: to24(num(x[2]), 0) });
  });
  // Dictation often drops the colon: "4 15 pm", "415pm".
  m.take(/\b(1[0-2]|[1-9]) ?([0-5]\d)\s*(am|pm)\b/, (x) => add(to24(Number(x[1]), Number(x[2]), x[3]), x.index));
  m.take(/\b(\d{1,2}):(\d{2})\s*(am|pm)?\b/, (x) => {
    if (Number(x[1]) > 23 || Number(x[2]) > 59 || (x[1] === '1' && x[2] === '1')) return false;
    return add(to24(Number(x[1]), Number(x[2]), x[3]), x.index);
  });
  m.take(new RegExp(`\\b(${NUM})(?:[ -](thirty|fifteen|forty[- ]five))?\\s*(am|pm|o'?clock|in the morning|in the evening|in the afternoon)\\b`), (x) => {
    const mins = x[2] ? { thirty: 30, fifteen: 15 }[x[2]] ?? 45 : 0;
    const ap = x[3].startsWith('o') ? null : /morning/.test(x[3]) ? 'am' : /evening|afternoon/.test(x[3]) ? 'pm' : x[3];
    add(to24(num(x[1]), mins, ap), x.index);
  });
  m.take(new RegExp(`\\b(${Object.keys(NUM_WORDS).join('|')})[ -](thirty|fifteen|forty[- ]five)\\b`), (x) => {
    const mins = { thirty: 30, fifteen: 15 }[x[2]] ?? 45;
    add(to24(num(x[1]), mins), x.index);
  });
  m.take(/\b(noon|midday)\b/, (x) => add('12:00', x.index));
  m.take(/\bmidnight\b/, (x) => add('23:59', x.index, { issues: [{ code: 'assumed_time', msg: '"Midnight" read as 11:59 PM.' }] }));
  const lead = bare ? '(?:(?:at|around|about|to|by|before)\\s+)?' : '(?:at|around|about|by|before|maybe|think)\\s+';
  m.take(new RegExp(`\\b${lead}(${NUM})(?:-?ish)?\\b(?!\\s*(?::|st\\b|nd\\b|rd\\b|th\\b|/|%|points|pts|days?|weeks?|of\\b|people|more))`), (x) => {
    const h = num(x[1]);
    if (!h || h > 23) return false;
    return add(to24(h, 0), x.index, /-?ish/.test(x[0]) ? { issues: [{ code: 'assumed_time', msg: 'You said "ish". Check the time.' }] } : {});
  });
  m.take(new RegExp(`\\b(${NUM})-?ish\\b`), (x) => add(to24(num(x[1]), 0), x.index, { issues: [{ code: 'assumed_time', msg: 'You said "ish". Check the time.' }] }));
  if (!found.length) {
    m.take(/\b(eod|cob|end of (?:the )?day|close of business)\b/, (x) => add('17:00', x.index, {
      issues: [{ code: 'assumed_time', msg: '"End of day" read as 5:00 PM. Change it if you meant midnight.' }],
    }));
  } else {
    m.take(/\b(eod|cob|end of (?:the )?day|close of business)\b/, () => true);
  }
  let vague = null;
  m.take(/\b(?:in the |this )?(morning|afternoon|evening|night|lunchtime|tonight)\b|\bfirst thing\b/, (x) => {
    vague = x[1] === 'tonight' ? 'night' : x[1] || 'morning';
    return true;
  });
  // "1:1" is a meeting name, never a time.

  found.sort((a, b) => a.at - b.at);
  const first = found[0];
  const issues = first ? [...first.issues] : [];
  if (first && guesses.length) issues.push({ code: 'assumed_time', msg: guesses[0] });
  return { time: first?.time || null, endTime: first?.endTime || null, vague: first ? null : vague, issues, spans: m.spans, masked: m.work };
}
