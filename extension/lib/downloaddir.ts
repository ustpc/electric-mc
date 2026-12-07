// Where "Download all submissions" saves PDFs. Chrome's downloads API can
// only write inside the Downloads folder, so that is the default; "Set
// download directory" in Settings picks any folder with the File System
// Access API instead. The folder's handle is kept in this browser's
// IndexedDB (a handle can't go in chrome.storage); it holds no MC data.
// Only extension pages can use it: the side panel picks the folder and the
// bundled savepdfs page writes into it.

export type DirHandle = {
  name: string;
  kind: 'directory';
  getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob | BufferSource): Promise<void>; close(): Promise<void> }> }>;
  queryPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
  requestPermission?(o: { mode: 'readwrite' }): Promise<PermissionState>;
};
type Picker = (o: { id?: string; mode: 'readwrite' }) => Promise<DirHandle>;

const DB = 'emc-download-dir';
const KEY = 'dir';

function store<T>(mode: IDBTransactionMode, act: (s: IDBObjectStore) => IDBRequest<T>): Promise<T | undefined> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(DB, 1);
      open.onupgradeneeded = () => open.result.createObjectStore('handles');
      open.onerror = () => resolve(undefined);
      open.onsuccess = () => {
        try {
          const req = act(open.result.transaction('handles', mode).objectStore('handles'));
          req.onsuccess = () => resolve(req.result);
          req.onerror = () => resolve(undefined);
        } catch {
          resolve(undefined);
        }
      };
    } catch {
      resolve(undefined);
    }
  });
}

/** The picked folder, or undefined when PDFs go to Downloads. */
export async function downloadDir(): Promise<DirHandle | undefined> {
  if (typeof indexedDB === 'undefined') return undefined;
  return store<DirHandle>('readonly', (s) => s.get(KEY) as IDBRequest<DirHandle>);
}

/** Ask for a folder (needs a click). Returns its name, or null when cancelled or unsupported. */
export async function pickDownloadDir(win: Window = window): Promise<string | null> {
  const picker = (win as Window & { showDirectoryPicker?: Picker }).showDirectoryPicker;
  if (typeof picker !== 'function' || typeof indexedDB === 'undefined') return null;
  let dir: DirHandle;
  try {
    dir = await picker.call(win, { id: 'emc-downloads', mode: 'readwrite' });
  } catch (e) {
    if ((e as Error).name === 'AbortError') return null;
    throw e;
  }
  const stored = await store('readwrite', (s) => s.put(dir, KEY));
  if (stored === undefined) throw new Error("couldn't remember the folder (browser storage unavailable)");
  return dir.name;
}

/** Back to the Downloads folder (also part of Clear all data). */
export async function forgetDownloadDir(): Promise<void> {
  if (typeof indexedDB === 'undefined') return;
  await store('readwrite', (s) => s.delete(KEY));
}

/** A safe file name for a manuscript's PDF. */
export function pdfName(id: string): string {
  return `${id.replace(/[^\w.-]+/g, '_')}.pdf`;
}
