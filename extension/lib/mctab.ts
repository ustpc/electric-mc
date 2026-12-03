// Opening a manuscript in the person's Manuscript Central tab from one of
// E-MC's own windows (the Team window): pick the MC tab, ask its content
// script to search for the ID (lib/search.ts, the 'open' message), and bring
// that tab to the front.

/** The part of a tab this needs; chrome.tabs.Tab fits it. */
export interface TabLike {
  id?: number;
  windowId?: number;
  url?: string;
  active?: boolean;
  lastAccessed?: number;
}

const MC = /^https:\/\/([^/]+\.)?manuscriptcentral\.com\//;

/** The journal ("cacm") a tab is on: the first path segment of an MC URL. */
function journalOf(url: string | undefined): string | null {
  if (!url || !MC.test(url)) return null;
  return new URL(url).pathname.split('/').filter(Boolean)[0] ?? null;
}

/**
 * The MC tab to open a manuscript in: one on the manuscript's journal when
 * there is one, otherwise any MC tab, the most recently used first.
 */
export function pickMcTab<T extends TabLike>(tabs: T[], site: string | null | undefined): T | undefined {
  const mc = tabs.filter((t) => t.id !== undefined && journalOf(t.url) !== null);
  const pool = site ? mc.filter((t) => journalOf(t.url) === site) : [];
  const from = pool.length ? pool : mc;
  return [...from].sort((a, b) => (b.lastAccessed ?? (b.active ? 1 : 0)) - (a.lastAccessed ?? (a.active ? 1 : 0)))[0];
}

/** Open a manuscript by ID in the MC tab; returns a message for the person when it can't. */
export async function openInMc(id: string, site?: string | null): Promise<string | null> {
  const tabs = await chrome.tabs.query({ url: 'https://*.manuscriptcentral.com/*' });
  const tab = pickMcTab(tabs, site);
  if (!tab?.id) return 'Open Manuscript Central in a tab first.';
  const r = (await chrome.tabs.sendMessage(tab.id, { type: 'open', id }, { frameId: 0 }).catch(() => null)) as { ok?: boolean } | null;
  await chrome.tabs.update(tab.id, { active: true });
  if (tab.windowId !== undefined) await chrome.windows.update(tab.windowId, { focused: true });
  return r?.ok ? null : `No search box on the MC tab's page, so ${id} couldn't be searched for. Go to a dashboard page in MC and try again.`;
}
