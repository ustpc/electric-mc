// Sending rows to the manuscript database Sheet (lib/sheetdb.ts). The
// background queues a row for every manuscript a parse touches; a flush a
// few seconds later sends the queue to the Apps Script web app. The queue
// is in chrome.storage.local, so rows survive the service worker stopping
// and go with the next flush. chrome.* is injected, for tests.

import type { SeenManuscript } from './messages';
import type { ManuscriptDetails } from '../parsers/types';
import { makeQueue } from './queue';
import { KEY_HEADER, queueRows, rowFor, type PageExtras, type ScriptReply, type SheetConfig, type SheetRow } from './sheetdb';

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
  call(cfg: SheetConfig, rows: SheetRow[]): Promise<ScriptReply>;
  now(): string;
}

/** The rows for the manuscripts `ids`, from Seen, with a details page's extras on its own manuscript. */
export function rowsFor(ids: string[], seen: Record<string, SeenManuscript>, page: (ManuscriptDetails & Pick<PageExtras, 'abstract' | 'keywords'>) | undefined, version: string): SheetRow[] {
  const out: SheetRow[] = [];
  for (const id of new Set(ids)) {
    const m = seen[id];
    if (m) out.push(rowFor(m, page && page.baseId === id ? page : undefined, version));
  }
  return out;
}

/** Add rows to the queue. Nothing is queued until a Sheet is set up. Returns how many are waiting. */
export async function enqueue(deps: Pick<SyncDeps, 'load' | 'savePending'>, rows: SheetRow[]): Promise<number> {
  const s = await deps.load();
  if (!s.cfg?.webAppUrl || !rows.length) return Object.keys(s.pending).length;
  const next = queueRows(s.pending, rows);
  await deps.savePending(next);
  return Object.keys(next).length;
}

const same = (a: SheetRow | undefined, b: SheetRow) => !!a && JSON.stringify(a) === JSON.stringify(b);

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
export async function flush(deps: SyncDeps, chunk = 100): Promise<{ sent: number; left: number; error?: string }> {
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
    if (!(await deps.allowed())) return fail('Chrome has not allowed E-MC to reach Google Apps Script (Dashboards tab → Allow)');
    let reply: ScriptReply;
    try {
      reply = await deps.call(cfg, rows);
    } catch (e) {
      return fail(`Could not reach the script: ${String(e)}`);
    }
    if (!reply.ok) return fail(reply.error ?? 'The script refused the rows');
    const after = await deps.load();
    const pending = { ...after.pending };
    for (const r of rows) if (same(pending[r[KEY_HEADER]!], r)) delete pending[r[KEY_HEADER]!];
    await deps.savePending(pending);
    sent += rows.length;
    await patchCfg(deps, cfg, (cur) => ({ lastSent: deps.now(), lastError: undefined, sentRows: (cur.sentRows ?? 0) + rows.length, sheetUrl: reply.sheetUrl ?? cur.sheetUrl }));
    // The rows that changed on the way stay queued; don't resend them in this flush.
    if (Object.keys(pending).length >= left) return { sent, left: Object.keys(pending).length };
  }
}

/** What the background worker gives the Sheet sync. */
export interface SheetHost extends SyncDeps {
  developer(): Promise<boolean>;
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
  const flushNow = () =>
    q(async () => {
      const r = await flush(host);
      if (r.sent || r.error) await host.log(r.error ? 'warn' : 'debug', { sent: r.sent, left: r.left, error: r.error });
      return r;
    });
  const schedule = () => {
    if (timer !== undefined) host.clearTimer(timer);
    timer = host.setTimer(() => {
      timer = undefined;
      void flushNow().catch(() => {});
    }, SHEET_DELAY_MS);
  };
  return {
    flushNow,
    /** After a parse: queue the rows of the manuscripts it touched (developer mode, Sheet set up). */
    queue: (ids: string[], seen: Record<string, SeenManuscript>, page: (ManuscriptDetails & Pick<PageExtras, 'abstract' | 'keywords'>) | undefined) =>
      q(async () => {
        if (!(await host.developer())) return;
        if (await enqueue(host, rowsFor(ids, seen, page, host.version))) schedule();
      }),
    /** Dashboards tab: does the script answer, with this URL and token? */
    test: () =>
      q(async (): Promise<ScriptReply> => {
        const { cfg } = await host.load();
        if (!cfg?.webAppUrl) return { ok: false, error: 'No web app URL set' };
        if (!(await host.allowed())) return { ok: false, error: 'Chrome has not allowed E-MC to reach Google Apps Script yet' };
        let reply: ScriptReply;
        try {
          reply = await host.call(cfg, []);
        } catch (e) {
          reply = { ok: false, error: `Could not reach the script: ${String(e)}` };
        }
        await patchCfg(host, cfg, (cur) => ({ sheetUrl: reply.sheetUrl ?? cur.sheetUrl, lastError: reply.ok ? undefined : reply.error }));
        return reply;
      }),
    /** Dashboards tab: queue every Seen manuscript, then send. */
    sendAll: async (seen: Record<string, SeenManuscript>) => {
      const queued = await q(() => enqueue(host, rowsFor(Object.keys(seen), seen, undefined, host.version)));
      const r = await flushNow();
      return { ok: !r.error, queued, ...r };
    },
  };
}

