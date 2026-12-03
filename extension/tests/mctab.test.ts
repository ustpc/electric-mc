import { describe, expect, it } from 'vitest';
import { pickMcTab } from '../lib/mctab';

describe('pickMcTab', () => {
  const tabs = [
    { id: 1, url: 'https://example.org/', lastAccessed: 900 },
    { id: 2, url: 'https://mc.manuscriptcentral.com/xyzj?PARAMS=x', lastAccessed: 500 },
    { id: 3, url: 'https://mc.manuscriptcentral.com/cacm?PARAMS=y', lastAccessed: 100 },
    { id: 4, url: 'https://mc04.manuscriptcentral.com/cacm', lastAccessed: 300 },
  ];
  it("prefers the manuscript's journal, most recently used first", () => {
    expect(pickMcTab(tabs, 'cacm')?.id).toBe(4);
  });
  it('falls back to any MC tab, never another site', () => {
    expect(pickMcTab(tabs, 'other')?.id).toBe(2);
    expect(pickMcTab(tabs, null)?.id).toBe(2);
    expect(pickMcTab([tabs[0]!], 'cacm')).toBeUndefined();
  });
});
