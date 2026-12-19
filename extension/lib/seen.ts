// The Seen list in the side panel: filtering the list, and pruning
// manuscripts not viewed for two years (with their notes) so local data
// doesn't pile up. Notes themselves are in lib/notes.ts.

import type { SeenManuscript } from './messages';

/** Shared local key for Seen, PIF and database summaries. Keep unknown journals separate. */
export function manuscriptKey(site: string | null | undefined, baseId: string): string {
  return site ? JSON.stringify([site, baseId]) : baseId;
}

/** Accept old ID-only entries before their first write, only in the journal they name. */
export function seenFor(seen: Record<string, SeenManuscript> | undefined, site: string | null | undefined, baseId: string): SeenManuscript | undefined {
  const m = seen?.[manuscriptKey(site, baseId)] ?? seen?.[baseId];
  return (m?.site ?? '') === (site ?? '') ? m : undefined;
}

/** Manuscripts whose ID or title contains the query anywhere, ignoring case. */
export function filterSeen(list: SeenManuscript[], query: string, more: (m: SeenManuscript) => string = () => ''): SeenManuscript[] {
  const q = query.trim().toLowerCase();
  if (!q) return list;
  return list.filter((m) => [m.latestId, m.baseId, m.title ?? '', more(m)].some((s) => s.toLowerCase().includes(q)));
}

/** Two years: articles can take six to nine months, often longer. */
export const MAX_AGE_DAYS = 730;
const DAY_MS = 86_400_000;

/**
 * Seen entries and notes with every manuscript not viewed in maxAgeDays
 * removed. A dropped manuscript's notes (keyed by its base ID or any version
 * ID) go with the last journal using that ID. Unmatched notes are kept.
 */
export function pruneSeen<N>(
  seen: Record<string, SeenManuscript>,
  notes: Record<string, N>,
  now: Date,
  maxAgeDays = MAX_AGE_DAYS,
): { seen: Record<string, SeenManuscript>; notes: Record<string, N>; dropped: number } {
  const cutoff = now.getTime() - maxAgeDays * DAY_MS;
  const kept: Record<string, SeenManuscript> = {};
  const gone: string[] = [];
  for (const [k, m] of Object.entries(seen)) {
    const t = Date.parse(m.lastSeen);
    if (Number.isFinite(t) && t < cutoff) gone.push(m.baseId);
    else kept[k] = m;
  }
  const belongs = (key: string, baseId: string) => key === baseId || key.startsWith(`${baseId}.R`);
  // Notes still belong to a base ID. Retain them while any journal has that ID.
  const active = new Set(Object.values(kept).map((m) => m.baseId));
  const expired = gone.filter((id) => !active.has(id));
  const keptNotes = Object.fromEntries(Object.entries(notes).filter(([key]) => !expired.some((b) => belongs(key, b))));
  return { seen: kept, notes: keptNotes, dropped: gone.length };
}
