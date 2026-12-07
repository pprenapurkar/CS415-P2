// Home: the plan, grouped the way you choose, with the few things worth checking.
import { h, button, iconButton, select, segmented, modal, toast, confirmBox, keepLink, wordmark } from '../ui.js';
import { icon } from '../icons.js';
import { analyse, allClashes, flagsFor, firm, quietWeek, syllabusCheck } from '../engine/review.js';
import { addDays, diffDays, fmtDate, fmtTime } from '../engine/dates.js';
import { card, whenText } from './item.js';
import { captureBar, canvasBanner } from './capture.js';
import * as store from '../store.js';

let redraw = () => {};
export const setRedraw = (fn) => { redraw = fn; };
let showDone = false;
let hideQuiet = false;

export const GROUPINGS = [['deadline', 'Deadline'], ['area', 'Area'], ['type', 'Type'], ['course', 'Course or project'], ['source', 'Source'], ['label', 'My labels']];

const order = (a, b) => `${a.date || '9999'}${a.time || '99'}`.localeCompare(`${b.date || '9999'}${b.time || '99'}`);

export function groupItems(items, by) {
  const s = store.get();
  const now = store.today();
  const groups = [];
  const add = (name, list) => { if (list.length) groups.push({ name, items: [...list].sort(order) }); };
  if (by === 'deadline') {
    const week = addDays(now, 6);
    add('Overdue', items.filter(isOverdue));
    add('Today', items.filter((i) => i.date === now));
    add('Tomorrow', items.filter((i) => i.date === addDays(now, 1)));
    add('Next 7 days', items.filter((i) => i.date && i.date > addDays(now, 1) && i.date <= week));
    add('Later', items.filter((i) => i.date && i.date > week));
    add('No date', items.filter((i) => !i.date));
    add('Past events', items.filter(isPastEvent));
  } else if (by === 'area' || by === 'type') {
    const list = by === 'area' ? s.config.areas : s.config.types;
    for (const g of list) add(g.name, items.filter((i) => i[by] === g.id));
    add('Not sure', items.filter((i) => !list.some((g) => g.id === i[by])));
  } else if (by === 'course') {
    for (const name of [...new Set(items.map((i) => i.course).filter(Boolean))].sort()) add(name, items.filter((i) => i.course === name));
    add('No course or project', items.filter((i) => !i.course));
  } else if (by === 'source') {
    for (const src of s.sources) add(src.name, items.filter((i) => i.source === src.id));
    add('Added by you', items.filter((i) => !s.sources.some((x) => x.id === i.source)));
  } else {
    for (const l of s.config.labels) add(l.name, items.filter((i) => (i.labels || []).includes(l.id)));
    add('No label', items.filter((i) => !(i.labels || []).some((id) => s.config.labels.some((l) => l.id === id))));
  }
  return groups;
}

export const needsReview = (i) => !i.done && !isPastEvent(i) && firm(flagsFor(i, store.today())).some((f) => f.code !== 'past_date');

// A class or meeting that has happened is simply over; only unfinished tasks are overdue.
export const isPastEvent = (i) => Boolean(i.date && i.date < store.today() && !i.deadline && ['meeting', 'appointment'].includes(i.type));
export const isOverdue = (i) => Boolean(!i.done && i.date && i.date < store.today() && !isPastEvent(i));

/* ---------- one item ---------- */

export function openItem(id) {
  let removeListener = () => {};
  let editing = true;
  modal('Item', (close, draw) => {
    const item = store.get().items.find((x) => x.id === id);
    if (!item) return h('p', {}, 'This item is no longer in your plan.');
    const mutate = (fn) => {
      store.update((s) => {
        const it = s.items.find((x) => x.id === id);
        fn(it);
        store.applyDefaultTime(it);
        it.updatedAt = new Date().toISOString();
        if (it.userArea || it.userType || it.userLabels) store.remember(it);
      });
      draw();
    };
    const others = store.get().items.filter((x) => x.id !== id && !x.done);
    const [result] = analyse([{ ...item, choice: 'both' }], others, store.today());
    const flags = flagsFor(item, store.today()).filter((f) => f.code !== 'past_date');
    return [
      card(item, {
        flags,
        clashes: result.clashes,
        open: editing,
        mutate,
        onToggle: () => { editing = !editing; draw(); },
        extra: h('div', { 'data-key': 'extra' },
          h('p.meta', {}, `${store.sourceName(item.source)} · added ${fmtDate(item.createdAt.slice(0, 10), store.today(), { relative: false })}`),
          item.history.length ? h('p.meta', {}, `Was: ${item.history.map((x) => x.was).join('; ')}`) : null),
      }),
      h('div.actions', {},
        button('Delete', () => {
          const copy = store.clone(item);
          store.update((s) => { s.items = s.items.filter((x) => x.id !== id); });
          close();
          toast(`Deleted "${copy.title}".`, { label: 'Undo', run: () => store.update((s) => { s.items.push(copy); }) });
        }, { kind: 'danger' }),
        firm(flags).length ? button('Confirm item', () => mutate((d) => { d.confirmed = [...new Set([...d.confirmed, ...flags.filter((f) => !f.block).map((f) => f.code)])]; })) : null,
        button(item.done ? 'Mark not done' : 'Mark done', () => mutate((d) => { d.done = !d.done; }), { id: 'done-button' }),
        button('Close', close, { kind: 'primary' })),
    ];
  }, { onClose: () => removeListener() });
}

export function itemRow(item, { clashing } = {}) {
  const review = needsReview(item);
  const overdue = isOverdue(item);
  // Only a row that needs something from you is lifted out of the flat list.
  return h('li.row', { 'data-key': `row-${item.id}`, class: item.done ? 'done' : overdue || review || clashing ? 'flagged' : '' },
    h('input.tick', {
      type: 'checkbox', checked: item.done, 'aria-label': `Done: ${item.title}`,
      onChange: (e) => store.update((s) => { s.items.find((x) => x.id === item.id).done = e.target.checked; }),
    }),
    h('button.row-main', { type: 'button', onClick: () => openItem(item.id) },
      h('span.row-title', {}, item.title || 'No title yet'),
      h('span.meta', {}, [whenText(item), item.area ? store.areaName(item.area) : null, item.priority === 'low' ? 'Low priority' : item.priority === 'high' ? 'High priority' : null].filter(Boolean).join(' · ')),
      h('span.marks', {},
        overdue ? h('span.mark.attention', {}, 'Overdue') : null,
        review ? h('span.mark.attention', {}, 'Needs review') : null,
        clashing ? h('span.mark.attention', {}, 'Possible overlap') : null)));
}

/* ---------- things worth checking ---------- */

export function notices(items, { wide = false } = {}) {
  const s = store.get();
  const now = store.today();
  // A card is a title, one line and one action. Amber (act) is only for what you can settle now;
  // neutral cards are things that may be old or missing; the quiet week hint is a plain row.
  const act = [];
  const old = [];
  const maybe = [];
  const info = [];
  const note = (list, key, title, text, action) => list.push(h('li.notice', { 'data-key': key, class: list === act ? 'act' : list === info ? 'info' : '' },
    h('div', {}, h('h3', {}, title), h('p', {}, text)), action));
  const small = (label, href) => h('a.btn.btn-secondary', { href }, label);
  const unsure = wide ? items.filter(needsReview).length : 0;
  if (unsure) {
    note(act, 'needs-review', 'Needs review', `${unsure} item${unsure > 1 ? 's have' : ' has'} an open question.`,
      button('Show', () => store.update((st) => { st.prefs.range = 'all'; st.prefs.filter = 'review'; }), { id: 'show-review' }));
  }
  for (const [a, b] of allClashes(items.filter((i) => !i.date || i.date >= now)).slice(0, 3)) {
    note(act, `clash-${a.id}-${b.id}`, 'Possible overlap', `${a.title} and ${b.title}, ${fmtDate(a.date, now)} at ${fmtTime(b.time)}.`,
      button('Open', () => openItem(b.id)));
  }
  for (const src of s.sources.filter((x) => x.used)) {
    const st = store.sourceStatus(src, now);
    if (st.code !== 'stale' && st.code !== 'failed') continue;
    const linked = src.id === 'canvas' && store.canvasLink();
    const failed = st.code === 'failed';
    note(failed ? act : old, `src-${src.id}`, failed ? `${src.name} could not be read` : `${src.name} is out of date`,
      failed ? `${st.text}.` : `${st.text.replace(/^Out of date, u/, 'Last u')}.`,
      small(linked ? 'View details' : 'Add update', linked ? '#/sources' : '#/add'));
  }
  const unlisted = syllabusCheck(s.syllabus.filter((e) => !e.date || e.date >= now), s.items);
  if (unlisted.length) {
    note(maybe, 'syllabus', 'Possibly missing', `${unlisted.length} syllabus date${unlisted.length > 1 ? 's are' : ' is'} not in your plan.`,
      small('Review', '#/syllabus'));
  }
  if (s.prefs.quietWeek && !hideQuiet) {
    for (const q of quietWeek(s.items, now, s.config.areas)) {
      note(info, `quiet-${q.area}`, `Quiet week for ${q.name}`, `Nothing in the next 7 days. Sample history shows about ${q.usual}.`,
        button('Dismiss', () => { hideQuiet = true; redraw(); }, { kind: 'quiet' }));
    }
  }
  const all = [...act, ...old, ...maybe, ...info];
  const heading = () => h('h2', {}, 'Worth a check', all.length ? h('span.count', {}, String(all.length)) : null);
  if (!all.length) return wide ? h('section.worth', { 'data-key': 'worth-none' }, heading(), h('p.all-clear', {}, 'Nothing flagged in what you have added.')) : null;
  // Folded away on small screens so the plan stays at the top.
  return h('details.worth', { 'data-key': 'worth', open: wide ? true : null },
    h('summary', { onClick: wide ? (e) => e.preventDefault() : null }, heading()),
    h('ul', {}, all));
}

/** On wide screens: each place you use, and where it stands. */
function sourcesCard() {
  const used = store.get().sources.filter((x) => x.used);
  return h('section.sources-card', { 'data-key': 'sources-card' },
    h('h2', {}, 'Sources'),
    used.length ? h('ul.source-list', {}, used.map((src) => {
      const st = store.sourceStatus(src);
      return h('li', { 'data-key': src.id },
        h('strong', {}, src.name),
        h('span.source-state', { class: st.code }, st.text));
    })) : h('p.meta', {}, 'No sources chosen yet.'),
    h('div.card-actions', {},
      h('a.btn.btn-secondary', { href: '#/sources' }, used.length ? 'Manage sources' : 'Add source'),
      store.canvasLink() ? null : h('a.btn.btn-quiet', { href: '#/sources' }, 'Add Canvas link'),
      keepLink('Open Google Keep', 'home-keep')));
}

export function coverageLine() {
  const used = store.get().sources.filter((x) => x.used);
  if (!used.length) return h('a.coverage', { href: '#/sources', 'data-key': 'coverage' }, h('span', {}, 'No sources chosen yet'), icon('right', 18));
  const tally = {};
  for (const src of used) {
    const code = store.sourceStatus(src).code;
    tally[code] = (tally[code] || 0) + 1;
  }
  const words = { ok: 'up to date', partial: 'partial', stale: 'out of date', none: 'not added', failed: 'failed', waiting: 'need review' };
  return h('a.coverage', { href: '#/sources', 'data-key': 'coverage' },
    h('span', {}, `Sources: ${Object.entries(tally).map(([k, n]) => `${n} ${words[k]}`).join(', ')}`), icon('right', 18));
}

/* ---------- the page ---------- */

export function homeView() {
  const s = store.get();
  const now = store.today();
  const { range, groupBy, filter } = s.prefs;
  const live = s.items.filter((i) => !i.done);
  const inRange = live.filter((i) => (range === 'all' ? true
    : isPastEvent(i) ? false
      : range === 'today' ? i.date && i.date <= now
        : !i.date || diffDays(i.date, now) <= 6));
  const clashIds = new Set(allClashes(live).flat().map((i) => i.id));
  const review = inRange.filter(needsReview);
  const overlapping = inRange.filter((i) => clashIds.has(i.id));
  const active = filter === 'review' && review.length ? 'review' : filter === 'overlap' && overlapping.length ? 'overlap' : 'all';
  const shown = active === 'review' ? review : active === 'overlap' ? overlapping : inRange;
  const done = s.items.filter((i) => i.done);
  const waiting = s.draft?.items.filter((i) => !i.removed).length || 0;
  const setPref = (key, value) => store.update((st) => { st.prefs[key] = value; });
  const later = live.length - inRange.length;

  const chipFor = (value, text) => h('button.chip', { type: 'button', id: `filter-${value}`, 'aria-pressed': String(active === value), onClick: () => setPref('filter', value) }, text);

  const plan = h('div.plan', { 'data-key': 'plan' },
    canvasBanner(),
    waiting ? h('a.banner', { href: '#/review', 'data-key': 'waiting' }, `${waiting} item${waiting > 1 ? 's' : ''} waiting for review`, icon('right', 18)) : null,
    h('div.controls', { 'data-key': 'controls' },
      segmented(range, [['today', 'Today'], ['week', 'This week'], ['all', 'All']], (v) => setPref('range', v), 'Range'),
      h('div.group-tools', {},
        h('label.inline-field', {}, 'Group by', select(groupBy, GROUPINGS, (v) => setPref('groupBy', v), { id: 'group-by' })),
        h('a.text-link', { href: '#/groups' }, 'Edit groups'))),
    review.length || overlapping.length ? h('div.filters', { 'data-key': 'filters' },
      chipFor('all', `All ${inRange.length}`),
      review.length ? chipFor('review', `Needs review ${review.length}`) : null,
      overlapping.length ? chipFor('overlap', `Overlaps ${overlapping.length}`) : null) : null,
    shown.length
      ? groupItems(shown, groupBy).map((g) => h('section.group', { 'data-key': `group-${g.name}` },
        h('h2', {}, g.name, h('span.count', {}, String(g.items.length))),
        h('ul.rows', {}, g.items.map((i) => itemRow(i, { clashing: clashIds.has(i.id) })))))
      : h('div.empty', { 'data-key': 'empty' },
        s.items.length
          ? h('p', {}, range === 'today' ? 'Nothing due today in what you have added.' : 'Nothing in this view.')
          : [h('p', {}, 'Your plan is empty. Add what you have: say it, type it, or upload a screenshot.'),
            h('div.actions', {}, h('a.btn.btn-primary', { href: '#/add' }, 'Add something'), button('Load a sample week', () => store.loadSampleWeek(), { id: 'sample-button' }))]),
    later > 0 && range !== 'all' ? h('p.meta', { 'data-key': 'later' }, `${later} more outside this range. `, h('button.text-link', { type: 'button', onClick: () => setPref('range', 'all') }, 'Show all')) : null,
    done.length ? h('div.done-block', { 'data-key': 'done' },
      h('button.text-link', { type: 'button', onClick: () => { showDone = !showDone; redraw(); } }, `${showDone ? 'Hide' : 'Show'} done (${done.length})`),
      showDone ? h('ul.rows', {}, done.sort(order).map((i) => itemRow(i))) : null) : null);

  const wide = window.matchMedia('(min-width: 1080px)').matches;
  return h('div.page.home', { 'data-key': 'page-home' },
    h('header.page-head', {},
      h('div', {}, wordmark('p.wordmark.mobile-only'), h('h1', {}, 'Home'), h('p.meta', {}, `${fmtDate(now, now, { relative: false })} · ${live.filter((i) => !isPastEvent(i)).length} open`)),
      h('a.icon-btn.mobile-only', { href: '#/settings', 'aria-label': 'Sources, groups and settings', title: 'Sources, groups and settings' }, icon('settings', 22))),
    // Checks on the left, your list in the middle, sources on the right.
    h('div.home-columns', {},
      h('aside.checks', { 'data-key': 'checks', 'aria-label': 'Things to check' }, notices(live, { wide })),
      h('div.center', { 'data-key': 'center' },
        wide ? captureBar({ compact: true }) : null,
        plan),
      h('aside.status', { 'data-key': 'status', 'aria-label': 'Sources' }, wide ? sourcesCard() : coverageLine())));
}

export { confirmBox, iconButton, whenText };
