// Reads calendar screenshots: month grids, week grids and simple lists.
// The caller supplies `ocr(canvas, psm)`, which returns { words, lines } with boxes. Nothing leaves the computer.
import { findDate, findTime, iso, fromISO, addDays, fmtDate } from './dates.js';

const WD = ['monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday', 'sunday'];
const MONTHS = ['january', 'february', 'march', 'april', 'may', 'june', 'july', 'august', 'september', 'october', 'november', 'december'];
const median = (a) => { const s = [...a].sort((x, y) => x - y); return s[Math.floor(s.length / 2)]; };

const wdOf = (t) => {
  const s = t.toLowerCase().replace(/[^a-z]/g, '');
  const i = WD.findIndex((w) => s === w || s === w.slice(0, 3));
  return i >= 0 ? i : null;
};

function makeCanvas(w, h) {
  const c = document.createElement('canvas');
  c.width = Math.max(1, Math.round(w));
  c.height = Math.max(1, Math.round(h));
  return c;
}

/** Bring small screenshots up to a size the reader copes with. */
export function toWorkingCanvas(image) {
  const w = image.naturalWidth || image.videoWidth || image.width;
  const h = image.naturalHeight || image.videoHeight || image.height;
  let s = 1;
  if (w < 2000) s = Math.min(2400 / w, 3);
  if (w > 3400) s = 3000 / w;
  const c = makeCanvas(w * s, h * s);
  const g = c.getContext('2d', { willReadFrequently: true });
  g.fillStyle = '#fff';
  g.fillRect(0, 0, c.width, c.height);
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, c.width, c.height);
  return c;
}

function grayscale(canvas) {
  const { data, width, height } = canvas.getContext('2d', { willReadFrequently: true }).getImageData(0, 0, canvas.width, canvas.height);
  const out = new Uint8ClampedArray(width * height);
  for (let i = 0, p = 0; i < out.length; i += 1, p += 4) out[i] = (data[p] * 299 + data[p + 1] * 587 + data[p + 2] * 114) / 1000;
  return { px: out, width, height };
}

function cropGray(img, x0, y0, x1, y1) {
  const xa = Math.max(0, Math.floor(x0));
  const ya = Math.max(0, Math.floor(y0));
  const xb = Math.min(img.width, Math.ceil(x1));
  const yb = Math.min(img.height, Math.ceil(y1));
  const width = Math.max(1, xb - xa);
  const height = Math.max(1, yb - ya);
  const px = new Uint8ClampedArray(width * height);
  for (let y = 0; y < height; y += 1) px.set(img.px.subarray((ya + y) * img.width + xa, (ya + y) * img.width + xa + width), y * width);
  return { px, width, height };
}

/** White text on a coloured chip becomes dark text on white. */
function fixChips({ px, width, height }) {
  const darkRow = (y) => {
    let dark = 0;
    let n = 0;
    for (let x = 0; x < width; x += 3) { n += 1; if (px[y * width + x] < 185) dark += 1; }
    return dark / n > 0.55;
  };
  let y = 0;
  while (y < height) {
    if (!darkRow(y)) { y += 1; continue; }
    let y2 = y;
    while (y2 < height && darkRow(y2)) y2 += 1;
    if (y2 - y > 12) {
      const sample = [];
      for (let yy = y; yy < y2; yy += 1) for (let x = 0; x < width; x += 3) sample.push(px[yy * width + x]);
      const mid = (median(sample) + 255) / 2;
      for (let i = y * width; i < y2 * width; i += 1) px[i] = px[i] > mid ? 0 : 255;
    }
    y = y2;
  }
}

/** Remove box borders so they aren't read as letters. */
function removeLines({ px, width, height }) {
  const T = 215;
  const kill = [];
  for (let y = 0; y < height; y += 1) {
    let x = 0;
    while (x < width) {
      if (px[y * width + x] >= T) { x += 1; continue; }
      let x2 = x;
      while (x2 < width && px[y * width + x2] < T) x2 += 1;
      const mid = Math.floor((x + x2) / 2);
      const thin = y + 4 >= height || px[Math.min(height - 1, y + 4) * width + mid] >= T || px[Math.max(0, y - 4) * width + mid] >= T;
      if (x2 - x > width * 0.45 && thin) for (let i = x; i < x2; i += 1) kill.push(y * width + i);
      x = x2;
    }
  }
  for (let x = 0; x < width; x += 1) {
    let y = 0;
    while (y < height) {
      if (px[y * width + x] >= T) { y += 1; continue; }
      let y2 = y;
      while (y2 < height && px[y2 * width + x] < T) y2 += 1;
      const mid = Math.floor((y + y2) / 2);
      const thin = x + 4 >= width || px[mid * width + Math.min(width - 1, x + 4)] >= T || px[mid * width + Math.max(0, x - 4)] >= T;
      if (y2 - y > width * 0.11 && thin) for (let i = y; i < y2; i += 1) kill.push(i * width + x);
      y = y2;
    }
  }
  for (const i of kill) px[i] = 255;
}

const inkShare = ({ px }) => { let n = 0; for (const v of px) if (v < 180) n += 1; return n / px.length; };

function grayToCanvas({ px, width, height }, scale) {
  const small = makeCanvas(width, height);
  const g = small.getContext('2d');
  const data = g.createImageData(width, height);
  for (let i = 0, p = 0; i < px.length; i += 1, p += 4) { data.data[p] = data.data[p + 1] = data.data[p + 2] = px[i]; data.data[p + 3] = 255; }
  g.putImageData(data, 0, 0);
  // A white margin helps the reader with text that touches the edge.
  const big = makeCanvas(width * scale + 24, height * scale + 24);
  const bg = big.getContext('2d');
  bg.fillStyle = '#fff';
  bg.fillRect(0, 0, big.width, big.height);
  bg.imageSmoothingQuality = 'high';
  bg.drawImage(small, 12, 12, width * scale, height * scale);
  return big;
}

/* ---------- one line of a calendar cell ---------- */

const TIME_AT_START = /^(\d{1,2})(?::(\d{2}))?\s*([ap]\.?m\.?)?(?=\s|$)/i;

/** Calendar icons and chip edges come out as short junk words before the real text. */
function isIconJunk(word) {
  const t = word.text;
  if (/\d{1,2}:\d{2}|\d{1,2}[ap]m/i.test(t) || /^[A-Za-z]{2,}\d*[a-z]?:$/.test(t)) return false;
  if (/[\[\]=@&?|©®»«{}<>*#_~^+\\°¢£€§¥•]/.test(t)) return true;
  if (/^[^A-Za-z0-9(]+$/.test(t) || /^[^\dAaI]$/.test(t)) return true;
  if (/^[A-Z]\d{1,2}$/.test(t) && word.confidence < 80) return true;
  return t.length <= 2 && word.confidence < 65 && !/^(a|an|to|my|hw|cs|ta|pm|am|go|do)$/i.test(t);
}

export function withoutIcons(line) {
  const words = [...(line.words || [])];
  if (!words.length) return line;
  while (words.length > 1 && isIconJunk(words[0])) words.shift();
  // The right edge of the last real word, so a box border doesn't count as a cut-off title.
  const real = words.filter((w) => /[A-Za-z0-9]{2}|\.\./.test(w.text));
  const textRight = real.length ? real[real.length - 1].x1 : line.x1;
  return { ...line, textRight, words, text: words.map((w) => w.text).join(' '), confidence: words.reduce((n, w) => n + w.confidence, 0) / words.length };
}

export function cleanLine(text) {
  let t = text.replace(/[‘’]/g, "'").trim().replace(/^[^A-Za-z0-9(]+/, '');
  const truncated = /(\.{2,}|…)\s*[|;:\]\)]*\s*$/.test(t);
  t = t.replace(/[\s|;:\]\[.…-]+$/, '').trim();
  if (!t.includes('(')) t = t.replace(/\s*\)+$/, '');
  t = t.replace(/\s*\($/, '');
  let time = null;
  const m = t.match(TIME_AT_START);
  if (m && (m[2] || m[3])) {
    let h = Number(m[1]);
    const ap = m[3]?.toLowerCase().replace(/\./g, '');
    if (ap) h = (h % 12) + (ap === 'pm' ? 12 : 0);
    if (h < 24) {
      time = `${String(h).padStart(2, '0')}:${m[2] || '00'}`;
      t = t.slice(m[0].length).trim().replace(/^[-–|]\s*/, '');
    }
  }
  // Common misreadings in course titles.
  t = t.replace(/\bHWO(?=[a-z]?\b)/g, 'HW0').replace(/^cs\b/, 'CS').replace(/^[a-z](?=[a-z])/, (c) => c.toUpperCase());
  return { title: t, time, truncated };
}

/* ---------- month grid ---------- */

function findWeekdayHeader(words) {
  const cands = words.map((w) => ({ ...w, wd: wdOf(w.text) })).filter((w) => w.wd !== null);
  let best = [];
  for (const w of cands) {
    const row = cands.filter((o) => Math.abs(o.y0 - w.y0) < 20);
    if (row.length > best.length) best = row;
  }
  return best.sort((a, b) => a.x0 - b.x0);
}

function findMonthTitle(words, headerY, left, right) {
  let best = null;
  for (const w of words) {
    const s = w.text.toLowerCase().replace(/[^a-z]/g, '');
    const month = MONTHS.indexOf(s);
    if (month < 0 || w.y0 >= headerY) continue;
    const year = words.find((v) => /^20\d\d$/.test(v.text) && Math.abs(v.y0 - w.y0) < 20 && v.x0 - w.x1 > -5 && v.x0 - w.x1 < 90);
    if (!year) continue;
    const dist = headerY - w.y0 + (w.x0 > left - 100 && w.x0 < right ? 0 : 5000);
    if (!best || dist < best.dist) best = { month, year: Number(year.text), dist };
  }
  return best;
}

async function readMonth({ gray, words, header, ocr, today, onProgress }) {
  const centres = header.map((w) => (w.x0 + w.x1) / 2);
  const widths = [];
  for (let i = 0; i + 1 < centres.length; i += 1) widths.push((centres[i + 1] - centres[i]) / (((header[i + 1].wd - header[i].wd + 7) % 7) || 7));
  const cw = median(widths);
  const left = centres[0] - cw / 2;
  const firstWd = header[0].wd;
  const headerY = median(header.map((w) => w.y0));
  let titled = findMonthTitle(words, headerY, left, left + cw * 7);
  const guessedMonth = !titled;
  if (!titled) titled = { month: fromISO(today).getMonth(), year: fromISO(today).getFullYear() };

  const nums = [];
  for (const w of words) {
    if (!/^\d{1,2}$/.test(w.text) || w.y0 <= headerY + 10) continue;
    const n = Number(w.text);
    const col = Math.floor(((w.x0 + w.x1) / 2 - left) / cw);
    if (n >= 1 && n <= 31 && col >= 0 && col < 7) nums.push({ y: w.y0, h: w.y1 - w.y0, col, n });
  }
  nums.sort((a, b) => a.y - b.y);
  const clusters = [];
  for (const n of nums) {
    const last = clusters[clusters.length - 1];
    if (last && n.y - last[last.length - 1].y < 10) last.push(n); else clusters.push([n]);
  }
  const rowYs = clusters.filter((c) => c.length >= 2).map((c) => median(c.map((n) => n.y)));
  if (!rowYs.length) return null;
  const gaps = rowYs.slice(1).map((y, i) => y - rowYs[i]).filter((g) => g > cw * 0.3);
  const spacing = gaps.length ? Math.min(...gaps) : cw;
  const rows = [rowYs[0]];
  for (const y of rowYs.slice(1)) {
    const last = rows[rows.length - 1];
    const k = Math.round((y - last) / spacing);
    if (k < 1 || k > 2 || Math.abs(y - last - k * spacing) > spacing * 0.15) continue;
    for (let j = 1; j <= k; j += 1) rows.push(last + ((y - last) * j) / k);
  }
  while (rows[0] - spacing > headerY + 5) rows.unshift(rows[0] - spacing);

  const first = new Date(titled.year, titled.month, 1, 12);
  const firstIdx = (first.getDay() + 6) % 7;
  let start = addDays(iso(first), -((firstIdx - firstWd + 7) % 7));
  const score = (offset) => nums.reduce((total, num) => {
    const r = rows.findIndex((y) => Math.abs(y - num.y) < 12);
    if (r < 0) return total;
    return total + (fromISO(addDays(start, 7 * (r + offset) + num.col)).getDate() === num.n ? 1 : 0);
  }, 0);
  const offsets = [0, -1, 1, -2, 2, -3, 3, -4, 4, -5, 5];
  const offset = offsets.reduce((best, o) => (score(o) > score(best) ? o : best), 0);
  start = addDays(start, 7 * offset);

  const digit = median(nums.map((n) => n.h));
  const items = [];
  let hidden = 0;
  const cells = [];
  rows.forEach((ry, r) => {
    for (let c = 0; c < 7; c += 1) {
      const cell = cropGray(gray, left + c * cw + 6, ry + digit + 5, left + (c + 1) * cw - 6, Math.min(ry + spacing - 8, gray.height));
      if (cell.height > 10 && inkShare(cell) >= 0.004) cells.push({ cell, date: addDays(start, r * 7 + c) });
    }
  });
  let done = 0;
  for (const { cell, date } of cells) {
    fixChips(cell);
    removeLines(cell);
    const canvas = grayToCanvas(cell, 2);
    const { lines } = await ocr(canvas, '6');
    for (const raw of lines) {
      const line = withoutIcons(raw);
      const text = line.text.trim();
      const more = text.match(/(\d+)\s*more\b/i);
      if (more) { hidden += Number(more[1]); continue; }
      if (line.confidence < 55 || (text.match(/[A-Za-z]/g) || []).length < 2) continue;
      const parsed = cleanLine(text);
      if ((parsed.title.match(/[A-Za-z]/g) || []).length < 2) continue;
      items.push({
        ...parsed,
        date,
        truncated: parsed.truncated || (line.textRight ?? line.x1) > canvas.width - 40,
        lowConfidence: line.confidence < 65,
      });
    }
    done += 1;
    onProgress?.(0.45 + 0.55 * (done / cells.length), 'Reading each day');
  }

  const end = addDays(start, rows.length * 7 - 1);
  const lastOfMonth = iso(new Date(titled.year, titled.month + 1, 0, 12));
  const notes = [];
  if (end < lastOfMonth) notes.push(`The picture stops at ${fmtDate(end, today, { relative: false })}, before the month ends.`);
  if (hidden) notes.push(`${hidden} item(s) are hidden behind "more".`);
  if (items.some((i) => i.truncated)) notes.push('Some titles are cut off.');
  if (guessedMonth) notes.push('No month title was found, so this month was assumed.');
  return { layout: 'month', items, range: { from: start, to: end }, label: `${MONTHS[titled.month].replace(/^./, (c) => c.toUpperCase())} ${titled.year}`, notes };
}

/* ---------- week grid ("Mon 16  Tue 17 ...") ---------- */

function findWeekHeader(words) {
  const heads = [];
  for (const w of words) {
    const wd = wdOf(w.text);
    if (wd === null) continue;
    const num = words.find((v) => /^\d{1,2}$/.test(v.text) && Math.abs(v.y0 - w.y0) < 15 && v.x0 - w.x1 > -2 && v.x0 - w.x1 < 40);
    if (num) heads.push({ ...w, wd, day: Number(num.text) });
  }
  let best = [];
  for (const h of heads) {
    const row = heads.filter((o) => Math.abs(o.y0 - h.y0) < 20);
    if (row.length > best.length) best = row;
  }
  return best.sort((a, b) => a.x0 - b.x0);
}

async function readWeek({ gray, words, header, ocr, today, onProgress }) {
  const steps = header.slice(1).map((h, i) => (h.x0 - header[i].x0) / (((h.wd - header[i].wd + 7) % 7) || 7));
  const cw = median(steps);
  const headerY = median(header.map((w) => w.y1));
  const title = words.filter((w) => w.y0 < headerY - 20).map((w) => w.text).join(' ');
  const month = MONTHS.findIndex((m) => new RegExp(`\\b${m.slice(0, 3)}`, 'i').test(title));
  const year = Number(title.match(/\b20\d\d\b/)?.[0] || fromISO(today).getFullYear());
  const baseMonth = month >= 0 ? month : fromISO(today).getMonth();
  const items = [];
  let rolled = 0;
  let previousDay = 0;
  for (let i = 0; i < header.length; i += 1) {
    const h = header[i];
    if (h.day < previousDay) rolled += 1;
    previousDay = h.day;
    const date = iso(new Date(year, baseMonth + rolled, h.day, 12));
    const column = cropGray(gray, h.x0 - cw * 0.04, headerY + 8, h.x0 + cw * 0.94, gray.height);
    fixChips(column);
    removeLines(column);
    const { lines } = await ocr(grayToCanvas(column, 1.5), '11');
    let pending = null;
    for (const raw of lines) {
      const line = withoutIcons(raw);
      const text = line.text.trim();
      if (line.confidence < 55 || !/[A-Za-z0-9]/.test(text)) continue;
      const range = text.match(/\d{1,2}(?::\d{2})?\s*(?:[ap]m)?\s*[-–]\s*\d{1,2}(?::\d{2})?\s*[ap]m/i);
      if (range && pending) {
        const t = findTime(range[0]);
        items.push({ ...pending, date, time: t.time, endTime: t.endTime });
        pending = null;
        continue;
      }
      const parsed = cleanLine(text);
      if ((parsed.title.match(/[A-Za-z]/g) || []).length < 2) continue;
      if (pending) items.push({ ...pending, date });
      pending = { ...parsed, lowConfidence: line.confidence < 65 };
    }
    if (pending) items.push({ ...pending, date });
    onProgress?.(0.45 + 0.55 * ((i + 1) / header.length), 'Reading each day');
  }
  if (!items.length) return null;
  const dates = header.map((_, i) => items[i]?.date).filter(Boolean);
  const all = items.map((i) => i.date).sort();
  return { layout: 'week', items, range: { from: all[0] || dates[0], to: all[all.length - 1] }, label: 'Week view', notes: month < 0 ? ['No month title was found, so this month was assumed.'] : [] };
}

/* ---------- lists (to-do lists, printed pages, photos) ---------- */

export function parseList(lines, today) {
  const items = [];
  let heading = null;
  let title = null;
  let course = null;
  let lastItem = null;
  const take = () => { const t = title; title = null; return t; };
  for (const raw of lines) {
    const line = withoutIcons(raw);
    const text = line.text.trim();
    if (line.confidence < 50 || (text.match(/[A-Za-z0-9]/g) || []).length < 2) continue;
    const meta = text.match(/\b([A-Z]{2,4}\s?\d{3})\b.*\b(?:pts|points)\b/);
    if (meta) { course = meta[1]; continue; }
    const date = findDate(text, today);
    const time = findTime(date.masked);
    const rest = cleanLine(time.masked.replace(/\u0001/g, ' ').replace(/\b(?:due|at|by|on)\b/gi, ' ').replace(/\s+/g, ' ').trim()).title;
    const hasText = (rest.match(/[A-Za-z]/g) || []).length >= 3;
    const low = line.confidence < 65;
    if (date.found && !hasText) {
      if (title) { lastItem = { title: take(), date: date.date, time: time.time, course, lowConfidence: low }; items.push(lastItem); course = null; }
      else heading = date.date;
    } else if (date.found) {
      if (title) { items.push({ title: take(), date: null, time: null, lowConfidence: low }); }
      lastItem = { title: rest, date: date.date, time: time.time, lowConfidence: low };
      items.push(lastItem);
    } else if (time.time && hasText && heading) {
      lastItem = { title: rest, date: heading, time: time.time, endTime: time.endTime, lowConfidence: low };
      items.push(lastItem);
    } else if (hasText) {
      if (title) items.push({ title, date: heading, time: null, lowConfidence: low });
      title = cleanLine(text).title;
    }
  }
  if (title) items.push({ title, date: heading, time: null });
  // A page heading such as "To Do" isn't a task.
  const noise = (t) => new Set(t.toLowerCase().replace(/[^a-z0-9]/g, '')).size < 3;
  return items.filter((i) => i.title && !noise(i.title) && !/^(to ?do|today|upcoming|tasks?|calendar|assignments?|agenda|schedule)$/i.test(i.title));
}

export async function readScreenshot(image, ocr, { today, onProgress } = {}) {
  const canvas = toWorkingCanvas(image);
  const gray = grayscale(canvas);
  onProgress?.(0.1, 'Finding the layout');
  const first = await ocr(canvas, '11');
  onProgress?.(0.4, 'Finding the layout');
  const monthHeader = findWeekdayHeader(first.words);
  const weekHeader = findWeekHeader(first.words);
  if (weekHeader.length >= 3) {
    const result = await readWeek({ gray, words: first.words, header: weekHeader, ocr, today, onProgress });
    if (result) return result;
  }
  if (monthHeader.length >= 5) {
    const result = await readMonth({ gray, words: first.words, header: monthHeader, ocr, today, onProgress });
    if (result) return result;
  }
  onProgress?.(0.6, 'Reading lines');
  const page = await ocr(canvas, '3');
  const items = parseList(page.lines, today);
  onProgress?.(1, 'Done');
  // A list only vouches for the dates it actually shows.
  const dates = items.map((i) => i.date).filter(Boolean).sort();
  const range = dates.length > 1 ? { from: dates[0], to: dates[dates.length - 1] } : null;
  return { layout: items.length ? 'list' : 'none', items, range, label: 'List', notes: [] };
}
