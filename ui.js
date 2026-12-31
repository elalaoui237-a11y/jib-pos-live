/* Jib — small DOM toolkit: hyperscript, icons, sheets, toasts. No framework. */

export function h(tag, props, ...children) {
  const el = document.createElement(tag);
  if (props) {
    for (const [key, value] of Object.entries(props)) {
      if (value === null || value === undefined || value === false) continue;
      if (key === 'class') el.className = value;
      else if (key === 'text') el.textContent = value;
      else if (key === 'html') el.innerHTML = value;
      else if (key === 'style' && typeof value === 'object') Object.assign(el.style, value);
      else if (key === 'dataset') Object.assign(el.dataset, value);
      else if (key.startsWith('on') && typeof value === 'function') el.addEventListener(key.slice(2).toLowerCase(), value);
      else if (value === true) el.setAttribute(key, '');
      else el.setAttribute(key, value);
    }
  }
  append(el, children);
  return el;
}

function append(el, children) {
  for (const child of children) {
    if (child === null || child === undefined || child === false) continue;
    if (Array.isArray(child)) append(el, child);
    else if (child instanceof Node) el.appendChild(child);
    else el.appendChild(document.createTextNode(String(child)));
  }
}

export function clear(el) { while (el.firstChild) el.removeChild(el.firstChild); }

/* ---------- icons ---------- */
const PATHS = {
  cart: 'M3 4h2l2.4 11.2a2 2 0 0 0 2 1.6h7.8a2 2 0 0 0 2-1.6L21 8H6M9 20a1 1 0 1 0 0 .01M18 20a1 1 0 1 0 0 .01',
  box: 'M21 8.5 12 3 3 8.5v7L12 21l9-5.5v-7ZM3.3 8.6 12 13.5l8.7-4.9M12 13.5V21',
  book: 'M4 5.5A2.5 2.5 0 0 1 6.5 3H20v16.5H6.5A2.5 2.5 0 0 0 4 22V5.5ZM8 7h8M8 11h6',
  chart: 'M4 20V10M10 20V4M16 20v-7M22 20H2',
  gear: 'M12 15.5a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7Z M19.4 15a1.7 1.7 0 0 0 .3 1.9l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-2.9 1.2 2 2 0 1 1-4 0 1.7 1.7 0 0 0-2.9-1.2l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1A1.7 1.7 0 0 0 3 15a2 2 0 1 1 0-4 1.7 1.7 0 0 0 1.2-2.9l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1A1.7 1.7 0 0 0 10 4.6a2 2 0 1 1 4 0 1.7 1.7 0 0 0 2.9 1.2l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1A1.7 1.7 0 0 0 21 11a2 2 0 1 1 0 4Z',
  search: 'M11 19a8 8 0 1 0 0-16 8 8 0 0 0 0 16ZM21 21l-4.3-4.3',
  scan: 'M4 8V6a2 2 0 0 1 2-2h2M16 4h2a2 2 0 0 1 2 2v2M20 16v2a2 2 0 0 1-2 2h-2M8 20H6a2 2 0 0 1-2-2v-2M4 12h16',
  plus: 'M12 5v14M5 12h14',
  minus: 'M5 12h14',
  trash: 'M4 7h16M10 11v6M14 11v6M6 7l1 12a2 2 0 0 0 2 2h6a2 2 0 0 0 2-2l1-12M9 7V4h6v3',
  close: 'M6 6l12 12M18 6 6 18',
  check: 'M20 6 9 17l-5-5',
  chevron: 'M9 6l6 6-6 6',
  print: 'M6 9V3h12v6M6 18H4v-6h16v6h-2M8 14h8v7H8z',
  whatsapp: 'M20.5 11.6a8.5 8.5 0 0 1-12.6 7.5L3 20.5l1.5-4.7A8.5 8.5 0 1 1 20.5 11.6Z M8.6 7.9c.3 0 .6.2.8.6l.6 1.3c.1.3.1.5-.1.7l-.5.5c-.2.2-.2.4-.1.6.5.9 1.3 1.7 2.2 2.2.2.1.4.1.6-.1l.5-.5c.2-.2.4-.2.7-.1l1.3.6c.4.2.6.5.6.8 0 1.2-1 2.2-2.2 2.2-2.9 0-6.3-3.4-6.3-6.3 0-1.2 1-2.2 2.2-2.2Z',
  share: 'M12 16V4M8 8l4-4 4 4M5 14v5a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2v-5',
  cash: 'M3 7h18v10H3zM12 12a2.2 2.2 0 1 0 0 .01M6 10v4M18 10v4',
  card: 'M3 6h18v12H3zM3 10h18M7 15h3',
  wallet: 'M4 7h14a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2H4a2 2 0 0 1-2-2V7a2 2 0 0 1 2-2h11M17 13h.01',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8ZM4 21c0-3.6 3.6-6 8-6s8 2.4 8 6',
  phone: 'M5 3h4l2 5-2.5 1.5a12 12 0 0 0 5 5L15 12l5 2v4a2 2 0 0 1-2.2 2A17 17 0 0 1 3 5.2 2 2 0 0 1 5 3Z',
  alert: 'M12 8v5M12 17h.01M10.3 3.9 2.5 17.4A2 2 0 0 0 4.2 20.5h15.6a2 2 0 0 0 1.7-3.1L13.7 3.9a2 2 0 0 0-3.4 0Z',
  download: 'M12 4v11M8 11l4 4 4-4M4 19h16',
  upload: 'M12 16V5M8 9l4-4 4 4M4 19h16',
  wifi_off: 'M2 2l20 20M8.5 15.5a5 5 0 0 1 7 0M5 12a10 10 0 0 1 3.5-2.3M15.5 9.7A10 10 0 0 1 19 12M12 19h.01',
  install: 'M12 3v10M8 9l4 4 4-4M4 17v2a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2v-2',
  edit: 'M4 20h4l10-10-4-4L4 16v4ZM14 6l4 4',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18ZM12 7v5l3 2',
  back: 'M15 6l-6 6 6 6',
  arrow: 'M20 12H4M10 6l-6 6 6 6',
  bag: 'M6 8h12l1 12H5L6 8ZM9 8V6a3 3 0 0 1 6 0v2',
  lock: 'M6 11h12v9H6zM9 11V8a3 3 0 0 1 6 0v3',
  spark: 'M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M18 6l-2.5 2.5M8.5 15.5 6 18'
};

export function icon(name, cls) {
  const path = PATHS[name] || PATHS.spark;
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('fill', 'none');
  svg.setAttribute('stroke', 'currentColor');
  svg.setAttribute('stroke-width', '1.8');
  svg.setAttribute('stroke-linecap', 'round');
  svg.setAttribute('stroke-linejoin', 'round');
  svg.setAttribute('aria-hidden', 'true');
  if (cls) svg.setAttribute('class', cls);
  const p = document.createElementNS('http://www.w3.org/2000/svg', 'path');
  p.setAttribute('d', path);
  svg.appendChild(p);
  return svg;
}

/* ---------- toast ---------- */
let toastTimer = null;
export function toast(message, kind = '') {
  const host = document.getElementById('toast-host');
  if (!host) return;
  clear(host);
  const el = h('div', { class: `toast ${kind}`.trim(), text: message });
  host.appendChild(el);
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => clear(host), 2400);
}

export function vibrate(pattern = 12) {
  if (navigator.vibrate) { try { navigator.vibrate(pattern); } catch (e) { /* ignore */ } }
}

/* ---------- sheet ---------- */
let openStack = [];

export function openSheet({ title, body, footer, tall = false, onClose }) {
  const host = document.getElementById('sheet-host');
  const scrim = h('div', { class: 'sheet-scrim' });
  const bodyEl = h('div', { class: 'sheet-body' });
  const footEl = footer ? h('div', { class: 'sheet-foot' }) : null;
  const sheet = h('div', { class: `sheet${tall ? ' tall' : ''}`, role: 'dialog', 'aria-modal': 'true' },
    h('div', { class: 'sheet-head' },
      h('h2', { text: title || '' }),
      h('button', { class: 'close', 'aria-label': 'close', onclick: () => close() }, icon('close'))
    ),
    bodyEl,
    footEl
  );
  if (typeof body === 'function') body(bodyEl, { close }); else if (body) bodyEl.appendChild(body);
  if (footEl) { if (typeof footer === 'function') footer(footEl, { close }); else footEl.appendChild(footer); }
  host.append(scrim, sheet);
  document.body.style.overflow = 'hidden';

  function close() {
    scrim.remove();
    sheet.remove();
    openStack = openStack.filter((s) => s !== close);
    if (!openStack.length) document.body.style.overflow = '';
    if (onClose) onClose();
  }
  scrim.addEventListener('click', close);
  openStack.push(close);
  return { close, body: bodyEl, footer: footEl, sheet };
}

export function closeAllSheets() {
  [...openStack].forEach((fn) => fn());
  openStack = [];
}

export function sheetOpen() { return openStack.length > 0; }

/* ---------- confirm ---------- */
export function confirmDialog({ title, message, confirmLabel = 'OK', cancelLabel = 'إلغاء', danger = false }) {
  return new Promise((resolve) => {
    let answered = false;
    const s = openSheet({
      title,
      body: h('p', { class: 'small muted', style: { margin: '4px 2px 10px', lineHeight: '1.6' }, text: message || '' }),
      footer: h('div', { class: 'row', style: { gap: '8px' } },
        h('button', { class: 'btn ghost grow', text: cancelLabel, onclick: () => { answered = true; s.close(); resolve(false); } }),
        h('button', { class: `btn grow ${danger ? 'danger' : 'primary'}`, text: confirmLabel, onclick: () => { answered = true; s.close(); resolve(true); } })
      ),
      onClose: () => { if (!answered) resolve(false); }
    });
  });
}

/* ---------- form field helpers ---------- */
export function field(label, input, hint) {
  return h('label', { class: 'field' },
    h('span', { text: label }),
    input,
    hint ? h('span', { class: 'tiny muted', text: hint }) : null
  );
}

export function input(props) {
  return h('input', { class: 'input', autocomplete: 'off', ...props });
}

export function download(filename, text, mime = 'application/json') {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: filename });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 4000);
}
