/** Minimal promise-based IndexedDB helper (no dependency). */
// Storage identifiers keep the project's original name so existing data survives the rename.
const DB_NAME = "active-reader";
const DB_VERSION = 1;
export const STORES = ["recents", "files", "recovery"] as const;
export type StoreName = (typeof STORES)[number];

let dbPromise: Promise<IDBDatabase> | null = null;

export function openDb(): Promise<IDBDatabase> {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      for (const s of STORES) if (!db.objectStoreNames.contains(s)) db.createObjectStore(s);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
    req.onblocked = () => reject(new Error("IndexedDB bloqueada por otra pestaña"));
  });
  return dbPromise;
}

function tx<T>(store: StoreName, mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return openDb().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(store, mode);
        const req = fn(t.objectStore(store));
        t.oncomplete = () => resolve(req.result);
        t.onerror = () => reject(t.error ?? req.error);
        t.onabort = () => reject(t.error ?? new Error("Transacción abortada"));
      }),
  );
}

export const idb = {
  get<T>(store: StoreName, key: string) {
    return tx<T | undefined>(store, "readonly", (s) => s.get(key) as IDBRequest<T | undefined>);
  },
  set<T>(store: StoreName, key: string, value: T) {
    return tx(store, "readwrite", (s) => s.put(value, key)).then(() => undefined);
  },
  delete(store: StoreName, key: string) {
    return tx(store, "readwrite", (s) => s.delete(key)).then(() => undefined);
  },
  all<T>(store: StoreName) {
    return tx<T[]>(store, "readonly", (s) => s.getAll() as IDBRequest<T[]>);
  },
  keys(store: StoreName) {
    return tx<IDBValidKey[]>(store, "readonly", (s) => s.getAllKeys());
  },
};
