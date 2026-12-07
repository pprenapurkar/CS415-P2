// Scores the reader on the P2/P3 test sentences (written with AI help, small sets).
import fs from 'node:fs';
import { parseDump } from '../js/engine/parse.js';
import { classify, DEFAULT_AREAS, DEFAULT_TYPES } from '../js/engine/classify.js';

const here = new URL('./data/', import.meta.url);
const load = (f) => JSON.parse(fs.readFileSync(new URL(f, here)));
// Scored with no courses or keywords of your own: built-in word lists only.
const config = { areas: DEFAULT_AREAS, types: DEFAULT_TYPES, courses: [], labels: [], memory: {} };
const NAME = Object.fromEntries(DEFAULT_AREAS.map((a) => [a.id, a.name]));
const detail = process.argv.includes('--detail');

for (const [label, dumps, labels] of [['original-25', 'dumps.json', 'labels.json'], ['stress', 'stress_dumps.json', 'stress_labels.json'], ['held-out', 'heldout_dumps.json', 'heldout_labels.json']]) {
  const L = load(labels).labels;
  const n = { items: 0, found: 0, date: 0, time: 0, cat: 0, extra: 0 };
  const wrong = [];
  for (const d of load(dumps).dumps) {
    const lab = L[d.id];
    if (!lab) continue;
    const got = parseDump(d.text, { today: '2026-11-16' }).items.map((it) => {
      const c = classify(it, config);
      return { ...it, cat: c.area ? NAME[c.area] : null };
    });
    const used = new Set();
    for (const li of lab.items) {
      if (li.optional) continue;
      n.items += 1;
      const cands = got.map((e, i) => i).filter((i) => !used.has(i) && li.kw.some((k) => `${got[i].title} ${got[i].raw}`.toLowerCase().includes(k)));
      const best = cands.find((i) => got[i].title.toLowerCase().includes(li.kw[0]) && got[i].date === li.date) ?? cands.find((i) => got[i].date === li.date) ?? cands[0];
      if (best === undefined) { wrong.push([d.id, li.kw[0], 'MISSED']); continue; }
      used.add(best);
      n.found += 1;
      const e = got[best];
      const flagged = e.issues.length > 0;
      const dateOk = e.date === li.date || ((li.alt_date || []).includes(e.date) && flagged);
      const timeOk = e.time === li.time || ((li.alt_time || []).includes(e.time) && flagged);
      const catOk = li.cat === null ? e.cat === null : e.cat === li.cat || (li.alt_cat || []).includes(e.cat);
      n.date += dateOk; n.time += timeOk; n.cat += catOk;
      if (!dateOk) wrong.push([d.id, li.kw[0], 'date', e.date, li.date, e.title]);
      if (!timeOk) wrong.push([d.id, li.kw[0], 'time', e.time, li.time, e.title]);
      if (!catOk) wrong.push([d.id, li.kw[0], 'category', e.cat, li.cat, e.title]);
    }
    got.forEach((e, i) => { if (!used.has(i)) { n.extra += 1; wrong.push([d.id, 'EXTRA', e.title, e.date]); } });
  }
  const pct = (a) => `${Math.round((100 * a) / n.items)}%`;
  console.log(`${label}: items ${n.found}/${n.items} | date+time ${n.date + n.time}/${2 * n.items} (${Math.round((50 * (n.date + n.time)) / n.items)}%) | category ${n.cat}/${n.items} (${pct(n.cat)}) | extra items ${n.extra}`);
  if (detail) for (const w of wrong) console.log('   ', JSON.stringify(w));
}
