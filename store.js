// Captures live in IndexedDB of the extension until the newest KEEP replace them
const DB_NAME = 'goes-full-page';
const STORE = 'captures';
const KEEP = 10;

function open() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const store = req.result.createObjectStore(STORE, { keyPath: 'id' });
      store.createIndex('createdAt', 'createdAt');
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

function done(tx) {
  return new Promise((resolve, reject) => {
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
}

export async function saveCapture(record) {
  const db = await open();
  try {
    const tx = db.transaction(STORE, 'readwrite');
    const store = tx.objectStore(STORE);
    store.put(record);
    const keys = [];
    store.index('createdAt').openKeyCursor(null, 'prev').onsuccess = (e) => {
      const cursor = e.target.result;
      if (!cursor) return;
      keys.push(cursor.primaryKey);
      if (keys.length > KEEP) store.delete(cursor.primaryKey);
      cursor.continue();
    };
    await done(tx);
    return record.id;
  } finally {
    db.close();
  }
}

export async function loadCapture(id) {
  const db = await open();
  try {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(id);
    await done(tx);
    return req.result || null;
  } finally {
    db.close();
  }
}
