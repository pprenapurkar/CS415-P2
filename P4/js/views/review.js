// One review screen for every kind of input. Nothing reaches the plan without passing through here.
import { h, button, select, toast, confirmBox, segmented } from '../ui.js';
import { analyse, notSeenAgain, firm } from '../engine/review.js';
import { fmtDate, diffDays } from '../engine/dates.js';
import { card, whenText } from './item.js';
import { steps } from './capture.js';
import * as store from '../store.js';

const open = new Set();
let filter = 'all';
let redraw = () => {};
export const setRedraw = (fn) => { redraw = fn; };

const mutateDraft = (id, fn) => store.update((s) => {
  const d = s.draft?.items.find((x) => x.id === id);
  if (d) { fn(d); store.applyDefaultTime(d); }
});

export function reviewData() {
  const s = store.get();
  const items = s.draft?.items || [];
  const live = items.filter((i) => !i.removed);
  const results = analyse(live, s.items, store.today());
  // Once you choose to keep what you have, the new copy raises no more questions.
  const rows = live.map((item, i) => ({ item, ...results[i], ...(item.choice === 'keep' ? { flags: [], clashes: [] } : {}) }));
  const needsChoice = rows.filter((r) => ['DUPLICATE', 'UPDATE'].includes(r.match.verdict) && !r.item.choice);
  const untitled = rows.filter((r) => r.flags.some((f) => f.block) && r.item.choice !== 'keep');
  const look = rows.filter((r) => firm(r.flags).length || (r.match.match && !r.item.choice) || r.clashes.length);
  return { rows, needsChoice, untitled, look };
}

const plural = (n, word) => `${n} ${word}${n === 1 ? '' : 's'}`;

function commit() {
  const s = store.get();
  const results = analyse(s.draft.items, s.items, store.today());
  // commitDraft skips removed items, so match positions must line up with the full list.
  const byId = new Map(reviewData().rows.map((r) => [r.item.id, r.match]));
  const matches = s.draft.items.map((d, i) => byId.get(d.id) || results[i].match);
  const counts = store.commitDraft(matches);
  open.clear();
  filter = 'all';
  const parts = [];
  if (counts.added) parts.push(`${counts.added} added`);
  if (counts.replaced) parts.push(`${counts.replaced} updated`);
  if (counts.kept) parts.push(`${counts.kept} already there`);
  toast(parts.length ? `${parts.join(', ')}.` : 'Nothing changed.');
  location.hash = '#/home';
}

function header(draft, rows) {
  const s = store.get();
  const how = { voice: 'From your voice', text: 'From your text', screenshot: 'From a screenshot', photo: 'From a photo', manual: 'Added by hand', canvas: 'From your Canvas calendar' }[draft.method];
  return h('div', { 'data-key': 'review-head' },
    h('header.page-head', {}, h('div', {}, h('h1', {}, 'Review'), h('p.meta', {}, `${how}. ${plural(rows.length, 'item')} found.`))),
    steps(2),
    ['screenshot', 'photo'].includes(draft.method) ? h('label.inline-field', {}, 'From',
      select(draft.source || '', [['', 'Something else'], ...s.sources.map((x) => [x.id, x.name])], (v) => store.update((st) => {
        st.draft.source = v;
        for (const d of st.draft.items) d.source = v;
        store.reclassifyAll(st.draft);
      }), { id: 'draft-source' })) : null);
}

function coverage(draft, rows) {
  if (draft.method !== 'screenshot' && draft.method !== 'photo') return null;
  const s = store.get();
  const source = store.sourceById(draft.source);
  const gone = notSeenAgain(rows.map((r) => r.item), s.items, draft.source, draft.range);
  return h('section.panel', { 'data-key': 'coverage' },
    draft.notes.length ? h('ul.notes', {}, draft.notes.map((n) => h('li', {}, n))) : null,
    h('p', {}, h('strong', {}, `Did this show everything${source ? ` in ${source.name}` : ''}?`)),
    segmented(draft.partial === null ? '' : draft.partial ? 'no' : 'yes', [['yes', 'Yes, all of it'], ['no', 'No, only part']],
      (v) => store.update((st) => { st.draft.partial = v === 'no'; }), 'Coverage'),
    draft.partial ? h('p.meta', {}, 'This source will show as partial. Upload another picture any time to fill it in.') : null,
    gone.length ? h('div', {},
      h('p', {}, h('strong', {}, 'In your plan, but not in this picture. Check these.')),
      h('ul.plain', {}, gone.map((g) => h('li.row-line', { 'data-key': `gone-${g.id}` },
        h('span', {}, `${g.title}, ${whenText(g)}`),
        button('Remove from plan', () => store.update((st) => { st.items = st.items.filter((x) => x.id !== g.id); })))))) : null);
}

function bulk(rows) {
  const past = rows.filter((r) => r.item.date && diffDays(r.item.date, store.today()) < 0);
  const dupes = rows.filter((r) => r.match.verdict === 'DUPLICATE' && !r.item.choice && !r.match.inThisCapture);
  const actions = [];
  if (past.length > 1) {
    actions.push(button(`Remove ${past.length} past items`, () => store.update((s) => {
      const ids = new Set(past.map((r) => r.item.id));
      s.draft.items = s.draft.items.map((d) => (ids.has(d.id) ? { ...d, removed: true } : d));
    }), { id: 'remove-past' }));
  }
  if (dupes.length > 1) {
    actions.push(button(`Keep existing for ${dupes.length} already in your plan`, () => store.update((s) => {
      const ids = new Set(dupes.map((r) => r.item.id));
      for (const d of s.draft.items) if (ids.has(d.id)) d.choice = 'keep';
    }), { id: 'keep-dupes' }));
  }
  const canvasChanges = rows.filter((r) => r.item.feedUid && r.match.verdict === 'UPDATE' && !r.item.choice && !r.match.inThisCapture);
  if (canvasChanges.length > 1) {
    actions.push(button(`Use Canvas for ${canvasChanges.length} changes`, () => store.update((s) => {
      const ids = new Set(canvasChanges.map((r) => r.item.id));
      for (const d of s.draft.items) if (ids.has(d.id)) d.choice = 'replace';
    }), { id: 'use-canvas' }));
  }
  return actions.length ? h('div.bulk', { 'data-key': 'bulk' }, actions) : null;
}

export function reviewView() {
  const draft = store.get().draft;
  const { rows, needsChoice, untitled, look } = reviewData();
  if (!draft || !rows.length) {
    return h('div.page.narrow', { 'data-key': 'page-review' },
      h('header.page-head', {}, h('h1', {}, 'Review')),
      h('p', {}, 'Nothing is waiting for review.'),
      h('a.btn.btn-primary', { href: '#/add', onClick: () => store.update((s) => { s.draft = null; }) }, 'Add something'));
  }
  const blocked = needsChoice.length + untitled.length;
  const toAdd = rows.filter((r) => r.item.choice !== 'keep').length;
  const openCount = look.filter((r) => firm(r.flags).length).length;
  if (!look.length) filter = 'all';
  const shown = filter === 'look' ? look : rows;
  const reason = needsChoice.length ? `Choose what to do with ${plural(needsChoice.length, 'item')} that match${needsChoice.length === 1 ? 'es' : ''} something you have.`
    : untitled.length ? `${plural(untitled.length, 'item')} still need${untitled.length === 1 ? 's' : ''} a title.`
      : openCount ? `${plural(openCount, 'item')} with open questions will stay marked "Needs review".` : 'Everything looks complete.';

  return h('div.page.narrow.has-footer', { 'data-key': 'page-review' },
    header(draft, rows),
    coverage(draft, rows),
    bulk(rows),
    look.length ? segmented(filter, [['all', `All ${rows.length}`], ['look', `Needs review ${look.length}`]], (v) => { filter = v; redraw(); }, 'Show') : null,
    h('div.cards', { 'data-key': 'cards' }, shown.map(({ item, flags, match, clashes }) => card(item, {
      flags,
      clashes,
      match,
      open: open.has(item.id),
      onToggle: () => { if (open.has(item.id)) open.delete(item.id); else open.add(item.id); redraw(); },
      mutate: (fn) => mutateDraft(item.id, fn),
      onRemove: () => {
        mutateDraft(item.id, (d) => { d.removed = true; });
        toast(`Removed "${item.title || 'item'}".`, { label: 'Undo', run: () => mutateDraft(item.id, (d) => { d.removed = false; }) });
      },
    }))),
    draft.skipped.length ? h('details.skipped', { 'data-key': 'skipped' },
      h('summary', {}, `Left out: ${plural(draft.skipped.length, 'sentence')}`),
      h('ul', {}, draft.skipped.map((s) => h('li', {}, `“${s.text}” ${s.why}`)))) : null,
    h('footer.action-bar', { 'data-key': 'footer' },
      h('p.meta', { role: 'status' }, reason),
      h('div.actions', {},
        button('Discard', () => confirmBox('Discard this review?', 'These items will not be added to your plan.', 'Discard', () => {
          store.update((s) => { s.draft = null; });
          location.hash = '#/add';
        }, { danger: true }), { kind: 'quiet', id: 'discard-button' }),
        button(toAdd ? `Add ${toAdd} to plan` : 'Done', commit, { kind: 'primary', disabled: blocked > 0, id: 'commit-button' }))));
}

export { fmtDate };
