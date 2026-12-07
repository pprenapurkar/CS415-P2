// The Add screen: a text box with microphone, camera and upload, and what happens to each.
import { h, button, modal, toast, confirmBox } from '../ui.js';
import { parseDump } from '../engine/parse.js';
import { tidySpoken } from '../engine/classify.js';
import { readScreenshot } from '../engine/screenshot.js';
import { ocr } from '../ocr.js';
import { listen, speechSupported } from '../speech.js';
import { icon } from '../icons.js';
import * as store from '../store.js';

// Kept outside the saved state: it only matters while this tab is open.
const ui = { text: '', voice: null, interim: '', voiceNote: '', method: 'text', busy: null, error: null };
let redraw = () => {};
export const setRedraw = (fn) => { redraw = fn; };
export const captureState = ui;

/* ---------- drafts ---------- */

function addToDraft(items, { method, source, skipped = [], meta = {} }) {
  const had = store.get().draft?.items.some((i) => !i.removed);
  store.update((s) => {
    if (!s.draft || !s.draft.items.some((i) => !i.removed)) {
      s.draft = { method, source, items: [], skipped: [], notes: [], range: null, layout: null, partial: null, ...meta };
    } else if (meta.notes) {
      s.draft.notes = [...new Set([...s.draft.notes, ...meta.notes])];
      Object.assign(s.draft, { range: meta.range ?? s.draft.range, layout: meta.layout ?? s.draft.layout, method, source });
    }
    s.draft.items.push(...items);
    s.draft.skipped.push(...skipped);
  });
  if (had) toast('Added to the review you already had open.');
  location.hash = '#/review';
}

/* ---------- Canvas ---------- */

/** Puts what Canvas has that you haven't decided on onto the review screen. */
export function reviewCanvas() {
  const waiting = store.canvasWaiting();
  if (!waiting.length) { location.hash = '#/review'; return; }
  const uids = new Set(waiting.map((e) => e.uid));
  if (store.get().draft) store.update((s) => { s.draft.items = s.draft.items.filter((d) => !uids.has(d.feedUid)); });
  const drafts = waiting.map((e) => store.makeDraft({
    title: e.title, raw: e.title, date: e.date, time: e.time, endTime: e.endTime,
    feedUid: e.uid, feedSig: e.sig, feedKind: e.kind, feedCourse: e.course,
    issues: e.repeats ? [{ code: 'repeats', msg: 'This repeats. Only this one date is added.' }] : [],
  }, 'canvas', 'canvas'));
  addToDraft(drafts, { method: 'canvas', source: 'canvas' });
}

export function canvasBanner() {
  const waiting = store.canvasWaiting();
  if (!waiting.length) return null;
  const changed = waiting.filter((e) => e.change === 'changed').length;
  const fresh = waiting.length - changed;
  const text = [fresh ? `${fresh} new` : null, changed ? `${changed} changed` : null].filter(Boolean).join(', ');
  return h('button.banner', { type: 'button', 'data-key': 'canvas-waiting', id: 'canvas-review', onClick: reviewCanvas }, `From Canvas: ${text}. Review`, icon('right', 18));
}

/* ---------- text and voice ---------- */

function submitText() {
  if (ui.voice) return;
  const text = ui.text.trim();
  if (!text) { document.getElementById('capture-text')?.focus(); return; }
  const { items, skipped } = parseDump(tidySpoken(text, store.get().config.courses), { today: store.today() });
  if (!items.length) {
    ui.error = {
      message: 'No task found in that. Try something like "Submit the report by Friday", or add it by hand.',
      detail: skipped.map((s) => `"${s.text}": ${s.why}`).join(' '),
    };
    redraw();
    return;
  }
  const method = ui.method;
  const drafts = items.map((i) => store.makeDraft(i, method, ''));
  ui.text = '';
  ui.method = 'text';
  ui.error = null;
  ui.voiceNote = '';
  addToDraft(drafts, { method, source: '', skipped });
}

const join = (...parts) => parts.map((p) => p.trim()).filter(Boolean).join(' ');

export function stopVoice() {
  ui.voice?.stop();
}

function startVoice() {
  if (ui.voice) { stopVoice(); return; }
  const before = ui.text;
  ui.error = null;
  ui.voiceNote = '';
  ui.interim = '';
  let ended = false;
  const handle = listen({
    onText(finalText, interim) {
      ui.text = join(before, finalText);
      ui.interim = interim;
      ui.voiceNote = '';
      redraw();
      const box = document.getElementById('capture-text');
      if (box) box.scrollTop = box.scrollHeight;
    },
    onQuiet() { ui.voiceNote = 'Nothing heard yet. Speak when ready, or press Stop.'; redraw(); },
    onError(message) {
      ui.error = { message };
      ui.voice = null;
      ui.interim = '';
      redraw();
    },
    onEnd(finalAndInterim) {
      ended = true;
      ui.voice = null;
      if (finalAndInterim) { ui.text = join(before, finalAndInterim); ui.method = 'voice'; }
      ui.interim = '';
      ui.voiceNote = finalAndInterim ? 'Check the words below, fix anything misheard, then press Find tasks.' : '';
      redraw();
    },
  });
  if (!ended && !ui.error) ui.voice = handle;
  redraw();
}

/* ---------- pictures ---------- */

function loadImage(blob) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(blob);
    const img = new Image();
    img.onload = () => { resolve(img); setTimeout(() => URL.revokeObjectURL(url), 1000); };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That file is not a picture this browser can open.')); };
    img.src = url;
  });
}

export async function processImages(files, source, method = 'screenshot') {
  if (ui.busy) { toast('Still reading the last picture.'); return; }
  ui.error = null;
  ui.busy = { total: files.length, index: 0, progress: 0, label: 'Opening', cancelled: false };
  const job = ui.busy;
  location.hash = '#/add';
  redraw();
  const drafts = [];
  const notes = [];
  let range = null;
  let layout = null;
  let failed = 0;
  let failure = '';
  for (const [index, file] of files.entries()) {
    Object.assign(job, { index, progress: 0.02, label: 'Opening' });
    redraw();
    try {
      const image = await loadImage(file);
      const result = await readScreenshot(image, ocr, {
        today: store.today(),
        onProgress: (p, label) => { if (job.progress !== p) { Object.assign(job, { progress: p, label }); redraw(); } },
      });
      if (job.cancelled) return;
      if (!result.items.length) { failed += 1; continue; }
      layout = result.layout;
      notes.push(...result.notes);
      if (result.range) {
        range = range
          ? { from: range.from < result.range.from ? range.from : result.range.from, to: range.to > result.range.to ? range.to : result.range.to }
          : result.range;
      }
      for (const item of result.items) {
        drafts.push(store.makeDraft({ ...item, title: item.title, raw: item.title }, method, source, result.layout));
      }
    } catch (error) {
      failed += 1;
      failure = error?.message || String(error);
    }
    if (job.cancelled) return;
  }
  ui.busy = null;
  if (!drafts.length) {
    if (source) store.markSourceFailed(source);
    ui.error = {
      message: method === 'photo'
        ? 'Nothing readable in that photo. Printed text works best: flat page, good light, close up.'
        : 'No dated items could be read from that picture. A month, week or list view with the title and dates visible works best.',
      detail: failure,
    };
    redraw();
    return;
  }
  if (failed) notes.push(`${failed} of ${files.length} pictures could not be read.`);
  addToDraft(drafts, { method, source, meta: { notes: [...new Set(notes)], range, layout } });
  redraw();
}

/** One tap to say where a picture came from, then read it. */
export function askSource(files, method = 'screenshot') {
  const pictures = [...files].filter((f) => f.type.startsWith('image/'));
  if (!pictures.length) { toast('Choose a picture file (PNG or JPG). PDFs are not read yet.'); return; }
  const all = store.get().sources.filter((s) => s.id !== 'syllabus');
  const ordered = [...all.filter((s) => s.used), ...all.filter((s) => !s.used)];
  modal(pictures.length > 1 ? `Where are these ${pictures.length} pictures from?` : 'Where is this from?', (close) => [
    h('div.choice-list', {},
      ordered.map((s) => button(s.name, () => { close(); processImages(pictures, s.id, method); }, { kind: 'choice' })),
      button('Something else', () => { close(); processImages(pictures, '', method); }, { kind: 'choice' })),
  ]);
}

export function openCamera() {
  let stream = null;
  let message = '';
  let started = false;
  const stop = () => { stream?.getTracks().forEach((t) => t.stop()); stream = null; };
  const video = h('video', { autoplay: true, playsinline: true });
  video.muted = true;
  const fallback = h('input.visually-hidden', {
    type: 'file', accept: 'image/*', capture: 'environment', id: 'camera-file',
  });
  let closeModal = () => {};
  fallback.onchange = () => { const files = [...fallback.files]; closeModal(); if (files.length) askSource(files, 'photo'); };
  closeModal = modal('Take a photo', (close, draw) => {
    if (!started) {
      started = true;
      if (!navigator.mediaDevices?.getUserMedia) message = 'The camera is not available here. Choose a photo file instead.';
      else {
        navigator.mediaDevices.getUserMedia({ video: { facingMode: 'environment', width: { ideal: 2560 }, height: { ideal: 1440 } } })
          .then((s) => {
            if (!video.isConnected) { s.getTracks().forEach((t) => t.stop()); return; }
            stream = s;
            video.srcObject = s;
            draw();
          })
          .catch(() => { message = 'The camera is blocked or missing. Allow it from the address bar, or choose a photo file.'; draw(); });
      }
    }
    const holder = h('div.camera', { 'data-key': 'camera-holder' });
    if (!message) holder.append(video);
    return [
      h('p.meta', {}, 'Printed text only. Hold the page flat and fill the frame. Everything read from a photo is marked to check.'),
      message ? h('p.error-text', {}, message) : holder,
      fallback,
      h('div.actions', {},
        button('Choose a photo file', () => fallback.click()),
        message ? null : button('Take photo', () => {
          if (!video.videoWidth) { toast('The camera is still starting.'); return; }
          const canvas = h('canvas', { width: video.videoWidth, height: video.videoHeight });
          canvas.getContext('2d').drawImage(video, 0, 0);
          canvas.toBlob((blob) => { close(); askSource([new File([blob], 'photo.png', { type: 'image/png' })], 'photo'); }, 'image/png');
        }, { kind: 'primary' })),
    ];
  }, { onClose: stop });
  // The video element must stay the same node across redraws.
  setTimeout(() => { const holder = document.querySelector('.camera'); if (holder && !holder.firstChild && !message) holder.append(video); }, 0);
}

/* ---------- the capture bar ---------- */

// Ways in that sit with the text box: a symbol and a short name, never a competing main button.
const tool = (iconName, name, label, onClick, id) => h('button.btn.btn-quiet.tool', { type: 'button', id, 'aria-label': label, title: label, onClick },
  icon(iconName, 18), h('span.tool-name', {}, name));

export function captureBar({ compact = false } = {}) {
  const listening = Boolean(ui.voice);
  const file = h('input.visually-hidden', {
    type: 'file', accept: 'image/*', multiple: true, id: 'capture-file', tabindex: '-1',
    onChange: (e) => { const files = [...e.target.files]; e.target.value = ''; if (files.length) askSource(files); },
  });
  return h('section.capture', {
    'data-key': 'capture',
    class: listening ? 'listening' : '',
    onDragover: (e) => { e.preventDefault(); },
    onDrop: (e) => { e.preventDefault(); if (e.dataTransfer?.files?.length) askSource(e.dataTransfer.files); },
  },
    compact ? h('h2.capture-title', { 'data-key': 'title' }, 'Add to your plan') : null,
    listening ? h('p.listening-line', { role: 'status', 'data-key': 'listening' }, h('span.dot'), 'Listening. Say your tasks one after another.') : null,
    h('textarea', {
      id: 'capture-text',
      rows: compact ? '3' : '5',
      'aria-label': 'Type, paste or say your tasks',
      placeholder: compact ? 'Type, paste or say your tasks.' : 'Type, paste or say what you have to do. Several at once is fine.\nFor example: Submit the report by Tuesday. Dentist Friday at 4.',
      value: ui.text,
      readonly: listening,
      onInput: (e) => { ui.text = e.target.value; if (!ui.text.trim()) ui.method = 'text'; },
      onKeydown: (e) => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) submitText(); },
      onPaste: (e) => { const files = [...(e.clipboardData?.files || [])]; if (files.length) { e.preventDefault(); askSource(files); } },
    }),
    listening && ui.interim ? h('p.interim', { 'data-key': 'interim' }, ui.interim) : null,
    h('div.capture-tools', { 'data-key': 'tools' },
      listening
        ? button('Stop', stopVoice, { kind: 'primary', iconName: 'stop', id: 'mic-button' })
        : h('div.tool-group', { 'data-key': 'group' },
          tool('mic', 'Speak', speechSupported() ? 'Speak your tasks' : 'Speech needs Chrome', startVoice, 'mic-button'),
          tool('camera', 'Photo', 'Take a photo', openCamera, 'camera-button'),
          tool('upload', 'Upload', 'Upload screenshots', () => document.getElementById('capture-file').click(), 'upload-button')),
      file,
      listening ? null : button('Find tasks', submitText, { kind: 'primary', id: 'find-button' })),
    ui.voiceNote ? h('p.hint', { role: 'status', 'data-key': 'note' }, ui.voiceNote) : null,
    ui.error ? h('div.error', { role: 'alert', 'data-key': 'error' },
      h('p', {}, ui.error.message),
      ui.error.detail ? h('p.meta', {}, ui.error.detail) : null,
      h('div.actions', {}, h('a.btn.btn-secondary', { href: '#/manual', onClick: () => { ui.error = null; } }, 'Add by hand'), button('Dismiss', () => { ui.error = null; redraw(); }, { kind: 'quiet' }))) : null);
}

function busyPanel() {
  const { total, index, progress, label } = ui.busy;
  return h('section.panel', { 'data-key': 'busy', role: 'status' },
    h('h2', {}, total > 1 ? `Reading picture ${index + 1} of ${total}` : 'Reading your picture'),
    h('progress', { max: '1', value: String(progress) }),
    h('p.meta', {}, `${label}. This happens on your computer and can take a few seconds.`),
    button('Cancel', () => { ui.busy.cancelled = true; ui.busy = null; redraw(); }, { kind: 'quiet' }));
}

export const steps = (current) => h('ol.steps', { 'aria-label': 'Progress' },
  ['Add', 'Capture', 'Review'].flatMap((name, i) => [
    i ? h('li.sep', { 'aria-hidden': 'true' }, icon('right', 14)) : null,
    h('li', { class: i === current ? 'on' : i < current ? 'done' : '', 'aria-current': i === current ? 'step' : null },
      h('span.step-no', { 'aria-hidden': 'true' }, i < current ? icon('check', 13) : String(i + 1)),
      name,
      i < current ? h('span.visually-hidden', {}, ', done') : null),
  ]));

export function addView() {
  const draft = store.get().draft;
  const waiting = draft?.items.filter((i) => !i.removed).length || 0;
  return h('div.page.narrow', { 'data-key': 'page-add' },
    h('header.page-head', {}, h('div', {}, h('h1', {}, 'Add'), h('p.meta', {}, 'Nothing is added to your plan until you check it.'))),
    steps(ui.busy || ui.voice ? 1 : 0),
    canvasBanner(),
    waiting ? h('a.banner', { href: '#/review', 'data-key': 'waiting' }, `${waiting} item${waiting > 1 ? 's' : ''} waiting for review`, icon('right', 18)) : null,
    ui.busy ? busyPanel() : captureBar(),
    ui.busy ? null : h('ul.link-rows', { 'data-key': 'links' },
      h('li', {}, h('a', { href: '#/manual' }, h('span', {}, h('strong', {}, 'Add by hand'), h('span.meta', {}, 'One item with a short form')), icon('right', 18))),
      h('li', {}, h('a', { href: '#/syllabus' }, h('span', {}, h('strong', {}, 'Paste a syllabus'), h('span.meta', {}, 'Check for things not posted yet')), icon('right', 18)))),
    h('p.hint', { 'data-key': 'privacy' }, 'Screenshots are read on this computer and are not uploaded. Chrome’s microphone sends your audio to Google to turn it into text.'));
}

export { confirmBox };
