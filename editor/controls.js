// Small DOM builders for labelled, keyboard-usable controls. Every input gets a <label for>.

let nextId = 0;
export const uid = (prefix = 'c') => `${prefix}-${++nextId}`;

/** h('div.row', { title: 'x', onclick }, child, 'text') */
export function h(tag, props = {}, ...children) {
  const [name, ...classes] = tag.split('.');
  const el = document.createElement(name || 'div');
  if (classes.length) el.className = classes.join(' ');
  for (const [k, v] of Object.entries(props ?? {})) {
    if (v === undefined || v === null || v === false) continue;
    if (k.startsWith('on')) el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (k in el && !k.includes('-') && k !== 'list') el[k] = v;
    else el.setAttribute(k, v === true ? '' : v);
  }
  for (const c of children.flat()) if (c !== null && c !== undefined && c !== false) el.append(c);
  return el;
}

const fmt = (v, step) => {
  const d = String(step).includes('.') ? String(step).split('.')[1].length : 0;
  return Number(v).toFixed(d);
};

/** A slider row: label, range, live value. `onInput(value)` fires on every move. */
export function rangeRow({ label, min, max, step = 1, value, unit = '', onInput, hint }) {
  const id = uid('range');
  const input = h('input', { id, type: 'range', min, max, step, value });
  const out = h('output', { htmlFor: id }, `${fmt(value, step)}${unit}`);
  input.addEventListener('input', () => { out.textContent = `${fmt(input.value, step)}${unit}`; onInput(Number(input.value)); });
  const row = h('div.row.range-row', {}, h('label', { htmlFor: id }, label), input, out);
  if (hint) row.title = hint;
  row.set = (v) => { input.value = v; out.textContent = `${fmt(v, step)}${unit}`; };
  return row;
}

export function selectRow({ label, options, value, onChange }) {
  const id = uid('select');
  const select = h('select', { id }, options.map(([v, text]) => h('option', { value: String(v) }, text)));
  select.value = String(value);
  select.addEventListener('change', () => onChange(select.value));
  const row = h('div.row', {}, h('label', { htmlFor: id }, label), select);
  row.set = (v) => { select.value = String(v); };
  return row;
}

export function checkRow({ label, checked, onChange }) {
  const id = uid('check');
  const input = h('input', { id, type: 'checkbox', checked });
  input.addEventListener('change', () => onChange(input.checked));
  const row = h('div.row.check-row', {}, h('label', { htmlFor: id }, label), input);
  row.set = (v) => { input.checked = !!v; };
  return row;
}

export function colorRow({ label, value, onInput }) {
  const id = uid('color');
  const input = h('input', { id, type: 'color', value });
  const out = h('output', { htmlFor: id }, value);
  input.addEventListener('input', () => { out.textContent = input.value; onInput(input.value); });
  const row = h('div.row.color-row', {}, h('label', { htmlFor: id }, label), input, out);
  row.set = (v) => { input.value = v; out.textContent = v; };
  return row;
}

/** A collapsible section; native <details> so it opens with Enter/Space. */
export function section(title, { open = false, id } = {}, ...body) {
  return h('details.section', { open, id }, h('summary', {}, title), h('div.section-body', {}, ...body));
}

export function button(text, onclick, { kind = '', title, type = 'button' } = {}) {
  return h(`button${kind ? `.${kind}` : ''}`, { type, onclick, title }, text);
}

/** Polite live region for status text. */
export const status = (cls = '') => h(`p.status${cls ? `.${cls}` : ''}`, { role: 'status', 'aria-live': 'polite' });

export function download(blob, filename) {
  const a = h('a', { href: URL.createObjectURL(blob), download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 30_000);
}

/** Calls fn at most once per animation frame with the latest arguments. */
export function perFrame(fn) {
  let pending = null;
  return (...args) => {
    const first = pending === null;
    pending = args;
    if (first) requestAnimationFrame(() => { const a = pending; pending = null; fn(...a); });
  };
}
