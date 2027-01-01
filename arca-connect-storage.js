// ARCA Connect — local storage (IndexedDB). Nothing leaves the device.
let dbp;
function open() {
  dbp ||= new Promise((res, rej) => {
    const r = indexedDB.open('arca-connect', 1);
    r.onupgradeneeded = () => {
      r.result.createObjectStore('configs', { keyPath: 'id' });
      r.result.createObjectStore('subs', { keyPath: 'id' });
    };
    r.onsuccess = () => res(r.result);
    r.onerror = () => { dbp = null; rej(r.error); };
  });
  return dbp;
}
async function run(store, mode, fn) {
  const db = await open();
  return new Promise((res, rej) => {
    const t = db.transaction(store, mode);
    const req = fn(t.objectStore(store));
    t.oncomplete = () => res(req?.result);
    t.onerror = t.onabort = () => rej(t.error);
  });
}
export const newId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 8);
export const all = (store) => run(store, 'readonly', (s) => s.getAll());
export const put = (store, item) => run(store, 'readwrite', (s) => s.put(item));
export const remove = (store, id) => run(store, 'readwrite', (s) => s.delete(id));
export const clear = (store) => run(store, 'readwrite', (s) => s.clear());
