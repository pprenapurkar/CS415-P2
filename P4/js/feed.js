// Your Canvas calendar link: fetched when the app opens, every 15 minutes, and when you press Refresh.
// The local server (serve.py) does the fetching, because a web page is not allowed to read the link itself.
import { parseICS, diffFeed } from './engine/icsread.js';
import * as store from './store.js';

export const REFRESH_MINUTES = 15;
let busy = false;
export const isBusy = () => busy;

const NEEDS_SERVER = 'Reading a link needs the app to be started with the new serve.py. Stop the old one, start this one and reload.';
const MESSAGES = {
  bad_link: 'That does not look like a calendar link. Copy it again from Canvas: Calendar, then Calendar Feed.',
  not_public: 'That address is not a public https link, so it was not opened.',
  not_calendar: 'The link opened, but it is not a calendar feed. Copy the link from Calendar Feed in Canvas.',
  rejected: 'Canvas did not accept the link. It may have been copied only partly. Copy it again.',
  offline: 'Could not reach that address. Check your internet connection and try again.',
  certificate: 'Python could not verify the secure connection. On a Mac, open Applications, your Python folder, and run "Install Certificates.command", then restart serve.py.',
  too_big: 'That calendar is too large to read.',
};

export function tidyLink(raw) {
  const text = String(raw).trim().replace(/^webcals?:\/\//i, 'https://');
  try {
    const url = new URL(text);
    return url.protocol === 'https:' && url.hostname.includes('.') ? url.href : null;
  } catch { return null; }
}

async function download(url) {
  let response;
  try {
    response = await fetch('/feed', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Dual-Track': '1' }, body: JSON.stringify({ url }) });
  } catch { throw new Error('The local server is not running. Start serve.py again.'); }
  if (response.ok && (response.headers.get('Content-Type') || '').startsWith('text/calendar')) return response.text();
  let code = '';
  try { code = (await response.json()).error; } catch { /* an older server answers with a web page */ }
  throw new Error(MESSAGES[code] || NEEDS_SERVER);
}

/** Put what the calendar says next to what you already have. Nothing is added to the plan here. */
export function readCalendar(text, { fromLink }) {
  const { events } = parseICS(text);
  store.update((s) => {
    const result = diffFeed(events, { items: s.items, seen: s.canvas.seen, today: store.today() });
    Object.assign(s.canvas, {
      pending: result.pending,
      gone: fromLink ? result.gone : [],
      count: result.upcoming,
      error: null,
      checkedAt: new Date().toISOString(),
      how: fromLink ? 'link' : 'file',
    });
    const source = s.sources.find((x) => x.id === 'canvas');
    source.used = true;
    source.failed = false;
    if (!result.pending.length) Object.assign(source, { lastAdded: store.today(), partial: false });
  });
}

/** Saves the link only once it has actually worked. */
export async function addLink(raw) {
  const url = tidyLink(raw);
  if (!url) throw new Error(MESSAGES.bad_link);
  const text = await download(url);
  parseICS(text);
  store.setCanvasLink(url);
  readCalendar(text, { fromLink: true });
}

export async function refresh() {
  const url = store.canvasLink();
  if (!url || busy) return;
  busy = true;
  store.update(() => {});
  try {
    const text = await download(url);
    // The link may have been removed while we waited.
    if (store.canvasLink() === url) readCalendar(text, { fromLink: true });
  } catch (error) {
    if (store.canvasLink() === url) store.update((s) => { s.canvas.error = error.message; });
  } finally {
    busy = false;
    store.update(() => {});
  }
}

export function removeLink() {
  store.setCanvasLink('');
  store.update((s) => { Object.assign(s.canvas, { pending: [], gone: [], count: 0, error: null, checkedAt: null, how: null }); });
}

/** Called once when the app opens. */
export function keepFresh() {
  const due = () => {
    const last = store.get().canvas.checkedAt;
    return !last || Date.now() - Date.parse(last) >= REFRESH_MINUTES * 60000;
  };
  refresh();
  setInterval(refresh, REFRESH_MINUTES * 60000);
  document.addEventListener('visibilitychange', () => { if (!document.hidden && due()) refresh(); });
}
