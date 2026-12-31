/* Jib — domain logic. A sale, its stock movement and its credit line are written
   in a single IndexedDB transaction, so a ticket can never half-land. */

import * as db from './db.js';
import { getLang } from './i18n.js';

export const APP_VERSION = '1.0.24';

export const DEFAULT_SETTINGS = {
  v: 1,
  lang: 'ar',
  shop: {
    name: 'Jib',
    legal: '',
    address: '',
    city: '',
    phone: '',
    ice: '',
    rc: '',
    if: '',
    tva: '',
    footer: 'شكرا على ثقتكم · Merci de votre visite'
  },
  tax: { enabled: true, rate: 20, inclusive: true },
  currency: 'MAD',
  ticket: { showTax: true, showBarcode: false, copies: 1 },
  allowNegativeStock: true,
  syncUrl: '',
  lastBackupAt: null,
  lastSyncAt: null,
  onboarded: false
};

const CURRENCY = { ar: 'د.م.', fr: 'DH' };

/* ---------- money ---------- */
export function parseAmount(value) {
  if (value === null || value === undefined) return 0;
  let s = String(value).trim();
  // Arabic-Indic digits → Latin
  s = s.replace(/[\u0660-\u0669]/g, (d) => String(d.charCodeAt(0) - 0x0660))
       .replace(/[\u06F0-\u06F9]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  s = s.replace(/[^\d.,-]/g, '');
  if (!s) return 0;
  const lastComma = s.lastIndexOf(',');
  const lastDot = s.lastIndexOf('.');
  if (lastComma > -1 && lastDot > -1) {
    // the later separator is the decimal one
    if (lastComma > lastDot) s = s.replace(/\./g, '').replace(',', '.');
    else s = s.replace(/,/g, '');
  } else if (lastComma > -1) {
    s = s.replace(',', '.');
  }
  const n = Number(s);
  if (!isFinite(n)) return 0;
  return Math.round(n * 100);
}

export function money(cents, opts = {}) {
  const lang = getLang();
  const value = (Number(cents) || 0) / 100;
  const num = new Intl.NumberFormat(lang === 'ar' ? 'ar-MA' : 'fr-MA', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2
  }).format(value);
  if (opts.bare) return num;
  return `${num} ${CURRENCY[lang] || 'DH'}`;
}

export function qtyLabel(q) {
  const n = Number(q) || 0;
  return Number.isInteger(n) ? String(n) : n.toFixed(2).replace(/\.?0+$/, '');
}

/* ---------- dates ---------- */
export function dayKey(ts = Date.now()) {
  const d = new Date(ts);
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  return `${d.getFullYear()}-${m}-${day}`;
}

export function fmtTime(ts) {
  return new Date(ts).toLocaleTimeString(getLang() === 'ar' ? 'ar-MA' : 'fr-MA', {
    hour: '2-digit', minute: '2-digit'
  });
}

export function fmtDateTime(ts) {
  return new Date(ts).toLocaleString(getLang() === 'ar' ? 'ar-MA' : 'fr-MA', {
    day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit'
  });
}

export function stamp(ts) {
  const d = new Date(ts);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}/${p(d.getMonth() + 1)}/${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

export function fmtDay(dayIso) {
  const [y, m, d] = dayIso.split('-').map(Number);
  return new Date(y, m - 1, d).toLocaleDateString(getLang() === 'ar' ? 'ar-MA' : 'fr-MA', {
    weekday: 'long', day: '2-digit', month: 'long'
  });
}

/* ---------- settings ---------- */
let settingsCache = null;

function mergeSettings(base, patch) {
  const out = { ...base, ...patch };
  out.shop = { ...base.shop, ...(patch.shop || {}) };
  out.tax = { ...base.tax, ...(patch.tax || {}) };
  out.ticket = { ...base.ticket, ...(patch.ticket || {}) };
  return out;
}

export async function getSettings() {
  if (settingsCache) return settingsCache;
  const row = await db.get('kv', 'settings');
  settingsCache = row && row.value ? mergeSettings(DEFAULT_SETTINGS, row.value) : { ...DEFAULT_SETTINGS };
  return settingsCache;
}

export async function saveSettings(patch) {
  const current = await getSettings();
  const next = mergeSettings(current, patch || {});
  settingsCache = next;
  await db.put('kv', { k: 'settings', value: next });
  return next;
}

export function invalidateSettings() { settingsCache = null; }

/* ---------- products ---------- */
export async function listProducts() {
  const rows = await db.getAll('products');
  return rows.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
}

export function barcodeKey(code) {
  const digits = String(code || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  // EAN-13 vs UPC-A: the same pack reads as 13 digits with a leading 0 or as 12
  const trimmed = digits.replace(/^0+/, '');
  return trimmed || digits;
}

export function barcodeKeys(code) {
  const digits = String(code || '').replace(/[^0-9]/g, '');
  if (!digits) return [];
  const keys = new Set([digits, digits.replace(/^0+/, '')]);
  if (digits.length > 12) keys.add(digits.slice(-12));
  if (digits.length > 8) keys.add(digits.slice(-8));
  return [...keys].filter(Boolean);
}

export function findInList(products, code) {
  const keys = barcodeKeys(code);
  if (!keys.length) return null;
  const direct = String(code || '').trim();
  for (const p of products) {
    const stored = String(p.barcode || '').trim();
    if (!stored) continue;
    if (stored === direct) return p;
    const storedKey = barcodeKey(stored);
    if (keys.includes(storedKey) || keys.includes(stored)) return p;
  }
  return null;
}

export async function findProductByBarcode(code) {
  const clean = String(code || '').trim();
  if (!clean) return null;
  const hits = await db.getAllBy('products', 'barcode', clean);
  if (hits && hits.length) return hits[0];
  const all = await db.getAll('products');
  return findInList(all, clean);
}

export async function saveProduct(input) {
  const now = Date.now();
  const id = input.id || db.uid('p_');
  const existing = input.id ? await db.get('products', input.id) : null;
  const barcode = String(input.barcode || '').trim();
  if (barcode) {
    const all = await db.getAll('products');
    const clash = all.find((p) => p.id !== id && String(p.barcode || '').trim() === barcode);
    if (clash) {
      const err = new Error('duplicate barcode');
      err.code = 'DUPLICATE_BARCODE';
      err.conflict = clash.name;
      throw err;
    }
  }
  const product = {
    id,
    name: (input.name || '').trim(),
    nameFr: (input.nameFr || '').trim(),
    barcode: (input.barcode || '').trim(),
    price: Math.max(0, Math.round(input.price || 0)),
    cost: Math.max(0, Math.round(input.cost || 0)),
    stock: Number(input.stock ?? 0),
    unit: input.unit || 'pièce',
    cat: (input.cat || '').trim(),
    active: input.active !== false,
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };
  await db.put('products', product);
  if (!existing && product.stock) {
    await db.put('stockMoves', {
      id: db.uid('sm_'), ts: now, productId: id, delta: product.stock,
      reason: 'opening', refId: null, note: ''
    });
  }
  await queueOp('product', { id, updatedAt: now });
  return product;
}

export async function deleteProduct(id) {
  await db.del('products', id);
  await queueOp('product_delete', { id });
}

export async function adjustStock(productId, delta, reason = 'adjust', note = '') {
  const product = await db.get('products', productId);
  if (!product) throw new Error('product not found');
  const d = Number(delta) || 0;
  return db.transaction(['products', 'stockMoves', 'outbox'], 'readwrite', (tx, done) => {
    const p = { ...product, stock: Number(product.stock || 0) + d, updatedAt: Date.now() };
    tx.objectStore('products').put(p);
    tx.objectStore('stockMoves').put({
      id: db.uid('sm_'), ts: Date.now(), productId, delta: d, reason, refId: null, note
    });
    tx.objectStore('outbox').put({ id: db.uid('o_'), ts: Date.now(), type: 'stock', payload: { productId, delta: d, reason } });
    done(p);
  });
}

/* ---------- customers & credit ---------- */
export async function listCustomers() {
  const rows = await db.getAll('customers');
  return rows.sort((a, b) => (a.name || '').localeCompare(b.name || '', 'ar'));
}

export async function saveCustomer(input) {
  const now = Date.now();
  const id = input.id || db.uid('c_');
  const existing = input.id ? await db.get('customers', input.id) : null;
  const customer = {
    id,
    name: (input.name || '').trim(),
    phone: (input.phone || '').trim(),
    note: (input.note || '').trim(),
    createdAt: existing ? existing.createdAt : now,
    updatedAt: now
  };
  await db.put('customers', customer);
  await queueOp('customer', { id });
  return customer;
}

export async function getCustomer(id) {
  return id ? db.get('customers', id) : null;
}

export async function ledgerFor(customerId) {
  const rows = await db.getAllBy('ledger', 'customerId', customerId);
  return rows.sort((a, b) => b.ts - a.ts);
}

export function balanceFromLedger(rows) {
  let bal = 0;
  for (const r of rows) {
    if (r.type === 'charge') bal += r.amount;
    else if (r.type === 'payment') bal -= r.amount;
  }
  return bal;
}

export async function customerBalances() {
  const [customers, ledger] = await Promise.all([db.getAll('customers'), db.getAll('ledger')]);
  const map = new Map();
  for (const c of customers) map.set(c.id, { customer: c, balance: 0, lastTs: 0 });
  for (const r of ledger) {
    const row = map.get(r.customerId);
    if (!row) continue;
    row.balance += r.type === 'charge' ? r.amount : -r.amount;
    if (r.ts > row.lastTs) row.lastTs = r.ts;
  }
  return [...map.values()].sort((a, b) => b.balance - a.balance || (a.customer.name || '').localeCompare(b.customer.name || '', 'ar'));
}

export async function addPayment({ customerId, amount, method = 'cash', note = '' }) {
  const value = Math.round(amount);
  if (!customerId) throw new Error('customer required');
  if (!(value > 0)) throw new Error('amount required');
  const entry = {
    id: db.uid('l_'), ts: Date.now(), day: dayKey(), customerId,
    saleId: null, type: 'payment', amount: value, method, note
  };
  await db.transaction(['ledger', 'outbox'], 'readwrite', (tx, done) => {
    tx.objectStore('ledger').put(entry);
    tx.objectStore('outbox').put({ id: db.uid('o_'), ts: entry.ts, type: 'payment', payload: entry });
    done(entry);
  });
  return entry;
}

/* ---------- sales ---------- */
function computeTotals(lines, discountCents, settings) {
  let subtotal = 0;
  for (const l of lines) subtotal += Math.round(l.price * l.qty);
  const disc = Math.min(Math.max(0, Math.round(discountCents || 0)), subtotal);
  const total = subtotal - disc;
  const rate = settings.tax && settings.tax.enabled ? Number(settings.tax.rate) || 0 : 0;
  const inclusive = !settings.tax || settings.tax.inclusive !== false;
  let tax = 0;
  if (rate > 0) tax = inclusive ? Math.round((total * rate) / (100 + rate)) : Math.round((total * rate) / 100);
  return { subtotal, discount: disc, total, tax, taxRate: rate, taxInclusive: inclusive };
}

export async function createSale(input) {
  const settings = await getSettings();
  const lines = (input.lines || [])
    .filter((l) => l && l.qty > 0)
    .map((l) => ({
      productId: l.productId || null,
      name: String(l.name || '').trim(),
      price: Math.round(l.price || 0),
      cost: Math.round(l.cost || 0),
      qty: Number(l.qty)
    }));
  if (!lines.length) throw new Error('empty ticket');

  const totals = computeTotals(lines, input.discount || 0, settings);
  const method = input.method || 'cash';
  const customerId = input.customerId || null;
  if ((method === 'credit' || method === 'mixed') && !customerId) throw new Error('customer required for credit');

  let paid = input.paid === null || input.paid === undefined ? totals.total : Math.round(input.paid);
  if (method === 'credit') paid = Math.max(0, Math.min(paid, totals.total));
  if (method === 'card') paid = totals.total;
  const change = method === 'cash' ? Math.max(0, paid - totals.total) : 0;
  const due = Math.max(0, totals.total - paid);
  if ((method === 'credit' || method === 'mixed') && due <= 0) {
    // nothing left on credit: record it as a paid sale
  }

  const ts = Date.now();
  const saleId = db.uid('s_');
  const stores = ['sales', 'products', 'stockMoves', 'ledger', 'kv', 'held', 'outbox'];

  return db.transaction(stores, 'readwrite', (tx, done) => {
    const kv = tx.objectStore('kv');
    const seqReq = kv.get('ticketSeq');
    let seq = 1;
    seqReq.onsuccess = () => {
      seq = (seqReq.result && Number(seqReq.result.value)) || 1;
      build(seq);
    };
    seqReq.onerror = () => { throw seqReq.error; };

    function build(seqNo) {
      const sale = {
        id: saleId,
        no: seqNo,
        ts,
        day: dayKey(ts),
        lines,
        subtotal: totals.subtotal,
        discount: totals.discount,
        tax: totals.tax,
        taxRate: totals.taxRate,
        taxInclusive: totals.taxInclusive,
        total: totals.total,
        method,
        paid,
        change,
        due,
        customerId,
        note: (input.note || '').trim(),
        status: 'completed',
        printed: 0,
        syncedAt: null
      };

      tx.objectStore('sales').put(sale);
      kv.put({ k: 'ticketSeq', value: seqNo + 1 });
      kv.put({ k: 'lastSaleId', value: sale.id });

      for (const line of lines) {
        if (!line.productId) continue;
        const req = tx.objectStore('products').get(line.productId);
        req.onsuccess = () => {
          const p = req.result;
          if (!p) return;
          const next = { ...p, stock: Number(p.stock || 0) - line.qty, updatedAt: ts };
          tx.objectStore('products').put(next);
          tx.objectStore('stockMoves').put({
            id: db.uid('sm_'), ts, productId: line.productId, delta: -line.qty,
            reason: 'sale', refId: sale.id, note: ''
          });
        };
      }

      if (due > 0 && customerId) {
        tx.objectStore('ledger').put({
          id: db.uid('l_'), ts, day: sale.day, customerId, saleId: sale.id,
          type: 'charge', amount: due, method: 'credit', note: ''
        });
      }

      if (input.heldId) tx.objectStore('held').delete(input.heldId);

      tx.objectStore('outbox').put({ id: db.uid('o_'), ts, type: 'sale', payload: { id: sale.id, no: sale.no, total: sale.total } });

      done(sale);
    }
  });
}

export async function voidSale(saleId) {
  const sale = await db.get('sales', saleId);
  if (!sale || sale.status === 'voided') return sale;
  const ts = Date.now();
  return db.transaction(['sales', 'products', 'stockMoves', 'ledger', 'outbox'], 'readwrite', (tx, done) => {
    const next = { ...sale, status: 'voided', voidedAt: ts };
    tx.objectStore('sales').put(next);
    for (const line of sale.lines || []) {
      if (!line.productId) continue;
      const req = tx.objectStore('products').get(line.productId);
      req.onsuccess = () => {
        const p = req.result;
        if (!p) return;
        tx.objectStore('products').put({ ...p, stock: Number(p.stock || 0) + line.qty, updatedAt: ts });
        tx.objectStore('stockMoves').put({
          id: db.uid('sm_'), ts, productId: line.productId, delta: line.qty,
          reason: 'void', refId: sale.id, note: ''
        });
      };
    }
    if (sale.due > 0 && sale.customerId) {
      tx.objectStore('ledger').put({
        id: db.uid('l_'), ts, day: dayKey(ts), customerId: sale.customerId, saleId: sale.id,
        type: 'payment', amount: sale.due, method: 'void', note: 'annulation'
      });
    }
    tx.objectStore('outbox').put({ id: db.uid('o_'), ts, type: 'sale_void', payload: { id: sale.id } });
    done(next);
  });
}

export async function getSale(id) { return db.get('sales', id); }

export async function salesForDay(day) {
  const rows = await db.getAllBy('sales', 'day', day);
  return rows.sort((a, b) => b.ts - a.ts);
}

export async function recentSales(limit = 30) {
  const rows = await db.getAll('sales');
  return rows.sort((a, b) => b.ts - a.ts).slice(0, limit);
}

/* ---------- held tickets ---------- */
export async function holdTicket(ticket) {
  const row = {
    id: db.uid('h_'),
    ts: Date.now(),
    lines: ticket.lines || [],
    customerId: ticket.customerId || null,
    note: (ticket.note || '').trim(),
    discount: ticket.discount || 0
  };
  await db.put('held', row);
  return row;
}

export async function listHeld() {
  const rows = await db.getAll('held');
  return rows.sort((a, b) => b.ts - a.ts);
}

export async function deleteHeld(id) { return db.del('held', id); }

/* ---------- day summary & closing ---------- */
export async function daySummary(day = dayKey()) {
  const [sales, ledger] = await Promise.all([salesForDay(day), db.getAll('ledger')]);
  const live = sales.filter((s) => s.status !== 'voided');
  const sum = {
    day,
    salesCount: live.length,
    salesTotal: 0,
    cash: 0,
    card: 0,
    creditGiven: 0,
    creditPaidCash: 0,
    creditPaidCard: 0,
    items: 0,
    discount: 0,
    tax: 0,
    profit: 0,
    profitKnown: true,
    voided: sales.length - live.length
  };
  const products = new Map();
  for (const s of live) {
    sum.salesTotal += s.total;
    sum.discount += s.discount || 0;
    sum.tax += s.tax || 0;
    if (s.method === 'cash') sum.cash += s.paid;
    else if (s.method === 'card') sum.card += s.paid;
    else { // credit / mixed
      sum.cash += Math.min(s.paid, s.total);
      sum.creditGiven += s.due || 0;
    }
    for (const l of s.lines || []) {
      sum.items += l.qty;
      const unitCost = Number(l.cost || 0);
      if (!unitCost) sum.profitKnown = false;
      sum.profit += Math.round((l.price - unitCost) * l.qty);
      const key = l.productId || l.name;
      const row = products.get(key) || { name: l.name, qty: 0, total: 0 };
      row.qty += l.qty;
      row.total += l.price * l.qty;
      products.set(key, row);
    }
  }
  for (const e of ledger) {
    if (e.day !== day || e.type !== 'payment') continue;
    if (e.method === 'card') sum.creditPaidCard += e.amount;
    else if (e.method === 'cash') sum.creditPaidCash += e.amount;
  }
  sum.cashTotal = sum.cash + sum.creditPaidCash;
  sum.cashExpected = sum.cashTotal;
  sum.profit -= sum.discount;
  sum.avgTicket = live.length ? Math.round(sum.salesTotal / live.length) : 0;
  sum.top = [...products.values()].sort((a, b) => b.qty - a.qty).slice(0, 5);
  return sum;
}

export async function closeDay(day = dayKey()) {
  const summary = await daySummary(day);
  const existing = await db.getAllBy('closings', 'day', day);
  const row = {
    id: existing && existing.length ? existing[0].id : db.uid('z_'),
    day,
    ts: Date.now(),
    summary
  };
  await db.put('closings', row);
  await queueOp('closing', { day, id: row.id });
  return row;
}

export async function closings() {
  const rows = await db.getAll('closings');
  return rows.sort((a, b) => (a.day < b.day ? 1 : -1));
}

export async function closingForDay(day) {
  const rows = await db.getAllBy('closings', 'day', day);
  return rows && rows.length ? rows[0] : null;
}

/* ---------- outbox / sync state ---------- */
async function queueOp(type, payload) {
  const row = { id: db.uid('o_'), ts: Date.now(), type, payload };
  try { await db.put('outbox', row); } catch (e) { /* outbox is best effort */ }
  return row;
}

export async function syncState() {
  const settings = await getSettings();
  const pending = await db.count('outbox');
  const online = navigator.onLine !== false;
  const configured = !!(settings.syncUrl || '').trim();
  let state = 'local';
  if (configured) state = pending > 0 ? 'pending' : 'ok';
  return { online, pending, configured, state, lastSyncAt: settings.lastSyncAt, lastBackupAt: settings.lastBackupAt };
}

export async function flushOutbox() {
  const settings = await getSettings();
  const url = (settings.syncUrl || '').trim();
  if (!url) return { skipped: true };
  const rows = await db.getAll('outbox');
  if (!rows.length) return { sent: 0 };
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ shop: settings.shop.name, ops: rows.slice(0, 200) })
  });
  if (!res.ok) throw new Error(`sync failed ${res.status}`);
  for (const r of rows.slice(0, 200)) await db.del('outbox', r.id);
  await saveSettings({ lastSyncAt: Date.now() });
  return { sent: rows.slice(0, 200).length };
}

/* ---------- backup / restore ---------- */
const BACKUP_STORES = ['products', 'customers', 'sales', 'held', 'ledger', 'stockMoves', 'closings'];

export async function exportBackup() {
  const settings = await getSettings();
  const data = { app: 'jib-pos', version: APP_VERSION, exportedAt: new Date().toISOString(), settings };
  for (const s of BACKUP_STORES) data[s] = await db.getAll(s);
  await saveSettings({ lastBackupAt: Date.now() });
  return data;
}

export async function importBackup(payload) {
  if (!payload || payload.app !== 'jib-pos') throw new Error('invalid backup');
  for (const s of BACKUP_STORES) {
    await db.clear(s);
    if (Array.isArray(payload[s]) && payload[s].length) await db.bulkPut(s, payload[s]);
  }
  if (payload.settings) {
    invalidateSettings();
    await db.put('kv', { k: 'settings', value: mergeSettings(DEFAULT_SETTINGS, payload.settings) });
    invalidateSettings();
  }
  return true;
}

export async function wipeAll() {
  for (const s of ['products', 'customers', 'sales', 'held', 'ledger', 'stockMoves', 'closings', 'outbox']) {
    await db.clear(s);
  }
  await db.put('kv', { k: 'ticketSeq', value: 1 });
  invalidateSettings();
}

/* ---------- starter catalogue ---------- */
export async function importCatalog(rows, { skipExisting = true } = {}) {
  const existing = await db.getAll('products');
  const taken = new Set(existing.map((p) => String(p.barcode || '').trim()).filter(Boolean));
  const now = Date.now();
  const fresh = [];
  for (const row of rows || []) {
    const barcode = String(row.barcode || '').trim();
    if (!barcode) continue;
    if (skipExisting && taken.has(barcode)) continue;
    taken.add(barcode);
    fresh.push({
      id: db.uid('p_'),
      name: row.name || row.nameFr || barcode,
      nameFr: row.nameFr || '',
      barcode,
      price: Math.round(row.price || 0),
      cost: Math.round(row.cost || 0),
      stock: Number(row.stock ?? 10000),
      unit: 'pièce',
      cat: row.cat || '',
      image: row.image || '',
      priceIsHint: row.priceSource !== 'observed',
      costIsEstimate: row.costSource !== 'observed',
      brand: row.brand || '',
      active: true,
      createdAt: now,
      updatedAt: now
    });
  }
  await db.bulkPut('products', fresh);
  return fresh.length;
}

/* A name a shopkeeper cannot read: only digits or symbols, a bare code, a
   truncated fragment, or nothing at all. */
export function isJunkName(name) {
  const n = String(name || '').trim();
  if (!n) return true;
  if (n.length < 3) return true;
  if (/\.\.\.|…/.test(n)) return true;
  const letters = n.replace(/[^\p{L}]/gu, '');
  if (letters.length < 3) return true;
  if (/^\d+$/.test(n)) return true;
  if (/^\d{3,}\s/.test(n)) return true;
  return false;
}

/* Bring products that came from the catalogue up to date with a newer catalogue
   file: fill in a missing stock, a missing photo, and a better price. A price the
   shopkeeper typed himself (priceIsHint false) is never overwritten. */
export async function syncCatalog(rows) {
  const existing = await db.getAll('products');
  const byKey = new Map();
  for (const p of existing) {
    const k = barcodeKey(p.barcode);
    if (k) byKey.set(k, p);
  }
  const now = Date.now();
  const writes = [];
  const matched = new Set();
  let stockFilled = 0;
  let priceFilled = 0;
  let photoFilled = 0;
  let nameFixed = 0;
  let added = 0;
  for (const row of rows || []) {
    if (barcodeKey(row.barcode)) matched.add(barcodeKey(row.barcode));
    const hit = byKey.get(barcodeKey(row.barcode));
    if (!hit) {
      /* a catalogue product this phone does not have yet: add it */
      const bc = String(row.barcode || '').trim();
      if (!bc) continue;
      writes.push({
        id: db.uid('p_'),
        name: row.name || row.nameFr || bc,
        nameFr: row.nameFr || '',
        barcode: bc,
        price: Math.round(row.price || 0),
        cost: Math.round(row.cost || 0),
        stock: Number(row.stock ?? 10000),
        unit: 'pièce',
        cat: row.cat || '',
        image: row.image || '',
        priceIsHint: row.priceSource !== 'observed',
        costIsEstimate: row.costSource !== 'observed',
        brand: row.brand || '',
        active: true,
        createdAt: now,
        updatedAt: now
      });
      added++;
      continue;
    }
    let changed = false;
    const next = { ...hit };
    if (!Number(hit.stock) && Number(row.stock)) { next.stock = Number(row.stock); stockFilled++; changed = true; }
    if (row.priceSource === 'observed' && hit.priceIsHint !== false && Number(row.price)) {
      next.price = Math.round(row.price); next.priceIsHint = false; priceFilled++; changed = true;
    }
    if (row.cost && (!hit.cost || hit.costIsEstimate)) { next.cost = Math.round(row.cost); changed = true; }
    if (!hit.image && row.image) { next.image = row.image; photoFilled++; changed = true; }
    if (isJunkName(hit.name) && !isJunkName(row.name)) { next.name = row.name; nameFixed++; changed = true; }
    if (isJunkName(hit.nameFr) && !isJunkName(row.nameFr)) { next.nameFr = row.nameFr; nameFixed++; changed = true; }
    else if (isJunkName(next.nameFr) && next.nameFr) { next.nameFr = ''; changed = true; }
    if (changed) { next.updatedAt = now; writes.push(next); }
  }
  /* rows this phone has that the catalogue does not know, and whose title is
     unreadable: hide them instead of leaving a card that says nothing */
  let hidden = 0;
  for (const p of existing) {
    const k = barcodeKey(p.barcode);
    if (!k || matched.has(k)) continue;
    if (isJunkName(p.name) && (!p.nameFr || isJunkName(p.nameFr)) && p.active !== false) {
      writes.push({ ...p, active: false, updatedAt: now });
      hidden++;
    }
  }
  if (writes.length) await db.bulkPut('products', writes);
  return { updated: writes.length, stockFilled, priceFilled, photoFilled, nameFixed, added, hidden };
}

export async function syncCatalogFromFile(url = './catalog.json') {
  const settings = await getSettings();
  const file = await loadCatalogFile(url);
  const stamp = `${file.v || 1}-r2`;
  if (settings.catalogSynced === stamp) return { skipped: true };
  const res = await syncCatalog(file.products || []);
  await saveSettings({ catalogSynced: stamp });
  return { ...res, version: stamp };
}

export async function loadCatalogFile(url = './catalog.json') {
  const res = await fetch(url, { cache: navigator.onLine ? 'no-store' : 'force-cache' });
  if (!res.ok) throw new Error('catalog unavailable');
  return res.json();
}

/* ---------- import from a spreadsheet ---------- */
function splitCsvLine(line, sep) {
  const out = [];
  let cur = '';
  let quoted = false;
  for (let i = 0; i < line.length; i++) {
    const ch = line[i];
    if (quoted) {
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cur += ch;
    } else if (ch === '"') quoted = true;
    else if (ch === sep) { out.push(cur); cur = ''; }
    else cur += ch;
  }
  out.push(cur);
  return out.map((c) => c.trim());
}

const COLUMN_HINTS = {
  barcode: ['barcode', 'code', 'ean', 'باركود', 'الباركود', 'code-barres'],
  name: ['name', 'nom', 'product', 'produit', 'اسم', 'السمية', 'المنتج'],
  price: ['price', 'prix', 'vente', 'ثمن', 'الثمن', 'ثمن البيع'],
  cost: ['cost', 'achat', 'gros', 'شراء', 'ثمن الشراء'],
  stock: ['stock', 'qty', 'quantite', 'quantité', 'مخزون', 'المخزون', 'الكمية'],
  cat: ['category', 'categorie', 'catégorie', 'فئة', 'الفئة']
};

export function parseSpreadsheet(text) {
  const raw = String(text || '').replace(/^\uFEFF/, '');
  const lines = raw.split(/\r?\n/).filter((l) => l.trim());
  if (lines.length < 2) return { rows: [], headers: [] };
  const sep = (lines[0].match(/;/g) || []).length > (lines[0].match(/,/g) || []).length ? ';' : (lines[0].includes('\t') ? '\t' : ',');
  const headers = splitCsvLine(lines[0], sep).map((h) => h.toLowerCase());
  const map = {};
  for (const [field, hints] of Object.entries(COLUMN_HINTS)) {
    const idx = headers.findIndex((h) => hints.some((hint) => h.includes(hint)));
    if (idx >= 0) map[field] = idx;
  }
  const rows = [];
  for (const line of lines.slice(1)) {
    const cells = splitCsvLine(line, sep);
    const barcode = map.barcode !== undefined ? String(cells[map.barcode] || '').replace(/[^0-9]/g, '') : '';
    const name = map.name !== undefined ? cells[map.name] : '';
    if (!barcode && !name) continue;
    rows.push({
      barcode,
      name: name || barcode,
      nameFr: name || '',
      price: map.price !== undefined ? parseAmount(cells[map.price]) : 0,
      cost: map.cost !== undefined ? parseAmount(cells[map.cost]) : 0,
      stock: map.stock !== undefined ? Number(String(cells[map.stock]).replace(',', '.')) || 0 : 0,
      cat: map.cat !== undefined ? cells[map.cat] : ''
    });
  }
  return { rows, headers, map };
}

export async function importRows(rows) {
  const existing = await db.getAll('products');
  const byBarcode = new Map(existing.filter((p) => p.barcode).map((p) => [barcodeKey(p.barcode), p]));
  let created = 0;
  let updated = 0;
  const now = Date.now();
  const writes = [];
  for (const row of rows) {
    const key = barcodeKey(row.barcode);
    const hit = key ? byBarcode.get(key) : null;
    if (hit) {
      writes.push({
        ...hit,
        name: row.name || hit.name,
        price: row.price || hit.price,
        cost: row.cost || hit.cost,
        stock: row.stock || hit.stock,
        cat: row.cat || hit.cat,
        updatedAt: now
      });
      updated++;
    } else {
      writes.push({
        id: db.uid('p_'),
        name: row.name,
        nameFr: row.nameFr || '',
        barcode: row.barcode,
        price: row.price,
        cost: row.cost,
        stock: row.stock,
        unit: 'pièce',
        cat: row.cat || '',
        image: '',
        priceIsHint: false,
        active: true,
        createdAt: now,
        updatedAt: now
      });
      created++;
    }
  }
  await db.bulkPut('products', writes);
  return { created, updated };
}

/* ---------- demo data ---------- */
const DEMO_PRODUCTS = [
  { name: 'سكر 1 كغ', nameFr: 'Sucre 1 kg', barcode: '6111234000019', price: 850, cost: 720, stock: 40, cat: 'مواد أساسية' },
  { name: 'شاي أتاي 200غ', nameFr: 'Thé vert 200 g', barcode: '6111234000026', price: 1450, cost: 1150, stock: 24, cat: 'مواد أساسية' },
  { name: 'زيت المائدة 1ل', nameFr: 'Huile 1 L', barcode: '6111234000033', price: 1900, cost: 1620, stock: 18, cat: 'مواد أساسية' },
  { name: 'دقيق 1 كغ', nameFr: 'Farine 1 kg', barcode: '6111234000040', price: 750, cost: 600, stock: 30, cat: 'مواد أساسية' },
  { name: 'حليب 1ل', nameFr: 'Lait 1 L', barcode: '6111234000057', price: 900, cost: 780, stock: 36, cat: 'مبردات' },
  { name: 'ياغورت طبيعي', nameFr: 'Yaourt nature', barcode: '6111234000064', price: 300, cost: 220, stock: 48, cat: 'مبردات' },
  { name: 'جبن مثلثات', nameFr: 'Fromage portions', barcode: '6111234000071', price: 550, cost: 420, stock: 26, cat: 'مبردات' },
  { name: 'ماء معدني 1.5ل', nameFr: 'Eau minérale 1,5 L', barcode: '6111234000088', price: 600, cost: 420, stock: 60, cat: 'مشروبات' },
  { name: 'كوكا 33cl', nameFr: 'Soda 33 cl', barcode: '6111234000095', price: 500, cost: 380, stock: 44, cat: 'مشروبات' },
  { name: 'عصير برتقال 1ل', nameFr: 'Jus orange 1 L', barcode: '6111234000101', price: 1200, cost: 950, stock: 12, cat: 'مشروبات' },
  { name: 'بسكويت بالشوكولا', nameFr: 'Biscuit chocolat', barcode: '6111234000118', price: 400, cost: 280, stock: 52, cat: 'حلويات' },
  { name: 'شامبو 400مل', nameFr: 'Shampooing 400 ml', barcode: '6111234000125', price: 3200, cost: 2500, stock: 9, cat: 'نظافة' }
];

const DEMO_CUSTOMERS = [
  { name: 'الحاج عمر', phone: '0612345678' },
  { name: 'فاطمة الزهراء', phone: '0623456789' },
  { name: 'مول الحانوت الجيران', phone: '' }
];

export async function seedDemo() {
  const products = DEMO_PRODUCTS.map((p) => ({
    id: db.uid('p_'), ...p, unit: 'pièce', active: true,
    createdAt: Date.now(), updatedAt: Date.now()
  }));
  const customers = DEMO_CUSTOMERS.map((c) => ({
    id: db.uid('c_'), ...c, note: '', createdAt: Date.now(), updatedAt: Date.now()
  }));
  await db.bulkPut('products', products);
  await db.bulkPut('customers', customers);
  const moves = products.filter((p) => p.stock).map((p) => ({
    id: db.uid('sm_'), ts: Date.now(), productId: p.id, delta: p.stock,
    reason: 'opening', refId: null, note: ''
  }));
  await db.bulkPut('stockMoves', moves);
  return { products: products.length, customers: customers.length };
}
