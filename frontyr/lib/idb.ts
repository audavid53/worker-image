// Minimal IndexedDB key-value store for zustand persistence (projects can hold images → too big for localStorage).
import type { StateStorage } from "zustand/middleware";

const DB = "frontyr";
const STORE = "kv";
let dbp: Promise<IDBDatabase> | null = null;

function open(): Promise<IDBDatabase> {
  if (!dbp)
    dbp = new Promise((resolve, reject) => {
      const req = indexedDB.open(DB, 1);
      req.onupgradeneeded = () => req.result.createObjectStore(STORE);
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  return dbp;
}

function tx<T>(mode: IDBTransactionMode, fn: (s: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return open().then(
    (db) =>
      new Promise<T>((resolve, reject) => {
        const t = db.transaction(STORE, mode);
        const r = fn(t.objectStore(STORE));
        r.onsuccess = () => resolve(r.result);
        r.onerror = () => reject(r.error);
      }),
  );
}

const memory = new Map<string, string>();

export const idbStorage: StateStorage = {
  getItem: async (name) => {
    try {
      return ((await tx<string | undefined>("readonly", (s) => s.get(name))) ?? null) as string | null;
    } catch {
      return memory.get(name) ?? null;
    }
  },
  setItem: async (name, value) => {
    try {
      await tx("readwrite", (s) => s.put(value, name));
    } catch {
      memory.set(name, value);
    }
  },
  removeItem: async (name) => {
    try {
      await tx("readwrite", (s) => s.delete(name));
    } catch {
      memory.delete(name);
    }
  },
};
