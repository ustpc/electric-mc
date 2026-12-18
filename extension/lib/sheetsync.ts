// Sending rows to the manuscript database Sheet (lib/sheetdb.ts). The
// background queues a row for every manuscript a parse touches; a flush a
// few seconds later sends the queue to the Apps Script web app. The queue
// is in chrome.storage.local, so rows survive the service worker stopping
// and go with the next flush. chrome.* is injected, for tests.

import type { SeenManuscript } from './messages';
import type { ManuscriptDetails } from '../parsers/types';
import { makeQueue } from './queue';
import { KEY_HEADER, queueRows, rowFor, validWebAppUrl, type PageExtras, type ScriptReply, type SheetConfig, type SheetConfigReply, type SheetRow } from './sheetdb';

export interface SheetStore {
  cfg?: SheetConfig;
  pending: Record<string, SheetRow>;
}

export interface SyncDeps {
  load(): Promise<SheetStore>;
  savePending(p: Record<string, SheetRow>): Promise<void>;
  saveCfg(cfg: SheetConfig): Promise<void>;
  /** Whether Chrome lets E-MC reach the script (optional host permission). */
  allowed(): Promise<boolean>;
  developer(): Promise<boolean>;
  erasurePending(): Promise<boolean>;
  call(cfg: SheetConfig, rows: SheetRow[]): Promise<ScriptReply>;
  now(): string;
}

/** The rows for the manuscripts `ids`, from Seen, with a details page's extras on its own manuscript. */
export function rowsFor(ids: string[], seen: Record<string, SeenManuscript>, page: (ManuscriptDetails & Pick<PageExtras, 'abstract' | 'keywords'>) | undefined, version: string, stored: Record<string, PageExtras> = {}): SheetRow[] {
  const out: SheetRow[] = [];
  for (const id of new Set(ids)) {
    const m = seen[id];
    if (!m) continue;
    // The page's own extras win; otherwise what the manuscript database knows (lib/db.ts).
    const extras = page && page.baseId === id ? { ...stored[id], ...page, words: stored[id]?.words } : stored[id];
    out.push(rowFor(m, extras, version));
  }
  return out;
}

/** Add rows to the queue. Nothing is queued until a Sheet is set up. Returns how many are waiting. */
export async function enqueue(deps: Pick<SyncDeps, 'load' | 'savePending'>, rows: SheetRow[], destination?: string | null): Promise<number | null> {
  const s = await deps.load();
  if (s.cfg?.destination !== destination) return null;
  if (!s.cfg?.webAppUrl || !rows.length) return Object.keys(s.pending).length;
  const next = queueRows(s.pending, rows);
  await deps.savePending(next);
  return Object.keys(next).length;
}

export const ERASURE_HOLD = 'Sheet transfers are paused until local data erasure finishes.';

const same = (a: SheetRow | undefined, b: SheetRow) => !!a && JSON.stringify(a) === JSON.stringify(b);

/** Check the current settings at the point of sending, including between batches. */
async function send(deps: SyncDeps, cfg: SheetConfig, rows: SheetRow[], current?: () => boolean): Promise<ScriptReply> {
  if (!(await deps.allowed())) return { ok: false, error: 'Chrome has not allowed E-MC to reach Google Apps Script (PIF tab → Allow Google Apps Script)' };
  if (await deps.erasurePending()) return { ok: false, error: ERASURE_HOLD };
  if (!(await deps.developer())) return { ok: false, error: 'Developer mode is off' };
  if (current && !current()) return { ok: false, error: 'Sheet connection is changing' };
  return deps.call(cfg, rows);
}

/**
 * Record a request's result in the config, but only if the config is still
 * the one the request used: a result must not bring back a connection the
 * person replaced or removed (Clear all data) while it was on the way.
 */
async function patchCfg(deps: Pick<SyncDeps, 'load' | 'saveCfg'>, used: SheetConfig, patch: (cur: SheetConfig) => Partial<SheetConfig>): Promise<void> {
  const cur = (await deps.load()).cfg;
  if (!cur || cur.webAppUrl !== used.webAppUrl || cur.token !== used.token) return;
  await deps.saveCfg({ ...cur, ...patch(cur) });
}

/**
 * Send what is queued, `chunk` rows per request. A row is dropped from the
 * queue only once the script took it, and only if it didn't change while
 * on the way. Stops at the first error, which is kept in the config.
 */
const WORD_COUNT = 'Word count';
const OLD_SCRIPT = /Unsupported manuscript key or row fields/;
const OLD_SCRIPT_WARNING = 'Word counts were left out: update the Sheet’s Apps Script from tools/sheets/Code.gs to receive them.';

export async function flush(deps: SyncDeps, chunk = 100, current?: () => boolean): Promise<{ sent: number; left: number; error?: string }> {
  let sent = 0;
  for (;;) {
    const s = await deps.load();
    const cfg = s.cfg;
    const rows = Object.values(s.pending).slice(0, chunk);
    const left = Object.keys(s.pending).length;
    if (!cfg?.webAppUrl || !rows.length) return { sent, left };
    const fail = async (error: string) => {
      await patchCfg(deps, cfg, () => ({ lastError: error }));
      return { sent, left, error };
    };
    let reply: ScriptReply;
    let stripped = false;
    try {
      reply = await send(deps, cfg, rows, current);
    } catch (e) {
      return fail(`Could not reach the script: ${String(e)}`);
    }
    // A script deployed before 0.9.3 reserves "Word count" and refuses the
    // whole batch: send it again without word counts rather than stall the
    // queue, and say the script needs updating.
    if (!reply.ok && OLD_SCRIPT.test(reply.error ?? '') && rows.some((r) => r[WORD_COUNT] !== undefined)) {
      try {
        reply = await send(deps, cfg, rows.map(({ [WORD_COUNT]: _, ...rest }) => rest), current);
      } catch (e) {
        return fail(`Could not reach the script: ${String(e)}`);
      }
      stripped = true;
    }
    if (!reply.ok) return fail(reply.error ?? 'The script refused the rows');
    const after = await deps.load();
    if (after.cfg?.webAppUrl !== cfg.webAppUrl || after.cfg.token !== cfg.token) {
      return { sent, left: Object.keys(after.pending).length, error: 'Sheet connection changed' };
    }
    const pending = { ...after.pending };
    for (const r of rows) if (same(pending[r[KEY_HEADER]!], r)) delete pending[r[KEY_HEADER]!];
    await deps.savePending(pending);
    sent += rows.length;
    await patchCfg(deps, cfg, (cur) => ({ lastSent: deps.now(), lastError: undefined, warning: stripped ? OLD_SCRIPT_WARNING : undefined, sentRows: (cur.sentRows ?? 0) + rows.length, sheetUrl: reply.sheetUrl ?? cur.sheetUrl }));
    // The rows that changed on the way stay queued; don't resend them in this flush.
    if (Object.keys(pending).length >= left) return { sent, left: Object.keys(pending).length };
  }
}

/** What the background worker gives the Sheet sync. */
export interface SheetHost extends SyncDeps {
  replaceConnection(cfg: SheetConfig): Promise<void>;
  clearConnection(): Promise<void>;
  version: string;
  /** Counts and errors only, never row contents. */
  log(level: 'debug' | 'warn', data: { sent: number; left: number; error?: string }): Promise<void>;
  setTimer(fn: () => void, ms: number): unknown;
  clearTimer(t: unknown): void;
}

export const SHEET_DELAY_MS = 5000;

/**
 * The background's side of the Sheet: queue rows after a parse and send them
 * a few seconds later, test the connection, send every Seen manuscript.
 * Everything runs in its own queue, so a slow request to Google never holds
 * up storing a parse, and two flushes never overlap.
 */
export function sheetSync(host: SheetHost) {
  const q = makeQueue();
  let timer: unknown;
  let generation = 0;
  const flushNow = (start = generation) => {
    return q(async () => {
      const r = await flush(host, 100, () => start === generation);
      if (r.sent || r.error) await host.log(r.error ? 'warn' : 'debug', { sent: r.sent, left: r.left, error: r.error });
      return r;
    });
  };
  const schedule = () => {
    if (timer !== undefined) host.clearTimer(timer);
    timer = host.setTimer(() => {
      timer = undefined;
      void flushNow().catch(() => {});
    }, SHEET_DELAY_MS);
  };
  return {
    flushNow,
    clear: () => {
      generation++;
      if (timer !== undefined) host.clearTimer(timer);
      return q(() => host.clearConnection());
    },
    configure: (url: string, secret: string, confirmation?: string, previous?: Pick<SheetConfig, 'webAppUrl' | 'token' | 'destination'>): Promise<SheetConfigReply> => {
      const webAppUrl = url.trim(), token = secret.trim();
      if (!validWebAppUrl(webAppUrl) || token.length < 16) return Promise.resolve({ ok: false, error: 'Invalid Sheet connection' });
      if (previous?.webAppUrl !== webAppUrl || previous.token !== token) generation++;
      return q(async () => {
        if (!(await host.developer())) return { ok: false, error: 'Developer mode is off' };
        const { cfg, pending } = await host.load();
        if (cfg?.webAppUrl === webAppUrl && cfg.token === token) return { ok: true };
        if (cfg?.webAppUrl !== previous?.webAppUrl || cfg?.token !== previous?.token || cfg?.destination !== previous?.destination) {
          return { ok: false, error: 'The saved connection changed. Check the current destination before saving.' };
        }
        const count = Object.keys(pending).length;
        if (count) {
          const bytes = new TextEncoder().encode(JSON.stringify(pending));
          const digest = new Uint8Array(await crypto.subtle.digest('SHA-256', bytes));
          const snapshot = Array.from(digest, (b) => b.toString(16).padStart(2, '0')).join('');
          if (!confirmation) return { ok: false, pending: count, confirmation: snapshot };
          if (confirmation !== snapshot) return { ok: false, error: 'The unsent rows changed. Save again to review the unsent rows.' };
        }
        await host.replaceConnection({ webAppUrl, token, destination: crypto.randomUUID() });
        return { ok: true };
      });
    },
    /** After a parse: queue the rows of the manuscripts it touched (developer mode, Sheet set up). */
    queue: (ids: string[], seen: Record<string, SeenManuscript>, page: (ManuscriptDetails & Pick<PageExtras, 'abstract' | 'keywords'>) | undefined, destination?: string | null, stored?: () => Promise<Record<string, PageExtras>>) =>
      q(async () => {
        if (!(await host.developer())) return;
        if (await enqueue(host, rowsFor(ids, seen, page, host.version, await stored?.()), destination)) schedule();
      }),
    /** PIF tab: does the script answer, with this URL and token? */
    test: (destination?: string) => {
      const start = generation;
      return q(async (): Promise<ScriptReply> => {
        const { cfg } = await host.load();
        if (!cfg?.webAppUrl) return { ok: false, error: 'No web app URL set' };
        if (cfg.destination !== destination) return { ok: false, error: 'Sheet connection changed' };
        let reply: ScriptReply;
        try {
          reply = await send(host, cfg, [], () => start === generation);
        } catch (e) {
          reply = { ok: false, error: `Could not reach the script: ${String(e)}` };
        }
        await patchCfg(host, cfg, (cur) => ({ sheetUrl: reply.sheetUrl ?? cur.sheetUrl, lastError: reply.ok ? undefined : reply.error }));
        return reply;
      });
    },
    /** PIF tab: queue every Seen manuscript, then send. */
    sendAll: async (seen: Record<string, SeenManuscript>, destination?: string, stored: Record<string, PageExtras> = {}) => {
      const start = generation;
      if (!(await host.developer())) return { ok: false, error: 'Developer mode is off' };
      const queued = await q(() => enqueue(host, rowsFor(Object.keys(seen), seen, undefined, host.version, stored), destination));
      if (queued === null || start !== generation) return { ok: false, error: 'Sheet connection changed' };
      const r = await flushNow(start);
      return { ok: !r.error, queued, ...r };
    },
  };
}
