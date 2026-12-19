// Saving the PDFs of "Download all submissions" (lib/bulkdownload.ts), one
// after another. Into Downloads: Chrome's downloads API, from the
// background, each named <ID>.pdf and checked to be a PDF once it is saved
// (anything else, such as MC's login page, is deleted again). Into a folder
// picked in Settings (lib/downloaddir.ts): the bundled savepdfs page,
// which can use the folder's handle.

import { urlShape, type DownloadItem, type DownloadResult } from './bulkdownload';
import { pdfName } from './downloaddir';

type Downloads = Pick<typeof chrome.downloads, 'download' | 'search' | 'removeFile' | 'erase'> & {
  onChanged: { addListener(f: (d: chrome.downloads.DownloadDelta) => void): void; removeListener(f: (d: chrome.downloads.DownloadDelta) => void): void };
};

/** Wait for a download to finish; resolves to its final state. */
function finished(dl: Downloads, id: number): Promise<'complete' | 'interrupted'> {
  return new Promise((resolve) => {
    const on = (d: chrome.downloads.DownloadDelta) => {
      if (d.id !== id || !d.state?.current || d.state.current === 'in_progress') return;
      dl.onChanged.removeListener(on);
      resolve(d.state.current as 'complete' | 'interrupted');
    };
    dl.onChanged.addListener(on);
    // It may have finished before the listener was added.
    void dl.search({ id }).then(([item]) => {
      if (item && item.state !== 'in_progress') {
        dl.onChanged.removeListener(on);
        resolve(item.state as 'complete' | 'interrupted');
      }
    });
  });
}

/** Save each PDF into Downloads, in turn. */
export async function saveToDownloads(
  items: DownloadItem[],
  dl: Downloads = chrome.downloads,
  note: (event: string, data: Record<string, unknown>) => void = () => {},
  pause = (ms: number) => new Promise<void>((r) => setTimeout(r, ms)),
): Promise<DownloadResult> {
  let saved = 0;
  const failed: string[] = [];
  for (const [k, it] of items.entries()) {
    // Half a second between files, so MC isn't asked for ten at once.
    if (k) await pause(500);
    try {
      const id = await dl.download({ url: it.url, filename: pdfName(it.id), conflictAction: 'uniquify' });
      const state = await finished(dl, id);
      const [item] = await dl.search({ id });
      if (state === 'complete' && item && /pdf/i.test(item.mime ?? '')) {
        saved++;
        continue;
      }
      // What Chrome saw, without the file's name or address.
      note('download all: item failed', { n: k + 1, shape: urlShape(it.url), state, mime: item?.mime ?? null, error: item?.error ?? null, bytes: item?.totalBytes ?? null, danger: item?.danger ?? null });
      if (state === 'complete') await dl.removeFile(id).catch(() => {});
      await dl.erase({ id }).catch(() => {});
      failed.push(it.id);
    } catch (e) {
      note('download all: item failed', { n: k + 1, error: String(e) });
      failed.push(it.id);
    }
  }
  return { saved, failed, where: 'Downloads' };
}

type Folder = { getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }> }> };

/** A name not yet used in the folder: <ID>.pdf, else <ID> (1).pdf, … (never overwrite a PDF someone may have annotated). */
export async function freeName(dir: Folder, name: string): Promise<string> {
  const stem = name.replace(/\.pdf$/, '');
  for (let n = 0; n < 1000; n++) {
    const candidate = n ? `${stem} (${n}).pdf` : name;
    try {
      await dir.getFileHandle(candidate);
    } catch (e) {
      if ((e as Error).name === 'NotFoundError') return candidate;
      throw e;
    }
  }
  throw new Error('no free file name');
}

/** Run `fn` holding a lock that every Electric MC page shares. */
export type Lock = (fn: () => Promise<void>) => Promise<void>;

const LOCK_NAME = 'emc-save-pdfs';

/** The Web Locks API where there is one (extension pages), else run at once. */
export const webLock: Lock = (fn) => {
  const locks = (globalThis.navigator as Navigator | undefined)?.locks;
  return locks ? locks.request(LOCK_NAME, fn) : fn();
};

/** Fetch each PDF and write it into the picked folder, in turn (an extension page; `dir` from lib/downloaddir.ts). */
export async function saveToFolder(
  items: DownloadItem[],
  dir: Folder,
  progress: (done: number, id: string) => void = () => {},
  get: typeof fetch = fetch,
  lock: Lock = webLock,
  onSaved: (id: string) => void = () => {},
): Promise<{ saved: number; failed: string[] }> {
  let saved = 0;
  const failed: string[] = [];
  for (const [k, it] of items.entries()) {
    progress(k, it.id);
    try {
      const r = await get(it.url, { credentials: 'include' });
      const blob = await r.blob();
      const magic = new TextDecoder().decode(await blob.slice(0, 5).arrayBuffer());
      if (!r.ok || magic !== '%PDF-') throw new Error('not a PDF');
      // Two saving tabs could pick the same free name; choosing it and writing
      // the file hold one lock shared by every Electric MC page.
      await lock(async () => {
        const w = await (await dir.getFileHandle(await freeName(dir, pdfName(it.id)), { create: true })).createWritable();
        await w.write(blob);
        await w.close();
      });
      saved++;
      onSaved(it.id);
    } catch {
      failed.push(it.id);
    }
  }
  progress(items.length, '');
  return { saved, failed };
}

/**
 * Hand a batch to the folder-saving page: the items wait in session storage
 * under a job key the page removes when it starts. If its tab can't open,
 * the job is removed here.
 */
export async function handToFolder(
  items: DownloadItem[],
  session: { set(v: Record<string, unknown>): Promise<void>; remove(k: string): Promise<void> },
  openTab: (job: string) => Promise<unknown>,
  job: string = crypto.randomUUID(),
  site: string | null = null,
): Promise<void> {
  const key = `dljob:${job}`;
  // dlrec: the job's journal, for recording each saved file; Clear all data removes it.
  const rec = `dlrec:${job}`;
  await session.set({ [key]: items, [rec]: { site } });
  try {
    await openTab(job);
  } catch (e) {
    await session.remove(key);
    await session.remove(rec);
    throw e;
  }
}

export interface DownloadAllDeps {
  /** Open a submission's page in a background tab; the PDF address it ends at (lib/pdftabs.ts). */
  open(url: string): Promise<string | null>;
  /** The picked folder's name, if one was picked. */
  folder(): Promise<string | undefined>;
  /** Hand the PDFs to the savepdfs page, which writes into the folder. */
  toFolder(items: DownloadItem[]): Promise<void>;
  toDownloads(items: DownloadItem[], note: (event: string, data: Record<string, unknown>) => void): Promise<DownloadResult>;
  log(level: 'info' | 'warn', event: string, data: Record<string, unknown>): Promise<void>;
  pause?(ms: number): Promise<void>;
}

/** Run a batch and hand its result (or the error, as a result) to `report`. */
export async function startDownloadAll(items: DownloadItem[], run: (items: DownloadItem[]) => Promise<DownloadResult>, report: (r: DownloadResult) => void): Promise<void> {
  let r: DownloadResult;
  try {
    r = await run(items);
  } catch (e) {
    r = { saved: 0, failed: items.map((i) => i.id), where: '', error: String(e) };
  }
  report(r);
}

/** Download all, in the background: each submission through MC's own page, then saved where the person chose. */
export async function runDownloadAll(list: DownloadItem[], d: DownloadAllDeps): Promise<DownloadResult> {
  const pause = d.pause ?? ((ms: number) => new Promise<void>((r) => setTimeout(r, ms)));
  const items: DownloadItem[] = [];
  const failed: string[] = [];
  for (const [k, it] of list.entries()) {
    if (k) await pause(500);
    const pdf = await d.open(it.url).catch(() => null);
    if (pdf) items.push({ id: it.id, url: pdf });
    else {
      failed.push(it.id);
      await d.log('warn', 'download all: no PDF in tab', { n: k + 1, shape: urlShape(it.url) });
    }
  }
  if (!items.length) return { saved: 0, failed, where: '', error: 'MC opened no PDF (see the log)' };
  const folder = await d.folder();
  if (folder) {
    await d.toFolder(items);
    return { saved: 0, failed, where: folder, inTab: true };
  }
  const r = await d.toDownloads(items, (event, data) => void d.log('warn', event, data));
  r.failed = [...failed, ...r.failed];
  await d.log('info', 'download all', { saved: r.saved, failed: r.failed.length });
  return r;
}
