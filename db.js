/* Jib — storage layer. IndexedDB, no dependencies.
   Everything the shop needs to sell lives on the phone. The network is optional. */

export const DB_NAME = 'jib-pos';
export const DB_VERSION = 1;

const SCHEMA = {
  kv: { keyPath: 'k' },
  products: {
    keyPath: 'id',
    indexes: [
      ['barcode', 'barcode', { unique: false }],
      ['cat', 'cat', { unique: false }],
      ['updatedAt', 'updatedAt', { unique: false }]
    ]
  },
  customers: {
    keyPath: 'id',
    indexes: [['createdAt', 'createdAt', { unique: false }]]
  },
  sales: {
    keyPath: 'id',
    indexes: [
      ['ts', 'ts', { unique: false }],
      ['day', 'day', { unique: false }],
      ['customerId', 'customerId', { unique: false }]
    ]
  },
  held: { keyPath: 'id', indexes: [['ts', 'ts', { unique: false }]] },
  ledger: {
    keyPath: 'id',
    indexes: [
      ['customerId', 'customerId', { unique: false }],
      ['ts', 'ts', { unique: false }],
      ['day', 'day', { unique: false }]
    ]
  },
  stockMoves: {
    keyPath: 'id',
    indexes: [
      ['productId', 'productId', { unique: false }],
      ['ts', 'ts', { unique: false }]
    ]
  },
  closings: {
    keyPath: 'id',
    indexes: [['day', 'day', { unique: false }]]
  },
  outbox: { keyPath: 'id', indexes: [['ts', 'ts', { unique: false }]] }
};

let dbPromise = null;

export function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, spec] of Object.entries(SCHEMA)) {
        let store;
        if (!db.objectStoreNames.contains(name)) {
          store = db.createObjectStore(name, { keyPath: spec.keyPath });
        } else {
          store = req.transaction.objectStore(name);
        }
        for (const [idxName, keyPath, opts] of spec.indexes || []) {
          if (!store.indexNames.contains(idxName)) store.createIndex(idxName, keyPath, opts || {});
        }
      }
    };
    req.onsuccess = () => {
      const db = req.result;
      db.onversionchange = () => db.close();
      resolve(db);
    };
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('IndexedDB blocked'));
  });
  return dbPromise;
}

function wrap(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export async function get(store, key) {
  const db = await open();
  return wrap(db.transaction(store, 'readonly').objectStore(store).get(key));
}

export async function getAll(store) {
  const db = await open();
  return wrap(db.transaction(store, 'readonly').objectStore(store).getAll());
}

export async function getAllBy(store, index, query) {
  const db = await open();
  const idx = db.transaction(store, 'readonly').objectStore(store).index(index);
  return wrap(idx.getAll(query));
}

export async function put(store, value) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).put(value);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(value);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

export async function bulkPut(store, values) {
  if (!values || !values.length) return 0;
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  const os = tx.objectStore(store);
  for (const v of values) os.put(v);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(values.length);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

export async function del(store, key) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).delete(key);
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

export async function clear(store) {
  const db = await open();
  const tx = db.transaction(store, 'readwrite');
  tx.objectStore(store).clear();
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve(true);
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('aborted'));
  });
}

export async function count(store) {
  const db = await open();
  return wrap(db.transaction(store, 'readonly').objectStore(store).count());
}

/* One transaction across several stores. `work(tx, done)` receives the live
   transaction and must queue every write synchronously, then call done(value).
   Resolves only when IndexedDB commits — that is what makes a sale, its stock
   movement and its credit line land together or not at all. */
export async function transaction(stores, mode, work) {
  const db = await open();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(stores, mode);
    let settled = false;
    const finish = (value) => { settled = true; resolve(value); };
    tx.oncomplete = () => { if (!settled) resolve(undefined); };
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error || new Error('transaction aborted'));
    try {
      work(tx, finish);
    } catch (err) {
      try { tx.abort(); } catch (e) { /* already gone */ }
      reject(err);
    }
  });
}

export function uid(prefix = '') {
  const rand = Math.random().toString(36).slice(2, 8);
  return `${prefix}${Date.now().toString(36)}${rand}`;
}
