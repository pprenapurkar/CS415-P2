// Turns one spoken or typed "dump" into separate commitments. Rules only, no AI model.
import { findDate, findTime, addDays, todayISO } from './dates.js';

const VERBS = 'submit|send|email|call|pay|buy|finish|finalize|finalise|complete|return|apply|pick up|drop off|bring|schedule|book|renew|upload|post|read|review|write|prepare|study|meet|attend|take|get|do|fix|check|make|cancel|keep|register|enroll|print|clean|order';
const STARTER = [
  /^(?:i|we)(?:\s+(?:also|really|still|just))*\s+(?:have|need|should|must|got|gotta|want|am|will)\b/,
  /^i'(?:ve|m|ll)\b/,
  new RegExp(`^(?:${VERBS}|remind me|don'?t forget|remember to|gotta)\\b`),
  /^(?:my|the|there'?s|there is|a|an)\b.*\b(?:is|are|was|at|due|on)\b/,
  /^[\w' :&/-]{1,40}?\b(?:is|are) (?:due|on|at|today|tomorrow)\b/,
  /^[\w' :&/-]{1,40}?\bdue\b/,
  /^the day (?:before|after)/,
];
const CONTINUATION = /^(?:this is|this one|it'?s\b|it is|it needs|it should|that'?s|that is|that got|any ?time|before|by\b|due\b|because|so\b|like\b|which|i think|i guess|maybe|i keep|not urgent|low priority|high priority|urgent|no rush|preferably|ideally|if possible)/;
const STOPWORDS = new Set("i my we our me have has had need needs to a an the is are was be due on at by for and or also oh then so um uh okay ok alright it its it's this that these those in of with before after from around about maybe think sometime any anytime time thing first same late early too really just still low high priority urgent not no rush next week weeks day days morning afternoon evening night tonight today tomorrow noon eod am pm half past quarter ish like before afterwards".split(' '));

// A capital after "p.m." or "e.o.d." starts a new sentence, unless it only finishes the time
// ("2 p.m. Friday", "2 p.m. Dec 7", "2 p.m. CST").
const STILL_SAME = '(?:(?:Mon|Tue|Tues|Wed|Thu|Thur|Thurs|Fri|Sat|Sun)(?![a-z])|(?:Mon|Tues|Wednes|Thurs|Fri|Satur|Sun)day|(?:Jan(?:uary)?|Feb(?:ruary)?|Mar(?:ch)?|Apr(?:il)?|May|June?|July?|Aug(?:ust)?|Sep(?:t|tember)?|Oct(?:ober)?|Nov(?:ember)?|Dec(?:ember)?)\\.?\\s+\\d|(?:CT|CST|CDT|ET|EST|EDT|MT|PT|PST|PDT|UTC|GMT)(?![A-Za-z]))';
const DOTTED_THEN_NEW_SENTENCE = new RegExp(`\\b(?:([aApP])\\.\\s?[mM]|[eE]\\.[oO]\\.[dD])\\.(?=\\s+(?!${STILL_SAME})[A-Z])`, 'g');

export function normalize(text) {
  return String(text)
    .replace(/[‘’]/g, "'")
    .replace(/[“”]/g, '"')
    // "4 p.m. Pay rent": the last dot also ends the sentence, so keep it.
    .replace(DOTTED_THEN_NEW_SENTENCE, (m, half, eod) => `${half ? `${half}m` : 'EOD'}.`)
    .replace(/\b([ap])\.\s?m\.?/gi, '$1m')
    // The dot in "Dr. Lee" does not end a sentence.
    .replace(/\b(Dr|Mr|Mrs|Ms|Prof)\.(?=\s+[A-Z])/g, '$1')
    .replace(/\be\.o\.d\.?/gi, 'EOD')
    .replace(/,?\s*\b(?:um+|uh+|erm|hmm+|you know)\b,?/gi, ' ')
    .replace(/^\s*i would (?:also )?say (?:something |things )?like,?\s*/gi, '')
    .replace(/(^|[.!?]\s+)i would (?:also )?say (?:something |things )?like,?\s*/gi, '$1')
    .replace(/[ \t]+/g, ' ')
    .replace(/ ,/g, ',')
    .trim();
}

const contentWords = (piece, today) => {
  const d = findDate(piece, today);
  const t = findTime(d.masked);
  return (t.masked.replace(/\u0001/g, ' ').match(/[a-z0-9':]+/g) || [])
    .filter((w) => !STOPWORDS.has(w) && !/^\d+(?:st|nd|rd|th)?$/.test(w));
};
const hasWhen = (piece, today) => {
  const d = findDate(piece, today);
  const t = findTime(d.masked);
  return d.found || !!t.time;
};
const stripConnectors = (s) => s.replace(/^(?:(?:and|then|also|plus|oh|okay|ok|alright|so|but)\b[,\s]*)+/i, '').trim();
const startsNew = (body) => STARTER.some((re) => re.test(body.toLowerCase()));

const BREAKS = /,\s+|\s+(?=(?:and|then|plus|oh)\b)|(?<!\b(?:i|so|that|because|when|if|which|than|as|and|then|oh|we))\s+(?=also\b)|(?<!\b(?:so|that|because|when|if|which|than|as|and|then|oh|also))\s+(?=(?:i|we)(?:'ve|'m|'ll)?\s+(?:also\s+)?(?:have|need|should|must|got|gotta|want)\b)/gi;

function pieces(sentence) {
  const out = [];
  let last = 0;
  let sep = '';
  for (const m of sentence.matchAll(BREAKS)) {
    out.push({ text: sentence.slice(last, m.index), sep });
    sep = m[0].includes(',') ? ', ' : ' ';
    last = m.index + m[0].length;
  }
  out.push({ text: sentence.slice(last), sep });
  return out.filter((p) => p.text.trim());
}

/** Split a sentence into item-sized segments. */
function segments(sentence, today) {
  const segs = [];
  let prefix = '';
  for (const piece of pieces(sentence)) {
    const raw = piece.text.trim().replace(/[.,;!?]+$/, '');
    const body = stripConnectors(raw);
    const low = body.toLowerCase();
    if (!body) continue;
    const prev = segs[segs.length - 1];
    const join = (a, b) => `${a}${piece.sep || ' '}${b}`;
    const content = contentWords(low, today);
    const isNew = startsNew(body);
    if (/^for\s+[\w ]{1,30}$/i.test(body) && !isNew) { prefix = prefix ? `${prefix}, ${body}` : body; continue; }
    if (prev && !prefix && CONTINUATION.test(low) && !/^i (?:also )?(?:have|need)\b/.test(low)) { prev.text = join(prev.text, raw); continue; }
    if (!content.length && !isNew) {
      // "and then Thursday ..." opens the next item; a trailing "late Thursday afternoon" closes this one.
      const opens = /^(?:and\s+)?then\b|^oh\b/i.test(raw);
      if (prev && !prefix && !opens) prev.text = join(prev.text, raw);
      else prefix = prefix ? `${prefix}, ${body}` : body;
      continue;
    }
    const saidThen = /^(?:and\s+)?then\b/i.test(raw);
    const separate = !prev || prefix || isNew || saidThen || (hasWhen(low, today) && hasWhen(prev.text.toLowerCase(), today));
    if (separate) { segs.push({ text: prefix ? `${prefix}, ${body}` : body }); prefix = ''; }
    else prev.text = join(prev.text, raw);
  }
  if (prefix) {
    if (segs.length) segs[segs.length - 1].text += `, ${prefix}`;
    else segs.push({ text: prefix });
  }
  return segs;
}

const PRIORITY_LOW = /\b(?:this is (?:a )?|it'?s (?:a )?)?(?:low[- ]priority|not (?:that )?urgent|no rush)\b/i;
const PRIORITY_HIGH = /\b(?:this is (?:a )?|it'?s (?:a |very )?)?(?:high[- ]priority|top priority|very important|urgent|asap|as soon as possible)\b/i;
const PURPOSE = /[,\s]+\b(so that|so i|so we|so my|so he|so she|so they|so it)\b.*$/i;
const MOVED = /\b(?:got |was |has been |is )?(?:pushed|moved|rescheduled|bumped)(?: back| up)?\b/i;
const CORRECTION = /[,\s]*\b(?:wait,? no|no,? wait|actually,? no|sorry,? i mean|i mean)\b[,\s]*/i;

function maskedOut(text, spans) {
  const chars = [...text];
  for (const [a, b] of spans) for (let i = a; i < b; i += 1) chars[i] = ' ';
  return chars.join('');
}

const TRAILING = /\s*[,;:.-]*\s*\b(?:and|or|on|at|by|before|for|to|of|around|about|is|are|be|will be|the|due|maybe|like|in|from|a|an|too|also|afterwards|after|sometime|any ?time|but|then|that|with|this|next|my)\s*[,;:.-]*$/i;

export function makeTitle(text) {
  let t = ` ${text} `;
  t = t.replace(PRIORITY_LOW, ' ').replace(PRIORITY_HIGH, ' ');
  t = t.replace(/\bit'?s (?:worth )?\S+ (?:points|pts)\b/i, ' ');
  t = t.replace(/\bsame time\b/gi, ' ').replace(/\b(?:i think|i guess|i keep forgetting|any ?time|sometime|if possible|or so|next week)\b/gi, ' ');
  t = t.replace(/\b(?:is|are) due\b/gi, ' ').replace(/\bdue\b/gi, ' ');
  t = t.replace(/\s+/g, ' ').replace(/(?:\s*,\s*)+/g, ', ').trim().replace(/^[,;:.\s-]+|[,;:.\s-]+$/g, '');

  let topic = null;
  const lead = t.match(/^for ([\w ]{1,30}?),\s*/i);
  if (lead) { topic = lead[1]; t = t.slice(lead[0].length); }

  let before;
  do {
    before = t;
    t = stripConnectors(t)
      .replace(/^brain dump[,\s]*/i, '')
      .replace(/^(?:i|we)(?:'ve| have|'ll)?(?:\s+(?:also|really|still|just))*\s+(?:got to|got|have to|have|need to|need|should|must|gotta|want to|want|am going to|will)\s+/i, '')
      .replace(/^(?:i|we)'(?:ve got to|ve got|ve|ll|m going to|m)\s+/i, '')
      .replace(/^(?:have to|have|need to|got to|gotta|remember to|remind me to|don'?t forget (?:to |about )?)\s+/i, '')
      .replace(/^(?:there'?s|there is)\s+/i, '')
      .replace(/^(?:a|an|the|my|really|also)\s+/i, '')
      .replace(/^[,;:.\s-]+/, '');
    t = t.replace(/[,\s]*\b(?:that'?s|that is|which is|it'?s|it is)(?:\s+too)?\s*$/i, '').replace(/[,\s]+I$/i, '');
    t = t.replace(TRAILING, '').trim();
  } while (t !== before);
  t = t.replace(/\s+,/g, ',').replace(/,\s*$/, '');
  if (topic) t = t ? `${t} for ${topic}` : '';
  t = t.replace(/\bi\b/g, 'I');
  return t ? t.charAt(0).toUpperCase() + t.slice(1) : '';
}

export const isVagueTitle = (title) => !title || title.length < 2 || /^(?:a )?(?:thing|something|stuff|it|that|this|one|to ?do)$/i.test(title.trim());

function readWhen(text, today, { bare = false } = {}) {
  const date = findDate(text, today);
  const time = findTime(date.masked, { bare });
  return { date, time };
}

function parseSegment(segText, today, prev) {
  let text = segText.trim();
  const item = { title: '', date: null, time: null, endTime: null, vague: null, priority: 'normal', note: '', raw: segText.trim(), issues: [] };

  const purpose = text.match(PURPOSE);
  if (purpose && purpose.index > 8) {
    item.note = text.slice(purpose.index).replace(/^[,\s]+/, '');
    text = text.slice(0, purpose.index);
  }
  if (PRIORITY_LOW.test(text)) item.priority = 'low';
  else if (PRIORITY_HIGH.test(text)) item.priority = 'high';
  text = text.replace(PRIORITY_LOW, ' ').replace(PRIORITY_HIGH, ' ').replace(/\s+/g, ' ').trim();

  // Repeating items aren't supported: say so, and add only the next one.
  const repeats = /\b(?:every|each) (?=(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|day|week|morning|evening)\b)|\b(?:daily|weekly)\b/i;
  if (repeats.test(text)) {
    item.issues.push({ code: 'repeats', field: 'date', msg: 'Repeating items aren\u2019t supported yet. Only the next one is added.' });
    text = text.replace(repeats, ' ').replace(/\s+/g, ' ').trim();
  }

  let titleSource = text;
  let when;
  const moved = text.match(MOVED);
  if (moved) {
    item.moved = true;
    const head = text.slice(0, moved.index);
    let tail = text.slice(moved.index + moved[0].length);
    const named = tail.match(/,\s*(?:it'?s|it is|that'?s)\s+(?:the )?(.+)$/i);
    if (named) tail = tail.slice(0, named.index);
    const toAt = tail.search(/\bto\b(?![\s\S]*\bto\b)/i);
    const fromPart = toAt > 0 ? tail.slice(0, toAt) : '';
    const toPart = toAt >= 0 ? tail.slice(toAt + 2) : tail;
    const next = readWhen(toPart, today, { bare: true });
    const old = readWhen(`${head} ${fromPart}`, today, { bare: false });
    when = {
      date: next.date.found ? next.date : old.date,
      time: next.time.time ? next.time : old.time,
    };
    const headTitle = makeTitle(maskedOut(head, [...old.date.spans, ...old.time.spans].filter(([a]) => a < head.length)));
    titleSource = named ? named[1] : headTitle;
  } else {
    when = readWhen(text, today);
    titleSource = maskedOut(text, [...when.date.spans, ...when.time.spans]);
  }

  item.date = when.date.date;
  item.issues.push(...when.date.issues);
  item.time = when.time.time;
  item.endTime = when.time.endTime;
  item.vague = when.time.vague;
  item.issues.push(...when.time.issues);

  if (prev) {
    if (/\bsame time\b/i.test(text)) { item.time = prev.time; titleSource = titleSource.replace(/\bsame time\b/i, ' '); }
    const rel = text.match(/\b(?:the )?day (before|after)(?: that)?\b/i);
    if (rel && prev.date) {
      item.date = addDays(prev.date, rel[1].toLowerCase() === 'before' ? -1 : 1);
      titleSource = titleSource.replace(/\b(?:and )?(?:the )?day (?:before|after)(?: that)?\b/i, ' ');
    }
  }
  if (item.date === null && !item.time && !when.date.found && /\b(?:eod|end of (?:the )?day)\b/i.test(text)) item.date = today;
  if (item.time && !item.date && /\b(?:eod|end of (?:the )?day)\b/i.test(text)) item.date = today;
  if (item.vague && !item.time) {
    item.issues.push({ code: 'vague_time', msg: `You said "${item.vague}" without a clock time.` });
  }
  item.deadline = /\b(?:by|before|due|submit|deadline|eod)\b/i.test(segText);
  item.title = makeTitle(titleSource);
  return item;
}

const SKIP = [
  { re: /^(?:then )?(?:i'?m|that'?s|that is) (?:free|all|it|done)\b/i, why: null },
  { re: /^(?:please )?cancel\b|\bnot doing that\b|\bcancel(?:led)? the\b/i, why: 'Cancellations aren\'t handled. Delete the item from your plan yourself.' },
  { re: /^i (?:should|want to) (?:really )?(?:start )?(?:also )?.*\bmore$/i, why: 'Read as a wish, not a commitment.' },
];

/**
 * parseDump(text) -> { items, skipped:[{text, why}] }
 */
export function parseDump(text, { today = todayISO() } = {}) {
  const items = [];
  const skipped = [];
  const clean = normalize(text);
  const sentences = [];
  for (const s of clean.split(/(?<=[.!?;])\s+|\n+/)) {
    if (!s.trim()) continue;
    const prev = sentences[sentences.length - 1];
    // "This is low priority." / "Any time before Friday." belong to the sentence before.
    if (prev !== undefined && CONTINUATION.test(s.trim().toLowerCase())) sentences[sentences.length - 1] = `${prev.replace(/[.!?;]+$/, '')}, ${s.trim()}`;
    else sentences.push(s.trim());
  }
  for (const sentence of sentences) {
    const correction = sentence.match(CORRECTION);
    const main = correction ? sentence.slice(0, correction.index) : sentence;
    let prevInSentence = null;
    for (const seg of segments(main.replace(/[.!?;]+$/, ''), today)) {
      const skip = SKIP.find((s) => s.re.test(seg.text));
      if (skip) { if (skip.why) skipped.push({ text: seg.text, why: skip.why }); continue; }
      const item = parseSegment(seg.text, today, prevInSentence || (/\bsame time\b|\bday (?:before|after) that\b/i.test(seg.text) ? items[items.length - 1] : null));
      const actionable = item.date || item.time || item.vague
        || new RegExp(`\\b(?:need|have|got|gotta|must|should|${VERBS}|meeting|assignment|assessment|homework|class ?work|course ?work|quiz|exam|appointment|deadline|due|project|report|lecture|class|run|jog|walk|work ?out|exercise|yoga|swim|clean|cook|laundry|go (?:for|to)|hw ?\\d+|p\\d+)\\b`, 'i').test(seg.text);
      if (!actionable) { skipped.push({ text: seg.text, why: 'No date, time or action found.' }); continue; }
      if (!item.date && item.time && prevInSentence?.date) {
        item.date = prevInSentence.date;
        item.issues.push({ code: 'assumed_date', msg: 'Used the date from the item before it.' });
      }
      items.push(item);
      prevInSentence = item;
    }
    if (correction && items.length) {
      const fix = sentence.slice(correction.index + correction[0].length).replace(/[.!?;]+$/, '');
      const { date, time } = readWhen(fix, today, { bare: true });
      const last = items[items.length - 1];
      if (date.found) { last.date = date.date; last.issues = last.issues.filter((i) => !/date|weekday/.test(i.code)).concat(date.issues); }
      if (time.time) { last.time = time.time; last.issues = last.issues.filter((i) => !/time/.test(i.code)).concat(time.issues); }
      last.raw = `${last.raw}, ${sentence.slice(correction.index).replace(/^[,\s]+/, '')}`;
    }
  }
  for (const item of items) if (isVagueTitle(item.title)) { item.title = item.title || ''; }
  return { items, skipped };
}
