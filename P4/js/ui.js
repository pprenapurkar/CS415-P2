// Small DOM helpers. Text is always set as text, never as HTML.
import { icon } from './icons.js';

export function h(tag, attrs = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) { const type = k.slice(2).toLowerCase(); el[`on${type}`] = v; (el._on ||= []).push(type); }
    else if (k === 'class') el.className = `${el.className} ${v}`.trim();
    else if (k === 'value') el.value = v;
    else if (k === 'checked' || k === 'selected' || k === 'disabled') el[k] = Boolean(v);
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat(Infinity)) {
    if (c === null || c === undefined || c === false) continue;
    el.append(c.nodeType ? c : String(c));
  }
  // A select's value can only be set after its options exist.
  if (name === 'select' && attrs?.value !== undefined) el.value = attrs.value ?? '';
  return el;
}

export const button = (label, onClick, { kind = 'secondary', iconName, ...attrs } = {}) =>
  h(`button.btn.btn-${kind}`, { type: 'button', onClick, ...attrs }, iconName ? icon(iconName, 18) : null, label);

export const iconButton = (iconName, label, onClick, attrs = {}) =>
  h('button.icon-btn', { type: 'button', 'aria-label': label, title: label, onClick, ...attrs }, icon(iconName, 20));

/** A plain shortcut to Google Keep. Nothing is connected or read. */
export const keepLink = (label = 'Open Google Keep', id) => h('a.btn.btn-quiet.keep-link', {
  href: 'https://keep.google.com/', target: '_blank', rel: 'noopener noreferrer', id,
  'aria-label': 'Open Google Keep in a new tab',
}, `${label} ↗`);

export const wordmark = (tag, attrs = {}) => h(tag, attrs, 'Dual Track');

export const select = (value, options, onChange, attrs = {}) =>
  h('select', { onChange: (e) => onChange(e.target.value), ...attrs, value },
    options.map(([v, label]) => h('option', { value: v }, label)));

export const field = (label, control) => h('label.field', {}, h('span.field-label', {}, label), control);

export const segmented = (value, options, onChange, label) =>
  h('div.segmented', { role: 'group', 'aria-label': label },
    options.map(([v, text]) => h('button', { type: 'button', id: `seg-${label}-${v}`, 'aria-pressed': String(v === value), onClick: () => onChange(v) }, text)));

const keyOf = (n) => (n.nodeType === 1 ? n.getAttribute('data-key') || n.id || '' : '');

/**
 * Update the page in place instead of rebuilding it, so typing, focus and clicks
 * in progress survive a redraw.
 */
export function morph(from, to) {
  if (from.nodeType !== to.nodeType || from.nodeName !== to.nodeName || keyOf(from) !== keyOf(to)) {
    from.replaceWith(to);
    return to;
  }
  if (from.nodeType !== 1) {
    if (from.nodeValue !== to.nodeValue) from.nodeValue = to.nodeValue;
    return from;
  }
  const keep = from.nodeName === 'DETAILS' || from.nodeName === 'DIALOG' ? 'open' : null;
  for (const a of [...from.attributes]) if (a.name !== keep && !to.hasAttribute(a.name)) from.removeAttribute(a.name);
  for (const a of [...to.attributes]) if (from.getAttribute(a.name) !== a.value) from.setAttribute(a.name, a.value);
  for (const type of new Set([...(from._on || []), ...(to._on || [])])) from[`on${type}`] = to[`on${type}`];
  from._on = to._on;

  const old = [...from.childNodes];
  const keyed = new Map(old.filter(keyOf).map((n) => [keyOf(n), n]));
  const used = new Set();
  const incoming = [...to.childNodes];
  let cursor = from.firstChild;
  for (const child of incoming) {
    const key = keyOf(child);
    let match = key ? keyed.get(key) : null;
    if (!match && !key && cursor && !keyOf(cursor) && cursor.nodeName === child.nodeName) match = cursor;
    if (match && !used.has(match)) {
      used.add(match);
      if (match !== cursor) from.insertBefore(match, cursor);
      const result = morph(match, child);
      used.add(result);
      cursor = result.nextSibling;
    } else {
      from.insertBefore(child, cursor);
      used.add(child);
      cursor = child.nextSibling;
    }
  }
  for (const n of old) if (!used.has(n) && n.parentNode === from) n.remove();

  if (['INPUT', 'TEXTAREA', 'SELECT'].includes(from.nodeName)) {
    if (from.type === 'checkbox' || from.type === 'radio') from.checked = to.checked;
    else if (from.type !== 'file' && (document.activeElement !== from || from.nodeName === 'SELECT') && from.value !== to.value) from.value = to.value;
  }
  if (from.nodeName === 'BUTTON') from.disabled = to.disabled;
  return from;
}

/** A dialog that closes on Escape or the backdrop. Returns close(). */
export function modal(title, build, { onClose } = {}) {
  const dialog = h('dialog.modal', { 'aria-label': title });
  let closed = false;
  const close = () => {
    if (closed) return;
    closed = true;
    dialog.close();
    dialog.remove();
    onClose?.();
  };
  const draw = () => {
    if (closed) return;
    const next = h('div', {},
      h('div.modal-head', {}, h('h2', {}, title), iconButton('x', 'Close', close)),
      h('div.modal-body', {}, build(close, draw)));
    if (dialog.firstChild) morph(dialog.firstChild, next);
    else dialog.append(next);
  };
  draw();
  dialog.addEventListener('cancel', (e) => { e.preventDefault(); close(); });
  dialog.addEventListener('click', (e) => { if (e.target === dialog) close(); });
  document.body.append(dialog);
  dialog.showModal();
  return close;
}

export function confirmBox(title, message, yes, onYes, { danger = false } = {}) {
  modal(title, (close) => [
    h('p', {}, message),
    h('div.actions', {}, button('Cancel', close, { kind: 'quiet' }), button(yes, () => { close(); onYes(); }, { kind: danger ? 'danger' : 'primary' })),
  ]);
}

let toastTimer;
export function toast(message, action) {
  document.querySelector('.toast')?.remove();
  const el = h('div.toast', { role: 'status' }, h('span', {}, message),
    action ? h('button', { type: 'button', onClick: () => { el.remove(); action.run(); } }, action.label) : null);
  document.body.append(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.remove(), action ? 7000 : 4000);
}

export function download(name, text, type) {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}
