// Photos that wait on this device until they're sorted and sent (T319), in the browser's own database.
// So they're safe from a closed app and a grow room without signal, but only this device has them.

export type Waiting = {
  id: string;
  file: Blob;
  /** The day it was taken, as the grower's calendar day. */
  day: string;
  caption: string;
  addedAt: number;
  tableId?: string;
  /** What was said over it, if that fit no plant or two. */
  said?: string;
  batchId?: string;
  plantId?: string;
  error?: string;
};

const STORE = "waiting";

function open(): Promise<IDBDatabase> {
  return new Promise((done, fail) => {
    const request = indexedDB.open("photos", 1);
    request.onupgradeneeded = () => request.result.createObjectStore(STORE, { keyPath: "id" });
    request.onsuccess = () => done(request.result);
    request.onerror = () => fail(request.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T> | void): Promise<T | undefined> {
  const db = await open();
  try {
    return await new Promise((done, fail) => {
      const tx = db.transaction(STORE, mode);
      const request = work(tx.objectStore(STORE));
      // Only once it's really kept, not when it was asked for.
      tx.oncomplete = () => done(request ? request.result : undefined);
      tx.onerror = tx.onabort = () => fail(tx.error);
    });
  } finally {
    db.close();
  }
}

export const loadWaiting = async (): Promise<Waiting[]> =>
  ((await run<Waiting[]>("readonly", (s) => s.getAll())) ?? []).sort((a, b) => a.addedAt - b.addedAt);
export const countWaiting = async (): Promise<number> => (await run<number>("readonly", (s) => s.count())) ?? 0;
export const keepWaiting = (items: Waiting[]) => run("readwrite", (s) => items.forEach((i) => s.put(i)));
export const dropWaiting = (ids: string[]) => run("readwrite", (s) => ids.forEach((id) => s.delete(id)));
