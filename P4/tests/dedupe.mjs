// Duplicate / change detection on the P3 case sets.
import fs from 'node:fs';
import { check } from '../js/engine/dedupe.js';
const load = (f) => JSON.parse(fs.readFileSync(new URL(`./data/${f}`, import.meta.url)));
const known = load('known_list.json');
const plan = [...known.canvas.map((i) => ({ id: i.id, title: i.title, course: i.course, date: i.date, time: i.time })),
  ...known.outlook.map((i) => ({ id: i.id, title: i.title, date: i.date, time: i.start }))];
for (const [label, file] of [['development', 'dedupe_cases.json'], ['second set', 'dedupe_blind.json']]) {
  const { cases } = load(file);
  let ok = 0;
  const wrong = [];
  for (const c of cases) {
    const v = check({ title: c.title, date: c.date, time: c.time }, plan).verdict;
    if (v === c.expected) ok += 1; else wrong.push(`${c.title} ${c.date} ${c.time}: got ${v}, expected ${c.expected}`);
  }
  console.log(`duplicates, ${label}: ${ok}/${cases.length}`);
  if (process.argv.includes('--detail')) wrong.forEach((w) => console.log('   ', w));
}
