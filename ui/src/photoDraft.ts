export type PhotoDraft = {
  source: Blob;
  sourceName: string;
  photo?: Blob;
  photoName?: string;
  cropPending: boolean;
  takenAt: string | null;
  hint: string;
  expires: number;
};
const database = "foundyou-private-photo-drafts";
let queue = Promise.resolve();
function open() {
  return new Promise<IDBDatabase>((resolve, reject) => {
    if (!globalThis.indexedDB) {
      reject(Error("Photo draft storage is unavailable in this browser."));
      return;
    }
    const req = indexedDB.open(database, 1);
    req.onupgradeneeded = () => req.result.createObjectStore("photos");
    req.onsuccess = () => resolve(req.result);
    req.onerror = () =>
      reject(Error("Photo draft storage could not be opened."));
  });
}
async function operation<T>(
  key: string,
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
) {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction("photos", mode),
        request = fn(tx.objectStore("photos"));
      tx.oncomplete = () => resolve(request.result);
      tx.onerror = () =>
        reject(
          Error("Photo draft could not be stored. Check available storage."),
        );
      tx.onabort = () => reject(Error("Photo draft update was interrupted."));
    });
  } finally {
    db.close();
  }
}
function sequential<T>(fn: () => Promise<T>): Promise<T> {
  const result = queue.then(fn);
  queue = result.then(
    () => {},
    () => {},
  );
  return result;
}
export const savePhotoDraft = (key: string, value: PhotoDraft) =>
  sequential(() => operation(key, "readwrite", (s) => s.put(value, key)));
export const deletePhotoDraft = (key: string) =>
  sequential(() => operation(key, "readwrite", (s) => s.delete(key)));
export const loadPhotoDraft = (key: string) =>
  sequential(async () => {
    const d = await operation<PhotoDraft | undefined>(key, "readonly", (s) =>
      s.get(key),
    );
    if (d && d.expires <= Date.now()) {
      await operation(key, "readwrite", (s) => s.delete(key));
      return undefined;
    }
    return d;
  });

export const prunePhotoDrafts = () =>
  sequential(async () => {
    const db = await open();
    try {
      await new Promise<void>((resolve, reject) => {
        const tx = db.transaction("photos", "readwrite"),
          req = tx.objectStore("photos").openCursor();
        req.onsuccess = () => {
          const c = req.result;
          if (!c) return;
          if (c.value.expires <= Date.now()) c.delete();
          c.continue();
        };
        tx.oncomplete = () => resolve();
        tx.onerror = () =>
          reject(Error("Expired photo drafts could not be removed."));
      });
    } finally {
      db.close();
    }
  });
