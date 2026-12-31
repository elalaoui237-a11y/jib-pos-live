/* Jib — the ticket: 58 mm thermal print, PDF through the same sheet, WhatsApp text. */

import { h, icon } from './ui.js';
import { money, fmtDateTime, qtyLabel, fmtDay, stamp } from './store.js';
import { t, getLang } from './i18n.js';

function line(label, value, cls = '') {
  return h('div', { class: `l ${cls}`.trim() },
    h('span', { class: 'nm', text: label }),
    h('span', { class: 'pr', text: value })
  );
}

export function ticketElement(sale, settings, opts = {}) {
  const shop = settings.shop || {};
  const showTax = settings.ticket ? settings.ticket.showTax !== false : true;
  const methodLabel = {
    cash: t('pay_cash'), card: t('pay_card'), credit: t('pay_credit'), mixed: t('pay_mixed')
  }[sale.method] || sale.method;

  const rows = [];
  rows.push(h('div', { class: 'c brand', text: settings.shop.name || 'Jib' }));
  if (shop.legal) rows.push(h('div', { class: 'c shopline', text: shop.legal }));
  const addr = [shop.address, shop.city].filter(Boolean).join(' — ');
  if (addr) rows.push(h('div', { class: 'c shopline', text: addr }));
  if (shop.phone) rows.push(h('div', { class: 'c shopline', text: `☎ ${shop.phone}` }));
  const ids = [];
  if (shop.ice) ids.push(`ICE: ${shop.ice}`);
  if (shop.if) ids.push(`IF: ${shop.if}`);
  if (shop.rc) ids.push(`RC: ${shop.rc}`);
  if (shop.tva) ids.push(`TVA: ${shop.tva}`);
  if (ids.length) rows.push(h('div', { class: 'c shopline', text: ids.join('  ·  ') }));
  rows.push(h('hr'));

  rows.push(h('div', { class: 'l meta' },
    h('span', { class: 'nm', text: `${t('ticket_no')} ${sale.no}` }),
    h('span', { class: 'pr', dir: 'ltr', text: stamp(sale.ts) })
  ));
  if (sale.status === 'voided') rows.push(h('div', { class: 'c big', text: `*** ${t('sale_voided')} ***` }));
  rows.push(h('hr'));

  for (const l of sale.lines || []) {
    rows.push(h('div', { class: 'l' },
      h('span', { class: 'nm', text: l.name }),
      h('span', { class: 'pr', text: money(l.price * l.qty, { bare: true }) })
    ));
    rows.push(h('div', { class: 'qtyline', text: `   ${qtyLabel(l.qty)} × ${money(l.price, { bare: true })}` }));
  }
  rows.push(h('hr'));

  if (sale.discount > 0) rows.push(line(t('subtotal'), money(sale.subtotal, { bare: true })));
  if (sale.discount > 0) rows.push(line(t('discount'), `-${money(sale.discount, { bare: true })}`));
  if (showTax && sale.tax > 0) {
    rows.push(line(`${t('tax')} ${sale.taxRate}%${sale.taxInclusive ? ' (TTC)' : ''}`, money(sale.tax, { bare: true })));
  }
  rows.push(line(t('total'), money(sale.total, { bare: true }), 'big'));
  rows.push(line(methodLabel, money(sale.paid, { bare: true })));
  if (sale.change > 0) rows.push(line(t('change'), money(sale.change, { bare: true })));
  if (sale.due > 0) rows.push(line(t('remaining'), money(sale.due, { bare: true }), 'big'));
  if (sale.customerName) rows.push(line(t('pick_customer'), sale.customerName));
  if (sale.note) rows.push(h('div', { class: 'qtyline', text: sale.note }));

  rows.push(h('hr'));
  if (shop.footer) rows.push(h('div', { class: 'foot', text: shop.footer }));
  rows.push(h('div', { class: 'c foot', style: { opacity: '.65', fontSize: '7pt' }, text: 'Jib' }));

  const el = h('div', { class: 'ticket', dir: getLang() === 'ar' ? 'rtl' : 'ltr' }, rows);
  if (opts.title) el.setAttribute('data-title', opts.title);
  return el;
}

export function printNode(node, docTitle) {
  const root = document.getElementById('print-root');
  root.innerHTML = '';
  root.appendChild(node);
  const prev = document.title;
  if (docTitle) document.title = docTitle;
  const done = () => { document.title = prev; window.removeEventListener('afterprint', done); };
  window.addEventListener('afterprint', done);
  // let the DOM settle before the print dialog snapshots it
  requestAnimationFrame(() => {
    setTimeout(() => {
      window.print();
    }, 60);
  });
}

export function printSale(sale, settings) {
  printNode(ticketElement(sale, settings), `${t('ticket')} ${sale.no}`);
}

export function saleText(sale, settings) {
  const shop = settings.shop || {};
  const cur = getLang() === 'ar' ? 'د.م.' : 'DH';
  const out = [];
  out.push(`${shop.name || 'Jib'}`);
  if (shop.phone) out.push(`☎ ${shop.phone}`);
  out.push(`${t('ticket_no')} ${sale.no} — ${fmtDateTime(sale.ts)}`);
  out.push('');
  for (const l of sale.lines || []) {
    out.push(`${l.name}  ${qtyLabel(l.qty)} × ${money(l.price, { bare: true })} = ${money(l.price * l.qty, { bare: true })}`);
  }
  out.push('');
  if (sale.discount > 0) out.push(`${t('discount')}: -${money(sale.discount, { bare: true })} ${cur}`);
  out.push(`${t('total')}: ${money(sale.total)}`);
  if (sale.due > 0) out.push(`${t('remaining')}: ${money(sale.due)}`);
  out.push('');
  out.push(shop.footer || '');
  return out.filter((s) => s !== null && s !== undefined).join('\n');
}

export function whatsappLink(text, phone) {
  const clean = String(phone || '').replace(/[^\d+]/g, '');
  const base = clean ? `https://wa.me/${clean.replace(/^\+/, '')}` : 'https://wa.me/';
  return `${base}?text=${encodeURIComponent(text)}`;
}

export function shareOrWhatsApp(sale, settings) {
  const text = saleText(sale, settings);
  const phone = '';
  if (navigator.share) {
    navigator.share({ title: `${t('ticket')} ${sale.no}`, text }).catch(() => {});
    return;
  }
  window.open(whatsappLink(text, phone), '_blank', 'noopener');
}

export function zReportElement(summary, settings) {
  const shop = settings.shop || {};
  const rows = [];
  rows.push(h('div', { class: 'c brand', text: shop.name || 'Jib' }));
  if (shop.legal) rows.push(h('div', { class: 'c shopline', text: shop.legal }));
  if (shop.ice) rows.push(h('div', { class: 'c shopline', text: `ICE: ${shop.ice}` }));
  rows.push(h('hr'));
  rows.push(h('div', { class: 'c big', text: 'Z' }));
  rows.push(h('div', { class: 'c shopline', text: fmtDay(summary.day) }));
  rows.push(h('hr'));
  rows.push(line(t('sales_count'), String(summary.salesCount)));
  rows.push(line(t('sales_total'), money(summary.salesTotal, { bare: true }), 'big'));
  rows.push(h('hr'));
  rows.push(line(t('cash_in'), money(summary.cash, { bare: true })));
  rows.push(line(t('card_in'), money(summary.card, { bare: true })));
  rows.push(line(t('credit_given'), money(summary.creditGiven, { bare: true })));
  rows.push(line(t('credit_paid'), money(summary.creditPaidCash + summary.creditPaidCard, { bare: true })));
  rows.push(line(t('tax'), money(summary.tax, { bare: true })));
  rows.push(h('hr'));
  rows.push(line(t('cash_expected'), money(summary.cashExpected, { bare: true }), 'big'));
  rows.push(line(t('items_sold'), qtyLabel(summary.items)));
  rows.push(line(t('avg_ticket'), money(summary.avgTicket, { bare: true })));
  if (summary.top && summary.top.length) {
    rows.push(h('hr'));
    for (const p of summary.top) rows.push(line(p.name, qtyLabel(p.qty)));
  }
  rows.push(h('hr'));
  rows.push(h('div', { class: 'c foot', text: stamp(Date.now()) }));
  return h('div', { class: 'ticket', dir: getLang() === 'ar' ? 'rtl' : 'ltr' }, rows);
}

export function printZ(summary, settings) {
  printNode(zReportElement(summary, settings), `Z ${summary.day}`);
}
