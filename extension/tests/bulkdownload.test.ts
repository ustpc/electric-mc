// @vitest-environment jsdom
// Placeholder manuscripts only; the layout copies MC's list markup.
import { describe, expect, it, vi } from 'vitest';
import { BUTTON, LINK, downloadAll, pdfUrl, urlShape, downloadLabel, gridTitle, removeDownloadAll, showDownloadAll, submissions } from '../lib/bulkdownload';
import { staticHref } from '../lib/click';
import { handToFolder, saveToDownloads, saveToFolder } from '../lib/savepdfs';
import { pdfName } from '../lib/downloaddir';
import { ask } from '../lib/features/downloadall';

const row = (id: string, view = true, onclick = "popWindow('cacm?DOWNLOAD=TRUE&amp;PARAMS=xik_X" + id + "','_proof')") => `
  <tr><td class="tablelightcolor"><p class="listcontents"><a href="#">${id}</a></p></td>
      <td class="tablelightcolor"><p class="listcontents">This is a test! ${view ? `[ <a href="" target="_proof" onclick="${onclick}">View Submission</a>]` : ''}</p></td>
      <td>01-Dec-2026</td><td>AE: Not Assigned</td><td><a href="javascript:act()"><img src="/images/en_US/buttons/take_action.gif"></a></td></tr>`;

function page(rows: string): string {
  return `<table><tbody>
    <tr><td colspan="2"><table><tbody><tr><td><img src="/images/common/layout/details_header_left.gif"></td>
      <td class="detailsheaderbg" width="100%"><table><tbody><tr><td width="100%"><p class="pagecontents"><b>Awaiting AE Assignment</b></p></td></tr></tbody></table></td></tr></tbody></table></td></tr>
    <tr><td class="tablelines" colspan="2"><table id="grid"><tbody>
      <tr><td>Manuscript ID</td><td>Manuscript Title</td><td>Date Submitted</td><td>Status</td><td>Take Action</td></tr>
      ${rows}
    </tbody></table></td></tr>
  </tbody></table>
  <table><tbody><tr><td class="tablelightcolor" width="50%"><a href="javascript:csv()"><img src="/images/en_US/buttons/export_to_csv.gif"></a></td></tr></tbody></table>`;
}

describe('download all: words', () => {
  it('follows Simson\'s wording', () => {
    expect(downloadLabel(1)).toBe('Download 1 submission');
    expect(downloadLabel(2)).toBe('Download both submissions');
    expect(downloadLabel(7)).toBe('Download 7 submissions');
  });
  it('names files by ID', () => {
    expect(pdfName('CACM-24-04-1000.R2')).toBe('CACM-24-04-1000.R2.pdf');
    expect(pdfName('A/B C')).toBe('A_B_C.pdf');
  });
});

describe('download all: controls', () => {
  it('adds the button after Export to CSV and the link after the title, counting View Submission rows', () => {
    document.body.innerHTML = page(row('CACM-24-04-1000') + row('CACM-24-04-1001') + row('CACM-24-04-1002', false));
    expect(submissions(document).map((s) => s.id)).toEqual(['CACM-24-04-1000', 'CACM-24-04-1001']);
    expect(showDownloadAll(document, undefined, () => {})).toBe(2);
    const btn = document.querySelector(`[data-electric-mc="${BUTTON}"]`)!;
    expect(btn.textContent).toBe('Download both submissions');
    expect(btn.previousElementSibling?.querySelector('img[src*="export_to_csv"]')).not.toBeNull();
    const link = document.querySelector(`[data-electric-mc="${LINK}"]`)!;
    expect(link.previousElementSibling?.textContent).toBe('Awaiting AE Assignment');
    expect(link.textContent).toBe(' [ Download both submissions ]');
    // Running again changes nothing.
    showDownloadAll(document, undefined, () => {});
    expect(document.querySelectorAll(`[data-electric-mc="${BUTTON}"]`)).toHaveLength(1);
    expect(document.querySelectorAll(`[data-electric-mc="${LINK}"]`)).toHaveLength(1);
  });

  it('shows nothing when no row has a submission', () => {
    document.body.innerHTML = page(row('CACM-24-04-1000', false));
    expect(showDownloadAll(document, undefined, () => {})).toBe(0);
    expect(document.querySelector(`[data-electric-mc="${BUTTON}"], [data-electric-mc="${LINK}"]`)).toBeNull();
  });

  it('removes itself', () => {
    document.body.innerHTML = page(row('CACM-24-04-1000'));
    showDownloadAll(document, undefined, () => {});
    removeDownloadAll(document);
    expect(document.querySelector(`[data-electric-mc="${BUTTON}"], [data-electric-mc="${LINK}"]`)).toBeNull();
  });

  it('finds the title above a grid', () => {
    document.body.innerHTML = page(row('CACM-24-04-1000'));
    expect(gridTitle(document.getElementById('grid') as HTMLTableElement)?.textContent).toBe('Awaiting AE Assignment');
  });
});

describe('download all: URLs and saving', () => {
  it('reads a URL from an href or an onclick', () => {
    const base = 'https://mc.manuscriptcentral.com/cacm';
    const a = document.createElement('a');
    a.setAttribute('href', '');
    a.setAttribute('onclick', "popWindow('cacm?DOWNLOAD=TRUE&amp;PARAMS=xik_1','_proof')");
    expect(staticHref(a, base)).toBe('https://mc.manuscriptcentral.com/cacm?DOWNLOAD=TRUE&PARAMS=xik_1');
    a.removeAttribute('onclick');
    expect(staticHref(a, base)).toBeNull();
    a.setAttribute('href', '/cacm?DOWNLOAD=TRUE&PARAMS=xik_2');
    expect(staticHref(a, base)).toBe('https://mc.manuscriptcentral.com/cacm?DOWNLOAD=TRUE&PARAMS=xik_2');
  });

  it('sends every row with a URL to the background and shows the result', async () => {
    document.body.innerHTML = page(row('CACM-24-04-1000') + row('CACM-24-04-1001', true, 'mystery()'));
    const send = vi.fn((m, done) => { if (m.type === 'download-all') done({ saved: m.items.length, failed: [], where: 'Downloads' }); });
    showDownloadAll(document, undefined, send);
    vi.stubGlobal('fetch', async () => new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf' } }));
    const r = await downloadAll(document, submissions(document), send);
    const msg = send.mock.calls.find((c) => c[0].type === 'download-all')![0];
    expect(msg.items.map((i: { id: string }) => i.id)).toEqual(['CACM-24-04-1000']);
    expect(r.saved).toBe(1);
    expect(r.failed).toEqual(['CACM-24-04-1001']);
    expect(document.querySelector(`[data-electric-mc="${BUTTON}"]`)!.textContent).toMatch(/^Saved 1 to Downloads; 1 failed/);
  });

  it('follows a page that holds the PDF, logging shapes only', async () => {
    const pages: Record<string, Response> = {
      'https://mc.manuscriptcentral.com/cacm?PARAMS=xik_1': new Response('<html><frameset><frame src="cacm?DOWNLOAD=TRUE&amp;PARAMS=xik_2"></frameset></html>', { headers: { 'content-type': 'text/html' } }),
      'https://mc.manuscriptcentral.com/cacm?DOWNLOAD=TRUE&PARAMS=xik_2': new Response('%PDF-1.7', { headers: { 'content-type': 'application/pdf' } }),
    };
    const get = (async (u: string) => pages[u] ?? new Response('<html><input type=password></html>', { headers: { 'content-type': 'text/html' } })) as typeof fetch;
    const logs: unknown[] = [];
    const send = (m: { type: string; data?: unknown }) => void logs.push(m.data);
    expect(await pdfUrl('https://mc.manuscriptcentral.com/cacm?PARAMS=xik_1', document, send as never, get)).toBe('https://mc.manuscriptcentral.com/cacm?DOWNLOAD=TRUE&PARAMS=xik_2');
    expect(JSON.stringify(logs)).not.toContain('xik_');
    expect(await pdfUrl('https://mc.manuscriptcentral.com/cacm?PARAMS=gone', document, send as never, get)).toBeNull();
    expect(urlShape('https://mc.manuscriptcentral.com/cacm?DOWNLOAD=TRUE&PARAMS=x')).toBe('/cacm?DOWNLOAD&PARAMS');
  });

  it('saves into Downloads in turn and deletes what is not a PDF', async () => {
    const listeners: ((d: chrome.downloads.DownloadDelta) => void)[] = [];
    let next = 1;
    const items = new Map<number, chrome.downloads.DownloadItem>();
    const removed: number[] = [];
    const dl = {
      download: vi.fn(async (o: chrome.downloads.DownloadOptions) => {
        const id = next++;
        items.set(id, { id, state: 'in_progress', mime: /bad/.test(o.url) ? 'text/html' : 'application/pdf' } as chrome.downloads.DownloadItem);
        setTimeout(() => {
          items.get(id)!.state = 'complete';
          for (const l of [...listeners]) l({ id, state: { current: 'complete' } } as chrome.downloads.DownloadDelta);
        }, 0);
        return id;
      }),
      search: vi.fn(async (q: { id?: number }) => [items.get(q.id!)!]),
      removeFile: vi.fn(async (id: number) => void removed.push(id)),
      erase: vi.fn(async () => []),
      onChanged: { addListener: (f: (d: chrome.downloads.DownloadDelta) => void) => listeners.push(f), removeListener: (f: (d: chrome.downloads.DownloadDelta) => void) => listeners.splice(listeners.indexOf(f), 1) },
    };
    const r = await saveToDownloads([{ id: 'A-1', url: 'https://x/good' }, { id: 'A-2', url: 'https://x/bad' }], dl as never, () => {}, async () => {});
    expect(r).toEqual({ saved: 1, failed: ['A-2'], where: 'Downloads' });
    expect(dl.download.mock.calls.map((c) => c[0].filename)).toEqual(['A-1.pdf', 'A-2.pdf']);
    expect(removed).toEqual([2]);
  });

  it('writes PDFs into a picked folder and skips anything else', async () => {
    const written: Record<string, number> = { 'A-1.pdf': 3 };
    const dir = {
      getFileHandle: async (name: string, o?: { create?: boolean }) => {
        if (!o?.create && !(name in written)) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
        return { createWritable: async () => ({ write: async (b: Blob) => void (written[name] = b.size), close: async () => {} }) };
      },
    };
    const get = (async (url: string) => new Response(url.endsWith('ok') ? '%PDF-1.7 test' : '<html>login</html>', { status: 200 })) as typeof fetch;
    const saved: string[] = [];
    const r = await saveToFolder([{ id: 'A-1', url: 'https://x/ok' }, { id: 'A-2', url: 'https://x/login' }], dir, () => {}, get, undefined, (id) => saved.push(id));
    expect(r).toEqual({ saved: 1, failed: ['A-2'] });
    // A partial batch reports only the file that was written.
    expect(saved).toEqual(['A-1']);
    // An existing A-1.pdf is kept; the new copy gets a free name.
    expect(written).toEqual({ 'A-1.pdf': 3, 'A-1 (1).pdf': 13 });
  });

  it('hands a batch to the saving tab, and drops it if the tab cannot open', async () => {
    const store: Record<string, unknown> = {};
    const session = { set: async (v: Record<string, unknown>) => void Object.assign(store, v), remove: async (k: string) => void delete store[k] };
    const items = [{ id: 'A-1', url: 'https://x/1' }];
    const opened: string[] = [];
    await handToFolder(items, session, async (job) => void opened.push(job), 'j1');
    expect(opened).toEqual(['j1']);
    expect(store).toEqual({ 'dljob:j1': items, 'dlrec:j1': { site: null } });
    await expect(handToFolder(items, session, async () => { throw new Error('no tab'); }, 'j2', 'testj')).rejects.toThrow('no tab');
    expect(Object.keys(store)).toEqual(['dljob:j1', 'dlrec:j1']);
  });

  it('reports no saved file when writing into the folder is refused', async () => {
    const dir = { getFileHandle: async () => { throw Object.assign(new Error('denied'), { name: 'NotAllowedError' }); } };
    const get = (async () => new Response('%PDF-1.7 test', { status: 200 })) as typeof fetch;
    const saved: string[] = [];
    expect(await saveToFolder([{ id: 'A-1', url: 'https://x/ok' }], dir, () => {}, get, undefined, (id) => saved.push(id))).toEqual({ saved: 0, failed: ['A-1'] });
    expect(saved).toEqual([]);
  });

  it('two saving tabs at once never pick the same file name', async () => {
    const written: Record<string, number> = {};
    const tick = () => new Promise((r) => setTimeout(r, 1));
    const dir = {
      getFileHandle: async (name: string, o?: { create?: boolean }) => {
        await tick();
        if (!o?.create && !(name in written)) throw Object.assign(new Error('missing'), { name: 'NotFoundError' });
        return { createWritable: async () => ({ write: async (b: Blob) => { await tick(); written[name] = b.size; }, close: async () => { await tick(); } }) };
      },
    };
    const get = (async () => new Response('%PDF-1.7 test', { status: 200 })) as typeof fetch;
    // One lock for both runs, as navigator.locks gives every extension page.
    let chain = Promise.resolve();
    const lock = (fn: () => Promise<void>) => (chain = chain.then(fn, fn));
    await Promise.all([
      saveToFolder([{ id: 'A-1', url: 'https://x/1' }], dir, () => {}, get, lock),
      saveToFolder([{ id: 'A-1', url: 'https://x/2' }], dir, () => {}, get, lock),
    ]);
    expect(Object.keys(written).sort()).toEqual(['A-1 (1).pdf', 'A-1.pdf']);
  });

  it("an earlier batch's status reset leaves a newer batch alone", async () => {
    vi.useFakeTimers();
    try {
      document.body.innerHTML = page(row('CACM-24-04-1000'));
      let answer: ((r: unknown) => void) | undefined;
      const send = vi.fn((m, done) => { if (m.type === 'download-all') { if (answer) answer = done; else done({ saved: 1, failed: [], where: 'Downloads' }); } });
      showDownloadAll(document, undefined, send);
      await downloadAll(document, submissions(document), send);
      vi.advanceTimersByTime(5_000);
      answer = () => {};
      void downloadAll(document, submissions(document), send);
      await vi.advanceTimersByTimeAsync(6_000);
      const btn = document.querySelector<HTMLButtonElement>(`[data-electric-mc="${BUTTON}"]`)!;
      expect(btn.textContent).toBe('Downloading 1 submission…');
      expect(btn.disabled).toBe(true);
    } finally {
      vi.useRealTimers();
    }
  });

  it('releases the page and its listener when the worker refuses a download', async () => {
    document.body.innerHTML = page(row('TEST-24-04-1000'));
    const listeners = new Set<(m: unknown) => void>();
    const rt = {
      sendMessage: async () => ({ ok: false, error: 'Clearing local data' }),
      onMessage: { addListener: (f: (m: unknown) => void) => listeners.add(f), removeListener: (f: (m: unknown) => void) => listeners.delete(f) },
    };
    const send: typeof ask = (m, done) => ask(m, done, rt as never);
    showDownloadAll(document, undefined, send);
    await downloadAll(document, submissions(document), send);
    expect(listeners.size).toBe(0);
    expect(document.documentElement.hasAttribute('data-emc-dl-busy')).toBe(false);
    const button = document.querySelector<HTMLButtonElement>(`[data-electric-mc="${BUTTON}"]`)!;
    expect(button.disabled).toBe(false);
    expect(button.textContent).toContain('Clearing local data');
  });

  it('answers a batch when the done message for its job arrives', async () => {
    const listeners: ((m: unknown) => void)[] = [];
    const rt = {
      sendMessage: vi.fn(async () => ({ started: true })),
      onMessage: { addListener: (f: (m: unknown) => void) => listeners.push(f), removeListener: (f: (m: unknown) => void) => listeners.splice(listeners.indexOf(f), 1) },
    };
    const done = vi.fn();
    ask({ type: 'download-all', site: 'cacm', items: [], job: 'j1' }, done, rt as never);
    await Promise.resolve();
    expect(done).not.toHaveBeenCalled();
    for (const l of [...listeners]) l({ type: 'download-all-done', job: 'other', result: { saved: 9, failed: [], where: '' } });
    expect(done).not.toHaveBeenCalled();
    for (const l of [...listeners]) l({ type: 'download-all-done', job: 'j1', result: { saved: 2, failed: [], where: 'Downloads' } });
    expect(done).toHaveBeenCalledWith({ saved: 2, failed: [], where: 'Downloads' });
    expect(listeners).toHaveLength(0);
  });

  it('shows earlier failures while a folder tab saves', async () => {
    document.body.innerHTML = page(row('CACM-24-04-1000') + row('CACM-24-04-1001', true, 'mystery()'));
    const send = vi.fn((m, done) => { if (m.type === 'download-all') done({ saved: 0, failed: [], where: 'Papers', inTab: true }); });
    showDownloadAll(document, undefined, send);
    await downloadAll(document, submissions(document), send);
    expect(document.querySelector(`[data-electric-mc="${BUTTON}"]`)!.textContent).toBe('Saving to Papers (see the Electric MC tab); 1 failed (CACM-24-04-1001)');
  });
});
