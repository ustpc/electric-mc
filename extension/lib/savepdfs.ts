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

/** Fetch each PDF and write it into the picked folder, in turn (an extension page; `dir` from lib/downloaddir.ts). */
export async function saveToFolder(
  items: DownloadItem[],
  dir: { getFileHandle(name: string, o?: { create?: boolean }): Promise<{ createWritable(): Promise<{ write(d: Blob): Promise<void>; close(): Promise<void> }> }> },
  progress: (done: number, id: string) => void = () => {},
  get: typeof fetch = fetch,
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
      const w = await (await dir.getFileHandle(pdfName(it.id), { create: true })).createWritable();
      await w.write(blob);
      await w.close();
      saved++;
    } catch {
      failed.push(it.id);
    }
  }
  progress(items.length, '');
  return { saved, failed };
}
