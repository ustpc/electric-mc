// The Welcome page (on first install) and the What's New page (after an
// update that brings something worth telling people about). Announcements
// share a JSON source with the public website and ship in the extension,
// so the installed version's summaries work offline without a network request.
//
// Only the releases listed in MAJOR are announced: an update opens What's New
// when it crosses one of them, and stays quiet for the small ones in between.

import announcements from '../../website/data/announcements.json';

export interface Release {
  version: string;
  date: string;
  items: string[];
}

/** Releases worth a What's New page, newest first. Add one only for changes people will notice. */
export const MAJOR: Release[] = announcements.releases;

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
