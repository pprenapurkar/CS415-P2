// First-run setup, sources, groups, syllabus, adding by hand, and settings.
import { h, button, iconButton, select, field, modal, toast, confirmBox, download, keepLink, wordmark } from '../ui.js';
import { icon } from '../icons.js';
import { analyse, syllabusCheck } from '../engine/review.js';
import { parseSyllabus } from '../engine/syllabus.js';
import { fmtDate, fmtTime } from '../engine/dates.js';
import { askSource, openCamera, reviewCanvas } from './capture.js';
import * as feed from '../feed.js';
import { exportReminders } from './calendar.js';
import { card, edits, whenText } from './item.js';
import * as store from '../store.js';

let redraw = () => {};
export const setRedraw = (fn) => { redraw = fn; };

const head = (title, sub, back) => h('header.page-head', {},
  h('div', {}, back ? h('a.back', { href: back }, icon('back', 18), 'Back') : null, h('h1', {}, title), sub ? h('p.meta', {}, sub) : null));

const CADENCE = [['daily', 'Most days'], ['weekly', 'About weekly'], ['rarely', 'Rarely']];

const PRIVACY = [
  'Your plan is saved only in this browser on this computer. There is no account and no online server.',
  'If you add a Canvas calendar link, it is saved only in this browser and your computer uses it to ask Canvas for your calendar.',
  'Screenshots and photos are read on this computer and are not stored or uploaded.',
  'When you use the microphone, Chrome sends the audio to Google to turn it into text.',
  'Clearing your browser data, or using "Delete everything" in Settings, removes your plan.',
];
const privacyList = () => h('ul.privacy', {}, PRIVACY.map((p) => h('li', {}, p)));

/* ---------- setup ---------- */

let courseText = '';

// Live connections aren't built. The button shows where they will go and says so; it asks for no sign-in.
export const CONNECTABLE = ['outlook', 'gcal', 'workcal', 'chat'];
export function connectSoon(src) {
  modal(`Connect ${src.name}`, (close) => [
    h('p', {}, h('strong', {}, 'Live connection is coming later.')),
    h('p', {}, `Nothing was connected and no sign-in is needed. For now, bring things in from ${src.name} with a screenshot, your voice or typing.`),
    h('div.actions', {}, button('Got it', close, { kind: 'primary' })),
  ]);
}
const linkButton = () => h('button.btn.btn-quiet.connect', { type: 'button', id: 'connect-canvas', onClick: () => focusLink() }, store.canvasLink() ? 'Link saved' : 'Add link');
const connectButton = (src) => h('button.btn.btn-quiet.connect', { type: 'button', id: `connect-${src.id}`, 'aria-label': `Connect ${src.name}, coming soon`, onClick: () => connectSoon(src) },
  'Connect', h('span.soon', {}, 'Soon'));

/* ---------- Canvas calendar link ---------- */

const link = { text: '', busy: false, error: '' };

async function saveLink() {
  if (link.busy || !link.text.trim()) { document.getElementById('canvas-link')?.focus(); return; }
  Object.assign(link, { busy: true, error: '' });
  redraw();
  try {
    await feed.addLink(link.text);
    link.text = '';
  } catch (error) { link.error = error.message; }
  link.busy = false;
  redraw();
}

function uploadCalendar() {
  const input = h('input', { type: 'file', accept: '.ics,text/calendar', id: 'canvas-file' });
  input.onchange = async () => {
    const file = input.files[0];
    if (!file) return;
    try {
      feed.readCalendar(await file.text(), { fromLink: false });
      link.error = '';
    } catch (error) { link.error = error.message; }
    input.remove();
    redraw();
  };
  input.hidden = true;
  document.body.append(input);
  input.click();
}

function focusLink() {
  const box = document.getElementById('canvas-link') || document.getElementById('canvas-panel');
  box?.scrollIntoView({ block: 'center' });
  box?.focus();
}

function canvasPanel({ review = true } = {}) {
  const s = store.get();
  const saved = store.canvasLink();
  const c = s.canvas;
  const waiting = store.canvasWaiting().length;
  const gone = s.items.filter((i) => c.gone.includes(i.id));
  let host = '';
  try { host = new URL(saved).hostname; } catch { /* no link */ }
  const found = c.checkedAt ? `${c.count} upcoming entr${c.count === 1 ? 'y' : 'ies'} found. ${waiting ? `${waiting} waiting for your OK.` : 'Nothing new to check.'}` : '';
  return h('section.panel.canvas-panel', { 'data-key': 'canvas-panel', id: 'canvas-panel', tabindex: '-1' },
    h('h2', {}, 'Canvas calendar link'),
    saved
      ? h('div', { 'data-key': 'saved' },
        h('p', {}, h('strong', {}, `Link saved for ${host}.`)),
        h('p.meta', { role: 'status' }, feed.isBusy() ? 'Checking Canvas…' : `Last checked ${store.checkedText()}. ${found}`),
        c.error ? h('p.error-text', { role: 'alert' }, c.error) : null,
        h('p.meta', {}, `Checked when you open the app and every ${feed.REFRESH_MINUTES} minutes while it is open.`),
        h('div.actions.left', {},
          review && waiting ? button(`Review ${waiting}`, reviewCanvas, { kind: 'primary', id: 'canvas-review-panel' }) : null,
          button('Refresh now', () => feed.refresh(), { id: 'canvas-refresh', disabled: feed.isBusy() }),
          button('Remove link', () => confirmBox('Remove the Canvas link?', 'Items already in your plan stay. The app stops checking Canvas.', 'Remove link', () => feed.removeLink()), { kind: 'quiet', id: 'canvas-remove' })))
      : h('div', { 'data-key': 'empty' },
        h('p.meta', {}, 'Optional. In Canvas, open Calendar, choose Calendar Feed, copy the link and paste it here. Keep it private, like a password.'),
        h('div.add-line', {},
          h('input.secret', { type: 'text', id: 'canvas-link', 'aria-label': 'Canvas calendar feed link', autocomplete: 'off', spellcheck: 'false', placeholder: 'Paste your calendar feed link', value: link.text, onInput: (e) => { link.text = e.target.value; }, onKeydown: (e) => { if (e.key === 'Enter') saveLink(); } }),
          button(link.busy ? 'Checking…' : 'Add link', saveLink, { id: 'canvas-add', disabled: link.busy })),
        link.error ? h('p.error-text', { role: 'alert' }, link.error) : null,
        c.how === 'file' ? h('p.meta', { role: 'status' }, `File read ${store.checkedText()}. ${found}`) : null,
        h('div.actions.left', {},
          review && waiting ? button(`Review ${waiting}`, reviewCanvas, { kind: 'primary', id: 'canvas-review-panel' }) : null,
          button('Or upload the .ics file', uploadCalendar, { kind: 'quiet', id: 'canvas-upload' }))),
    gone.length ? h('div', { 'data-key': 'gone' },
      h('p', {}, h('strong', {}, 'In your plan, but no longer in your Canvas calendar. Check these.')),
      h('ul.plain', {}, gone.map((g) => h('li.row-line', { 'data-key': `gone-${g.id}` },
        h('span', {}, `${g.title}, ${whenText(g)}`),
        button('Remove from plan', () => store.update((st) => { st.items = st.items.filter((x) => x.id !== g.id); })))))) : null);
}

export function setupView() {
  const s = store.get();
  const addCourses = () => {
    if (!courseText.trim()) return;
    store.update(() => courseText.split(',').forEach((c) => store.addCourse(c)));
    courseText = '';
    redraw();
  };
  const finish = () => { addCourses(); store.update((st) => { st.setupDone = true; }); location.hash = store.canvasWaiting().length ? '#/home' : '#/add'; };
  return h('div.page.narrow.setup', { 'data-key': 'page-setup' },
    h('header.hero', {},
      wordmark('h1.brand'),
      h('p.tagline', {}, 'Tell me where your commitments live, so I can show what you have added and what you have not.')),
    h('section.panel', {},
      h('h2', {}, 'Your sources'),
      h('p.meta', {}, 'Tick the ones you use. You bring things in by screenshot, voice or typing; Canvas can also use your calendar link.'),
      h('ul.rows.source-pick', {}, s.sources.map((src) => h('li.pick', { 'data-key': src.id },
        h('label.check', {},
          h('input', { type: 'checkbox', id: `use-${src.id}`, checked: src.used, onChange: (e) => store.update(() => { src.used = e.target.checked; }) }),
          src.name),
        h('span.pick-actions', {},
          src.used && src.id !== 'syllabus' ? h('label.inline-field', {}, 'Checked', select(src.cadence, CADENCE, (v) => store.update(() => { src.cadence = v; }), { id: `cad-${src.id}` })) : null,
          src.id === 'canvas' ? linkButton() : src.id === 'keep' ? keepLink('Open', 'open-keep') : CONNECTABLE.includes(src.id) ? connectButton(src) : null))))),
    canvasPanel({ review: false }),
    h('section.panel', {},
      h('h2', {}, 'Your subjects and projects'),
      h('p.meta', {}, 'Optional. Anything that mentions one is filed under School. For example: HCI, Big Data Technologies.'),
      h('div.add-line', {},
        h('input', { type: 'text', id: 'setup-course', 'aria-label': 'Subject or project name', value: courseText, onInput: (e) => { courseText = e.target.value; }, onKeydown: (e) => { if (e.key === 'Enter') addCourses(); } }),
        button('Add', addCourses, { id: 'add-course' })),
      s.config.courses.length ? h('div.chips', {}, s.config.courses.map((c) => h('button.chip', {
        type: 'button', 'data-key': c.id, 'aria-label': `Remove ${c.name}`, onClick: () => store.update((st) => { st.config.courses = st.config.courses.filter((x) => x.id !== c.id); }),
      }, c.name, icon('x', 14)))) : null),
    h('div.start', {},
      button('Start', finish, { kind: 'primary', id: 'setup-start' }),
      button('Look around with a sample week', () => { addCourses(); store.loadSampleWeek(); location.hash = '#/home'; }, { kind: 'quiet', id: 'setup-sample' })),
    h('section.fine', {}, h('h2', {}, 'What happens to your data'), privacyList()));
}

/* ---------- sources ---------- */

let sourceText = '';
export function sourcesView() {
  const s = store.get();
  const used = s.sources.filter((x) => x.used);
  const unused = s.sources.filter((x) => !x.used);
  const pick = (id) => {
    const input = h('input', { type: 'file', accept: 'image/*', multiple: true });
    input.onchange = () => { if (input.files.length) { const files = [...input.files]; import('./capture.js').then((m) => m.processImages(files, id)); } };
    input.click();
  };
  const action = (src) => (src.id === 'syllabus' ? h('a.btn.btn-secondary', { href: '#/syllabus' }, 'Paste text')
    : src.kind === 'notes' ? button('Take a photo', openCamera)
      : button('Upload screenshot', () => pick(src.id), { id: `upload-${src.id}` }));
  const add = () => {
    const name = sourceText.trim();
    if (!name) return;
    store.update((st) => { st.sources.push({ id: `own-${store.uid()}`, name, kind: 'other', area: null, cadence: 'weekly', used: true, lastAdded: null, partial: false, failed: false, custom: true }); });
    sourceText = '';
    redraw();
  };
  return h('div.page.narrow', { 'data-key': 'page-sources' },
    head('Sources', 'What you have added, and how fresh it is. Only a Canvas calendar link checks by itself.', '#/home'),
    canvasPanel(),
    used.length ? h('ul.rows', {}, used.map((src) => {
      const st = store.sourceStatus(src);
      const count = s.items.filter((i) => i.source === src.id && !i.done).length;
      return h('li.source', { 'data-key': src.id },
        h('div', {},
          h('div.source-head', {}, h('h2', {}, src.name), h('span.source-state', { class: st.code }, st.text)),
          h('p.meta', {}, `${count} open item${count === 1 ? '' : 's'}${src.lastAdded ? ` · last update ${fmtDate(src.lastAdded, store.today(), { relative: false })}` : ''}`)),
        h('div.source-actions', {},
          action(src),
          src.id === 'canvas' ? linkButton() : src.id === 'keep' ? keepLink('Open Keep') : CONNECTABLE.includes(src.id) ? connectButton(src) : null,
          src.id !== 'syllabus' ? h('label.inline-field', {}, 'Checked', select(src.cadence, CADENCE, (v) => store.update(() => { src.cadence = v; }), { id: `cad-${src.id}` })) : null,
          button('Not using', () => store.update(() => { src.used = false; }), { kind: 'quiet' })));
    })) : h('p', {}, 'You have not chosen any sources yet.'),
    h('section', {},
      h('h2', {}, 'Add missing commitments'),
      h('p.meta', {}, 'Things that live in a chat, an email or your head.'),
      h('div.actions.left', {}, h('a.btn.btn-secondary', { href: '#/add' }, 'Say or type them'), h('a.btn.btn-secondary', { href: '#/manual' }, 'Add by hand'))),
    h('section', {},
      h('h2', {}, 'Other places'),
      h('div.chips', {}, unused.map((src) => h('button.chip', { type: 'button', 'data-key': src.id, onClick: () => store.update(() => { src.used = true; }) }, icon('plus', 14), src.name))),
      h('div.add-line', {},
        h('input', { type: 'text', id: 'new-source', 'aria-label': 'Another place', placeholder: 'Another place, for example Piazza', value: sourceText, onInput: (e) => { sourceText = e.target.value; }, onKeydown: (e) => { if (e.key === 'Enter') add(); } }),
        button('Add', add))));
}

/* ---------- groups ---------- */

let groupTab = 'areas';
const newText = { areas: '', types: '', courses: '', labels: '' };
const TABS = { areas: 'Areas', types: 'Types', courses: 'Courses and projects', labels: 'My labels' };
const HELP = {
  areas: 'The big buckets. Words you list here decide where an item goes, ahead of the built-in word lists.',
  types: 'What kind of thing it is. Only meetings and appointments are checked for time overlaps.',
  courses: 'Items that mention one of these are grouped under it.',
  labels: 'Your own groups, for example "Visa" or "Capstone team". An item gets a label when it mentions the name or a keyword, or when you tap it on the item.',
};
const words = (v) => v.split(',').map((w) => w.trim()).filter(Boolean);

export function groupsView() {
  const s = store.get();
  const list = s.config[groupTab];
  const field_ = { areas: 'area', types: 'type', labels: 'labels', courses: 'course' }[groupTab];
  const add = () => {
    const name = newText[groupTab].trim();
    if (!name) return;
    store.update((st) => {
      if (groupTab === 'courses') store.addCourse(name);
      else st.config[groupTab].push({ id: `g-${store.uid()}`, name, keywords: [] });
    });
    newText[groupTab] = '';
    redraw();
  };
  const remove = (g) => confirmBox(`Delete "${g.name}"?`, groupTab === 'areas' || groupTab === 'types' ? 'Its items stay in your plan and show as "Not sure" for you to move.' : 'Its items stay in your plan.', 'Delete', () => {
    store.update((st) => {
      st.config[groupTab] = st.config[groupTab].filter((x) => x.id !== g.id);
      for (const i of st.items) {
        if (field_ === 'labels') i.labels = i.labels.filter((x) => x !== g.id);
        else if (field_ === 'course') { if (i.course === g.name) i.course = null; }
        else if (i[field_] === g.id) i[field_] = null;
      }
      for (const [k, m] of Object.entries(st.config.memory)) if (m[field_] === g.id) delete st.config.memory[k];
    });
  }, { danger: true });
  const rename = (g, name) => store.update((st) => {
    if (!name.trim()) return;
    if (groupTab === 'courses') for (const i of st.items) if (i.course === g.name) i.course = name.trim();
    st.config[groupTab].find((x) => x.id === g.id).name = name.trim();
  });
  // New keywords also move items you have not placed by hand.
  const regroup = () => {
    store.update((st) => {
      for (const item of st.items) {
        const before = { userArea: item.userArea, userType: item.userType };
        const copy = store.classifyDraft({ ...item, userCourse: false, userLabels: false });
        const memory = st.config.memory;
        if (!before.userArea && !(memory && item.userArea)) Object.assign(item, { area: copy.area, areaReason: copy.areaReason, conflict: item.confirmed.includes('area_conflict') ? [] : copy.conflict });
        if (!before.userType) item.type = copy.type;
        item.course = item.course || copy.course;
        item.labels = [...new Set([...item.labels, ...copy.labels])];
      }
    });
    toast('Items regrouped. Ones you placed by hand did not move.');
  };
  const memory = Object.entries(s.config.memory);

  return h('div.page.narrow', { 'data-key': 'page-groups' },
    head('Groups', null, '#/home'),
    h('div.tabs', { role: 'tablist' }, Object.entries(TABS).map(([k, label]) => h('button', {
      type: 'button', role: 'tab', id: `tab-${k}`, 'aria-selected': String(k === groupTab), onClick: () => { groupTab = k; redraw(); },
    }, label))),
    h('p.meta', {}, HELP[groupTab]),
    h('ul.rows', {}, list.map((g) => h('li.group-edit', { 'data-key': `${groupTab}-${g.id}` },
      field('Name', h('input', { type: 'text', id: `name-${g.id}`, value: g.name, onChange: (e) => rename(g, e.target.value) })),
      field('Keywords, separated by commas', h('input', { type: 'text', id: `keys-${g.id}`, value: (g.keywords || []).join(', '), onChange: (e) => store.update((st) => { st.config[groupTab].find((x) => x.id === g.id).keywords = words(e.target.value); }) })),
      groupTab === 'courses' ? field('Area', select(g.area || 'school', s.config.areas.map((a) => [a.id, a.name]), (v) => store.update((st) => { st.config.courses.find((x) => x.id === g.id).area = v; }), { id: `carea-${g.id}` })) : null,
      iconButton('trash', `Delete ${g.name}`, () => remove(g))))),
    list.length ? null : h('p', {}, 'None yet.'),
    h('div.add-line', {},
      h('input', { type: 'text', id: 'new-group', 'aria-label': 'New group name', placeholder: 'New name', value: newText[groupTab], onInput: (e) => { newText[groupTab] = e.target.value; }, onKeydown: (e) => { if (e.key === 'Enter') add(); } }),
      button('Add', add, { id: 'add-group' })),
    h('div.actions.left', {}, button('Apply to items already in my plan', regroup, { id: 'regroup' })),
    h('section', {},
      h('h2', {}, 'Remembered from your changes'),
      memory.length ? h('ul.rows', {}, memory.map(([key, m]) => h('li.row-line', { 'data-key': key },
        h('span', {}, `${m.title}: ${store.areaName(m.area)}, ${store.typeName(m.type)}`),
        button('Forget', () => store.update((st) => { delete st.config.memory[key]; }), { kind: 'quiet' }))))
        : h('p.meta', {}, 'When you move an item to another group, the app remembers it for next time.')));
}

/* ---------- syllabus ---------- */

const syl = { course: '', text: '', preview: null, note: '' };
export function syllabusView() {
  const s = store.get();
  const now = store.today();
  const unlisted = syllabusCheck(s.syllabus, s.items);
  const read = () => {
    const { expected, skipped } = parseSyllabus(syl.text, now);
    syl.preview = expected;
    syl.note = expected.length ? `${expected.length} dated line${expected.length > 1 ? 's' : ''} found${skipped ? `, ${skipped} line${skipped > 1 ? 's' : ''} without a date left out` : ''}.` : 'No dated lines found. Each line needs a date, for example "Dec 7: P4 due".';
    redraw();
  };
  const keep = () => {
    store.update((st) => {
      for (const e of syl.preview) st.syllabus.push({ id: store.uid(), ...e, course: syl.course.trim(), dismissed: false });
      const src = st.sources.find((x) => x.id === 'syllabus');
      Object.assign(src, { used: true, lastAdded: now });
      if (syl.course.trim()) store.addCourse(syl.course);
    });
    Object.assign(syl, { text: '', preview: null, note: '' });
    toast('Saved. Anything not in your plan is listed below to check.');
  };
  const addToPlan = (e) => {
    store.update((st) => {
      const d = store.makeDraft({ title: e.course && !e.title.includes(e.course) ? `${e.title} (${e.course})` : e.title, date: e.date, time: e.time }, 'syllabus', 'syllabus');
      d.course = e.course || d.course;
      st.items.push({ ...d, done: false, createdAt: new Date().toISOString(), updatedAt: new Date().toISOString(), history: [] });
    });
    toast('Added to your plan.');
  };
  const dismiss = (id) => store.update((st) => { st.syllabus.find((x) => x.id === id).dismissed = true; });
  const upcoming = unlisted.filter((e) => !e.date || e.date >= now).sort((a, b) => (a.date || '').localeCompare(b.date || ''));
  const past = unlisted.length - upcoming.length;

  return h('div.page.narrow', { 'data-key': 'page-syllabus' },
    head('Syllabus', 'Optional. Compare what a course says is coming with what is in your plan.', '#/add'),
    field('Course name', h('input', { type: 'text', id: 'syl-course', value: syl.course, onInput: (e) => { syl.course = e.target.value; } })),
    field('Paste the schedule part', h('textarea', { id: 'syl-text', rows: '8', value: syl.text, placeholder: 'Nov 30  Quiz 6\nDec 7   P4: Build it, due 9:59 AM\nDec 8   Final presentation', onInput: (e) => { syl.text = e.target.value; } })),
    h('div.actions', {}, button('Read dates', read, { kind: syl.preview?.length ? 'secondary' : 'primary', id: 'syl-read' })),
    syl.note ? h('p', { role: 'status' }, syl.note) : null,
    syl.preview?.length ? h('div', {},
      h('ul.rows', {}, syl.preview.map((e, n) => h('li.row-line', { 'data-key': `p-${n}-${e.title}` },
        h('span', {}, h('strong', {}, e.title), ` ${fmtDate(e.date, now, { relative: false })}${e.time ? `, ${fmtTime(e.time)}` : ''}`),
        iconButton('x', `Remove ${e.title}`, () => { syl.preview.splice(n, 1); redraw(); })))),
      h('div.actions', {}, button('Save these', keep, { kind: 'primary', id: 'syl-save' }))) : null,
    s.syllabus.length ? h('section', {},
      h('h2', {}, 'In the syllabus, not in your plan'),
      upcoming.length ? h('ul.rows', {}, upcoming.map((e) => h('li.row-line', { 'data-key': e.id },
        h('span', {}, h('strong', {}, `Check: ${e.title}`), h('span.meta', {}, ` ${whenText(e)}${e.course ? ` · ${e.course}` : ''}`)),
        h('span.actions', {}, button('Add to plan', () => addToPlan(e)), button('Ignore', () => dismiss(e.id), { kind: 'quiet' })))))
        : h('p.meta', {}, 'Every upcoming syllabus line has something like it in your plan.'),
      h('p.meta', {}, `These may simply not be posted or added yet.${past ? ` ${past} past line${past > 1 ? 's' : ''} not shown.` : ''}`),
      button('Remove all syllabus lines', () => confirmBox('Remove syllabus lines?', 'Your plan is not changed.', 'Remove', () => store.update((st) => { st.syllabus = []; })), { kind: 'quiet' })) : null);
}

/* ---------- add by hand ---------- */

let hand = null;
const fresh = () => ({ id: 'hand', title: '', date: null, time: null, endTime: null, noTime: false, priority: 'normal', note: '', raw: '', issues: [], confirmed: [], labels: [], conflict: [], area: null, type: 'todo', course: null, source: '', method: 'manual' });

function saveHand(choice, match) {
  const item = hand;
  const draft = store.makeDraft(item, 'manual', item.source);
  Object.assign(draft, { area: item.userArea ? item.area : draft.area, type: item.userType ? item.type : draft.type, userArea: item.userArea, userType: item.userType, userLabels: item.userLabels, labels: item.userLabels ? item.labels : draft.labels, course: item.userCourse ? item.course : draft.course, title: item.title, choice, raw: item.title });
  store.update((s) => { s.draft = { method: 'manual', source: item.source, items: [draft], skipped: [], notes: [], held: s.draft }; });
  const held = store.get().draft.held;
  store.commitDraft([{ match }]);
  if (held) store.update((s) => { s.draft = held; });
  hand = null;
  toast(choice === 'keep' ? 'Kept the existing one.' : choice === 'replace' ? 'Updated.' : 'Added to your plan.');
  location.hash = '#/home';
}

export function manualView() {
  hand ||= fresh();
  const s = store.get();
  const mutate = (fn) => {
    fn(hand);
    // Suggest a group as you type, without overriding your own choice.
    if (hand.title) store.classifyDraft(hand);
    redraw();
  };
  const submit = () => {
    document.activeElement?.blur();
    if (!hand.title.trim()) { toast('Give it a title first.'); document.getElementById('title-hand')?.focus(); return; }
    // Show it the way it will be saved, with end of day if you left the time empty.
    const preview = store.applyDefaultTime({ ...hand, choice: null });
    const [result] = analyse([preview], s.items, store.today());
    const { match, clashes } = result;
    if (match.match) {
      modal(match.verdict === 'UPDATE' ? 'Looks like a change' : 'Possible duplicate', (close) => [
        h('p', {}, match.reason),
        h('dl.compare', {},
          h('dt', {}, 'In your plan'), h('dd', {}, `${match.match.title}, ${whenText(match.match)}`),
          h('dt', {}, 'New'), h('dd', {}, `${hand.title}, ${whenText(preview)}`)),
        h('div.actions', {},
          button('Keep existing', () => { close(); saveHand('keep', match); }, { id: 'dup-keep' }),
          button('Replace', () => { close(); saveHand('replace', match); }, { id: 'dup-replace' }),
          button('Keep both', () => { close(); saveHand('both', match); }, { id: 'dup-both' })),
      ]);
      return;
    }
    modal('Ready to add', (close) => [
      h('p', {}, h('strong', {}, hand.title)),
      h('p.meta', {}, [whenText(preview), hand.area ? store.areaName(hand.area) : 'Group not set', store.typeName(hand.type)].join(' · ')),
      clashes.map((c) => h('p.clash', {}, `Overlaps with ${c.title}, ${whenText(c)}`)),
      h('div.actions', {}, button('Edit', close), button('Add to plan', () => { close(); saveHand(null, match); }, { kind: 'primary', id: 'ready-add' })),
    ]);
  };
  const view = card(hand, { open: true, mutate });
  view.classList.add('plain');
  view.querySelector('.item-head')?.remove();
  view.querySelector('.reason')?.remove();
  return h('div.page.narrow', { 'data-key': 'page-manual' },
    head('Add by hand', null, '#/add'),
    view,
    h('div.actions', {},
      button('Clear', () => { hand = null; redraw(); }, { kind: 'quiet' }),
      button('Continue', submit, { kind: 'primary', id: 'manual-continue' })));
}

/* ---------- settings ---------- */

export function settingsView() {
  const s = store.get();
  const hasSample = s.items.some((i) => i.sample) || s.syllabus.some((i) => i.sample);
  const link = (href, title, sub) => h('li', {}, h('a', { href }, h('span', {}, h('strong', {}, title), h('span.meta', {}, sub)), icon('right', 18)));
  return h('div.page.narrow', { 'data-key': 'page-settings' },
    head('Settings', null, '#/home'),
    h('ul.link-rows', {},
      link('#/sources', 'Sources', 'What you have added and how fresh it is'),
      link('#/groups', 'Groups', 'Rename, add and remove groups and keywords'),
      link('#/syllabus', 'Syllabus', 'Check for things not posted yet'),
      link('#/setup', 'Setup', 'Sources, courses and the privacy note')),
    h('section', {},
      h('h2', {}, 'When no time is given'),
      h('p.meta', {}, 'Items without a time are put at end of day and shown as "EOD". Say "morning" or "afternoon" and the app asks instead.'),
      field('End of day', h('input', { type: 'time', id: 'eod-time', value: s.prefs.eod, onBlur: (e) => store.setEndOfDay(e.target.value) }))),
    h('section', {},
      h('h2', {}, 'Reminders'),
      h('p.meta', {}, 'The app cannot notify you when it is closed. Export to your calendar to get reminders.'),
      button('Export reminders (.ics)', () => { if (!exportReminders()) toast('No upcoming dated items to export.'); }, { iconName: 'download' }),
      h('label.check', {}, h('input', { type: 'checkbox', id: 'quiet-toggle', checked: s.prefs.quietWeek, onChange: (e) => store.update((st) => { st.prefs.quietWeek = e.target.checked; }) }), 'Quiet week hint (uses sample history)')),
    h('section', {},
      h('h2', {}, 'Demo'),
      h('div.actions.left', {},
        button('Load a sample week', () => { store.loadSampleWeek(); location.hash = '#/home'; }, { id: 'load-sample', disabled: hasSample }),
        hasSample ? button('Remove sample items', () => store.removeSample(), { id: 'remove-sample' }) : null)),
    h('section', {}, h('h2', {}, 'Privacy'), privacyList()),
    h('section', {},
      h('h2', {}, 'Your data'),
      store.storageWorks ? null : h('p.error-text', {}, 'This browser is blocking storage, so your plan will be lost when you close the tab.'),
      h('div.actions.left', {},
        button('Download a copy', () => download('dual-track-backup.json', JSON.stringify(store.get(), null, 2), 'application/json')),
        button('Delete everything', () => confirmBox('Delete everything?', 'Your plan, sources and groups on this computer are removed. This cannot be undone.', 'Delete everything', () => { store.reset(); hand = null; location.hash = '#/setup'; }, { danger: true }), { kind: 'danger', id: 'delete-all' }))));
}

export { askSource, edits };
