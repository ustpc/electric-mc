// The manuscript database in a Google Sheet (developer mode only, 0.0.138).
// One row per article, keyed by journal and manuscript ID (the base ID, without
// ".R1"); the columns are COLUMNS below. Since 0.9.6 every row is built from
// the manuscript database in the browser (lib/db.ts) alone: its record and its
// latest action. E-MC sends rows to an Apps Script web app bound to the Sheet
// (tools/sheets/Code.gs), which adds or updates the row. Sparse updates
// retain values for the same revision. A revision change expires the older
// revision's details.
//
// Columns marked 'ai' need an LLM to fill. They stay empty until the use of
// AI is approved (ACM peer-review policy, doc/Privacy Policy.md).
//
// Pure functions only: the background stores and sends, the side panel
// configures (Publication In-Flight tab).

import type { ManuscriptRecord, VersionRecord } from './db';
import { manuscriptKey } from './seen';
import { revisionOf } from './model';
import { authorEmails, cleanAuthors, listStatus, oneLine } from './text';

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
const REVISION_COLUMNS = ['Title', 'Manuscript type', 'Authors', 'Author e-mail', 'Abstract', 'Keywords', 'Status', 'Queue', 'Date latest version submitted', 'Handling AE', 'Co-chair', 'Reviewers'];

export const COLUMNS: readonly SheetColumn[] = [
  { header: KEY_HEADER, source: 'mc', note: 'Base ID, without the revision; paired with Journal' },
  { header: 'Latest version ID', source: 'mc', note: 'Highest version seen ("…-1000.R2")' },
  { header: 'Revision count', source: 'mc', note: 'Revisions after the original (R2 → 2)' },
  { header: 'Journal', source: 'mc', note: 'MC site, e.g. "cacm"' },
  { header: 'Title', source: 'mc', note: 'Latest version' },
  { header: 'Manuscript type', source: 'mc', note: 'Opinion, Viewpoint, …' },
  { header: 'Authors', source: 'mc', note: 'Names as MC lists them, without e-mail addresses' },
  { header: 'Author e-mail', source: 'mc', note: 'E-mail addresses MC shows with the authors (often only the contact author\'s), "; "-separated' },
  { header: 'Abstract', source: 'mc', note: 'From the Manuscript Details page' },
  { header: 'Keywords', source: 'mc', note: "The authors' keywords" },
  { header: 'Status', source: 'mc', note: "MC's status of the latest version; when MC shows none (queue lists), the list heading" },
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
  { header: 'Words incl. references', source: 'pdf', note: 'The same PDF, references and bios included' },
  { header: 'Pages', source: 'pdf', note: 'Pages in that PDF, cover page included' },
  { header: 'Last action', source: 'emc', note: 'Latest recommendation, decision, note or PDF download recorded by E-MC' },
  { header: 'Last action date', source: 'emc', note: 'ISO time of that action' },
  { header: 'Summary', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'Topics', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'Suggested section', source: 'ai', note: 'Needs an LLM; empty until AI use is approved' },
  { header: 'First seen by E-MC', source: 'emc', note: 'ISO time' },
  { header: 'Last seen by E-MC', source: 'emc', note: 'ISO time' },
  { header: 'Record modified', source: 'emc', note: 'When this manuscript\'s record last changed in the sending browser (ISO). The script never lets an older row overwrite a newer one: it only fills empty cells' },
  { header: 'Updated by', source: 'emc', note: 'E-MC version that last wrote the row' },
];

export const HEADERS = COLUMNS.map((c) => c.header);

/**
 * The PIF script (tools/sheets/Code.gs) this build needs: raise it, with the
 * script's own SCRIPT_VERSION, whenever Code.gs changes. A Sheet whose script
 * is older gets a warning in the PIF tab; rows are still sent.
 */
export const REQUIRED_SCRIPT_VERSION = '0.9.19';

/** Whether script version `have` is older than `need` (x.y.z); an unknown version is older. */
export function olderScript(have: string | undefined, need = REQUIRED_SCRIPT_VERSION): boolean {
  if (!have) return true;
  const a = have.split('.').map(Number), b = need.split('.').map(Number);
  for (let i = 0; i < 3; i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) < (b[i] ?? 0);
  return false;
}

/** A row as header → value. Only non-empty values are sent. */
export type SheetRow = Record<string, string>;

/**
 * Not a column: the headers of a row whose values came only from a manuscript
 * list ("|"-separated, '' for none). callScript sends it beside the rows, and
 * the script writes those cells in E-MC brown (LIST_COLOR in Code.gs).
 */
export const LIST_ONLY_KEY = '_listOnly';

/** What a row is built from: one manuscript database record and its latest action. */
export interface SheetSource {
  rec: ManuscriptRecord;
  lastAction?: { at: string; label: string };
}

const ACCEPTED = /\baccept/i;

/** The row for one manuscript, from the manuscript database alone. */
export function rowFor({ rec, lastAction }: SheetSource, version = ''): SheetRow {
  const versions = Object.values(rec.versions).sort((a, b) => revisionOf(a.id) - revisionOf(b.id));
  const latest: Partial<VersionRecord> = rec.versions[rec.latestId] ?? {};
  const newestFirst = [...versions].reverse();
  const decided = newestFirst.find((v) => v.decided);
  const accepted = versions.find((v) => v.decided && ACCEPTED.test(v.status ?? ''));
  const original = versions.find((v) => revisionOf(v.id) === 0);
  const counted = newestFirst.find((v) => v.wordCount)?.wordCount;
  const row: SheetRow = {
    [KEY_HEADER]: rec.baseId,
    'Latest version ID': rec.latestId,
    'Revision count': String(revisionOf(rec.latestId)),
    Journal: rec.site,
    // Titles rarely change: an earlier version's fills the gap until the new one is read.
    Title: latest.title ?? newestFirst.find((v) => v.title)?.title ?? '',
    'Manuscript type': oneLine(latest.type) ?? '',
    Authors: cleanAuthors(latest.authors) ?? '',
    'Author e-mail': authorEmails(latest.authors) ?? '',
    Abstract: latest.abstract?.slice(0, 6000) ?? '',
    Keywords: latest.keywords?.slice(0, 1000) ?? '',
    // Records saved before 0.9.12 can hold a queue list's whole Status cell (editors and tasks).
    // Always one line: a status that still spans lines is a parse error, sent as nothing.
    Status: oneLine(listStatus(latest.status)) ?? oneLine(latest.queue) ?? '',
    Queue: oneLine(latest.queue) ?? '',
    'Date first submitted': original?.submitted ?? '',
    'Date latest version submitted': latest.submitted ?? '',
    'Latest decision': oneLine(listStatus(decided?.status)) ?? '',
    'Date of latest decision': decided?.decided ?? '',
    'Date accepted': accepted?.decided ?? '',
    'Handling AE': oneLine(latest.ae) ?? '',
    'AEs by version': versions
      .filter((v) => v.ae)
      .map((v) => `R${revisionOf(v.id)}: ${v.ae}`)
      .join('; '),
    'Co-chair': oneLine(latest.coChair) ?? '',
    Reviewers: latest.reviewers !== undefined ? String(latest.reviewers) : '',
    'Word count': counted ? String(counted.words) : '',
    'Words incl. references': counted?.withReferences !== undefined ? String(counted.withReferences) : '',
    Pages: counted?.pages !== undefined ? String(counted.pages) : '',
    'Last action': lastAction?.label ?? '',
    'Last action date': lastAction?.at ?? '',
    'First seen by E-MC': rec.firstSeen,
    'Last seen by E-MC': rec.lastSeen,
    'Record modified': rec.mtime ?? rec.lastSeen,
    'Updated by': version ? `E-MC ${version}` : '',
  };
  const out: SheetRow = Object.fromEntries(Object.entries(row).filter(([, v]) => v !== ''));
  // Always set, so a newer row clears an older row's marks in the queue (queueRows).
  out[LIST_ONLY_KEY] = listOnlyHeaders(latest, original)
    .filter((h) => out[h])
    .join('|');
  return out;
}

/** The Sheet columns whose values are known only from a manuscript list. */
function listOnlyHeaders(latest: Partial<VersionRecord>, original?: VersionRecord): string[] {
  const from = new Set(latest.fromList ?? []);
  const out: string[] = [];
  if (from.has('type')) out.push('Manuscript type');
  if (from.has('authors')) out.push('Authors', 'Author e-mail');
  if (from.has('submitted')) out.push('Date latest version submitted');
  if (original?.fromList?.includes('submitted')) out.push('Date first submitted');
  return out;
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
  /** The Code.gs version the web app reported at the last Test or send. */
  scriptVersion?: string;
  lastSent?: string;
  lastError?: string;
  /** The last call to the script, whatever came of it: the PIF tab's status line. */
  lastAttempt?: SheetAttempt;
  sentRows?: number;
  /** Browser → Sheet switched off in the PIF tab: rows still queue, none are sent. */
  paused?: boolean;
  /** Text color ("#rrggbb") of the cells this browser writes, so editors can tell who updated what. */
  color?: string;
}

/** Only a plain six-digit hex color is sent to the script. */
export const validColor = (c: string | undefined): c is string => !!c && /^#[0-9a-f]{6}$/i.test(c);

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
  /** The Code.gs version the web app runs (since 0.9.11). */
  scriptVersion?: string;
  /** The Google account the script saw the call come from; empty when none (since script 0.9.13). */
  user?: string;
  added?: number;
  updated?: number;
  columns?: string[];
  key?: string;
}

export interface SheetAttempt {
  at: string;
  /** 'test' or 'send' (rows). */
  kind: 'test' | 'send';
  ok: boolean;
  /** The error, or for a send the number of rows. */
  detail: string;
  /** The account the script saw, when it said. */
  user?: string;
  scriptVersion?: string;
}

export interface SheetConfigReply extends ScriptReply {
  pending?: number;
  confirmation?: string;
}

type Fetch = (url: string, init: RequestInit) => Promise<Pick<Response, 'ok' | 'status' | 'text'> & { url?: string }>;

/**
 * Send rows (or, with none, just check the connection). The body is
 * text/plain so the request is a simple one; Apps Script answers with a
 * redirect to googleusercontent.com, which fetch follows.
 */
export async function callScript(cfg: Pick<SheetConfig, 'webAppUrl' | 'token' | 'color'>, rows: SheetRow[], fetchFn: Fetch = fetch): Promise<ScriptReply> {
  const r = await fetchFn(cfg.webAppUrl.trim(), {
    method: 'POST',
    signal: AbortSignal.timeout(25_000), // Covers the response body as well as connecting.
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({
      token: cfg.token,
      key: SHEET_KEY,
      columns: HEADERS,
      rows: rows.map(({ [LIST_ONLY_KEY]: _, ...cells }) => cells),
      // Beside the rows, so a script older than 0.9.19 ignores it.
      listOnly: rows.map((r) => (r[LIST_ONLY_KEY] ? r[LIST_ONLY_KEY].split('|') : [])),
      ...(validColor(cfg.color) ? { color: cfg.color.toLowerCase() } : {}),
    }),
    // The cookies are how Google knows the editor: the web app runs as the user
    // accessing it (POLICY.md), so a call without them is never signed in.
    credentials: 'include',
    redirect: 'follow',
  });
  const text = await r.text();
  const from = pageHost(r.url);
  if (!r.ok) return { ok: false, error: `HTTP ${r.status}${from ? ` from ${from}` : ''}${notAllowed(text) ? `: ${NOT_ALLOWED}` : ''}` };
  try {
    const j = JSON.parse(text) as ScriptReply;
    if (!j || typeof j.ok !== 'boolean') return { ok: false, error: 'Unexpected reply from the script' };
    if (j.ok ? j.key !== SHEET_KEY : j.error === 'Unsupported manuscript key or row fields') {
      return { ok: false, error: 'Update and redeploy tools/sheets/Code.gs to match rows by journal and manuscript ID. Pending rows are kept.' };
    }
    return j;
  } catch {
    // A Google page instead of the script's JSON: say which, so an editor can
    // tell a sign-in page from a refusal (HTTP 200 either way).
    const where = `(HTTP ${r.status}${from ? `, a page from ${from}` : ''})`;
    if (notAllowed(text)) return { ok: false, error: `${NOT_ALLOWED} ${where}` };
    return {
      ok: false,
      error: /accounts\.google\.com|ServiceLogin/.test(`${from} ${text}`)
        ? `Google asked you to sign in or approve the script: press Authorize in the PIF tab ${where}`
        : `The reply was not the script's JSON. If you haven't yet, press Authorize in the PIF tab ${where}`,
    };
  }
}

const NOT_ALLOWED =
  "Google says the account in this browser may not use the script. The Sheet's Workspace may allow only its own accounts: use a browser (or Chrome profile) signed in to that organization's account";

/** Google's "you need access" / "not permitted" pages. */
function notAllowed(text: string): boolean {
  return /you need access|need permission|do(?:es)? not have (?:access|permission)|don['’]t have (?:access|permission)|not permitted|unable to open the file/i.test(text.slice(0, 20000));
}

function pageHost(url?: string): string {
  try {
    return url ? new URL(url).host : '';
  } catch {
    return '';
  }
}
