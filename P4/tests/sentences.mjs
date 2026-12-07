// The sentences you sent, with the date, time and group each one should get (today = Sat 2026-12-05).
import assert from 'node:assert/strict';
import { parseDump } from '../js/engine/parse.js';
import { classify, DEFAULT_AREAS, DEFAULT_TYPES } from '../js/engine/classify.js';

const text = 'I have an assignment due for HCI on Monday. Um, I also need to take interviews of my peer group or by Friday or Saturday so I can finish it for my assignment on Monday. For HCI, I have a work meeting uh, late Thursday afternoon, 2 p.m. I also need to finalize my project for big data technologies course. I need to send out my report for something something by Tuesday EOD. I would also say something like, I need to return these Amazon parcels. This is a low priority. Any time before Friday night. I have to apply to a scholarship before 1st December. I need to complete P5 by Saturday so that my partner can complete it on Sunday.';
const config = { areas: DEFAULT_AREAS, types: DEFAULT_TYPES, courses: [{ name: 'HCI', area: 'school' }, { name: 'Big Data Technologies', area: 'school' }], labels: [], memory: {} };
const want = [
  ['2026-12-07', null, 'school'], ['2026-12-11', null, 'school'], ['2026-12-10', '14:00', 'school'], [null, null, 'school'],
  ['2026-12-08', '17:00', null], ['2026-12-11', null, 'personal'], ['2026-12-01', null, 'school'], ['2026-12-05', null, 'school'],
];
const got = parseDump(text, { today: '2026-12-05' }).items.map((i) => [i.date, i.time, classify(i, config).area]);
assert.deepEqual(got, want);
console.log(`your sentences: ${got.length}/${want.length} items as expected`);

// "p.m." and "e.o.d." end with a dot that can also end the sentence.
const titles = (t) => parseDump(t, { today: '2026-12-05' }).items.map((i) => [i.title, i.date, i.time]);
assert.deepEqual(titles('Dentist Friday at 4 p.m. Pay rent Tuesday.'), [['Dentist', '2026-12-11', '16:00'], ['Pay rent', '2026-12-08', null]]);
assert.equal(titles('Work meeting for HCI Thursday 2 p.m. Finalize my project for big data technologies course.').length, 2);
assert.equal(titles('Send the report by Friday e.o.d. Return the parcels Saturday.').length, 2);
assert.equal(titles('Call the bank at 9 A.M. Email my advisor Monday.').length, 2);
// These only finish the time, so they stay one item.
for (const one of ['Meeting at 2 p.m. Friday with Sam.', 'Meeting at 2 p.m. Dec 11 with Sam.', 'Meeting Friday at 2 p.m. CST with Sam.', 'Meeting at 2 p.m. with Sam on Friday.']) {
  assert.equal(titles(one).length, 1, one);
  assert.deepEqual(titles(one)[0].slice(1), ['2026-12-11', '14:00'], one);
}
assert.deepEqual(titles('Meet Prof. Miller Friday at 4 p.m.'), [['Meet Prof Miller', '2026-12-11', '16:00']]);
console.log('p.m. and e.o.d. followed by another sentence: ok');
