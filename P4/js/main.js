// Routing and redrawing. Open index.html through a local server (see README.md).
import { h, morph, wordmark } from './ui.js';
import { icon } from './icons.js';
import * as store from './store.js';
import { keepFresh } from './feed.js';
import * as capture from './views/capture.js';
import * as review from './views/review.js';
import * as home from './views/home.js';
import * as calendar from './views/calendar.js';
import * as manage from './views/manage.js';

const ROUTES = {
  home: home.homeView,
  calendar: calendar.calendarView,
  add: capture.addView,
  review: review.reviewView,
  manual: manage.manualView,
  setup: manage.setupView,
  sources: manage.sourcesView,
  groups: manage.groupsView,
  syllabus: manage.syllabusView,
  settings: manage.settingsView,
};
const NAV = [['home', 'Home', 'home'], ['calendar', 'Calendar', 'calendar'], ['add', 'Add', 'plus']];
const MORE = [['sources', 'Sources', 'layers'], ['groups', 'Groups', 'tags'], ['settings', 'Settings', 'settings']];
const SECTION = { review: 'add', manual: 'add', syllabus: 'add', setup: 'settings' };

const route = () => {
  const name = location.hash.replace(/^#\/?/, '') || 'home';
  return ROUTES[name] ? name : 'home';
};

const link = (current) => ([id, label, iconName]) => h('a', { href: `#/${id}`, 'data-key': id, 'aria-current': (SECTION[current] || current) === id ? 'page' : null }, icon(iconName, 20), h('span', {}, label));

let scheduled = false;
function draw() {
  scheduled = false;
  const name = store.get().setupDone ? route() : 'setup';
  const bare = name === 'setup' && !store.get().setupDone;
  const next = h('div', { id: 'app', class: bare ? 'bare' : '' },
    bare ? null : h('nav.nav', { 'aria-label': 'Main', 'data-key': 'nav' },
      wordmark('p.wordmark'),
      h('div.nav-main', {}, NAV.map(link(name))),
      h('div.nav-more', {}, MORE.map(link(name)))),
    h('main', { 'data-key': `main-${name}`, id: 'main' }, ROUTES[name]()));
  morph(document.getElementById('app'), next);
}
const redraw = () => {
  if (scheduled) return;
  scheduled = true;
  // After the current event finishes, so a click that follows a blur still lands.
  setTimeout(draw, 0);
};

store.load();
for (const view of [capture, review, home, calendar, manage]) view.setRedraw(redraw);
store.subscribe(redraw);
let last = route();
window.addEventListener('hashchange', () => {
  const next = route();
  if (next !== last) {
    // Voice and error messages belong to the screen you were on.
    if (next !== 'add' || last !== 'add') capture.captureState.error = null;
    capture.stopVoice();
  }
  last = next;
  document.querySelectorAll('dialog').forEach((d) => d.dispatchEvent(new Event('cancel', { cancelable: true })));
  draw();
  window.scrollTo(0, 0);
});
window.matchMedia('(min-width: 1080px)').addEventListener('change', redraw);
window.addEventListener('storage', () => { store.load(); redraw(); });
draw();
keepFresh();
