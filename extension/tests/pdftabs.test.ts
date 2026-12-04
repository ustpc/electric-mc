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
