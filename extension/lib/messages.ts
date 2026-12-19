// Messages between the content script, background and side panel, and the
// storage keys they share.

import type { ParseResult } from '../parsers/types';
import type { Level } from './log';
import type { AeLoadEntry } from './aeload';
import type { VersionInfo } from './milestones';
import type { EicItem } from './recommend';
import type { Role } from './roles';
import type { McIdentity } from './identity';
import type { NoteOp } from './notes';
import type { ProbeResults } from './probes';
import type { DownloadItem, DownloadResult } from './bulkdownload';

export type Msg =
  // `sheet`: the whole abstract and keywords, for the local manuscript database and, in developer mode, the PIF Sheet (never logged).
  | { type: 'parsed'; destination?: string | null; result: ParseResult; reason: string; title: string | null; sheet?: { abstract?: string; keywords?: string } }
  | { type: 'log'; level: Level; event: string; data?: unknown }
  | { type: 'disabled' }
  | { type: 'version-info'; destination?: string | null; baseId: string; id: string; ae?: string; status?: string; info?: VersionInfo; source: 'backend' | 'page' }
  | { type: 'ae-load'; journal: string; entries: AeLoadEntry[] }
  | { type: 'roles'; site: string; roles: Role[] }
  | { type: 'eic'; set?: EicItem; remove?: string }
  | { type: 'flags'; journal: string; map: Record<string, string> }
  | { type: 'identity'; site: string; identity: McIdentity }
  | { type: 'pdf-opened' }
  | { type: 'page-sample'; name: string; url: string; html: string }
  | { type: 'download-all'; site: string; items: DownloadItem[]; job: string }
  | { type: 'download-all-done'; job: string; result: DownloadResult }
  | { type: 'probes'; page: string; results: ProbeResults }
  // Side panel → background: change one manuscript's notes; replies { ok } or { error }.
  | { type: 'notes'; m: string; op: NoteOp }
  // Side panel → background, manuscript database Sheet: check the connection (replies ScriptReply), or queue every Seen manuscript and send.
  | { type: 'sheet-test'; destination?: string }
  | { type: 'sheet-send-all'; destination?: string }
  /** PIF tab: switch Browser → Sheet sending off (rows keep queuing) or back on. */
  | { type: 'sheet-pause'; paused: boolean; destination?: string }
  /** PIF tab: text color of the cells this browser writes ("" for the default). */
  | { type: 'sheet-color'; color: string; destination?: string }
  | { type: 'sheet-configure'; webAppUrl: string; token: string; confirmation?: string; previous?: { webAppUrl: string; token: string; destination?: string } }
  | { type: 'sheet-clear' }
  | { type: 'clear-all-data' }
  // PDF tab → background: the word count, with the MID read from MC's cover page (lib/pdfcount.ts).
  | { type: 'word-count'; id: string; words: number; withReferences?: number; pages: number }
  // Any MC page, the side panel or Team window → background: summaries of these MIDs for tooltips (replies Record<id, Summary>).
  // Manuscript IDs (MIDs) for hover cards and the Audit item. `site`: the journal when the page knows it; left out, an MC page's own journal; null, unknown.
  | { type: 'mid-summary'; ids: string[]; site?: string | null }
  // The same, on right-click: the MID under the pointer, or null (lib/midhover.ts).
  | { type: 'mid-context'; id: string | null; site?: string | null }
  // The savepdfs page wrote one file of a Download all job (id), or finished it (last).
  | { type: 'folder-saved'; job: string; id: string | null; last?: boolean }
  // The manuscript database changed (to open extension pages).
  | { type: 'db-changed' }
  // Side panel → content script (via tabs.sendMessage)
  | { type: 'reparse' }
  | { type: 'capture' }
  | { type: 'ping' }
  | { type: 'open'; id: string }
  | { type: 'abstract' };

export interface CaptureReply {
  url: string;
  title: string;
  html: string;
  result: ParseResult;
}

export interface Settings {
  /**
   * Developer mode: the on-page debug badge, the toolbar page-type badge,
   * full parse results in the log, the Log tab, capture and raw JSON. Off for
   * everyone else, who get a quiet extension and a log of problems only.
   */
  developer: boolean;
  rewriteTitle: boolean;
  idPattern?: string;
  /** Hostnames where the extension does nothing. */
  disabledHosts: string[];
  /**
   * Press "Log In" once a password manager has filled the login form. Off by
   * default for now. (Builds before 0.0.15 called it autoSubmitLogin, on by
   * default; that value is dropped so everyone starts with it off.)
   */
  autoLogin: boolean;
  /** After logging in, go on to the Co-Chair Center when the person also has the AE Center (lib/landing.ts). */
  loginToCoChair: boolean;
  /** Show revisions (.R1, .R2, …) bold on a yellow background in queue lists. */
  highlightRevisions: boolean;
  /** Put MC's flag labels next to flag icons, as learned from the Flag This Manuscript panel (lib/flags.ts). On by default. */
  flagLabels: boolean;
  /** "| [ ] review [one-button review]" next to MC's Assign AE button (lib/onebutton.ts). On by default. */
  oneButtonReject: boolean;
  /** On a revision, show earlier versions' AEs and dates, from versions already opened (no background lookup). */
  lookupEarlierVersions: boolean;
  /** Widen MC's fixed-width column to the window, less half an inch each side. */
  fullWidth: boolean;
  /** MC body text size in px (MC's own is 11); 0 leaves it alone. */
  fontSize: number;
  /** After any search that finds exactly one manuscript, press its Take Action. */
  autoTakeAction: boolean;
  /** Move MC's left-column page title ("Search Results") to the top of the page and drop the column. */
  hidePageHeader: boolean;
  /** Tight mode (lib/tight.ts): fold away the journal logo after a second, drop MC's instructions row and empty spacing rows. Off by default. */
  tightMode: boolean;
  /** Draw MC's picture buttons (Save, Commit Decision, ...) as text buttons that follow the text size (lib/textbuttons.ts). */
  textButtons: boolean;
  /** MC's Web of Science Reviewer Locator box (lib/wos.ts): left open, closed (E-MC's default) or removed. */
  webOfScience: 'open' | 'closed' | 'removed';
  /** Press a file input's Attach control as soon as a file is chosen. */
  autoAttach: boolean;
  /** After 10 idle minutes, poke MC so it doesn't log the person out (lib/keepalive.ts). On by default. */
  keepAlive: boolean;
  /** After a recommendation is submitted, open the next manuscript in the list (lib/advance.ts). */
  autoAdvance: boolean;
  /** Test builds: let Chrome keep MC's pages so Back shows them, not "Confirm Form Resubmission" (lib/backcache.ts). */
  backPages: boolean;
  /** The person's name on their notes; shown with MC's name in parentheses when the two differ. */
  displayName: string;
  /** The notes server (backend/notes function URL). Empty: notes stay in this browser. */
  notesServer: string;
  /** Developer mode, test builds: the Back-link experiment (lib/backexp.ts). Off unless turned on. */
  backLinkExperiment: boolean;
  /** Show the advanced settings in the side panel's Settings tab. */
  showAdvanced: boolean;
  /** Zoom for PDFs opened from MC, in percent (default 150); 0 leaves Chrome's own fit-to-width. */
  pdfZoom: number;
  /** Count the body words of MC's PDFs and show the count over the viewer (lib/pdfcount.ts). */
  pdfWordCount: boolean;
  /** Hover cards on manuscript IDs with what the manuscript database knows (lib/midhover.ts). */
  midTooltips: boolean;
}

export const DEFAULT_SETTINGS: Settings = {
  developer: false,
  rewriteTitle: true,
  disabledHosts: [],
  autoLogin: true,
  loginToCoChair: true,
  highlightRevisions: true,
  flagLabels: true,
  oneButtonReject: true,
  lookupEarlierVersions: true,
  fullWidth: true,
  fontSize: 0,
  autoTakeAction: true,
  hidePageHeader: true,
  tightMode: false,
  textButtons: true,
  webOfScience: 'closed',
  autoAttach: true,
  keepAlive: true,
  autoAdvance: true,
  backPages: true,
  displayName: '',
  notesServer: '',
  showAdvanced: false,
  backLinkExperiment: false,
  pdfZoom: 150,
  pdfWordCount: true,
  midTooltips: true,
};

export function isEnabledFor(s: Settings, url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return /(^|\.)manuscriptcentral\.com$/.test(u.hostname) && !s.disabledHosts.includes(u.hostname);
  } catch {
    return false;
  }
}

/**
 * Whether the side panel shows on this tab: on Manuscript Central only, even
 * where the extension is switched off, since the switch is in the panel.
 */
export function panelEnabledFor(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && /(^|\.)manuscriptcentral\.com$/.test(u.hostname);
  } catch {
    return false;
  }
}

export const PANEL_PATH = 'sidepanel.html';

/**
 * The side panel options for one tab. The window-wide panel is switched off,
 * so only MC tabs get a panel, each its own (0.0.64). Switching a non-MC tab
 * off while a window-wide panel was open didn't hide it in Chrome, so the
 * panel showed "Not an MC page" on every other site.
 */
export function panelOptionsFor(url: string | undefined): { enabled: boolean; path?: string } {
  return panelEnabledFor(url) ? { enabled: true, path: PANEL_PATH } : { enabled: false };
}

export async function setHostEnabled(host: string, enabled: boolean): Promise<void> {
  const s = await getSettings();
  const others = s.disabledHosts.filter((h) => h !== host);
  await saveSettings({ ...s, disabledHosts: enabled ? others : [...others, host] });
}

/** Everything we've learned about one manuscript, built up as pages are seen. */
export interface SeenManuscript {
  baseId: string;
  latestId: string;
  site: string | null;
  title?: string;
  status?: string;
  queue?: string;
  reviewers?: number;
  /** Handling AE for each version seen, keyed by the full ID ("…-1111.R1"). */
  aeByVersion?: Record<string, string>;
  /** Status or decision of each version, when known. */
  statusByVersion?: Record<string, string>;
  /** Dates and editors of each earlier version, read from its details page. */
  versionInfo?: Record<string, VersionInfo>;
  firstSeen: string;
  lastSeen: string;
  seenOn: string[];
}

export const KEY = {
  settings: 'settings',
  log: 'log',
  seen: 'seen',
  notes: 'notes',
  lastPrune: 'lastPrune',
  /** AE workloads read from MC's assignment drop-down, by journal (lib/aeload.ts). */
  aeLoad: 'aeLoad',
  /** The editorial team database (lib/team.ts); the roster below is derived from it. */
  team: 'team',
  /** The Opinions roster the person loaded for the matrix (lib/roster.ts). */
  roster: 'roster',
  /** MC roles seen, per site (lib/roles.ts). */
  roles: 'roles',
  /** Last keyboard or mouse activity in any MC tab, and the last keepalive (ms since epoch). */
  lastActivity: 'lastActivity',
  lastKeepalive: 'lastKeepalive',
  /** When MC last answered a keepalive; every MC tab restarts its logout countdown then (lib/pagetimer.ts). */
  keepaliveAnswered: 'keepaliveAnswered',
  /** Recommendations the person sent to the EIC, by manuscript ID (lib/recommend.ts). */
  eic: 'eic',
  /** MC's flag icons and their labels, by journal (lib/flags.ts). */
  flags: 'flags',
  /** AE expertise profiles the person loaded, as the file was written (lib/match.ts). */
  aeProfiles: 'aeProfiles',
  /** The AE-assignment menu's layout: this browser's copy, the server's, and which is used (lib/aemenu.ts). */
  aeMenu: 'aeMenu',
  /** Who is logged in to MC, per site (lib/identity.ts). */
  identity: 'identity',
  /** The matrix's "Hide columnists" checkbox. */
  matrixHideColumnists: 'matrixHideColumnists',
  /** When each kind of MC page was last saved as a sample, by CURRENT_PAGE (lib/pagesample.ts). Test builds only. */
  pageSamples: 'pageSamples',
  /** Probe results learned per MC page name (lib/probes.ts). */
  probes: 'probes',
  /** The manuscript database Sheet: web app URL, token, last result (lib/sheetdb.ts). Developer mode. */
  sheetDb: 'sheetDb',
  /** An unfinished erasure shown in Settings. Cleared only after all deletions finish. */
  clearPending: 'clearPending',
  /** Opaque local connection ID that content scripts may read without fetching the token. */
  sheetDestination: 'sheetDestination',
  /** Rows waiting to be sent to that Sheet, by journal and base ID (lib/sheetsync.ts). */
  sheetPending: 'sheetPending',
  tab: (id: number) => `tab:${id}`,
} as const;

/**
 * Every storage.local key that holds data, for Clear all data. Settings live
 * in storage.sync and are kept. A test checks that each KEY is either here or
 * deliberately left out, so a new key can't be forgotten.
 */
export const LOCAL_DATA_KEYS: string[] = [
  KEY.log, KEY.seen, KEY.notes, KEY.lastPrune, KEY.aeLoad, KEY.team, KEY.roster, KEY.roles, KEY.lastActivity,
  KEY.lastKeepalive, KEY.keepaliveAnswered, KEY.eic, KEY.flags, KEY.aeProfiles, KEY.aeMenu, KEY.identity, KEY.matrixHideColumnists, KEY.pageSamples, KEY.probes,
  KEY.sheetDb, KEY.sheetPending, KEY.sheetDestination,
];

/**
 * Settings live in chrome.storage.sync, so they follow the person's Chrome
 * profile to every computer they sign in to, with no Electric MC account.
 * The earliest test builds (0.0.11 and before) kept them in storage.local; those are copied over once.
 */
export const SETTINGS_AREA = 'sync' as const;

export async function getSettings(): Promise<Settings> {
  let got = (await chrome.storage.sync.get(KEY.settings))[KEY.settings] as Record<string, unknown> | undefined;
  if (!got) {
    got = (await chrome.storage.local.get(KEY.settings))[KEY.settings] as Record<string, unknown> | undefined;
    if (got) {
      await chrome.storage.sync.set({ [KEY.settings]: got }).catch(() => {});
      await chrome.storage.local.remove(KEY.settings);
    }
  }
  // Older builds stored `overlay` and `verbose`; they are ignored now.
  const { overlay: _o, verbose: _v, autoSubmitLogin: _a, ...saved } = (got ?? {}) as Partial<Settings> & {
    overlay?: unknown;
    verbose?: unknown;
    autoSubmitLogin?: unknown;
  };
  return { ...DEFAULT_SETTINGS, ...saved };
}

export function saveSettings(s: Settings): Promise<void> {
  return chrome.storage.sync.set({ [KEY.settings]: s });
}
