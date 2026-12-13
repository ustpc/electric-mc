// Erase a record or store in one of the extension’s local IndexedDB databases.
// Signing keys and remembered file handles each have their own database.
// An absent database is already clear; abort its creation to preserve its schema.
// An existing database is closed after the deletion transaction commits or fails.
// Settings uses this result to acknowledge or retry a confirmed data erasure.
export function eraseStoredData(database: string, store: string, key?: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open(database);
    let absent = false;
    open.onupgradeneeded = () => { absent = true; open.transaction!.abort(); };
    open.onerror = () => absent ? resolve() : reject(open.error ?? new Error('Could not open local storage'));
    open.onsuccess = () => {
      const db = open.result;
      try {
        const tx = db.transaction(store, 'readwrite');
        tx.oncomplete = () => { db.close(); resolve(); };
        tx.onabort = () => { db.close(); reject(tx.error ?? new Error('Storage deletion aborted')); };
        const records = tx.objectStore(store);
        if (key === undefined) records.clear();
        else records.delete(key);
      } catch (error) {
        db.close();
        reject(error instanceof Error ? error : new Error(String(error)));
      }
    };
  });
}
