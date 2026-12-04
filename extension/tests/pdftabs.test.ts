import { describe, expect, it } from 'vitest';
import { PdfTabs } from '../lib/pdftabs';

function fakeTabs() {
  let next = 10;
  const open = new Set<number>();
  return {
    open,
    create: async () => { const id = next++; open.add(id); return { id }; },
    remove: async (id: number) => void open.delete(id),
  };
}

describe('PdfTabs', () => {
  it('waits for the PDF in the tab, then closes it', async () => {
    const t = fakeTabs();
    const p = new PdfTabs(t, 1000);
    const got = p.open('https://mc/cacm?PARAMS=x');
    await Promise.resolve();
    expect(p.owns(10)).toBe(true);
    expect(p.pdfOpened(99, 'https://other')).toBe(false);
    expect(p.pdfOpened(10, 'https://mc/cacm?DOWNLOAD=TRUE&PARAMS=y')).toBe(true);
    expect(await got).toBe('https://mc/cacm?DOWNLOAD=TRUE&PARAMS=y');
    expect(t.open.size).toBe(0);
  });

  it('follows a window the tab opens and closes both', async () => {
    const t = fakeTabs();
    const p = new PdfTabs(t, 1000);
    const got = p.open('https://mc/cacm?PARAMS=x');
    await Promise.resolve();
    t.open.add(50);
    p.created({ id: 50, openerTabId: 10 });
    p.pdfOpened(50, 'https://mc/pdf');
    expect(await got).toBe('https://mc/pdf');
    expect(t.open.size).toBe(0);
  });

  it('gives up after the time-out', async () => {
    const t = fakeTabs();
    const p = new PdfTabs(t, 5);
    expect(await p.open('https://mc/x')).toBeNull();
    expect(t.open.size).toBe(0);
  });
});

import { runDownloadAll, startDownloadAll } from '../lib/savepdfs';

describe('runDownloadAll', () => {
  const base = () => {
    const logs: string[] = [];
    return {
      logs,
      open: async (u: string) => (u.includes('bad') ? null : `${u}&pdf`),
      folder: async () => undefined as string | undefined,
      toFolder: async (_items: unknown[]) => {},
      toDownloads: async (items: { id: string }[]) => ({ saved: items.length, failed: [] as string[], where: 'Downloads' }),
      log: async (_l: string, e: string) => void logs.push(e),
      pause: async () => {},
    };
  };

  it('saves what MC turned into PDFs and lists the rest', async () => {
    const d = base();
    const r = await runDownloadAll([{ id: 'A-1', url: 'https://mc/1' }, { id: 'A-2', url: 'https://mc/bad' }], d);
    expect(r).toEqual({ saved: 1, failed: ['A-2'], where: 'Downloads' });
    expect(d.logs).toEqual(['download all: no PDF in tab', 'download all']);
  });

  it('hands the PDFs to the folder page when a folder is picked', async () => {
    const d = { ...base(), folder: async () => 'Papers' };
    let handed: unknown[] = [];
    d.toFolder = async (items: unknown[]) => void (handed = items);
    const r = await runDownloadAll([{ id: 'A-1', url: 'https://mc/1' }], d as never);
    expect(r).toEqual({ saved: 0, failed: [], where: 'Papers', inTab: true });
    expect(handed).toEqual([{ id: 'A-1', url: 'https://mc/1&pdf' }]);
  });

  it('says so when no tab showed a PDF', async () => {
    const r = await runDownloadAll([{ id: 'A-2', url: 'https://mc/bad' }], base());
    expect(r.error).toMatch(/no PDF/);
  });
});

describe('startDownloadAll', () => {
  it('reports the result, or the error as a failed result', async () => {
    const got: unknown[] = [];
    await startDownloadAll([{ id: 'A-1', url: 'u' }], async () => ({ saved: 1, failed: [], where: 'Downloads' }), (r) => got.push(r));
    await startDownloadAll([{ id: 'A-2', url: 'u' }], async () => { throw new Error('boom'); }, (r) => got.push(r));
    expect(got).toEqual([{ saved: 1, failed: [], where: 'Downloads' }, { saved: 0, failed: ['A-2'], where: '', error: 'Error: boom' }]);
  });
});
