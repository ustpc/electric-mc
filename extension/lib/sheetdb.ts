// The manuscript database in a Google Sheet (developer mode only, 0.0.138).
// One row per article, keyed by journal and manuscript ID (the base ID, without
// ".R1"); the columns are COLUMNS below. E-MC sends what it reads from MC
// pages to an Apps Script web app bound to the Sheet (tools/sheets/Code.gs),
// which adds or updates the row. Sparse updates retain values for the same
// revision. A revision change expires the older revision's details.
//
// Columns marked 'ai' need an LLM to fill. They stay empty until the use of
// AI is approved (ACM peer-review policy, doc/Privacy Policy.md).
//
// Pure functions only: the background stores and sends, the side panel
// configures (Publication In-Flight tab).

import type { SeenManuscript } from './messages';
import type { ManuscriptDetails } from '../parsers/types';
import { manuscriptKey } from './seen';
import { revisionOf } from './model';

export type ColumnSource = 'mc' | 'emc' | 'pdf' | 'ai';

export interface SheetColumn {
  /** The header in row 1 of the Sheet. Never rename one: the script finds columns by it. */
  header: string;
  /** Where the value comes from: an MC page, E-MC itself, the PDF, or (later) an LLM. */
  source: ColumnSource;
  note: string;
}

export const KEY_HEADER = 'Manuscript ID';
// Require an explicit acknowledgment. ID-only scripts must never merge two journals.
export const SHEET_KEY = 'Journal + Manuscript ID';
const VERSION_HEADER = 'Latest version ID';
/** These values describe a particular revision and expire when a newer revision appears. */
const REVISION_COLUMNS = ['Title', 'Manuscript type', 'Authors', 'Abstract', 'Keywords', 'Status', 'Queue', 'Date latest version submitted', 'Handling AE', 'Co-chair', 'Reviewers'];

export const COLUMNS: readonly SheetColumn[] = [
  { header: KEY_HEADER, source: 'mc', note: 'Base ID, without the revision; paired with Journal' },
  { header: 'Latest version ID', source: 'mc', note: 'Highest version seen ("…-1000.R2")' },
  { header: 'Revision count', source: 'mc', note: 'Revisions after the original (R2 → 2)' },
  { header: 'Journal', source: 'mc', note: 'MC site, e.g. "cacm"' },
  { header: 'Title', source: 'mc', note: 'Latest version' },
  { header: 'Manuscript type', source: 'mc', note: 'Opinion, Viewpoint, …' },
  { header: 'Authors', source: 'mc', note: 'As MC lists them' },
  { header: 'Abstract', source: 'mc', note: 'From the Manuscript Details page' },
  { header: 'Keywords', source: 'mc', note: "The authors' keywords" },
  { header: 'Status', source: 'mc', note: "MC's status of the latest version" },
  { header: 'Queue', source: 'mc', note: 'Last manuscript list heading recorded for this revision, when available' },
  { header: 'Date first submitted', source: 'mc', note: 'Original version' },
  { header: 'Date latest version submitted', source: 'mc', note: 'Latest version' },
  { header: 'Latest decision', source: 'mc', note: 'Decision on the latest decided version' },
  { header: 'Date of latest decision', source: 'mc', note: 'When that decision was sent to the author' },
  { header: 'Date accepted', source: 'mc', note: 'Decision date of the version that was accepted' },
  { header: 'Handling AE', source: 'mc', note: 'AE of the latest version' },
  { header: 'AEs by version', source: 'mc', note: '"R0: name; R1: name"' },
  { header: 'Co-chair', source: 'mc', note: 'Co-chair of the latest version seen' },
  { header: 'Reviewers', source: 'mc', note: 'Number of reviewers on the latest version' },
  { header: 'Word count', source: 'pdf', note: 'Body words of the latest counted version, from its PDF (cover page and line numbers excluded); a count typed into the Sheet stays until E-MC counts that manuscript' },
  { header: 'Summary', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'Topics', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'Suggested section', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'First seen by E-MC', source: 'emc', note: 'ISO time' },
  { header: 'Last seen by E-MC', source: 'emc', note: 'ISO time' },
  { header: 'Updated by', source: 'emc', note: 'E-MC version that last wrote the row' },
];

export const HEADERS = COLUMNS.map((c) => c.header);

/** A row as header → value. Only non-empty values are sent. */
export type SheetRow = Record<string, string>;

/**
 * What a manuscript details page adds beyond the Seen entry. The abstract
 * and keywords come from the content script within their export limits (parsers/extract.ts
 * abstractAndKeywords); `fields` holds only 300-character excerpts.
 */
export type PageExtras = Pick<ManuscriptDetails, 'id' | 'type' | 'submitted' | 'authors' | 'fields'> & { abstract?: string; keywords?: string; words?: number };

const pickField = (fields: Record<string, string> | undefined, res: RegExp[]) => {
  for (const [k, v] of Object.entries(fields ?? {})) if (res.some((r) => r.test(k)) && v.trim()) return v.trim();
  return undefined;
};

const ACCEPTED = /\baccept/i;

/** The row for one manuscript, from its Seen entry and, on a details page, what that page shows. */
export function rowFor(m: SeenManuscript, page?: PageExtras, version = ''): SheetRow {
  // Older Seen records may have only the current status.
  const statusOf: Record<string, string> = { ...m.statusByVersion };
  if (m.status && !statusOf[m.latestId]) statusOf[m.latestId] = m.status;
  const versions = Object.keys({ ...m.versionInfo, ...m.aeByVersion, ...statusOf, [m.latestId]: 1 }).sort((a, b) => revisionOf(a) - revisionOf(b));
  const info = m.versionInfo ?? {};
  const latestInfo = info[m.latestId];
  const decided = [...versions].reverse().find((v) => info[v]?.responded);
  const accepted = versions.find((v) => ACCEPTED.test(statusOf[v] ?? '') && info[v]?.responded);
  const original = versions.find((v) => revisionOf(v) === 0);
  // An earlier version's page must not overwrite the latest version's content.
  const latest = page && page.id === m.latestId ? page : undefined;
  const row: SheetRow = {
    [KEY_HEADER]: m.baseId,
    'Latest version ID': m.latestId,
    'Revision count': String(revisionOf(m.latestId)),
    Journal: m.site ?? '',
    Title: m.title ?? '',
    'Manuscript type': latest?.type ?? '',
    Authors: latest?.authors ?? '',
    Abstract: (latest?.abstract ?? pickField(latest?.fields, [/^abstract$/]))?.slice(0, 6000) ?? '',
    Keywords: (latest?.keywords ?? pickField(latest?.fields, [/^keywords?$/, /^key ?words$/, /^author keywords$/]))?.slice(0, 1000) ?? '',
    Status: m.status ?? '',
    Queue: m.queue ?? '',
    'Date first submitted': (original && info[original]?.submitted) || (page && revisionOf(page.id) === 0 ? page.submitted ?? '' : ''),
    'Date latest version submitted': latestInfo?.submitted || (latest?.submitted ?? ''),
    'Latest decision': decided ? statusOf[decided] ?? '' : '',
    'Date of latest decision': decided ? info[decided]!.responded! : '',
    'Date accepted': accepted ? info[accepted]!.responded! : '',
    'Handling AE': m.aeByVersion?.[m.latestId] ?? latestInfo?.ae ?? '',
    'AEs by version': versions
      .map((v) => [v, m.aeByVersion?.[v] ?? info[v]?.ae] as const)
      .filter(([, ae]) => ae)
      .map(([v, ae]) => `R${revisionOf(v)}: ${ae}`)
      .join('; '),
    'Co-chair': latestInfo?.coChair ?? '',
    Reviewers: m.reviewers !== undefined ? String(m.reviewers) : '',
    'First seen by E-MC': m.firstSeen,
    'Last seen by E-MC': m.lastSeen,
    'Word count': page?.words !== undefined ? String(page.words) : '',
    'Updated by': version ? `E-MC ${version}` : '',
  };
  return Object.fromEntries(Object.entries(row).filter(([, v]) => v !== ''));
}

/** Rows waiting to be sent, with a newer row for the same manuscript merged over the older one. */
export function queueRows(pending: Record<string, SheetRow>, rows: SheetRow[]): Record<string, SheetRow> {
  // Reindex pending rows from older versions without losing unsent fields.
  const out: Record<string, SheetRow> = {};
  for (const r of [...Object.values(pending), ...rows]) {
    const baseId = r[KEY_HEADER];
    if (!baseId) continue;
    const id = manuscriptKey(r.Journal, baseId);
    const prior = { ...out[id] };
    const was = prior[VERSION_HEADER], next = r[VERSION_HEADER];
    if (was && next && was !== next) {
      if (revisionOf(next) < revisionOf(was)) continue;
      for (const column of REVISION_COLUMNS) delete prior[column];
    }
    out[id] = { ...prior, ...r };
  }
  return out;
}

/** Where the Sheet lives and how E-MC reaches it. Kept in chrome.storage.local, never synced. */
export interface SheetConfig {
  /** Local identity of this connection. Older configurations have no ID. */
  destination?: string;
  /** The Apps Script web app's /exec URL. */
  webAppUrl: string;
  /** The shared secret the script checks (Script Properties → TOKEN). */
  token: string;
  /** The Sheet itself, as the script reports it, for a link. */
  sheetUrl?: string;
  lastSent?: string;
  lastError?: string;
  sentRows?: number;
}

export const SHEET_ORIGINS = ['https://script.google.com/*', 'https://script.googleusercontent.com/*'];

/** Only the test manifest declares the optional Sheet hosts. */
export function supportsSheet(): boolean {
  const { optional_host_permissions: origins = [] } = chrome.runtime.getManifest() as { optional_host_permissions?: string[] };
  return SHEET_ORIGINS.every((origin) => origins.includes(origin));
}

/** Only a deployed Apps Script web app URL is accepted. */
export function validWebAppUrl(url: string): boolean {
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' && u.hostname === 'script.google.com' && /^\/(a\/macros\/[^/]+|macros)\/s\/[\w-]+\/(exec|dev)$/.test(u.pathname);
  } catch {
    return false;
  }
}

export interface ScriptReply {
  ok: boolean;
  error?: string;
  sheetUrl?: string;
  added?: number;
  updated?: number;
  columns?: string[];
  key?: string;
}

export interface SheetConfigReply extends ScriptReply {
  pending?: number;
  confirmation?: string;
}

type Fetch = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'text'>>;

/**
 * Send rows (or, with none, just check the connection). The body is
 * text/plain so the request is a simple one; Apps Script answers with a
 * redirect to googleusercontent.com, which fetch follows.
 */
export async function callScript(cfg: Pick<SheetConfig, 'webAppUrl' | 'token'>, rows: SheetRow[], fetchFn: Fetch = fetch): Promise<ScriptReply> {
  const r = await fetchFn(cfg.webAppUrl.trim(), {
    method: 'POST',
    signal: AbortSignal.timeout(25_000), // Covers the response body as well as connecting.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ token: cfg.token, key: SHEET_KEY, columns: HEADERS, rows }),
    credentials: 'include',
    redirect: 'follow',
  });
  const text = await r.text();
  if (!r.ok) return { ok: false, error: `HTTP ${r.status}` };
  try {
    const j = JSON.parse(text) as ScriptReply;
    if (!j || typeof j.ok !== 'boolean') return { ok: false, error: 'Unexpected reply from the script' };
    if (j.ok ? j.key !== SHEET_KEY : j.error === 'Unsupported manuscript key or row fields') {
      return { ok: false, error: 'Update and redeploy tools/sheets/Code.gs to match rows by journal and manuscript ID. Pending rows are kept.' };
    }
    return j;
  } catch {
    // A Google sign-in or "access denied" page instead of the script's JSON.
    return { ok: false, error: /accounts\.google\.com|ServiceLogin/.test(text) ? 'Google asked to sign in: check the deployment\'s "Who has access"' : 'The reply was not the script\'s JSON' };
  }
}
