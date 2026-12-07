// One commitment: its fields, why it was grouped that way, and what still needs checking.
// Used on the review screen and when you open something from your plan.
import { h, button, iconButton, select, field } from '../ui.js';
import { fmtDate, fmtTime } from '../engine/dates.js';
import * as store from '../store.js';

const without = (item, re) => (item.issues || []).filter((i) => !re.test(i.code));
const confirm = (item, code) => { if (!item.confirmed.includes(code)) item.confirmed.push(code); };

export const edits = {
  title(item, value) {
    item.title = value.trim();
    item.truncated = false;
    item.lowConfidence = false;
    confirm(item, 'from_photo');
    store.classifyDraft(item);
  },
  date(item, value) {
    item.date = value || null;
    item.issues = without(item, /date|weekday/);
    item.confirmed = item.confirmed.filter((c) => !/date|weekday/.test(c));
  },
  time(item, value) {
    item.time = value || null;
    item.timeDefault = false;
    if (!value || (item.endTime && item.endTime <= value)) item.endTime = null;
    if (value) item.noTime = false;
    item.issues = without(item, /time/);
  },
  noTime(item, yes) {
    item.noTime = yes;
    if (yes) { item.time = null; item.timeDefault = false; item.endTime = null; item.issues = without(item, /time/); }
  },
  area(item, value) {
    item.area = value || null;
    item.userArea = true;
    item.areaReason = 'You chose this';
    item.conflict = [];
    confirm(item, 'area_conflict');
  },
  type(item, value) {
    item.type = value;
    item.userType = true;
    item.typeReason = 'You chose this';
  },
};

export const whenText = (item) => [
  fmtDate(item.date),
  item.timeDefault ? 'EOD' : item.time ? `${fmtTime(item.time)}${item.endTime ? ` to ${fmtTime(item.endTime)}` : ''}` : null,
].filter(Boolean).join(', ');

export const metaText = (item) => [
  whenText(item),
  item.area ? store.areaName(item.area) : 'Group not set',
  store.typeName(item.type),
  item.priority === 'low' ? 'Low priority' : item.priority === 'high' ? 'High priority' : null,
].filter(Boolean).join(' · ');

const chip = (label, onClick, pressed, key) => h('button.chip', { type: 'button', onClick, 'aria-pressed': pressed === undefined ? null : String(pressed), 'data-key': key }, label);

/** The controls that resolve one flag. mutate(fn) changes the item and redraws. */
function flagRow(item, flag, mutate, openEditor) {
  const k = `${item.id}-${flag.code}`;
  const controls = [];
  const dateInput = () => h('input', { type: 'date', id: `fd-${k}`, 'aria-label': 'Date', value: '', onChange: (e) => { if (e.target.value >= '2000') mutate((d) => edits.date(d, e.target.value)); } });
  const timeInput = () => h('input', { type: 'time', id: `ft-${k}`, 'aria-label': 'Time', value: '', onBlur: (e) => { if (e.target.value) mutate((d) => edits.time(d, e.target.value)); }, onKeydown: (e) => { if (e.key === 'Enter') e.target.blur(); } });
  const dateOptions = () => (flag.options || []).map((o) => chip(fmtDate(o, store.today(), { relative: false }), () => mutate((d) => { d.date = o; d.issues = without(d, /date|weekday/); }), item.date === o, `${k}-${o}`));

  if (flag.code === 'missing_title') controls.push(chip('Add a title', openEditor, undefined, `${k}-t`));
  else if (flag.code === 'missing_date') controls.push(...dateOptions(), dateInput(), chip('No date is fine', () => mutate((d) => confirm(d, 'missing_date')), undefined, `${k}-ok`));
  else if (flag.code === 'default_time') controls.push(timeInput(), chip('Keep end of day', () => mutate((d) => confirm(d, 'default_time')), undefined, `${k}-ok`), chip('No time needed', () => mutate((d) => edits.noTime(d, true)), undefined, `${k}-none`));
  else if (flag.code === 'missing_time' || flag.code === 'vague_time') controls.push(timeInput(), chip('No time needed', () => mutate((d) => edits.noTime(d, true)), undefined, `${k}-none`));
  else if (flag.code === 'area_unsure') controls.push(...store.get().config.areas.map((a) => chip(a.name, () => mutate((d) => edits.area(d, a.id)), undefined, `${k}-${a.id}`)));
  else if (flag.code === 'area_conflict') {
    controls.push(chip(`Keep ${store.areaName(item.area)}`, () => mutate((d) => edits.area(d, d.area)), undefined, `${k}-keep`),
      ...item.conflict.map((c) => chip(`Use ${c.name}`, () => mutate((d) => edits.area(d, c.area)), undefined, `${k}-${c.area}`)));
  } else {
    controls.push(...dateOptions());
    if (flag.code === 'truncated_title' || flag.code === 'low_confidence' || flag.code === 'from_photo') controls.push(chip('Edit title', openEditor, undefined, `${k}-edit`));
    controls.push(chip(flag.options ? 'Keep as is' : 'Looks right', () => mutate((d) => confirm(d, flag.code)), undefined, `${k}-ok`));
  }
  return h('div.flag', { 'data-key': k, class: flag.soft ? 'soft' : '' }, h('p', {}, flag.msg), h('div.flag-actions', {}, controls));
}

function fields(item, mutate) {
  const s = store.get();
  const id = (n) => `${n}-${item.id}`;
  return h('div.fields', { 'data-key': id('fields') },
    field('Title', h('input', { type: 'text', id: id('title'), value: item.title, placeholder: 'What needs doing?', onChange: (e) => mutate((d) => edits.title(d, e.target.value)) })),
    h('div.field-row', {},
      field('Date', h('input', { type: 'date', id: id('date'), value: item.date || '', onChange: (e) => { if (!e.target.value || e.target.value >= '2000') mutate((d) => edits.date(d, e.target.value)); } })),
      field('Time', h('input', { type: 'time', id: id('time'), value: item.time || '', onBlur: (e) => { if (e.target.value !== (item.time || '')) mutate((d) => edits.time(d, e.target.value)); } })),
      field('Ends', h('input', { type: 'time', id: id('end'), value: item.endTime || '', disabled: !item.time, onBlur: (e) => { if (e.target.value !== (item.endTime || '')) mutate((d) => { d.endTime = e.target.value && e.target.value > d.time ? e.target.value : null; }); } }))),
    h('label.check', {}, h('input', { type: 'checkbox', id: id('notime'), checked: item.noTime, onChange: (e) => mutate((d) => edits.noTime(d, e.target.checked)) }), 'No specific time needed'),
    h('div.field-row', {},
      field('Group', select(item.area || '', [['', 'Not sure'], ...s.config.areas.map((a) => [a.id, a.name])], (v) => mutate((d) => edits.area(d, v)), { id: id('area') })),
      field('Type', select(item.type, s.config.types.map((t) => [t.id, t.name]), (v) => mutate((d) => edits.type(d, v)), { id: id('type') })),
      field('Priority', select(item.priority || 'normal', [['low', 'Low'], ['normal', 'Normal'], ['high', 'High']], (v) => mutate((d) => { d.priority = v; }), { id: id('prio') }))),
    h('div.field-row', {},
      field('Course or project', h('input', { type: 'text', id: id('course'), value: item.course || '', list: 'course-list', onChange: (e) => mutate((d) => { d.course = e.target.value.trim() || null; d.userCourse = true; }) })),
      field('From', select(item.source || '', [['', 'Added by you'], ...s.sources.map((x) => [x.id, x.name])], (v) => mutate((d) => { d.source = v; store.classifyDraft(d); }), { id: id('source') }))),
    h('datalist', { id: 'course-list' }, s.config.courses.map((c) => h('option', { value: c.name }))),
    s.config.labels.length ? h('div.label-row', {}, h('span.field-label', {}, 'Your labels'),
      s.config.labels.map((l) => chip(l.name, () => mutate((d) => {
        d.labels = d.labels.includes(l.id) ? d.labels.filter((x) => x !== l.id) : [...d.labels, l.id];
        d.userLabels = true;
      }), item.labels.includes(l.id), id(l.id)))) : null,
    field('Note', h('input', { type: 'text', id: id('note'), value: item.note || '', onChange: (e) => mutate((d) => { d.note = e.target.value.trim(); }) })));
}

const METHOD = { voice: 'You said', text: 'You typed', screenshot: 'Read from a screenshot', photo: 'Read from a photo', manual: 'Added by hand', syllabus: 'From a syllabus', canvas: 'From your Canvas calendar' };

/**
 * card(item, { flags, clashes, match, open, onToggle, mutate, onRemove, extra })
 */
export function card(item, { flags = [], clashes = [], match, open, onToggle, mutate, onRemove, extra }) {
  const matched = match && match.match;
  const openEditor = () => {
    if (!open) onToggle();
    setTimeout(() => document.getElementById(`title-${item.id}`)?.focus(), 0);
  };
  // Framed only while it needs a decision or is being edited.
  const unsettled = flags.some((f) => !f.soft) || (matched && !item.choice) || clashes.length > 0;
  return h('article.item-card', { 'data-key': `card-${item.id}`, class: [unsettled ? 'needs-look' : '', open ? 'is-open' : ''].join(' ').trim() },
    h('div.item-head', {},
      h('div.item-text', {},
        h('h3', {}, item.title || 'No title yet'),
        h('p.meta', {}, metaText(item))),
      onToggle ? iconButton('pencil', open ? 'Close editing' : 'Edit', onToggle, { 'aria-expanded': String(open) }) : null,
      onRemove ? iconButton('trash', 'Remove', onRemove) : null),
    item.areaReason && item.area ? h('p.reason', {}, `${store.areaName(item.area)}: ${item.areaReason.charAt(0).toLowerCase()}${item.areaReason.slice(1)}`) : null,
    item.note && !open ? h('p.reason', {}, `Note: ${item.note}`) : null,
    matched ? matchBlock(item, match, mutate) : null,
    clashes.map((c) => h('p.clash', { 'data-key': `clash-${item.id}-${c.id}` }, `Overlaps with ${c.title}, ${whenText(c)}`)),
    flags.map((f) => flagRow(item, f, mutate, openEditor)),
    open ? fields(item, mutate) : null,
    open && item.raw ? h('p.raw', {}, `${METHOD[item.method] || 'Source'}: “${item.raw}”`) : null,
    extra || null);
}

function matchBlock(item, match, mutate) {
  const { verdict, match: other, changes, reason, inThisCapture, unsure } = match;
  const heading = verdict === 'UPDATE' ? 'Looks like a change' : verdict === 'MAYBE' ? 'Might already be here' : 'Possible duplicate';
  const options = [['keep', 'Keep existing'], ['replace', 'Replace'], ['both', 'Keep both']];
  const allowed = inThisCapture ? options.filter(([v]) => v !== 'replace') : options;
  return h('div.match', { 'data-key': `match-${item.id}` },
    h('p.match-title', {}, heading),
    h('p', {}, inThisCapture ? `It also appears earlier in this list.` : reason, unsure ? ' This one is a guess.' : ''),
    changes.length && !inThisCapture
      ? h('ul', {}, changes.map((c) => h('li', {}, `${{ date: 'Date', time: 'Time', title: 'Title' }[c.field]}: ${c.was} → ${c.now}`)))
      : h('p.meta', {}, `Existing: ${other.title}, ${whenText(other)}`),
    h('div.flag-actions', {}, allowed.map(([v, label]) => chip(inThisCapture && v === 'keep' ? 'Keep one' : label, () => mutate((d) => { d.choice = v; }), item.choice === v, `m-${item.id}-${v}`))));
}

export { button };
