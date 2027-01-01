/* Jib — app shell, routing and the sale screen. */

import { setLang, getLang, t } from './i18n.js';
import * as store from './store.js';
import { state, hooks, cartSubtotal, cartCount, clearCart } from './state.js';
import { h, icon, toast, openSheet, closeAllSheets, confirmDialog, field, input, vibrate, clear } from './ui.js';
import { printSale, shareOrWhatsApp, saleText, whatsappLink } from './print.js';
import { decodeVideoFrame } from './barcode.js';
import { parseSale, createRecognizer, recognitionAvailable } from './voice.js';
import { renderProducts, renderCredit, renderClosing, renderSettings, renderOnboarding, newProductWithBarcode } from './screens.js';

const TABS = [
  { id: 'sale', icon: 'cart', label: 'nav_sale' },
  { id: 'products', icon: 'box', label: 'nav_products' },
  { id: 'credit', icon: 'book', label: 'nav_credit' },
  { id: 'closing', icon: 'chart', label: 'nav_closing' },
  { id: 'settings', icon: 'gear', label: 'nav_settings' }
];

const view = () => document.getElementById('view');
const topbar = () => document.getElementById('topbar');
const tabbar = () => document.getElementById('tabbar');
const cartHost = () => document.getElementById('cartbar-host');

/* ---------------- boot ---------------- */
async function boot() {
  const settings = await store.getSettings();
  state.settings = settings;
  setLang(settings.lang || 'ar');

  window.addEventListener('online', () => { refreshSync(); toast(t('sync_ok'), 'ok'); });
  window.addEventListener('offline', () => { refreshSync(); toast(t('offline')); });
  window.addEventListener('hashchange', () => navigate(parseHash(), { push: false }));
  window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); state.installPrompt = e; });

  hooks.rerender = () => renderRoute();
  hooks.navigate = (r) => navigate(r);
  hooks.reloadProducts = loadProducts;
  hooks.addToCart = addToCart;
  hooks.refreshSync = refreshSync;
  hooks.startApp = () => { renderShell(); navigate('sale'); };
  hooks.scanBarcode = (cb) => openScanner(cb);
  hooks.newProductWithBarcode = (code) => newProductWithBarcode(code);
  hooks.renderShell = renderShell;

  await loadProducts();
  refreshSync();
  // One-time catch-up: an older install imported the catalogue with no stock.
  store.syncCatalogFromFile('./catalog.json')
    .then(async (res) => {
      if (res && !res.skipped && res.updated) {
        await loadProducts();
        if (state.settings && state.settings.onboarded) renderRoute();
        toast(`${t('catalog_synced')}: ${res.stockFilled}`, 'ok');
      }
    })
    .catch(() => {});
  setInterval(refreshSync, 30000);

  if (!settings.onboarded) {
    renderOnboarding();
    return;
  }
  renderShell();
  navigate(parseHash(), { push: false });
  registerSW();
}

function parseHash() {
  const raw = (location.hash || '').replace(/^#\/?/, '');
  const id = raw.split('?')[0] || 'sale';
  return TABS.some((tb) => tb.id === id) ? id : 'sale';
}

async function loadProducts() {
  state.products = await store.listProducts();
}

/* ---------------- shell ---------------- */
export function renderShell() {
  renderTopbar();
  renderTabbar();
  hooks.renderSale = renderSale;
}

function renderTopbar() {
  const bar = topbar();
  clear(bar);
  const s = state.settings;
  bar.appendChild(h('div', { class: 'shop' },
    h('div', { class: 'brandmark', text: 'J' }),
    h('div', { class: 'titles' },
      h('div', { class: 'shopname', text: s.shop.name || 'Jib' }),
      h('div', { class: 'sub', text: [s.shop.city, t('tagline')].filter(Boolean).join(' · ') })
    )
  ));
  bar.appendChild(h('button', { class: 'icon-btn', 'aria-label': t('language'), onclick: toggleLang, text: getLang() === 'ar' ? 'FR' : 'ع' }));
  bar.appendChild(syncChip());
}

function syncChip() {
  const el = h('button', { class: 'chip-sync', id: 'sync-chip', onclick: showSyncInfo });
  paintSyncChip(el);
  return el;
}

function paintSyncChip(el) {
  const s = state.sync;
  const online = s.online;
  let label = t('sync_local');
  let cls = '';
  if (!online) { label = t('offline'); cls = 'off'; }
  else if (s.configured && s.pending > 0) { label = `${s.pending} ${t('sync_pending')}`; cls = 'warn'; }
  else if (s.configured) { label = t('sync_ok'); }
  el.className = `chip-sync ${cls}`.trim();
  clear(el);
  el.append(h('span', { class: 'dot' }), h('span', { text: label }));
}

async function refreshSync() {
  state.sync = await store.syncState();
  const chip = document.getElementById('sync-chip');
  if (chip) paintSyncChip(chip);
}

function showSyncInfo() {
  const s = state.sync;
  openSheet({
    title: t('sync_section'),
    body: h('div', { class: 'stack' },
      h('div', { class: 'row between' },
        h('span', { class: 'small muted', text: s.online ? t('sync_ok') : t('offline') }),
        h('span', { class: 'pill ' + (s.online ? 'ok' : 'warn'), text: s.online ? 'ONLINE' : 'OFFLINE' })
      ),
      h('p', { class: 'small muted', style: { lineHeight: '1.65', margin: 0 }, text: t('sync_explain') }),
      h('div', { class: 'row between small' },
        h('span', { class: 'muted', text: t('last_backup') }),
        h('span', { text: state.settings.lastBackupAt ? store.fmtDateTime(state.settings.lastBackupAt) : t('never') })
      ),
      h('button', { class: 'btn ghost block', onclick: async () => { await doBackup(); } }, icon('download'), t('backup'))
    )
  });
}

function renderTabbar() {
  const bar = tabbar();
  clear(bar);
  for (const tab of TABS) {
    const btn = h('button', { 'data-tab': tab.id, onclick: () => navigate(tab.id) },
      icon(tab.icon),
      h('span', { text: t(tab.label) })
    );
    bar.appendChild(btn);
  }
  paintTabs();
}

function paintTabs() {
  for (const btn of tabbar().querySelectorAll('button')) {
    btn.classList.toggle('on', btn.dataset.tab === state.route);
  }
}

export function navigate(route, { push = true } = {}) {
  if (!state.settings) return;
  closeAllSheets();
  state.route = route;
  if (push) history.replaceState(null, '', `#/${route}`);
  paintTabs();
  renderRoute();
}

function renderRoute() {
  if (!state.settings) return;
  const el = view();
  clear(el);
  el.scrollTop = 0;
  cartHost().innerHTML = '';
  switch (state.route) {
    case 'sale': renderSale(el); break;
    case 'products': renderProducts(el); break;
    case 'credit': renderCredit(el); break;
    case 'closing': renderClosing(el); break;
    case 'settings': renderSettings(el); break;
    default: renderSale(el);
  }
}

async function toggleLang() {
  const next = getLang() === 'ar' ? 'fr' : 'ar';
  state.settings = await store.saveSettings({ lang: next });
  setLang(next);
  renderTopbar();
  renderTabbar();
  renderRoute();
}

/* ---------------- sale screen ---------------- */
function filteredProducts() {
  const q = (state.q || '').trim().toLowerCase();
  return state.products.filter((p) => {
    if (p.active === false) return false;
    if (state.cat && p.cat !== state.cat) return false;
    if (!q) return true;
    return (p.name || '').toLowerCase().includes(q)
      || (p.nameFr || '').toLowerCase().includes(q)
      || String(p.barcode || '').includes(q);
  });
}

function categories() {
  const set = new Set();
  for (const p of state.products) if (p.cat) set.add(p.cat);
  return [...set];
}

function renderSale(el) {
  const searchInput = input({
    type: 'search',
    placeholder: t('search_products'),
    value: state.q,
    enterkeyhint: 'search',
    oninput: (e) => { state.q = e.target.value; state.gridLimit = 48; paintGrid(); },
    onkeydown: (e) => {
      if (e.key === 'Enter') {
        const raw = e.target.value.trim();
        if (!raw) return;
        const exact = store.findInList(state.products, raw);
        if (exact) { addToCart(exact); state.q = ''; e.target.value = ''; paintGrid(); toast(`${exact.name} · ${store.money(exact.price)}`, 'ok'); return; }
        if (/^\d{6,}$/.test(raw)) { openUnknownBarcode(raw); }
      }
    }
  });

  const searchbar = h('div', { class: 'searchbar' },
    h('div', { class: 'wrap' },
      h('span', { class: 'ico' }, icon('search')),
      searchInput
    ),
    h('button', { class: 'scan-btn', 'aria-label': t('scan'), onclick: () => openScanner() }, icon('scan')),
    h('button', { class: 'scan-btn voice-btn', 'aria-label': t('voice'), onclick: () => openVoiceSheet() }, '🎤')
  );

  const chips = h('div', { class: 'chips' });
  const grid = h('div', { class: 'pgrid' });
  const heldBanner = h('div');
  el.append(searchbar, heldBanner, chips, grid);
  paintHeld();

  function paintChips() {
    clear(chips);
    const cats = categories();
    const mk = (label, value) => h('button', {
      class: `chip${(state.cat || null) === value ? ' on' : ''}`,
      text: label,
      onclick: () => { state.cat = value; state.gridLimit = 48; paintChips(); paintGrid(); }
    });
    chips.appendChild(mk(t('all_cats'), null));
    for (const c of cats) chips.appendChild(mk(c, c));
  }

  function paintGrid() {
    clear(grid);
    const all = filteredProducts();
    const limit = state.gridLimit || 48;
    const list = all.slice(0, limit);
    if (!state.products.length) {
      grid.appendChild(h('div', { class: 'empty', style: { gridColumn: '1 / -1' } },
        h('div', { class: 'big', text: '📦' }),
        h('div', { text: t('no_products') }),
        h('button', { class: 'btn primary', style: { marginTop: '14px' }, text: t('new_product'), onclick: () => hooks.navigate('products') })
      ));
      return;
    }
    if (!list.length) {
      grid.appendChild(h('div', { class: 'empty', style: { gridColumn: '1 / -1' }, text: t('no_results') }));
      return;
    }
    for (const p of list) {
      const inCart = state.cart.find((l) => l.productId === p.id);
      const stock = Number(p.stock || 0);
      const stockCls = stock <= 0 ? 'out' : stock <= 3 ? 'low' : '';
      const card = h('button', {
        class: `pcard${stock <= 0 ? ' out' : ''}`,
        onclick: (e) => { addToCart(p); card.classList.remove('pop'); void card.offsetWidth; card.classList.add('pop'); paintGrid(); }
      },
        h('span', { class: 'phead' },
          p.image ? h('img', {
            class: 'thumb', src: p.image, alt: '', loading: 'lazy', decoding: 'async',
            onerror: (e) => { e.target.style.display = 'none'; }
          }) : null,
          h('span', { class: 'pname', text: getLang() === 'fr' && p.nameFr ? p.nameFr : p.name })
        ),
        h('span', { class: 'prow' },
          h('span', { class: 'pprice', text: store.money(p.price, { bare: true }) }),
          h('span', { class: `pstock ${stockCls}`, text: `${store.qtyLabel(stock)}` })
        )
      );
      if (inCart) card.appendChild(h('span', { class: 'inq', text: store.qtyLabel(inCart.qty) }));
      grid.appendChild(card);
    }
    if (all.length > list.length) {
      grid.appendChild(h('button', {
        class: 'btn ghost', style: { gridColumn: '1 / -1', marginTop: '6px' },
        text: `${t('show_more')} (${all.length - list.length})`,
        onclick: () => { state.gridLimit = limit + 48; paintGrid(); }
      }));
    }
  }

  async function paintHeld() {
    const held = await store.listHeld();
    clear(heldBanner);
    if (!held.length) return;
    const total = held.reduce((sum, hk) => sum + (hk.lines || []).reduce((s, l) => s + l.price * l.qty, 0), 0);
    heldBanner.appendChild(h('button', {
      class: 'card', style: { width: '100%', padding: '11px 13px', display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '10px', textAlign: 'start' },
      onclick: () => openHeldSheet()
    },
      h('span', { class: 'avatar', style: { background: 'var(--accent-50)', color: 'var(--accent)' } }, icon('clock')),
      h('span', { class: 'grow' },
        h('div', { class: 't', text: `${t('held')} · ${held.length}` }),
        h('div', { class: 's', text: store.money(total) })
      ),
      h('span', { class: 'muted' }, icon('chevron'))
    ));
  }

  paintChips();
  paintGrid();
  paintCartbar();
}

function openHeldSheet() {
  const body = h('div', { class: 'stack' });
  const sheet = openSheet({ title: t('held'), body, tall: false });
  paint();
  async function paint() {
    const held = await store.listHeld();
    clear(body);
    if (!held.length) { body.appendChild(h('div', { class: 'empty', text: t('held_empty') })); return; }
    for (const hk of held) {
      const total = (hk.lines || []).reduce((s, l) => s + l.price * l.qty, 0);
      body.appendChild(h('div', { class: 'card', style: { padding: '12px' } },
        h('div', { class: 'row between' },
          h('div', { class: 'grow' },
            h('div', { class: 't', text: store.fmtTime(hk.ts) }),
            h('div', { class: 's', text: `${(hk.lines || []).length} ${t('items')} · ${store.money(total)}` })
          ),
          h('button', {
            class: 'btn sm primary', text: t('resume'),
            onclick: () => {
              state.cart = (hk.lines || []).map((l) => ({ ...l }));
              state.heldId = hk.id;
              state.customerId = hk.customerId || null;
              state.discount = hk.discount || 0;
              sheet.close();
              paintCartbar();
              renderRoute();
            }
          }),
          h('button', {
            class: 'btn sm ghost', 'aria-label': t('delete'),
            onclick: async () => { await store.deleteHeld(hk.id); paint(); }
          }, icon('trash'))
        )
      ));
    }
  }
}


/* ---------------- voice ---------------- */
function undoToast(message, onUndo) {
  const host = document.getElementById('toast-host');
  if (!host) return;
  clear(host);
  const bar = h('div', { class: 'toast undo' },
    h('span', { text: message }),
    h('button', { class: 'undo-btn', text: t('undo'), onclick: () => { clear(host); onUndo(); } })
  );
  host.appendChild(bar);
  setTimeout(() => { if (bar.parentNode) clear(host); }, 5000);
}

function attachSwipe(el, onRemove) {
  let x0 = null;
  let dx = 0;
  el.addEventListener('touchstart', (e) => {
    x0 = e.touches[0].clientX;
    dx = 0;
    el.style.transition = 'none';
  }, { passive: true });
  el.addEventListener('touchmove', (e) => {
    if (x0 === null) return;
    dx = Math.min(0, e.touches[0].clientX - x0);
    el.style.transform = `translateX(${Math.max(dx, -110)}px)`;
  }, { passive: true });
  el.addEventListener('touchend', () => {
    el.style.transition = 'transform .18s';
    el.style.transform = '';
    const gone = dx < -70;
    x0 = null;
    if (gone) onRemove();
  });
}

function openVoiceSheet() {
  const supported = recognitionAvailable();
  const body = h('div');
  const foot = h('div', { class: 'stack' });
  const sheet = openSheet({ title: t('voice_title'), body, footer: foot, tall: true });
  const transcript = h('div', { class: 'vtranscript', text: '' });
  const status = h('div', { class: 'vtiny', text: supported ? t('voice_lang') : t('voice_unsupported') });
  const results = h('div', { class: 'vresults' });
  const manual = input({ type: 'text', placeholder: t('voice_sample'), dir: 'auto' });
  const mic = h('button', { class: 'vmic', 'aria-label': t('voice') }, '🎤');
  let parsed = { items: [], unknown: [] };
  let listening = false;
  let lang = 'ar-MA';

  function paintResults() {
    clear(results);
    if (!parsed.items.length && !parsed.unknown.length) return;
    results.appendChild(h('div', { class: 'vhead', text: t('voice_understood') }));
    parsed.items.forEach((it) => {
      const stepper = h('div', { class: 'stepper' },
        h('button', { 'aria-label': 'minus', onclick: () => { it.qty = Math.max(0.25, Math.round((it.qty - 1) * 100) / 100); paintResults(); } }, icon('minus')),
        h('span', { class: 'qty', text: store.qtyLabel(it.qty) }),
        h('button', { 'aria-label': 'plus', onclick: () => { it.qty = Math.round((it.qty + 1) * 100) / 100; paintResults(); } }, icon('plus'))
      );
      results.appendChild(h('div', { class: `vitem${it.confidence === 'low' ? ' low' : ''}` },
        h('div', { class: 'vname', text: it.name }),
        h('div', { class: 'vsaid', text: `${it.said}${it.confidence === 'low' ? ' · ' + t('voice_low') : ''}` }),
        stepper
      ));
    });
    for (const u of parsed.unknown) {
      results.appendChild(h('div', { class: 'vitem unk' },
        h('div', { class: 'vname', text: u }),
        h('div', { class: 'vsaid', text: t('voice_unknown') })
      ));
    }
  }

  function run(text) {
    const txt = String(text || '').trim();
    if (!txt) return;
    transcript.textContent = txt;
    parsed = parseSale(txt, state.products);
    if (!parsed.items.length && !parsed.unknown.length) status.textContent = t('voice_none');
    paintResults();
  }

  function listen() {
    if (!supported) return;
    if (listening) { try { if (window.__jibRec && window.__jibRec.stop) window.__jibRec.stop(); } catch (e) { /* ignore */ } return; }
    let rec = createRecognizer({
      lang,
      onPartial: (txt) => { transcript.textContent = txt; },
      onFinal: (txt) => { run(txt); },
      onError: (err) => {
        listening = false;
        mic.classList.remove('on');
        if (err === 'language-not-supported' && lang !== 'ar-SA') { lang = 'ar-SA'; status.textContent = t('voice_lang'); listen(); return; }
        if (err === 'not-allowed' || err === 'service-not-allowed' || err === 'network' || err === 'audio-capture') status.textContent = t('voice_need_net');
        else status.textContent = `${t('error')}: ${err}`;
      },
      onEnd: () => { listening = false; mic.classList.remove('on'); }
    });
    if (!rec) return;
    window.__jibRec = rec;
    listening = true;
    mic.classList.add('on');
    status.textContent = t('voice_listening');
    try { rec.start(); } catch (e) { listening = false; mic.classList.remove('on'); }
  }

  mic.addEventListener('click', listen);

  const manualRow = h('div', { class: 'vmanual' },
    manual,
    h('button', { class: 'btn ghost sm', text: t('voice_analyse'), onclick: () => run(manual.value) })
  );

  body.append(
    h('div', { class: 'vwrap' }, mic, h('div', { class: 'vtiny', text: t('voice_listen') })),
    transcript,
    status,
    results,
    h('div', { class: 'vhead', text: t('voice_type_instead') }),
    manualRow,
    h('div', { class: 'vnote', text: t('voice_need_net') })
  );

  foot.appendChild(h('button', {
    class: 'btn primary block',
    onclick: () => {
      if (!parsed.items.length) { toast(t('voice_none')); return; }
      for (const it of parsed.items) addLineQty(it.product, it.qty);
      closeAllSheets();
      toast(`${t('voice_added')} · ${parsed.items.length}`, 'ok');
    }
  }, icon('cart'), t('voice_add')));

  if (supported) setTimeout(listen, 350);
  paintResults();
}

/* ---------------- cart ---------------- */
export function addToCart(product) {
  const existing = state.cart.find((l) => l.productId === product.id);
  if (existing) existing.qty += 1;
  else {
    state.cart.push({
      productId: product.id,
      name: getLang() === 'fr' && product.nameFr ? product.nameFr : product.name,
      price: product.price,
      cost: product.cost || 0,
      qty: 1
    });
  }
  vibrate(10);
  paintCartbar();
}

export function addLineQty(product, qty) {
  const n = Math.max(0, Number(qty) || 1);
  const existing = state.cart.find((l) => l.productId === product.id);
  if (existing) existing.qty = Math.round((existing.qty + n) * 100) / 100;
  else {
    state.cart.push({
      productId: product.id,
      name: getLang() === 'fr' && product.nameFr ? product.nameFr : product.name,
      price: product.price,
      cost: product.cost || 0,
      qty: n
    });
  }
  vibrate(10);
  paintCartbar();
}

function removeLine(index, repaint = () => {}) {
  const removed = state.cart[index];
  if (!removed) return;
  state.cart.splice(index, 1);
  paintCartbar();
  repaint();
  vibrate(15);
  undoToast(t('removed_line'), () => {
    state.cart.splice(index, 0, removed);
    paintCartbar();
    repaint();
  });
}

function setQty(index, qty) {
  const line = state.cart[index];
  if (!line) return;
  if (qty <= 0) state.cart.splice(index, 1);
  else line.qty = qty;
  paintCartbar();
}

function paintCartbar() {
  const host = cartHost();
  clear(host);
  const count = cartCount();
  if (!count) return;
  const total = cartSubtotal() - state.discount;
  host.appendChild(h('div', { class: 'cartbar' },
    h('div', { class: 'info', onclick: openTicketSheet },
      h('div', { class: 'count', text: `${store.qtyLabel(count)} ${t('items_in_ticket')}` }),
      h('div', { class: 'total', text: store.money(total) })
    ),
    h('button', { class: 'go', onclick: openTicketSheet }, icon('cart'), t('open_ticket'))
  ));
  if (state.route === 'sale') {
    const grid = view().querySelector('.pgrid');
    if (grid) {
      // keep the "in ticket" badges fresh
      const cards = grid.querySelectorAll('.pcard');
      const list = filteredProducts();
      cards.forEach((card, i) => {
        const p = list[i];
        if (!p) return;
        const line = state.cart.find((l) => l.productId === p.id);
        let badge = card.querySelector('.inq');
        if (line) {
          if (!badge) { badge = h('span', { class: 'inq' }); card.appendChild(badge); }
          badge.textContent = store.qtyLabel(line.qty);
        } else if (badge) badge.remove();
      });
    }
  }
}

function ticketTotals() {
  const subtotal = cartSubtotal();
  const discount = Math.min(state.discount, subtotal);
  const total = subtotal - discount;
  const s = state.settings;
  const rate = s.tax && s.tax.enabled ? Number(s.tax.rate) || 0 : 0;
  const inclusive = !s.tax || s.tax.inclusive !== false;
  const tax = rate ? (inclusive ? Math.round((total * rate) / (100 + rate)) : Math.round((total * rate) / 100)) : 0;
  return { subtotal, discount, total, tax, rate, inclusive };
}

function openTicketSheet() {
  if (!state.cart.length) { toast(t('cart_empty')); return; }
  const body = h('div');
  const foot = h('div', { class: 'stack' });
  const sheet = openSheet({ title: t('ticket'), body, footer: foot, tall: false });

  function paint() {
    clear(body);
    clear(foot);
    const lines = h('div', { class: 'lines' });
    state.cart.forEach((line, i) => {
      const row = h('div', { class: 'line' },
        h('span', { class: 'lname', text: line.name }),
        h('span', { class: 'ltotal', text: store.money(line.price * line.qty, { bare: true }) }),
        h('div', { class: 'lmeta' },
          h('div', { class: 'stepper' },
            h('button', { 'aria-label': 'minus', onclick: () => { setQty(i, line.qty - 1); paint(); } }, icon('minus')),
            h('span', { class: 'qty', text: store.qtyLabel(line.qty) }),
            h('button', { 'aria-label': 'plus', onclick: () => { setQty(i, line.qty + 1); paint(); } }, icon('plus'))
          ),
          h('span', { class: 'lprice', text: `${store.money(line.price, { bare: true })} × ${store.qtyLabel(line.qty)}` }),
          h('button', { class: 'ldel', 'aria-label': t('delete'), onclick: () => removeLine(i, paint) }, icon('trash'))
        )
      );
      attachSwipe(row, () => removeLine(i, paint));
      lines.appendChild(row);
    });
    body.appendChild(lines);

    const totals = ticketTotals();
    body.appendChild(h('div', { class: 'totals' },
      totals.discount > 0 ? h('div', { class: 'trow' }, h('span', { text: t('subtotal') }), h('span', { class: 'v', text: store.money(totals.subtotal) })) : null,
      totals.discount > 0 ? h('div', { class: 'trow' }, h('span', { text: t('discount') }), h('span', { class: 'v', text: `-${store.money(totals.discount)}` })) : null,
      totals.tax > 0 ? h('div', { class: 'trow' }, h('span', { text: `${t('tax')} ${totals.rate}%` }), h('span', { class: 'v', text: store.money(totals.tax) })) : null,
      h('div', { class: 'trow grand' }, h('span', { text: t('total') }), h('span', { class: 'v', text: store.money(totals.total) }))
    ));

    body.appendChild(h('div', { class: 'row', style: { gap: '8px', marginTop: '10px' } },
      h('button', {
        class: 'btn ghost sm',
        onclick: () => {
          const inp = input({ type: 'text', inputmode: 'decimal', placeholder: '0,00', value: totals.discount ? (totals.discount / 100).toFixed(2) : '' });
          openSheet({
            title: t('discount'),
            body: field(t('discount'), inp),
            footer: h('button', {
              class: 'btn primary block', text: t('save'), onclick: () => {
                state.discount = Math.min(store.parseAmount(inp.value), cartSubtotal());
                paint();
                paintCartbar();
                document.querySelectorAll('.sheet-scrim').forEach((x) => x.remove());
                closeAllSheets();
                openTicketSheet();
              }
            })
          });
        }
      }, icon('edit'), t('discount')),
      h('button', { class: 'btn ghost sm', onclick: () => { clearCart(); closeAllSheets(); paintCartbar(); } }, icon('trash'), t('cancel'))
    ));

    foot.appendChild(h('button', {
      class: 'btn primary block',
      onclick: () => { sheet.close(); openPaySheet(); }
    }, icon('check'), `${t('pay')} · ${store.money(totals.total)}`));
    foot.appendChild(h('button', {
      class: 'btn ghost block',
      onclick: async () => {
        if (!state.cart.length) return;
        await store.holdTicket({ lines: state.cart, customerId: state.customerId, note: state.note, discount: state.discount });
        clearCart();
        closeAllSheets();
        renderRoute();
        toast(t('hold_done'), 'ok');
      }
    }, icon('clock'), t('hold')));
  }

  paint();
  sheet.body.style.paddingBottom = '4px';
}

/* ---------------- pay ---------------- */
function openPaySheet() {
  if (!state.cart.length) return;
  const totals = ticketTotals();
  let method = 'cash';
  let paid = totals.total;
  let customerId = state.customerId;
  let customerName = state.customerName;

  const body = h('div', { class: 'stack' });
  const foot = h('div', { class: 'stack' });
  const sheet = openSheet({ title: t('pay'), body, footer: foot, tall: false });

  const amountInput = input({
    class: 'input num', type: 'text', inputmode: 'decimal',
    value: (totals.total / 100).toFixed(2),
    style: { fontSize: '22px', fontWeight: '800', textAlign: 'center' },
    oninput: () => { paid = store.parseAmount(amountInput.value); paintFooter(); }
  });

  function paint() {
    clear(body);
    body.appendChild(h('div', { class: 'paygrid' },
      payBtn('cash', 'cash', t('pay_cash')),
      payBtn('card', 'card', t('pay_card')),
      payBtn('credit', 'book', t('pay_credit'))
    ));
    if (method === 'cash' || method === 'credit') {
      body.appendChild(h('div', { class: 'field', style: { marginTop: '12px' } },
        h('label', { text: t('cash_received') }),
        amountInput,
        h('div', { class: 'cashchips', style: { marginTop: '8px' } },
          ...quickAmounts(totals.total).map((v) => h('button', {
            text: store.money(v, { bare: true }),
            onclick: () => { paid = v; amountInput.value = (v / 100).toFixed(2); paintFooter(); }
          }))
        )
      ));
    }
    if (method === 'credit') {
      body.appendChild(h('div', { class: 'card', style: { padding: '12px', marginTop: '10px' } },
        h('div', { class: 'row between' },
          h('div', { class: 'grow' },
            h('div', { class: 't', text: customerName || t('pick_customer') }),
            h('div', { class: 's', text: t('remaining') + ': ' + store.money(Math.max(0, totals.total - paid)) })
          ),
          h('button', { class: 'btn sm ghost', text: t('pick_customer'), onclick: pickCustomer })
        )
      ));
    }
    paintFooter();
  }

  function payBtn(id, ic, label) {
    return h('button', {
      class: method === id ? 'on' : '',
      onclick: () => {
        method = id;
        if (id === 'cash') { paid = totals.total; amountInput.value = (totals.total / 100).toFixed(2); }
        if (id === 'card') { paid = totals.total; }
        if (id === 'credit') { paid = 0; amountInput.value = '0.00'; }
        paint();
      }
    }, icon(ic), h('span', { text: label }));
  }

  async function pickCustomer() {
    const customers = await store.customerBalances();
    const sheet2 = openSheet({
      title: t('pick_customer'),
      tall: true,
      body: h('div', { class: 'stack' },
        customers.length ? h('div', { class: 'list wrap' }, ...customers.map((row) => h('button', {
          class: 'item', style: { width: '100%', textAlign: 'start' },
          onclick: () => { customerId = row.customer.id; customerName = row.customer.name; sheet2.close(); paint(); }
        },
          h('span', { class: 'avatar', text: (row.customer.name || '?').slice(0, 1) }),
          h('span', { class: 'grow' }, h('div', { class: 't', text: row.customer.name }), h('div', { class: 's', text: row.customer.phone || '' })),
          h('span', { class: 'amt neg', text: row.balance > 0 ? store.money(row.balance, { bare: true }) : '' })
        ))) : h('div', { class: 'empty', text: t('no_customers') })
      ),
      footer: h('button', {
        class: 'btn primary block', onclick: async () => {
          const nameInp = input({ placeholder: t('customer_name_ph') });
          const phoneInp = input({ type: 'tel', placeholder: t('phone') });
          const s3 = openSheet({
            title: t('new_customer'),
            body: h('div', { class: 'stack' }, field(t('name'), nameInp), field(t('phone') + ' (' + t('optional') + ')', phoneInp)),
            footer: h('button', {
              class: 'btn primary block', text: t('save'), onclick: async () => {
                if (!nameInp.value.trim()) { toast(t('field_required'), 'err'); return; }
                const c = await store.saveCustomer({ name: nameInp.value, phone: phoneInp.value });
                customerId = c.id; customerName = c.name;
                s3.close(); sheet2.close(); paint();
              }
            })
          });
        }
      }, icon('plus'), t('new_customer'))
    });
  }

  function paintFooter() {
    clear(foot);
    const change = Math.max(0, paid - totals.total);
    const due = Math.max(0, totals.total - paid);
    if (method === 'cash') {
      foot.appendChild(h('div', { class: `change-box${paid < totals.total ? ' neg' : ''}` },
        h('span', { text: paid < totals.total ? t('remaining') : t('change') }),
        h('span', { class: 'num', text: store.money(paid < totals.total ? totals.total - paid : change) })
      ));
    }
    if (method === 'credit') {
      foot.appendChild(h('div', { class: 'change-box' },
        h('span', { text: t('remaining') }),
        h('span', { class: 'num', text: store.money(due) })
      ));
    }
    const disabled = method === 'credit' && !customerId;
    foot.appendChild(h('button', {
      class: 'btn primary block', disabled,
      onclick: async (e) => {
        const btn = e.currentTarget;
        btn.disabled = true;
        try {
          if (method === 'credit' && !customerId) { toast(t('credit_needs_customer'), 'err'); btn.disabled = false; return; }
          const sale = await store.createSale({
            lines: state.cart,
            discount: totals.discount,
            method,
            paid: method === 'card' ? totals.total : paid,
            customerId,
            note: state.note,
            heldId: state.heldId
          });
          sale.customerName = customerName;
          state.lastSale = sale;
          clearCart();
          closeAllSheets();
          await loadProducts();
          paintCartbar();
          renderRoute();
          showSaleDone(sale);
        } catch (err) {
          console.error(err);
          toast(err && err.message ? err.message : t('error'), 'err');
          btn.disabled = false;
        }
      }
    }, icon('check'), t('confirm') + ' · ' + store.money(totals.total)));
    if (method === 'credit' && !customerId) {
      foot.appendChild(h('div', { class: 'tiny', style: { color: 'var(--danger)', textAlign: 'center' }, text: t('credit_needs_customer') }));
    }
  }

  paint();
}

function quickAmounts(total) {
  const options = new Set([total]);
  for (const step of [1000, 2000, 5000, 10000, 20000]) {
    const up = Math.ceil(total / step) * step;
    if (up > total) options.add(up);
  }
  return [...options].sort((a, b) => a - b).slice(0, 5);
}

function showSaleDone(sale) {
  const body = h('div', { class: 'stack', style: { alignItems: 'center', textAlign: 'center', padding: '10px 0' } },
    h('div', { style: { width: '62px', height: '62px', borderRadius: '50%', background: 'var(--brand-50)', color: 'var(--brand)', display: 'grid', placeItems: 'center' } },
      icon('check')),
    h('div', { style: { fontSize: '20px', fontWeight: '800' }, text: t('sale_done') }),
    h('div', { class: 'muted small', text: `${t('ticket_no')} ${sale.no} · ${store.fmtTime(sale.ts)}` }),
    h('div', { style: { fontSize: '30px', fontWeight: '800', color: 'var(--brand)' }, text: store.money(sale.total) }),
    sale.change > 0 ? h('div', { class: 'change-box', style: { width: '100%' } }, h('span', { text: t('change') }), h('span', { class: 'num', text: store.money(sale.change) })) : null,
    sale.due > 0 ? h('div', { class: 'change-box', style: { width: '100%' } }, h('span', { text: t('remaining') }), h('span', { class: 'num', text: store.money(sale.due) })) : null
  );
  const foot = h('div', { class: 'stack' },
    h('div', { class: 'row', style: { gap: '8px' } },
      h('button', { class: 'btn primary grow', onclick: () => printSale(sale, state.settings) }, icon('print'), t('print')),
      h('button', { class: 'btn ghost grow', onclick: () => printSale(sale, state.settings) }, icon('download'), t('pdf'))
    ),
    h('div', { class: 'row', style: { gap: '8px' } },
      h('button', { class: 'btn ghost grow', onclick: () => shareOrWhatsApp(sale, state.settings) }, icon('whatsapp'), t('whatsapp')),
      h('button', { class: 'btn grow', onclick: () => { closeAllSheets(); hooks.navigate('sale'); } }, icon('cart'), t('new_sale'))
    )
  );
  openSheet({ title: t('sale_done'), body, footer: foot });
}

/* ---------------- barcode scanner ---------------- */
async function openScanner(onDetected) {
  if (!navigator.mediaDevices) {
    toast(t('scan_nocamera'), 'err');
    return;
  }
  let stream = null;
  let raf = null;
  let done = false;
  const video = h('video', { playsinline: true, muted: true, autoplay: true, style: { width: '100%', borderRadius: '14px', background: '#000' } });
  const hint = h('div', { class: 'tiny muted', text: t('scan_hint') });
  const sheet = openSheet({
    title: t('scan'),
    body: h('div', { class: 'stack' }, hint, video,
      h('button', { class: 'btn ghost block', text: t('enter_manually'), onclick: () => { stop(); sheet.close(); } })
    ),
    onClose: stop
  });

  function stop() {
    done = true;
    if (raf) cancelAnimationFrame(raf);
    if (stream) stream.getTracks().forEach((tr) => tr.stop());
    stream = null;
  }

  const canvas = document.createElement('canvas');
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  let detector = null;
  if ('BarcodeDetector' in window) {
    try {
      const wanted = ['ean_13', 'ean_8', 'upc_a', 'upc_e', 'code_128', 'code_39', 'itf', 'codabar', 'qr_code'];
      let formats;
      try {
        const supported = await window.BarcodeDetector.getSupportedFormats();
        const filtered = wanted.filter((f) => supported.includes(f));
        if (filtered.length) formats = filtered;
      } catch (e) { /* default formats */ }
      detector = formats ? new window.BarcodeDetector({ formats }) : new window.BarcodeDetector();
    } catch (e) { detector = null; }
  }

  function accept(raw) {
    if (done || !raw) return;
    done = true;
    stop();
    sheet.close();
    if (onDetected) { onDetected(raw); return; }
    store.findProductByBarcode(raw).then((product) => {
      if (product) {
        addToCart(product);
        paintCartbar();
        toast(`${product.name} · ${store.money(product.price)}`, 'ok');
      } else {
        openUnknownBarcode(raw);
      }
    }).catch(() => openUnknownBarcode(raw));
  }

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: { ideal: 'environment' }, width: { ideal: 1280 }, height: { ideal: 720 } }
    });
    video.srcObject = stream;
    try { await video.play(); } catch (e) { /* some browsers need a user gesture; the loop still reads frames */ }

    const started = Date.now();
    const tick = async () => {
      if (done) return;
      let code = null;
      if (detector) {
        try {
          const codes = await detector.detect(video);
          if (codes && codes.length) code = codes[0].rawValue;
        } catch (e) { /* decoder unavailable on this frame */ }
      }
      if (!code) {
        try { code = decodeVideoFrame(video, canvas, ctx); } catch (e) { /* frame not ready */ }
      }
      if (code) { accept(String(code)); return; }
      if (Date.now() - started > 20000 && !state.scanHintShown) {
        state.scanHintShown = true;
        hint.textContent = t('scan_slow');
      }
      raf = requestAnimationFrame(tick);
    };
    tick();
  } catch (err) {
    stop();
    sheet.close();
    const name = err && (err.name || '');
    if (name === 'NotAllowedError' || name === 'SecurityError') toast(t('scan_permission'), 'err');
    else if (name === 'NotFoundError') toast(t('scan_nocamera'), 'err');
    else toast(t('scan_unsupported'), 'err');
  }
}

/* ---------------- backup ---------------- */
export async function doBackup() {
  const data = await store.exportBackup();
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `jib-backup-${stamp}.json` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  state.settings = await store.getSettings();
  toast(t('backup_done'), 'ok');
}

/* ---------------- service worker ---------------- */
function registerSW() {
  if (!('serviceWorker' in navigator)) return;
  navigator.serviceWorker.register('./sw.js', { updateViaCache: 'none' })
    .then((reg) => {
      reg.addEventListener('updatefound', () => {
        const fresh = reg.installing;
        if (!fresh) return;
        fresh.addEventListener('statechange', () => {
          if (fresh.state === 'installed' && navigator.serviceWorker.controller) {
            // a newer build is cached and will be used on the next launch
            console.info('jib: update ready');
          }
        });
      });
    })
    .catch((err) => console.warn('sw failed', err));
}

/* ---------------- go ---------------- */
boot().catch((err) => {
  console.error(err);
  const el = view();
  el.innerHTML = '';
  el.appendChild(h('div', { class: 'empty' }, h('div', { text: t('error') }), h('div', { class: 'tiny', text: String(err && err.message || err) })));
});

export { state, hooks };
