// Minimal promise wrapper over IndexedDB. Every multi-record write happens in ONE
// transaction, so it either fully commits or fully rolls back.

const DB_NAME = 'cashbook'; // kept from the old name so existing data keeps loading
const DB_VERSION = 2; // v2 adds budgets, parties and khata (udhaar) entries
export const STORES = {
  accounts: 'id',
  transactions: 'id',
  schedules: 'id',
  currencies: 'code',
  meta: 'key',
  budgets: 'id',
  parties: 'id',
  khata: 'id',
};

let dbPromise = null;

function promisify(request) {
  return new Promise((resolve, reject) => {
    request.onsuccess = () => resolve(request.result);
    request.onerror = () => reject(request.error);
  });
}

export function openDB() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB is not available in this browser.'));
      return;
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const [name, keyPath] of Object.entries(STORES)) {
        if (!db.objectStoreNames.contains(name)) {
          const store = db.createObjectStore(name, { keyPath });
          if (name === 'transactions') {
            store.createIndex('accountId', 'accountId');
            store.createIndex('scheduleId', 'scheduleId');
          }
          if (name === 'khata') store.createIndex('partyId', 'partyId');
        }
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error('Database is open in another tab with an older version.'));
  });
  return dbPromise;
}

export async function loadAll() {
  const db = await openDB();
  const tx = db.transaction(Object.keys(STORES), 'readonly');
  const out = {};
  await Promise.all(
    Object.keys(STORES).map(async (name) => {
      out[name] = await promisify(tx.objectStore(name).getAll());
    })
  );
  return out;
}

function txDone(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error || new Error('Database write failed'));
    tx.onabort = () => reject(tx.error || new Error('Database write aborted'));
  });
}

/**
 * Apply a batch of operations atomically.
 * ops: { [storeName]: { put?: object[], del?: key[] } }
 */
export async function writeBatch(ops) {
  const names = Object.keys(ops).filter((n) => (ops[n].put?.length || 0) + (ops[n].del?.length || 0) > 0);
  if (!names.length) return;
  const db = await openDB();
  const tx = db.transaction(names, 'readwrite');
  const done = txDone(tx);
  for (const name of names) {
    const store = tx.objectStore(name);
    for (const key of ops[name].del || []) store.delete(key);
    for (const rec of ops[name].put || []) store.put(rec);
  }
  return done;
}

/** Replace every store's contents in a single transaction (used by restore / demo / erase). */
export async function replaceAll(data) {
  const db = await openDB();
  const names = Object.keys(STORES);
  const tx = db.transaction(names, 'readwrite');
  const done = txDone(tx);
  try {
    for (const name of names) {
      const store = tx.objectStore(name);
      store.clear();
      for (const rec of data[name] || []) store.put(rec);
    }
  } catch (err) {
    done.catch(() => {});
    tx.abort();
    throw err;
  }
  return done;
}
