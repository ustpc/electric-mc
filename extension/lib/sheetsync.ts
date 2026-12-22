// Sending rows to the manuscript database Sheet (lib/sheetdb.ts). The
// background queues a row, built from the manuscript database (lib/db.ts),
// for every manuscript a change to that database touches; a flush a
// few seconds later sends the queue to the Apps Script web app. The queue
// is in chrome.storage.local, so rows survive the service worker stopping
// and go with the next flush. chrome.* is injected, for tests.

import { makeQueue } from './queue';
import { queueRows, rowFor, validColor, validWebAppUrl, type ScriptReply, type SheetConfig, type SheetConfigReply, type SheetRow, type SheetSource } from './sheetdb';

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

/** The rows for these manuscript database records. */
export function rowsFor(sources: SheetSource[], version: string): SheetRow[] {
  return sources.map((src) => rowFor(src, version));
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

export const PAUSED = 'Sending to the Sheet is switched off (PIF tab).';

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
export async function flush(deps: SyncDeps, chunk = 100, current?: () => boolean): Promise<{ sent: number; left: number; error?: string }> {
  let sent = 0;
  for (;;) {
    const s = await deps.load();
    const cfg = s.cfg;
    const batch = Object.entries(s.pending).slice(0, chunk);
    const rows = batch.map(([, row]) => row);
    const left = Object.keys(s.pending).length;
    if (!cfg?.webAppUrl || !rows.length) return { sent, left };
    if (cfg.paused) return { sent, left, ...(sent ? {} : { error: PAUSED }) };
    const fail = async (error: string, user?: string) => {
      await patchCfg(deps, cfg, () => ({ lastError: error, lastAttempt: { at: deps.now(), kind: 'send', ok: false, detail: error, user } }));
      return { sent, left, error };
    };
    let reply: ScriptReply;
    try {
      reply = await send(deps, cfg, rows, current);
    } catch (e) {
      return fail(`Could not reach the script: ${String(e)}`);
    }
    if (!reply.ok) return fail(reply.error ?? 'The script refused the rows', reply.user);
    const after = await deps.load();
    if (after.cfg?.webAppUrl !== cfg.webAppUrl || after.cfg.token !== cfg.token) {
      return { sent, left: Object.keys(after.pending).length, error: 'Sheet connection changed' };
    }
    const pending = { ...after.pending };
    for (const [key, row] of batch) if (same(pending[key], row)) delete pending[key];
    await deps.savePending(pending);
    sent += rows.length;
    await patchCfg(deps, cfg, (cur) => ({
      lastSent: deps.now(),
      lastError: undefined,
      sentRows: (cur.sentRows ?? 0) + rows.length,
      sheetUrl: reply.sheetUrl ?? cur.sheetUrl,
      scriptVersion: reply.scriptVersion ?? cur.scriptVersion,
      lastAttempt: { at: deps.now(), kind: 'send', ok: true, detail: rows.length === 1 ? '1 row' : `${rows.length} rows`, user: reply.user, scriptVersion: reply.scriptVersion },
    }));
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
 * For changes not tied to an MC page (a word count, a note, a download):
 * whichever Sheet is set up when the rows are queued. Page parses pass the
 * destination their page saw instead, so a page read before the Sheet was
 * replaced never queues rows for the new one.
 */
export const CURRENT_DESTINATION: unique symbol = Symbol('current Sheet');

/**
 * The background's side of the Sheet: queue rows after the manuscript
 * database changes and send them a few seconds later, test the connection,
 * send every manuscript in the database.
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
      // Switched off is a choice, not a problem: nothing to log.
      if (r.sent || (r.error && r.error !== PAUSED)) await host.log(r.error ? 'warn' : 'debug', { sent: r.sent, left: r.left, error: r.error });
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
      // The token is optional: a web app that runs as the user accessing it knows who the editor is.
      if (!validWebAppUrl(webAppUrl) || (token && token.length < 16)) return Promise.resolve({ ok: false, error: 'Invalid Sheet connection' });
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
    /**
     * After the manuscript database changed: queue the rows of the manuscripts
     * it touched (developer mode, Sheet set up for `destination`). `sources`
     * reads the database only once a Sheet is known to want the rows.
     */
    queue: (destination: string | null | undefined | typeof CURRENT_DESTINATION, sources: () => Promise<SheetSource[]>) =>
      q(async () => {
        if (!(await host.developer())) return;
        const { cfg } = await host.load();
        const target = destination === CURRENT_DESTINATION ? cfg?.destination : destination;
        if (!cfg?.webAppUrl || cfg.destination !== target) return;
        if ((await enqueue(host, rowsFor(await sources(), host.version), target)) && !cfg.paused) schedule();
      }),
    /** PIF tab: the Browser → Sheet switch. Switching on sends what queued meanwhile. */
    setPaused: (paused: boolean, destination?: string) =>
      q(async () => {
        const { cfg } = await host.load();
        if (!cfg?.webAppUrl || cfg.destination !== destination) return { ok: false, error: 'Sheet connection changed' };
        await host.saveCfg({ ...cfg, paused: paused || undefined });
        return { ok: true };
      }).then(async (r) => {
        if (r.ok && !paused) await flushNow();
        return r;
      }),
    /** PIF tab: the text color of cells this browser writes; empty for the Sheet's default. */
    setColor: (color: string, destination?: string) =>
      q(async () => {
        if (color && !validColor(color)) return { ok: false, error: 'Not a color' };
        const { cfg } = await host.load();
        if (!cfg?.webAppUrl || cfg.destination !== destination) return { ok: false, error: 'Sheet connection changed' };
        await host.saveCfg({ ...cfg, color: color ? color.toLowerCase() : undefined });
        return { ok: true };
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
        await patchCfg(host, cfg, (cur) => ({
          sheetUrl: reply.sheetUrl ?? cur.sheetUrl,
          scriptVersion: reply.ok ? reply.scriptVersion : cur.scriptVersion,
          lastError: reply.ok ? undefined : reply.error,
          lastAttempt: { at: host.now(), kind: 'test', ok: reply.ok, detail: reply.ok ? 'connected' : (reply.error ?? 'failed'), user: reply.user, scriptVersion: reply.scriptVersion },
        }));
        return reply;
      });
    },
    /** PIF tab: queue every manuscript in the database, then send. */
    sendAll: async (sources: SheetSource[], destination?: string) => {
      const start = generation;
      if (!(await host.developer())) return { ok: false, error: 'Developer mode is off' };
      const queued = await q(() => enqueue(host, rowsFor(sources, host.version), destination));
      if (queued === null || start !== generation) return { ok: false, error: 'Sheet connection changed' };
      const r = await flushNow(start);
      return { ok: !r.error, queued, ...r };
    },
  };
}
