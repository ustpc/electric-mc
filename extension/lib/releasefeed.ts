// Public release information, fetched only at the person's explicit request.
// The fixed GitHub Pages endpoint returns data, never executable code or HTML.
// Requests omit cookies and referrers and need no new host permissions because
// the public site permits ordinary CORS requests. Nothing from MC is sent.
// Validate the versioned contract and bound the response before displaying it;
// failures reach the UI instead of silently claiming the notes are current.
import { compareVersions } from './whatsnew';

export const WEBSITE_URL = 'https://ustpc.github.io/electric-mc';
export const WHATS_NEW_URL = `${WEBSITE_URL}/whats-new/`;
export const RELEASE_NOTES_URL = `${WEBSITE_URL}/releases/`;
export const RELEASE_FEED_URL = `${WEBSITE_URL}/releases.json`;
export const MAX_FEED_BYTES = 2 * 1024 * 1024;

export interface FeedRelease {
  version: string;
  date: string;
  notes: string;
  highlights: string[];
}

export interface ReleaseFeed {
  schema_version: 1;
  source: { version: string; date: string };
  store: { version: string; updated: string; checked: string };
  releases: FeedRelease[];
}

const invalid = (field: string): never => { throw new Error(`Invalid release feed: ${field}`); };
function record(v: unknown, field: string): Record<string, unknown> {
  if (!v || typeof v !== 'object' || Array.isArray(v)) return invalid(field);
  return v as Record<string, unknown>;
}
function text(v: unknown, field: string): string {
  return typeof v === 'string' && v.length > 0 ? v : invalid(field);
}
function version(v: unknown): string {
  const s = text(v, 'version');
  return /^\d{1,6}\.\d{1,6}\.\d{1,6}$/.test(s) ? s : invalid('version');
}
function date(v: unknown): string {
  const s = text(v, 'date');
  return /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s)) && new Date(s).toISOString().slice(0, 10) === s ? s : invalid('date');
}

export function parseReleaseFeed(value: unknown): ReleaseFeed {
  const feed = record(value, 'root');
  if (feed.schema_version !== 1) return invalid('schema_version');
  const source = record(feed.source, 'source');
  const store = record(feed.store, 'store');
  if (!Array.isArray(feed.releases) || !feed.releases.length || feed.releases.length > 2000) return invalid('releases');
  const releases = feed.releases.map((value): FeedRelease => {
    const r = record(value, 'release');
    if (!Array.isArray(r.highlights) || r.highlights.length > 100) return invalid('highlights');
    return { version: version(r.version), date: date(r.date), notes: text(r.notes, 'notes'), highlights: r.highlights.map((v) => text(v, 'highlight')) };
  });
  for (let i = 1; i < releases.length; i++) {
    if (compareVersions(releases[i - 1]!.version, releases[i]!.version) <= 0) return invalid('release order or duplicate version');
  }
  const result: ReleaseFeed = {
    schema_version: 1,
    source: { version: version(source.version), date: date(source.date) },
    store: { version: version(store.version), updated: date(store.updated), checked: date(store.checked) },
    releases,
  };
  if (result.source.version !== releases[0]!.version || result.source.date !== releases[0]!.date) return invalid('source differs from newest release');
  return result;
}

/** URL is injectable for local HTTP integration tests; the UI always uses the fixed public URL. */
export async function downloadReleaseFeed(url = RELEASE_FEED_URL): Promise<ReleaseFeed> {
  const response = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer', cache: 'no-store', redirect: 'error', signal: AbortSignal.timeout(10_000) });
  if (!response.ok) throw new Error(`Release notes request failed (HTTP ${response.status})`);
  const reader = response.body?.getReader();
  if (!reader) throw new Error('Release notes response is empty');
  const decoder = new TextDecoder('utf-8', { fatal: true });
  let bytes = 0;
  let body = '';
  try {
    while (true) {
      const chunk = await reader.read();
      if (chunk.done) break;
      bytes += chunk.value.byteLength;
      if (bytes > MAX_FEED_BYTES) throw new Error('Release notes response exceeds 2 MiB');
      body += decoder.decode(chunk.value, { stream: true });
    }
    body += decoder.decode();
  } finally {
    await reader.cancel().catch(() => {});
    reader.releaseLock();
  }
  return parseReleaseFeed(JSON.parse(body));
}
