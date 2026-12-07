// Decides which group a commitment belongs to, and says why. Order of trust:
// 1 your past corrections, 2 your keywords and courses, 3 the source, 4 built-in word lists, else "Not sure".

export const DEFAULT_AREAS = [
  { id: 'work', name: 'Work', keywords: [] },
  { id: 'school', name: 'School', keywords: [] },
  { id: 'projects', name: 'Projects', keywords: [] },
  { id: 'personal', name: 'Personal', keywords: [] },
];
export const DEFAULT_TYPES = [
  { id: 'assignment', name: 'Assignment', keywords: [] },
  { id: 'meeting', name: 'Meeting or class', keywords: [] },
  { id: 'appointment', name: 'Appointment', keywords: [] },
  { id: 'errand', name: 'Errand', keywords: [] },
  { id: 'todo', name: 'To-do', keywords: [] },
];

const BUILTIN = {
  work: ['work meeting', 'work', 'manager', 'standup', 'stand-up', 'sprint', 'client', 'shift', '1:1', 'retro', 'deploy', 'supervisor', 'office hours', 'ga', 'team meeting', 'invoice', 'budget', 'boss', 'on-call', 'design review', 'deliverable', 'quarterly', 'team'],
  school: ['assignment', 'assessment', 'classwork', 'coursework', 'homework', 'hw', 'quiz', 'exam', 'midterm', 'final exam', 'lecture', 'class', 'course', 'professor', 'prof', 'study group', 'syllabus', 'reading', 'lab', 'proposal', 'milestone', 'slides', 'peer review', 'peer group', 'peer critique', 'write-up', 'extension', 'advisor', 'capstone', 'scholarship', 'seminar', 'thesis', 'semester', 'teammate evaluation', 'final presentation', 'self assessment', 'discussion post', 'case study', 'career fair'],
  projects: ['side project', 'hackathon', 'portfolio', 'ugc', 'wireframe', 'figma', 'project sync', 'checkout flow', 'github'],
  personal: ['for a run', 'go running', 'going running', 'jog', 'jogging', 'morning run', 'evening run', 'workout', 'exercise', 'yoga', 'swim', 'swimming', 'hike', 'a walk', 'cooking', 'dentist', 'doctor', 'rent', 'mom', 'dad', 'groceries', 'grocery', 'parcel', 'package', 'amazon', 'laundry', 'gym', 'bank', 'wifi', 'electricity', 'bill', 'payment', 'birthday', 'flight', 'pharmacy', 'dinner', 'lunch', 'drinks', 'coffee', 'car', 'apartment', 'haircut', 'visa', 'shopping', 'cousin', 'movie', 'appointment'],
};
// These mean School unless you say otherwise ("work assignment", "for work").
const STRONG_SCHOOL = /\b(?:assignments?|assessments?|home ?work|class ?work|course ?work)\b/i;
const SAID_AS = { work: ['work', 'the office', 'my job', 'office', 'job'], school: ['school', 'class', 'college', 'uni'], personal: ['personal', 'myself', 'home'], projects: [] };

/** "Work out" is exercise and "class work" is coursework: neither is about your job. */
const joinCompounds = (text) => text.replace(/\bwork(?:ing|ed)?[ -]out\b/gi, 'workout').replace(/\b(home|class|course)[ -]work\b/gi, '$1work');

/** Did you name the area yourself? */
function saidArea(text, areas) {
  for (const a of areas) {
    for (const word of new Set([a.name.toLowerCase(), ...(SAID_AS[a.id] || [])])) {
      const w = esc(word);
      const m = text.match(new RegExp(`\\b(?:for|at) (?:my |the )?${w}\\b(?! (?:meeting|course|class|project))|\\b${w} (?:assignment|assessment|task|homework|coursework)s?\\b`, 'i'));
      if (m) return { area: a.id, phrase: m[0].toLowerCase() };
    }
  }
  return null;
}

const PATTERN_SCHOOL = /\b(?:hw\s?\d\w*|p[1-9]\b|lab \d|quiz \d|[a-z]{2,4}\s?\d{3}\b)/i;

const TYPE_WORDS = {
  errand: ['return', 'pick up', 'drop off', 'buy', 'groceries', 'grocery', 'parcel', 'parcels', 'package', 'laundry', 'shopping', 'renew', 'pay'],
  appointment: ['appointment', 'dentist', 'doctor', 'haircut', 'visa interview'],
  strongMeeting: ['meeting', 'meet', 'meeting with', 'standup', 'stand-up', 'class', 'lecture', 'office hours', '1:1', 'seminar', 'sync', 'retro', 'study group', 'check-in', 'sprint planning', 'orientation'],
  assignment: ['assignment', 'homework', 'hw', 'quiz', 'exam', 'midterm', 'submit', 'report', 'proposal', 'milestone', 'lab', 'essay', 'paper', 'assessment', 'classwork', 'coursework', 'class work', 'course work', 'apply', 'application', 'deadline', 'write-up', 'slides', 'project', 'evaluation', 'critique', 'reflection', 'discussion post', 'reading', 'self assessment'],
  meeting: ['lunch', 'dinner', 'drinks', 'coffee', 'call', 'interview', 'interviews', 'review', 'demo', 'planning', 'session', 'talking', 'prep', 'fest', 'night'],
};

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
export const hasWord = (text, word) => word.trim() !== '' && new RegExp(`(?<![a-z0-9])${esc(word.trim().toLowerCase())}(?:s|es)?(?![a-z0-9])`).test(text.toLowerCase());
const firstHit = (text, words) => words.find((w) => hasWord(text, w)) || null;
export const memoryKey = (title) => (title || '').toLowerCase().replace(/\b(?:the|a|an|my|these|this|that)\b/g, ' ').replace(/[^a-z0-9 ]/g, ' ').replace(/\s+/g, ' ').trim();
/** The ways a course can be mentioned: its name, your keywords, its initials, its first two words. */
export function courseKeys(course) {
  const keys = [course.name, ...(course.keywords || [])].filter(Boolean);
  const parts = course.name.trim().split(/\s+/);
  if (parts.length >= 3) keys.push(parts.map((p) => p[0]).join('').toUpperCase(), parts.slice(0, 2).join(' '));
  return keys;
}

/** Speech often writes "H C I" or "p 4". Put them back together before reading the sentence. */
export function tidySpoken(text, courses = []) {
  let out = String(text).replace(/\b(p|hw)[ \t]+(\d{1,2})\b(?![:/])/gi, (m, a, n) => `${a.toUpperCase()}${n}`);
  for (const course of courses) {
    for (const key of courseKeys(course)) {
      if (!/^[a-z]{2,6}$/i.test(key)) continue;
      out = out.replace(new RegExp(`\\b${[...key].join('[. ]{1,2}')}\\b\\.?`, 'gi'), key.toUpperCase());
    }
  }
  return out;
}

const titleCase = (s) => s.replace(/\b[a-z]/g, (c) => c.toUpperCase());

export function findCourse(text, courses = []) {
  for (const c of courses) {
    const keys = courseKeys(c);
    const hit = firstHit(text, keys);
    if (hit) return { name: c.name, area: c.area || 'school', word: hit, yours: true };
  }
  const code = text.match(/\b(CS|ITM|ECE|CSP|MATH|MAS|BUS|COM|STAT|CHEM|PHYS|BIO)\s?(\d{3})\b/i);
  if (code) return { name: `${code[1].toUpperCase()} ${code[2]}`, area: 'school', word: code[0], yours: false };
  const named = text.match(/\bfor (?:the |my )?([a-z][a-z &]{2,40}?) (?:course|class)\b/i);
  if (named) return { name: titleCase(named[1].trim()), area: 'school', word: named[0], yours: false };
  return null;
}

function pickType(item, text, config, sourceKind) {
  for (const t of config.types) {
    const hit = firstHit(text, t.keywords || []);
    if (hit) return { type: t.id, reason: `your keyword "${hit}"` };
  }
  const timed = Boolean(item.time);
  let hit;
  if ((hit = firstHit(text, TYPE_WORDS.appointment))) return { type: 'appointment', reason: `"${hit}"` };
  if ((hit = firstHit(text, TYPE_WORDS.strongMeeting))) return { type: 'meeting', reason: `"${hit}"` };
  if (/\bproject sync\b/i.test(text)) return { type: 'meeting', reason: '"sync"' };
  if ((hit = firstHit(text, TYPE_WORDS.errand))) return { type: 'errand', reason: `"${hit}"` };
  if ((hit = firstHit(text, TYPE_WORDS.assignment))) return { type: 'assignment', reason: `"${hit}"` };
  if (PATTERN_SCHOOL.test(text) && /\b(?:hw|p\d)/i.test(text)) return { type: 'assignment', reason: 'looks like an assignment number' };
  if (timed && !item.deadline && (hit = firstHit(text, TYPE_WORDS.meeting))) return { type: 'meeting', reason: `"${hit}" at a set time` };
  if (sourceKind === 'calendar' && timed) return { type: 'meeting', reason: 'timed calendar entry' };
  if (sourceKind === 'lms') return { type: 'assignment', reason: 'came from your course site' };
  return { type: 'todo', reason: 'no type word found' };
}

/**
 * classify(item, config, {sourceKind, sourceArea, sourceName})
 * item: {title, raw, note, time, deadline}
 */
export function classify(item, config, ctx = {}) {
  const title = item.title || '';
  const raw = item.raw || title;
  const note = item.note || '';
  const areaName = (id) => config.areas.find((a) => a.id === id)?.name || id;
  const exists = (id) => config.areas.some((a) => a.id === id);

  const course = findCourse(title, config.courses) || findCourse(raw.replace(note, ''), config.courses) || findCourse(note, config.courses);
  const remembered = config.memory?.[memoryKey(title)];

  const userHits = [];
  for (const a of config.areas) {
    const hit = firstHit(`${title} ${raw.replace(note, '')}`, a.keywords || []);
    if (hit) userHits.push({ area: a.id, word: hit, reason: `your keyword "${hit}"` });
  }
  if (course?.yours) userHits.push({ area: course.area, word: course.word, reason: `your course "${course.name}"` });

  const builtinIn = (text) => {
    const hits = [];
    text = joinCompounds(text);
    for (const [area, words] of Object.entries(BUILTIN)) {
      const hit = firstHit(text, words);
      if (hit) hits.push({ area, word: hit, reason: `the word "${hit}"` });
    }
    const code = text.match(PATTERN_SCHOOL);
    if (code && !hits.some((h) => h.area === 'school')) hits.push({ area: 'school', word: code[0], reason: `"${code[0]}" looks like coursework` });
    return hits.filter((h) => exists(h.area));
  };
  let builtin = builtinIn(title);
  if (!builtin.length) builtin = builtinIn(raw.replace(note, ''));
  if (!builtin.length && course) builtin = [{ area: course.area, word: course.word, reason: `course "${course.name}"` }];
  if (!builtin.length && note) builtin = builtinIn(note);
  // "work meeting" is a stronger signal than a stray word; "appointment" alone yields to others.
  if (builtin.length > 1) builtin = builtin.filter((h) => h.word !== 'appointment' && h.word !== 'team' && h.word !== 'work').concat([]).length
    ? builtin.filter((h) => h.word !== 'appointment' && h.word !== 'team') : builtin;

  const own = `${title} ${raw.replace(note, '')}`;
  const said = saidArea(own, config.areas);
  const strong = own.match(STRONG_SCHOOL);

  let area = null;
  let areaReason = 'No known word. Pick one.';
  let conflict = [];
  if (remembered?.area && exists(remembered.area)) {
    area = remembered.area;
    areaReason = 'You chose this before';
  } else if (said) {
    area = said.area;
    areaReason = `You said "${said.phrase}"`;
  } else if (userHits.length) {
    area = userHits[userHits.length - 1].area;
    areaReason = `Matched ${userHits[userHits.length - 1].reason}`;
    conflict = [...userHits, ...builtinIn(title)].filter((h) => h.area !== area);
  } else if (ctx.sourceArea && exists(ctx.sourceArea)) {
    area = ctx.sourceArea;
    areaReason = `Came from ${ctx.sourceName}`;
  } else if (strong && exists('school')) {
    area = 'school';
    areaReason = `Matched the word "${strong[0].toLowerCase()}"`;
  } else if (builtin.length) {
    area = builtin[0].area;
    areaReason = `Matched ${builtin[0].reason}`;
    conflict = builtin.filter((h) => h.area !== area);
  }
  conflict = conflict.filter((h, i, all) => all.findIndex((o) => o.area === h.area) === i)
    .map((h) => ({ area: h.area, name: areaName(h.area), word: h.word }));

  const type = remembered?.type && config.types.some((t) => t.id === remembered.type)
    ? { type: remembered.type, reason: 'you chose this before' }
    : pickType(item, joinCompounds(title), config, ctx.sourceKind);

  const labels = (config.labels || []).filter((l) => firstHit(`${title} ${raw}`, [l.name, ...(l.keywords || [])])).map((l) => l.id);
  for (const l of remembered?.labels || []) if (!labels.includes(l)) labels.push(l);

  return { area, areaReason, conflict, type: type.type, typeReason: type.reason, course: course?.name || null, labels };
}
