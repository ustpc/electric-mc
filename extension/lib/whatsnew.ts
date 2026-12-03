// The Welcome page (on first install) and the What's New page (after an
// update that brings something worth telling people about). Both pages ship
// in the extension, so their text always matches the installed version,
// they work offline, and opening them tells nobody anything.
//
// Only the releases listed in MAJOR are announced: an update opens What's New
// when it crosses one of them, and stays quiet for the small ones in between.

export interface Release {
  version: string;
  date: string;
  items: string[];
}

/** Releases worth a What's New page, newest first. Add one only for changes people will notice. */
export const MAJOR: Release[] = [
  {
    version: '0.0.118',
    date: '2026-11-30',
    items: [
      'Works better on journals other than CACM: moving the page title to the top no longer touches editor forms, such as a decision form with a long review.',
      'A Welcome page when you install E-MC, and this What’s New page after major updates. Both are in Settings.',
      'Team window: links to each section stay in view beside the tabs, and clicking a manuscript under an editor opens it in your Manuscript Central tab.',
    ],
  },
];

/** -1, 0 or 1, comparing dotted version numbers ("0.0.99" < "0.0.100"). */
export function compareVersions(a: string, b: string): number {
  const pa = a.split('.').map((n) => Number.parseInt(n, 10) || 0);
  const pb = b.split('.').map((n) => Number.parseInt(n, 10) || 0);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0);
    if (d) return d < 0 ? -1 : 1;
  }
  return 0;
}

/** The major releases after `previous`, up to and including `current`, newest first. */
export function releasesSince(previous: string | undefined, current: string, list: Release[] = MAJOR): Release[] {
  return list.filter((r) => compareVersions(r.version, current) <= 0 && (!previous || compareVersions(r.version, previous) > 0));
}

/** The page to open after chrome.runtime.onInstalled, or null to open nothing. */
export function pageAfterInstall(reason: string, previous: string | undefined, current: string, list: Release[] = MAJOR): string | null {
  if (reason === 'install') return 'welcome.html';
  if (reason !== 'update' || !previous || compareVersions(previous, current) >= 0) return null;
  return releasesSince(previous, current, list).length ? `whatsnew.html?since=${encodeURIComponent(previous)}` : null;
}
