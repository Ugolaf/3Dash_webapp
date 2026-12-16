/**
 * IndexedDB helper for storing large assets (GLB models).
 * DB: "appart3d", object store: "assets". Each floor's model is stored under
 * its own key; the legacy single-model default key is "model".
 */

const DB_NAME = 'appart3d';
const DB_VERSION = 1;
const STORE_NAME = 'assets';
const MODEL_KEY = 'model';

function openDB(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME);
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function saveModel(blob: Blob, key: string = MODEL_KEY): Promise<void> {
  // Stored as raw bytes: Safari refuses Blobs when its storage is private.
  const bytes = await blob.arrayBuffer();
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(bytes, key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

export async function getModel(key: string = MODEL_KEY): Promise<Blob | null> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => {
      db.close();
      // Models saved by earlier versions are Blobs already.
      const stored: Blob | ArrayBuffer | undefined = req.result;
      resolve(stored instanceof ArrayBuffer ? new Blob([stored], { type: 'model/gltf-binary' }) : stored ?? null);
    };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}

export async function deleteModel(key: string = MODEL_KEY): Promise<void> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).delete(key);
    tx.oncomplete = () => { db.close(); resolve(); };
    tx.onerror = () => { db.close(); reject(tx.error); };
  });
}

/** List all stored model keys (for editor cleanup / backup). */
export async function listModelKeys(): Promise<string[]> {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).getAllKeys();
    req.onsuccess = () => { db.close(); resolve((req.result as IDBValidKey[]).map(String)); };
    req.onerror = () => { db.close(); reject(req.error); };
  });
}
