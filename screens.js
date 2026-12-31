/* Jib — the rest of the screens: onboarding, products, credit, closing, settings. */

import { t, getLang, setLang } from './i18n.js';
import * as store from './store.js';
import { state, hooks } from './state.js';
import { h, icon, toast, openSheet, closeAllSheets, confirmDialog, field, input, clear } from './ui.js';
import { printSale, printZ, whatsappLink, saleText } from './print.js';

/* ================= onboarding ================= */
export function renderOnboarding() {
  const view = document.getElementById('view');
  clear(view);
  const nameInp = input({ value: 'Jib', placeholder: t('onb_shop') });
  const cityInp = input({ placeholder: 'Salé' });
  const phoneInp = input({ type: 'tel', placeholder: '06 00 00 00 00' });
  const demoCb = h('input', { type: 'checkbox', checked: true, style: { width: '20px', height: '20px', accentColor: 'var(--brand)' } });
  const catalogCb = h('input', { type: 'checkbox', checked: true, style: { width: '20px', height: '20px', accentColor: 'var(--brand)' } });
  let lang = getLang();

  const langRow = h('div', { class: 'row', style: { gap: '8px' } });
  function paintLang() {
    clear(langRow);
    for (const [code, label] of [['ar', 'العربية'], ['fr', 'Français']]) {
      langRow.appendChild(h('button', {
        class: `btn sm ${lang === code ? 'primary' : 'ghost'}`,
        text: label,
        onclick: () => { lang = code; setLang(code); paintLang(); renderAll(); }
      }));
    }
  }

  const wrap = h('div', { class: 'onb' });
  function renderAll() {
    clear(wrap);
    wrap.append(
      h('div', { class: 'logo' },
        h('div', { class: 'brandmark', text: 'J' }),
        h('div', null, h('h1', { text: t('onb_title') }), h('div', { class: 'tiny muted', text: t('tagline') }))
      ),
      h('p', { class: 'lead', text: t('onb_lead') }),
      h('div', { class: 'stack' },
        field(t('onb_shop'), nameInp),
        h('div', { class: 'grid2' }, field(t('onb_city'), cityInp), field(t('onb_phone'), phoneInp)),
        field(t('language'), langRow),
        h('label', { class: 'row', style: { gap: '10px', padding: '10px 2px', cursor: 'pointer', alignItems: 'flex-start' } },
          catalogCb,
          h('span', { class: 'grow' },
            h('span', { class: 'small', style: { fontWeight: '700' }, text: t('onb_catalog') }),
            h('span', { class: 'tiny muted', style: { display: 'block' }, text: t('onb_catalog_note') })
          )
        ),
        h('label', { class: 'row', style: { gap: '10px', padding: '10px 2px', cursor: 'pointer' } },
          demoCb, h('span', { class: 'small', text: t('onb_demo') })
        ),
        h('button', { class: 'btn primary block', style: { marginTop: '6px' }, text: t('onb_start'), onclick: start })
      )
    );
  }

  async function start() {
    const name = nameInp.value.trim() || 'Jib';
    state.settings = await store.saveSettings({
      lang,
      onboarded: true,
      shop: { name, city: cityInp.value.trim(), phone: phoneInp.value.trim() }
    });
    setLang(lang);
    if (catalogCb.checked) {
      try {
        const file = await store.loadCatalogFile('./catalog.json');
        await store.importCatalog(file.products || []);
      } catch (e) { console.warn('catalog import failed', e); }
    }
    if (demoCb.checked) await store.seedDemo();
    await hooks.reloadProducts();
    hooks.startApp();
  }

  renderAll();
  view.appendChild(wrap);
}

/* ================= products ================= */
export function renderProducts(view) {
  let q = '';
  let onlyLow = false;
  const el = h('div');
  view.appendChild(el);

  function paint() {
    clear(el);
    const all = state.products;
    const low = all.filter((p) => Number(p.stock || 0) <= 3);
    const list = all.filter((p) => {
      if (onlyLow && Number(p.stock || 0) > 3) return false;
      if (!q) return true;
      const s = q.toLowerCase();
      return (p.name || '').toLowerCase().includes(s) || (p.nameFr || '').toLowerCase().includes(s) || String(p.barcode || '').includes(s);
    });

    el.appendChild(h('div', { class: 'section-title' },
      h('span', { text: `${all.length} ${t('products_count')}` }),
      h('button', { class: 'btn sm primary', onclick: () => editProduct(null, paint) }, icon('plus'), t('new_product'))
    ));

    const search = input({ type: 'search', placeholder: t('search'), value: q, oninput: (e) => { q = e.target.value; paintList(); } });
    const listEl = h('div', { class: 'list wrap', style: { marginTop: '10px' } });

    el.append(
      h('div', { class: 'stack' },
        search,
        h('div', { class: 'chips' },
          h('button', { class: `chip${!onlyLow ? ' on' : ''}`, text: t('all'), onclick: () => { onlyLow = false; paint(); } }),
          h('button', { class: `chip${onlyLow ? ' on' : ''}`, text: `${t('low_stock')} (${low.length})`, onclick: () => { onlyLow = true; paint(); } })
        )
      ),
      listEl
    );

    function paintList() {
      clear(listEl);
      if (!list.length) {
        listEl.appendChild(h('div', { class: 'empty', text: t('no_products_yet') }));
        return;
      }
      for (const p of list) {
        const stock = Number(p.stock || 0);
        const pill = stock <= 0 ? 'bad' : stock <= 3 ? 'warn' : 'ok';
        listEl.appendChild(h('button', {
          class: 'item', style: { width: '100%', textAlign: 'start' },
          onclick: () => editProduct(p, paint)
        },
          p.image
            ? h('img', { class: 'thumb', src: p.image, alt: '', loading: 'lazy', decoding: 'async', onerror: (e) => { e.target.replaceWith(h('span', { class: 'avatar', text: (p.name || '?').slice(0, 1) })); } })
            : h('span', { class: 'avatar', text: (p.name || '?').slice(0, 1) }),
          h('span', { class: 'grow' },
            h('div', { class: 't truncate', text: getLang() === 'fr' && p.nameFr ? p.nameFr : p.name }),
            h('div', { class: 's truncate' },
              [p.barcode, p.cat].filter(Boolean).join(' · ') + ' · ',
              h('span', { class: `pill ${pill}`, text: `${store.qtyLabel(stock)}` }),
              p.priceIsHint ? h('span', { class: 'pill warn', style: { marginInlineStart: '4px' }, text: t('price_hint_badge') }) : null
            )
          ),
          h('span', { class: 'amt', text: store.money(p.price, { bare: true }) })
        ));
      }
    }
    paintList();
  }

  paint();
}

function editProduct(product, onDone, prefillBarcode) {
  const isNew = !product;
  const p = product || { name: '', nameFr: '', barcode: prefillBarcode || '', price: 0, cost: 0, stock: 0, unit: 'pièce', cat: '' };
  const nameInp = input({ value: p.name, placeholder: 'سكر 1 كغ' });
  const nameFrInp = input({ value: p.nameFr || '', placeholder: 'Sucre 1 kg', dir: 'ltr' });
  const barcodeInp = input({ value: p.barcode || '', placeholder: '6111234000019', dir: 'ltr', inputmode: 'numeric' });
  const priceInp = input({ value: p.price ? (p.price / 100).toFixed(2) : '', inputmode: 'decimal', placeholder: '0.00' });
  const costInp = input({ value: p.cost ? (p.cost / 100).toFixed(2) : '', inputmode: 'decimal', placeholder: '0.00' });
  const stockInp = input({ value: String(p.stock ?? 0), inputmode: 'decimal' });
  const catInp = input({ value: p.cat || '', placeholder: 'مواد أساسية' });

  const sheet = openSheet({
    title: isNew ? t('new_product') : t('edit_product'),
    tall: true,
    body: h('div', { class: 'stack' },
      p.image ? h('div', { class: 'row', style: { gap: '10px', alignItems: 'center' } },
        h('img', { class: 'thumb', style: { width: '56px', height: '56px' }, src: p.image, alt: '' }),
        h('span', { class: 'tiny muted', text: t('image_from_catalog') })
      ) : null,
      field(t('name'), nameInp),
      field(t('name') + ' (FR)', nameFrInp),
      h('div', { class: 'field' },
        h('label', { text: t('barcode') }),
        h('div', { class: 'row', style: { gap: '8px' } },
          h('div', { class: 'grow' }, barcodeInp),
          h('button', {
            class: 'btn ghost', style: { flex: '0 0 auto' }, 'aria-label': t('scan'), 'data-act': 'scan-barcode',
            onclick: () => hooks.scanBarcode((code) => { barcodeInp.value = code; toast(t('scan_saved'), 'ok'); })
          }, icon('scan'), t('scan'))
        ),
        h('span', { class: 'tiny muted', text: t('barcode_hint') })
      ),
      h('div', { class: 'grid2' },
        field(t('price'), priceInp),
        field(t('cost'), costInp)
      ),
      p.priceIsHint ? h('div', { class: 'tiny', style: { color: 'var(--warn)' }, text: t('price_hint_badge_note') }) : null,
      h('div', { class: 'grid2' },
        field(t('stock'), stockInp),
        field(t('category'), catInp)
      )
    ),
    footer: h('div', { class: 'stack' },
      h('button', {
        class: 'btn primary block',
        onclick: async () => {
          if (!nameInp.value.trim()) { toast(t('field_required'), 'err'); return; }
          const price = store.parseAmount(priceInp.value);
          if (!(price > 0)) { toast(t('field_required'), 'err'); return; }
          const stockValue = Number(String(stockInp.value).replace(',', '.')) || 0;
          let saved;
          try {
          saved = await store.saveProduct({
            id: p.id,
            name: nameInp.value,
            nameFr: nameFrInp.value,
            barcode: barcodeInp.value,
            price,
            cost: store.parseAmount(costInp.value),
            stock: stockValue,
            unit: p.unit,
            cat: catInp.value,
            image: p.image || ''
          });
          } catch (err) {
            if (err && err.code === 'DUPLICATE_BARCODE') {
              toast(t('barcode_dup', { name: err.conflict }), 'err');
              barcodeInp.focus();
              return;
            }
            toast(t('error'), 'err');
            return;
          }
          if (!isNew && p.id && stockValue !== Number(p.stock || 0)) {
            await store.adjustStock(saved.id, stockValue - Number(p.stock || 0), 'adjust', '');
          }
          await hooks.reloadProducts();
          sheet.close();
          toast(t('saved'), 'ok');
          onDone();
        }
      }, icon('check'), t('save')),
      !isNew ? h('button', {
        class: 'btn ghost block',
        onclick: () => stockInSheet(p, async () => {
          await hooks.reloadProducts();
          sheet.close();
          onDone();
        })
      }, icon('plus'), t('stock_in')) : null,
      !isNew ? h('button', {
        class: 'btn danger block',
        onclick: async () => {
          const ok = await confirmDialog({ title: t('delete'), message: t('confirm_delete'), confirmLabel: t('delete'), danger: true });
          if (!ok) return;
          await store.deleteProduct(p.id);
          await hooks.reloadProducts();
          sheet.close();
          toast(t('deleted'));
          onDone();
        }
      }, icon('trash'), t('delete')) : null
    )
  });
}

function stockInSheet(product, onDone) {
  const qtyInp = input({ inputmode: 'decimal', placeholder: '12' });
  let reason = 'purchase';
  const reasonRow = h('div', { class: 'row', style: { gap: '8px' } });
  const reasons = [['purchase', 'reason_purchase'], ['count', 'reason_count'], ['damage', 'reason_damage']];
  function paintReasons() {
    clear(reasonRow);
    for (const [id, key] of reasons) {
      reasonRow.appendChild(h('button', {
        class: `btn sm ${reason === id ? 'primary' : 'ghost'}`, text: t(key),
        onclick: () => { reason = id; paintReasons(); }
      }));
    }
  }
  paintReasons();
  const sheet = openSheet({
    title: t('stock_in'),
    body: h('div', { class: 'stack' },
      h('div', { class: 'small muted', text: `${product.name} · ${t('stock')}: ${store.qtyLabel(product.stock)}` }),
      field(t('stock_in_qty'), qtyInp),
      field(t('stock_reason'), reasonRow)
    ),
    footer: h('button', {
      class: 'btn primary block', text: t('save'), onclick: async () => {
        const qty = Number(String(qtyInp.value).replace(',', '.'));
        if (!qty) { toast(t('field_required'), 'err'); return; }
        await store.adjustStock(product.id, qty, reason);
        sheet.close();
        toast(t('saved'), 'ok');
        onDone();
      }
    })
  });
}

export function saleSheet(sale) {
  const body = h('div', { class: 'stack' });
  const isVoid = sale.status === 'voided';
  body.append(
    h('div', { class: 'row between' },
      h('div', null,
        h('div', { style: { fontWeight: '800', fontSize: '16px' }, text: `${t('ticket_no')} ${sale.no}` }),
        h('div', { class: 'tiny muted', text: store.stamp(sale.ts) })
      ),
      h('div', { class: 'pill ' + (isVoid ? 'bad' : 'ok'), text: isVoid ? t('sale_voided') : store.money(sale.total, { bare: true }) })
    )
  );
  const lines = h('div', { class: 'lines', style: { marginTop: '6px' } });
  for (const l of sale.lines || []) {
    lines.appendChild(h('div', { class: 'line' },
      h('span', { class: 'lname', text: l.name }),
      h('span', { class: 'ltotal', text: store.money(l.price * l.qty, { bare: true }) }),
      h('div', { class: 'lmeta' }, h('span', { class: 'lprice', text: `${store.qtyLabel(l.qty)} × ${store.money(l.price, { bare: true })}` }))
    ));
  }
  body.appendChild(lines);
  const ticketProfit = (sale.lines || []).reduce((sum, l) => sum + Math.round((l.price - Number(l.cost || 0)) * l.qty), 0) - (sale.discount || 0);
  body.appendChild(h('div', { class: 'row between small', style: { marginTop: '10px', padding: '10px 12px', background: 'var(--brand-50)', borderRadius: '12px' } },
    h('span', { style: { color: 'var(--brand-700)', fontWeight: '700' }, text: t('profit') }),
    h('span', { style: { color: 'var(--brand-700)', fontWeight: '800' }, text: store.money(ticketProfit) })
  ));
  const sheet = openSheet({
    title: t('view_ticket'),
    body,
    footer: h('div', { class: 'stack' },
      h('div', { class: 'row', style: { gap: '8px' } },
        h('button', { class: 'btn primary grow', onclick: () => printSale(sale, state.settings) }, icon('print'), t('reprint')),
        h('button', { class: 'btn ghost grow', onclick: () => shareOrWhatsAppSale(sale) }, icon('whatsapp'), t('whatsapp'))
      ),
      !isVoid ? h('button', {
        class: 'btn danger block',
        onclick: async () => {
          const ok = await confirmDialog({ title: t('void_sale'), message: t('confirm_delete'), confirmLabel: t('void_sale'), danger: true });
          if (!ok) return;
          await store.voidSale(sale.id);
          await hooks.reloadProducts();
          sheet.close();
          toast(t('saved'), 'ok');
          hooks.navigate('closing');
        }
      }, icon('trash'), t('void_sale')) : null
    )
  });
}

function shareOrWhatsAppSale(sale) {
  const text = saleText(sale, state.settings);
  if (navigator.share) { navigator.share({ title: `${t('ticket')} ${sale.no}`, text }).catch(() => {}); return; }
  window.open(whatsappLink(text), '_blank', 'noopener');
}

export function newProductWithBarcode(code) {
  editProduct(null, () => hooks.rerender(), code);
}

/* ================= credit ================= */
export function renderCredit(view) {
  const el = h('div');
  view.appendChild(el);

  async function paint() {
    const rows = await store.customerBalances();
    const total = rows.reduce((sum, r) => sum + Math.max(0, r.balance), 0);
    clear(el);
    el.append(
      h('div', { class: 'statgrid', style: { gridTemplateColumns: '1fr 1fr' } },
        h('div', { class: 'stat brand' },
          h('div', { class: 'k', text: t('total_credit') }),
          h('div', { class: 'v', text: store.money(total) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('customers') }),
          h('div', { class: 'v', text: String(rows.length) })
        )
      ),
      h('div', { class: 'section-title' },
        h('span', { text: t('customers') }),
        h('button', { class: 'btn sm primary', onclick: () => newCustomer(paint) }, icon('plus'), t('new_customer'))
      )
    );

    if (!rows.length) {
      el.appendChild(h('div', { class: 'empty', text: t('no_customers') }));
      return;
    }
    const list = h('div', { class: 'list wrap' });
    for (const row of rows) {
      list.appendChild(h('button', {
        class: 'item', style: { width: '100%', textAlign: 'start' },
        onclick: () => customerSheet(row.customer, paint)
      },
        h('span', { class: `avatar${row.balance > 0 ? ' warn' : ''}`, text: (row.customer.name || '?').slice(0, 1) }),
        h('span', { class: 'grow' },
          h('div', { class: 't truncate', text: row.customer.name }),
          h('div', { class: 's', text: row.customer.phone || (row.balance > 0 ? t('owes') : t('clear_balance')) })
        ),
        h('span', { class: `amt ${row.balance > 0 ? 'neg' : 'pos'}` },
          row.balance > 0 ? store.money(row.balance, { bare: true }) : t('clear_balance'))
      ));
    }
    el.appendChild(list);
  }

  paint();
}

function newCustomer(onDone) {
  const nameInp = input({ placeholder: t('customer_name_ph') });
  const phoneInp = input({ type: 'tel', placeholder: t('phone') });
  const noteInp = h('textarea', { class: 'input', placeholder: t('note') });
  const sheet = openSheet({
    title: t('new_customer'),
    body: h('div', { class: 'stack' }, field(t('name'), nameInp), field(t('phone') + ` (${t('optional')})`, phoneInp), field(t('note'), noteInp)),
    footer: h('button', {
      class: 'btn primary block', text: t('save'), onclick: async () => {
        if (!nameInp.value.trim()) { toast(t('field_required'), 'err'); return; }
        await store.saveCustomer({ name: nameInp.value, phone: phoneInp.value, note: noteInp.value });
        sheet.close();
        toast(t('saved'), 'ok');
        onDone();
      }
    })
  });
}

async function customerSheet(customer, onDone) {
  const ledger = await store.ledgerFor(customer.id);
  const balance = store.balanceFromLedger(ledger);
  const body = h('div');
  const sheet = openSheet({
    title: customer.name,
    tall: true,
    body,
    footer: h('div', { class: 'stack' },
      h('button', { class: 'btn primary block', onclick: () => paymentSheet(customer, balance, () => { sheet.close(); customerSheet(customer, onDone); }) }, icon('cash'), t('add_payment')),
      h('div', { class: 'row', style: { gap: '8px' } },
        customer.phone ? h('a', {
          class: 'btn ghost grow', href: `tel:${customer.phone}`
        }, icon('phone'), t('phone')) : null,
        customer.phone ? h('a', {
          class: 'btn ghost grow', target: '_blank', rel: 'noopener',
          href: whatsappLink(`${customer.name}: ${t('balance')} ${store.money(balance)}`, customer.phone)
        }, icon('whatsapp'), t('whatsapp')) : null
      )
    )
  });

  body.append(
    h('div', { class: 'stat ' + (balance > 0 ? '' : 'brand'), style: { marginBottom: '12px' } },
      h('div', { class: 'k', text: t('balance') }),
      h('div', { class: 'v', text: store.money(balance) })
    ),
    customer.phone ? h('div', { class: 'row between small', style: { padding: '0 2px 10px' } },
      h('span', { class: 'muted', text: t('phone') }),
      h('a', { href: `tel:${customer.phone}`, text: customer.phone, dir: 'ltr' })
    ) : null,
    h('div', { class: 'section-title' }, h('span', { text: t('ledger') }))
  );

  if (!ledger.length) {
    body.appendChild(h('div', { class: 'empty', text: t('no_ledger') }));
    return;
  }
  const list = h('div', { class: 'list wrap' });
  for (const entry of ledger) {
    const isCharge = entry.type === 'charge';
    list.appendChild(h('div', { class: 'item' },
      h('span', { class: `avatar${isCharge ? ' warn' : ''}`, text: isCharge ? '+' : '✓' }),
      h('span', { class: 'grow' },
        h('div', { class: 't', text: isCharge ? t('charged') : t('paid_back') }),
        h('div', { class: 's', text: store.fmtDateTime(entry.ts) + (entry.note ? ` · ${entry.note}` : '') })
      ),
      h('span', { class: `amt ${isCharge ? 'neg' : 'pos'}`, text: `${isCharge ? '+' : '-'}${store.money(entry.amount, { bare: true })}` })
    ));
  }
  body.appendChild(list);
}

function paymentSheet(customer, balance, onDone) {
  const amountInp = input({ inputmode: 'decimal', value: balance > 0 ? (balance / 100).toFixed(2) : '', placeholder: '0.00' });
  let method = 'cash';
  const methodRow = h('div', { class: 'row', style: { gap: '8px' } });
  function paintMethods() {
    clear(methodRow);
    for (const [id, label] of [['cash', t('pay_cash')], ['card', t('pay_card')]]) {
      methodRow.appendChild(h('button', {
        class: `btn sm ${method === id ? 'primary' : 'ghost'}`, text: label,
        onclick: () => { method = id; paintMethods(); }
      }));
    }
  }
  paintMethods();
  const sheet = openSheet({
    title: t('add_payment'),
    body: h('div', { class: 'stack' },
      field(t('amount'), amountInp),
      field(t('payment_method'), methodRow),
      h('div', { class: 'tiny muted', text: `${t('balance')}: ${store.money(balance)}` })
    ),
    footer: h('button', {
      class: 'btn primary block', text: t('confirm'), onclick: async () => {
        const amount = store.parseAmount(amountInp.value);
        if (!(amount > 0)) { toast(t('field_required'), 'err'); return; }
        await store.addPayment({ customerId: customer.id, amount, method });
        sheet.close();
        toast(t('payment_done'), 'ok');
        onDone();
      }
    })
  });
}

/* ================= closing ================= */
export function renderClosing(view) {
  const el = h('div');
  view.appendChild(el);

  async function paint() {
    const today = store.dayKey();
    const summary = await store.daySummary(today);
    const closed = await store.closingForDay(today);
    const history = await store.closings();
    clear(el);

    el.append(
      h('div', { class: 'row between', style: { margin: '2px 2px 10px' } },
        h('div', null,
          h('div', { style: { fontWeight: '800', fontSize: '16px' }, text: t('closing_title') }),
          h('div', { class: 'tiny muted', text: store.fmtDay(today) })
        ),
        closed ? h('span', { class: 'pill ok', text: t('already_closed') }) : null
      ),
      h('div', { class: 'statgrid' },
        h('div', { class: 'stat brand' },
          h('div', { class: 'k', text: t('sales_total') }),
          h('div', { class: 'v', text: store.money(summary.salesTotal) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('sales_count') }),
          h('div', { class: 'v', text: String(summary.salesCount) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('cash_in') }),
          h('div', { class: 'v sm', text: store.money(summary.cash) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('card_in') }),
          h('div', { class: 'v sm', text: store.money(summary.card) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('credit_given') }),
          h('div', { class: 'v sm', text: store.money(summary.creditGiven) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('credit_paid') }),
          h('div', { class: 'v sm', text: store.money(summary.creditPaidCash + summary.creditPaidCard) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('items_sold') }),
          h('div', { class: 'v sm', text: store.qtyLabel(summary.items) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('avg_ticket') }),
          h('div', { class: 'v sm', text: store.money(summary.avgTicket) })
        ),
        h('div', { class: 'stat' },
          h('div', { class: 'k', text: t('profit') }),
          h('div', { class: 'v sm', text: store.money(summary.profit) }),
          h('div', { class: 'tiny muted', text: t('profit_estimate') })
        )
      ),
      h('div', { class: 'card', style: { padding: '14px', marginTop: '12px' } },
        h('div', { class: 'row between' },
          h('span', { class: 'small muted', text: t('cash_expected') }),
          h('span', { style: { fontSize: '19px', fontWeight: '800' }, text: store.money(summary.cashExpected) })
        ),
        h('div', { class: 'tiny muted', style: { marginTop: '6px' }, text: t('reopen_hint') })
      ),
      h('div', { class: 'row', style: { gap: '8px', marginTop: '12px' } },
        h('button', {
          class: 'btn primary grow', onclick: async () => {
            await store.closeDay(today);
            toast(t('day_closed'), 'ok');
            paint();
          }
        }, icon('check'), t('close_day')),
        h('button', { class: 'btn ghost grow', onclick: () => printZ(summary, state.settings) }, icon('print'), t('print_z'))
      )
    );

    const todaySales = await store.salesForDay(today);
    el.appendChild(h('div', { class: 'section-title' }, h('span', { text: t('sales_today') })));
    if (!todaySales.length) {
      el.appendChild(h('div', { class: 'empty', text: t('no_sales') }));
    } else {
      const list = h('div', { class: 'list wrap' });
      for (const s of todaySales) {
        list.appendChild(h('button', {
          class: 'item', style: { width: '100%', textAlign: 'start' },
          onclick: () => saleSheet(s)
        },
          h('span', { class: 'avatar', text: String(s.no) }),
          h('span', { class: 'grow' },
            h('div', { class: 't', text: store.fmtTime(s.ts) }),
            h('div', { class: 's', text: [s.method === 'cash' ? t('pay_cash') : s.method === 'card' ? t('pay_card') : t('pay_credit'), s.status === 'voided' ? t('sale_voided') : ''].filter(Boolean).join(' · ') })
          ),
          h('span', { class: 'amt', style: s.status === 'voided' ? { textDecoration: 'line-through', opacity: '.55' } : {}, text: store.money(s.total, { bare: true }) })
        ));
      }
      el.appendChild(list);
    }

    if (summary.top && summary.top.length) {
      el.appendChild(h('div', { class: 'section-title' }, h('span', { text: t('top_products') })));
      const top = h('div', { class: 'list wrap' });
      for (const p of summary.top) {
        top.appendChild(h('div', { class: 'item' },
          h('span', { class: 'grow' }, h('div', { class: 't', text: p.name })),
          h('span', { class: 'amt', text: store.qtyLabel(p.qty) })
        ));
      }
      el.appendChild(top);
    }

    el.appendChild(h('div', { class: 'section-title' }, h('span', { text: t('closings_history') })));
    if (!history.length) {
      el.appendChild(h('div', { class: 'empty', text: t('no_sales_today') }));
    } else {
      const list = h('div', { class: 'list wrap' });
      for (const c of history) {
        list.appendChild(h('button', {
          class: 'item', style: { width: '100%', textAlign: 'start' },
          onclick: () => printZ(c.summary, state.settings)
        },
          h('span', { class: 'avatar', text: 'Z' }),
          h('span', { class: 'grow' },
            h('div', { class: 't', text: store.fmtDay(c.day) }),
            h('div', { class: 's', text: `${c.summary.salesCount} ${t('sales_count')}` })
          ),
          h('span', { class: 'amt', text: store.money(c.summary.salesTotal, { bare: true }) })
        ));
      }
      el.appendChild(list);
    }
  }

  paint();
}

/* ================= settings ================= */
export function renderSettings(view) {
  const el = h('div');
  view.appendChild(el);

  async function paint() {
    const s = state.settings = await store.getSettings();
    clear(el);
    const shop = s.shop;
    const shopInputs = {};
    const mk = (key, label, opts = {}) => {
      const inp = input({ value: shop[key] || '', ...opts });
      shopInputs[key] = inp;
      return field(label, inp);
    };

    el.append(
      h('div', { class: 'section-title' }, h('span', { text: t('shop_section') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          mk('name', t('shop_name')),
          mk('legal', t('legal_name') + ` (${t('optional')})`),
          mk('address', t('address')),
          mk('city', t('city')),
          mk('phone', t('phone'), { type: 'tel', dir: 'ltr' }),
          h('div', { class: 'grid2' },
            mk('ice', t('ice'), { dir: 'ltr', inputmode: 'numeric' }),
            mk('if', t('if_field'), { dir: 'ltr' }),
            mk('rc', t('rc'), { dir: 'ltr' }),
            mk('tva', t('tva_number'), { dir: 'ltr' })
          ),
          field(t('footer'), h('textarea', { class: 'input', id: 'set-footer' }, shop.footer || '')),
          h('button', {
            class: 'btn primary block',
            onclick: async () => {
              const next = { ...shop };
              for (const [k, inp] of Object.entries(shopInputs)) next[k] = inp.value.trim();
              next.footer = document.getElementById('set-footer').value;
              state.settings = await store.saveSettings({ shop: next });
              toast(t('saved'), 'ok');
              paint();
              document.getElementById('topbar').innerHTML = '';
              hooks.renderShell && hooks.renderShell();
            }
          }, icon('check'), t('save'))
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('tax_section') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('label', { class: 'row between' },
            h('span', { class: 'small', text: t('tax_enabled') }),
            toggle(s.tax.enabled, async (v) => { state.settings = await store.saveSettings({ tax: { ...s.tax, enabled: v } }); paint(); })
          ),
          h('div', { class: 'grid2' },
            field(t('tax_rate'), input({
              inputmode: 'decimal', value: String(s.tax.rate),
              onchange: async (e) => { state.settings = await store.saveSettings({ tax: { ...s.tax, rate: Number(e.target.value) || 0 } }); }
            })),
            h('div', { class: 'field' },
              h('span', { text: t('tax_included') }),
              toggle(s.tax.inclusive !== false, async (v) => { state.settings = await store.saveSettings({ tax: { ...s.tax, inclusive: v } }); paint(); })
            )
          )
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('app_section') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('div', { class: 'field' },
            h('span', { text: t('language') }),
            h('div', { class: 'row', style: { gap: '8px' } },
              h('button', {
                class: `btn sm ${getLang() === 'ar' ? 'primary' : 'ghost'}`, text: 'العربية',
                onclick: async () => { state.settings = await store.saveSettings({ lang: 'ar' }); setLang('ar'); hooks.navigate('settings'); }
              }),
              h('button', {
                class: `btn sm ${getLang() === 'fr' ? 'primary' : 'ghost'}`, text: 'Français',
                onclick: async () => { state.settings = await store.saveSettings({ lang: 'fr' }); setLang('fr'); hooks.navigate('settings'); }
              })
            )
          ),
          state.installPrompt ? h('button', {
            class: 'btn ghost block', onclick: async () => {
              state.installPrompt.prompt();
              await state.installPrompt.userChoice;
              state.installPrompt = null;
              paint();
            }
          }, icon('install'), t('install')) : h('div', { class: 'tiny muted', text: t('install_hint') })
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('sync_section') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('p', { class: 'small muted', style: { margin: 0, lineHeight: '1.65' }, text: t('sync_explain') }),
          h('div', { class: 'row between small' },
            h('span', { class: 'muted', text: t('last_backup') }),
            h('span', { text: s.lastBackupAt ? store.fmtDateTime(s.lastBackupAt) : t('never') })
          )
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('data_section') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('div', { class: 'tiny muted', text: t('backup_note') }),
          h('div', { class: 'row', style: { gap: '8px' } },
            h('button', { class: 'btn ghost grow', onclick: async () => { await doBackupLocal(); paint(); } }, icon('download'), t('backup')),
            h('button', { class: 'btn ghost grow', onclick: () => restoreBackup(paint) }, icon('upload'), t('restore'))
          ),
          h('button', { class: 'btn ghost block', onclick: () => importSpreadsheet(paint) }, icon('upload'), t('import_sheet')),
          h('button', {
            class: 'btn ghost block',
            onclick: async () => {
              try {
                const file = await store.loadCatalogFile('./catalog.json');
                const added = await store.importCatalog(file.products || []);
                const synced = await store.syncCatalog(file.products || []);
                await hooks.reloadProducts();
                toast(`${t('catalog_added')}: ${added} · ${t('updated_word')}: ${synced.updated}`, 'ok');
                paint();
              } catch (e) { toast(t('error'), 'err'); }
            }
          }, icon('bag'), t('catalog_add')),
          h('button', { class: 'btn ghost block', onclick: async () => { await store.seedDemo(); await hooks.reloadProducts(); toast(t('demo_done'), 'ok'); } }, icon('spark'), t('demo_data')),
          h('button', {
            class: 'btn danger block',
            onclick: async () => {
              const ok = await confirmDialog({ title: t('wipe'), message: t('wipe_confirm'), confirmLabel: t('wipe'), danger: true });
              if (!ok) return;
              await store.wipeAll();
              await hooks.reloadProducts();
              toast(t('deleted'));
              paint();
            }
          }, icon('trash'), t('wipe'))
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('credits') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('div', { class: 'small muted', style: { lineHeight: '1.6' }, text: t('credits_text') }),
          h('div', { class: 'tiny', style: { lineHeight: '1.6' }, text: t('credits_price_split') }),
          h('div', { class: 'tiny muted', style: { lineHeight: '1.6' }, text: t('credits_cost_note') }),
          h('a', { class: 'small', href: 'https://world.openfoodfacts.org', target: '_blank', rel: 'noopener', text: 'Open Food Facts — ODbL (data) / CC-BY-SA 4.0 (photos)' }),
          h('div', { class: 'tiny muted', text: t('price_hint_note') })
        )
      ),

      h('div', { class: 'section-title' }, h('span', { text: t('about') })),
      h('div', { class: 'card', style: { padding: '14px' } },
        h('div', { class: 'stack' },
          h('div', { class: 'row between small' },
            h('span', { class: 'muted', text: t('about_text') }),
            h('span', { class: 'pill', text: `v${store.APP_VERSION}` })
          ),
          h('button', {
            class: 'btn ghost block',
            onclick: async () => {
              try {
                const regs = await navigator.serviceWorker.getRegistrations();
                for (const r of regs) await r.unregister();
                const keys = await caches.keys();
                for (const k of keys) await caches.delete(k);
              } catch (e) { /* ignore */ }
              location.reload();
            }
          }, icon('download'), t('force_update')),
          h('div', { class: 'tiny muted', text: t('force_update_note') })
        )
      ),
      h('div', { style: { height: '20px' } })
    );
  }

  paint();
}

function toggle(on, onChange) {
  const el = h('button', {
    style: {
      width: '48px', height: '28px', borderRadius: '999px', padding: '3px',
      background: on ? 'var(--brand)' : 'var(--line)',
      display: 'flex', justifyContent: on ? 'flex-end' : 'flex-start',
      transition: 'background .15s'
    }
  }, h('span', { style: { width: '22px', height: '22px', borderRadius: '50%', background: '#fff', boxShadow: '0 1px 3px rgba(0,0,0,.25)' } }));
  el.addEventListener('click', () => onChange(!on));
  return el;
}

async function doBackupLocal() {
  const data = await store.exportBackup();
  const stamp = new Date().toISOString().slice(0, 10);
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = h('a', { href: url, download: `jib-backup-${stamp}.json` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 5000);
  toast(t('backup_done'), 'ok');
}

function importSpreadsheet(after) {
  const file = h('input', { type: 'file', accept: '.csv,.tsv,.txt,text/csv', style: { display: 'none' } });
  document.body.appendChild(file);
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) { file.remove(); return; }
    try {
      const text = await f.text();
      const parsed = store.parseSpreadsheet(text);
      if (!parsed.rows.length) { toast(t('import_empty'), 'err'); file.remove(); return; }
      const res = await store.importRows(parsed.rows);
      await hooks.reloadProducts();
      toast(`${t('import_done')}: ${res.created} ${t('new_word')} · ${res.updated} ${t('updated_word')}`, 'ok');
      after();
    } catch (e) {
      toast(t('error'), 'err');
    }
    file.remove();
  });
  file.click();
}

function restoreBackup(after) {
  const file = h('input', { type: 'file', accept: 'application/json,.json', style: { display: 'none' } });
  document.body.appendChild(file);
  file.addEventListener('change', async () => {
    const f = file.files && file.files[0];
    if (!f) return;
    const ok = await confirmDialog({ title: t('restore'), message: t('restore_confirm'), confirmLabel: t('restore'), danger: true });
    if (!ok) { file.remove(); return; }
    try {
      const text = await f.text();
      await store.importBackup(JSON.parse(text));
      state.settings = await store.getSettings();
      setLang(state.settings.lang || 'ar');
      await hooks.reloadProducts();
      toast(t('restore_done'), 'ok');
      after();
    } catch (err) {
      toast(t('error'), 'err');
    }
    file.remove();
  });
  file.click();
}
