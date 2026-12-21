// All app data lives in IndexedDB on the phone. Nothing is sent anywhere.
const NAME = 'fitness-coach';
const DB_VERSION = 2;
// 'water' is no longer used (removed in 0.3.0); it stays so older backups still restore.
export const STORES = ['settings', 'weights', 'foods', 'log', 'recipes', 'water', 'plan', 'days'];

let dbp;
export function open() {
  dbp ??= new Promise((resolve, reject) => {
    const r = indexedDB.open(NAME, DB_VERSION);
    r.onupgradeneeded = (e) => {
      const db = r.result;
      if (e.oldVersion < 1) {
        db.createObjectStore('settings');
        db.createObjectStore('weights', { keyPath: 'id', autoIncrement: true }).createIndex('date', 'date');
        db.createObjectStore('foods', { keyPath: 'id', autoIncrement: true }).createIndex('key', 'key');
      }
      if (e.oldVersion < 2) { // Phase 2: food
        db.createObjectStore('log', { keyPath: 'id', autoIncrement: true }).createIndex('date', 'date');
        db.createObjectStore('recipes', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('water', { keyPath: 'id', autoIncrement: true }).createIndex('date', 'date');
        db.createObjectStore('plan', { keyPath: 'id', autoIncrement: true });
        db.createObjectStore('days', { keyPath: 'date' });
      }
    };
    r.onsuccess = () => {
      r.result.onversionchange = () => r.result.close(); // let a newer app version upgrade the database
      resolve(r.result);
    };
    r.onerror = () => reject(r.error);
    r.onblocked = () => reject(new Error('Close other tabs of this app and reload.'));
  });
  return dbp;
}

const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });
const done = (t) => new Promise((res, rej) => { t.oncomplete = () => res(); t.onerror = t.onabort = () => rej(t.error); });

export async function getAll(store) {
  const db = await open();
  return req(db.transaction(store).objectStore(store).getAll());
}

async function write(store, fn) {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  const finished = done(t);
  const result = await req(fn(t.objectStore(store)));
  await finished;
  return result;
}

export const add = (store, value) => write(store, (s) => s.add(value));
export const put = (store, value) => write(store, (s) => s.put(value));
export const del = (store, id) => write(store, (s) => s.delete(id));
// Replaces the contents of one store in a single transaction.
export async function replaceAll(store, values) {
  const db = await open();
  const t = db.transaction(store, 'readwrite');
  const finished = done(t);
  t.objectStore(store).clear();
  for (const v of values) t.objectStore(store).add(v);
  await finished;
}
export const setSetting = (key, value) => write('settings', (s) => s.put(value, key));

export async function getSettings() {
  const db = await open();
  const s = db.transaction('settings').objectStore('settings');
  const [keys, values] = await Promise.all([req(s.getAllKeys()), req(s.getAll())]);
  return Object.fromEntries(keys.map((k, i) => [k, values[i]]));
}

export async function dump() {
  const out = { settings: await getSettings() };
  for (const st of STORES.slice(1)) out[st] = await getAll(st);
  return out;
}

// Replaces everything, in one transaction: either all of it lands or none.
export async function restore(data) {
  const db = await open();
  const t = db.transaction(STORES, 'readwrite');
  const finished = done(t);
  for (const st of STORES) t.objectStore(st).clear();
  for (const [k, v] of Object.entries(data.settings || {})) t.objectStore('settings').put(v, k);
  for (const st of STORES.slice(1)) for (const v of data[st] || []) t.objectStore(st).put(v);
  await finished;
}
