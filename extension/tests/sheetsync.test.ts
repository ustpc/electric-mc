// @vitest-environment node
import { describe, expect, it, vi } from 'vitest';
import { callScript, KEY_HEADER, type ScriptReply, type SheetConfig, type SheetRow } from '../lib/sheetdb';
import { CURRENT_DESTINATION, SHEET_DELAY_MS, enqueue, flush, rowsFor, sheetSync, type SheetHost, type SheetStore, type SyncDeps } from '../lib/sheetsync';
import type { SheetSource } from '../lib/sheetdb';

const m = (id: string, site = ''): SheetSource => ({ rec: { site, baseId: id, latestId: id, firstSeen: 't', lastSeen: 't', versions: { [id]: { id, fieldsSeenAt: {} } } } });

function deps(store: SheetStore, call: (cfg: SheetConfig, rows: SheetRow[]) => Promise<ScriptReply>, allowed = true): SyncDeps & { store: SheetStore } {
  return {
    store,
    load: async () => ({ cfg: store.cfg && { ...store.cfg }, pending: { ...store.pending } }),
    savePending: async (p) => void (store.pending = p),
    saveCfg: async (c) => void (store.cfg = c),
    allowed: async () => allowed,
    erasurePending: async () => false,
    developer: async () => true,
    call,
    now: () => 'NOW',
  };
}

const cfg: SheetConfig = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'secret-secret-secret' };
const row = (id: string, extra: SheetRow = {}): SheetRow => ({ [KEY_HEADER]: id, ...extra });

describe('sheet sync', () => {
  it('builds one row per database record', () => {
    const b = m('B', 'cacm');
    b.rec.versions.B!.type = 'Opinion';
    const rows = rowsFor([m('A'), b], '1');
    expect(rows.map((r) => [r[KEY_HEADER], r.Journal, r['Manuscript type'], r['Updated by']])).toEqual([
      ['A', undefined, undefined, 'E-MC 1'],
      ['B', 'cacm', 'Opinion', 'E-MC 1'],
    ]);
  });

  it('queues nothing until a Sheet is set up', async () => {
    const d = deps({ pending: {} }, vi.fn());
    expect(await enqueue(d, [row('A')])).toBe(0);
    d.store.cfg = cfg;
    expect(await enqueue(d, [row('A'), row('B')])).toBe(2);
    expect(await enqueue(d, [])).toBe(2);
  });

  it('sends in chunks, drops what was taken and records it', async () => {
    const call = vi.fn(async () => ({ ok: true, sheetUrl: 'https://docs.google.com/x' }));
    const d = deps({ cfg, pending: { A: row('A'), B: row('B'), C: row('C') } }, call);
    expect(await flush(d, 2)).toEqual({ sent: 3, left: 0 });
    expect(call).toHaveBeenCalledTimes(2);
    expect(d.store.pending).toEqual({});
    expect(d.store.cfg).toMatchObject({ lastSent: 'NOW', sentRows: 3, sheetUrl: 'https://docs.google.com/x', lastError: undefined });
    expect(d.store.cfg?.lastAttempt).toMatchObject({ at: 'NOW', kind: 'send', ok: true, detail: '1 row' });
  });

  it('keeps the full batch until the deployed script understands journal keys', async () => {
    const pending = { A: row('A', { Journal: 'onej', 'Word count': '1234' }) };
    for (const response of [{ ok: false, error: 'Unsupported manuscript key or row fields' }, { ok: true, added: 0 }]) {
      const d = deps({ cfg, pending }, (c, rows) => callScript(c, rows, async () => ({
        ok: true, status: 200, text: async () => JSON.stringify(response),
      })));
      expect(await flush(d)).toMatchObject({ sent: 0, left: 1, error: expect.stringContaining('redeploy') });
      expect(d.store.pending).toEqual(pending);
    }
  });

  it('preserves legacy pending fields and acknowledges each journal separately', async () => {
    const received: SheetRow[] = [];
    const d = deps({ cfg, pending: { A: row('A', { Journal: 'onej', Authors: 'Author, Pat' }) } }, async (_, rows) => {
      received.push(...rows);
      return { ok: true };
    });
    const first = row('A', { Journal: 'onej', Title: 'First' });
    const second = row('A', { Journal: 'twoj', Title: 'Second' });
    expect(await enqueue(d, [second, first])).toBe(2);
    expect(await flush(d, 1)).toEqual({ left: 0, sent: 2 });
    expect(received).toEqual([{ ...first, Authors: 'Author, Pat' }, second]);
  });

  it('keeps a row that changed while it was being sent', async () => {
    let d: ReturnType<typeof deps>;
    const call = vi.fn(async () => {
      d.store.pending = { ...d.store.pending, A: row('A', { Title: 'newer' }) };
      return { ok: true };
    });
    d = deps({ cfg, pending: { A: row('A') } }, call);
    expect(await flush(d)).toEqual({ sent: 1, left: 1 });
    expect(d.store.pending).toEqual({ A: row('A', { Title: 'newer' }) });
  });

  it('holds later batches if developer mode is turned off during a request', async () => {
    let enabled = true;
    const d = deps({ cfg, pending: { A: row('A'), B: row('B') } }, async () => {
      enabled = false;
      return { ok: true };
    });
    d.developer = async () => enabled;
    expect(await flush(d, 1)).toMatchObject({ sent: 1, left: 1, error: 'Developer mode is off' });
    expect(Object.keys(d.store.pending)).toEqual(['B']);
  });

  it('keeps the queue and the error when the script refuses, fails or is not allowed', async () => {
    const refuse = deps({ cfg, pending: { A: row('A') } }, async () => ({ ok: false, error: 'Wrong or missing token' }));
    expect((await flush(refuse)).error).toBe('Wrong or missing token');
    expect(refuse.store.pending).toHaveProperty('A');
    expect(refuse.store.cfg?.lastError).toBe('Wrong or missing token');
    const down = deps({ cfg, pending: { A: row('A') } }, async () => Promise.reject(new Error('offline')));
    expect((await flush(down)).error).toMatch(/offline/);
    const blocked = deps({ cfg, pending: { A: row('A') } }, vi.fn(), false);
    expect((await flush(blocked)).error).toMatch(/not allowed/);
    expect(blocked.call).not.toHaveBeenCalled();
  });

  it('never brings back a connection that was replaced or removed while a request was on the way', async () => {
    let d: ReturnType<typeof deps>;
    const replace = vi.fn(async () => {
      d.store.cfg = { webAppUrl: 'https://script.google.com/macros/s/B/exec', token: 'other-other-other' };
      return { ok: false, error: 'late failure' };
    });
    d = deps({ cfg, pending: { A: row('A') } }, replace);
    await flush(d);
    expect(d.store.cfg).toEqual({ webAppUrl: 'https://script.google.com/macros/s/B/exec', token: 'other-other-other' });
    const clear = vi.fn(async () => {
      d.store.cfg = undefined;
      d.store.pending = {};
      return { ok: true };
    });
    d = deps({ cfg, pending: { A: row('A') } }, clear);
    await flush(d);
    expect(d.store.cfg).toBeUndefined();
    expect(d.store.pending).toEqual({});
  });

  it('does nothing with no Sheet or an empty queue', async () => {
    const call = vi.fn();
    expect(await flush(deps({ pending: { A: row('A') } }, call))).toEqual({ sent: 0, left: 1 });
    expect(await flush(deps({ cfg, pending: {} }, call))).toEqual({ sent: 0, left: 0 });
    expect(call).not.toHaveBeenCalled();
  });

  describe('background side', () => {
    function host(store: SheetStore, call = vi.fn(async () => ({ ok: true }) as ScriptReply), dev = true) {
      const timers: Array<() => void> = [];
      const logs: unknown[] = [];
      const h: SheetHost = {
        ...deps(store, call),
        replaceConnection: async (cfg) => { store.cfg = cfg; store.pending = {}; },
        clearConnection: async () => { delete store.cfg; store.pending = {}; },
        developer: async () => dev,
        version: '9.9.9',
        log: async (level, data) => void logs.push([level, data]),
        setTimer: (fn, ms) => (expect(ms).toBe(SHEET_DELAY_MS), timers.push(fn)),
        clearTimer: vi.fn(),
      };
      return { h, timers, logs, call };
    }

    it('queues after a parse and sends on the timer, in developer mode only', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const { h, timers, logs, call } = host(store);
      const s = sheetSync(h);
      await s.queue(undefined, async () => [m('A')]);
      await s.queue(undefined, async () => [m('A')]);
      expect(timers).toHaveLength(2);
      expect(h.clearTimer).toHaveBeenCalledTimes(1);
      timers[1]!();
      await s.flushNow();
      expect(call).toHaveBeenCalledTimes(1);
      expect(store.pending).toEqual({});
      expect(logs).toEqual([['debug', { sent: 1, left: 0, error: undefined }]]);
      const off = host({ cfg, pending: {} }, undefined, false);
      await sheetSync(off.h).queue(undefined, async () => [m('A')]);
      expect(off.timers).toHaveLength(0);
    });

    it('reads the database only for a Sheet that wants the rows, and follows the current Sheet on request', async () => {
      const sources = vi.fn(async () => [m('A')]);
      const none = host({ pending: {} });
      await sheetSync(none.h).queue(CURRENT_DESTINATION, sources);
      expect(sources).not.toHaveBeenCalled();
      const store: SheetStore = { cfg: { ...cfg, destination: 'd1' }, pending: {} };
      const { h } = host(store);
      const sync = sheetSync(h);
      await sync.queue('old', sources);
      expect(sources).not.toHaveBeenCalled();
      await sync.queue(CURRENT_DESTINATION, sources);
      expect(sources).toHaveBeenCalledTimes(1);
      expect(Object.keys(store.pending)).toHaveLength(1);
    });

    it('keeps queuing but sends nothing while switched off, then sends on switching back on', async () => {
      const store: SheetStore = { cfg: { ...cfg, destination: 'd1' }, pending: {} };
      const { h, timers, call, logs } = host(store);
      const sync = sheetSync(h);
      expect(await sync.setPaused(true, 'other')).toMatchObject({ ok: false });
      expect(await sync.setPaused(true, 'd1')).toEqual({ ok: true });
      await sync.queue('d1', async () => [m('A')]);
      expect(timers).toHaveLength(0);
      expect(await sync.flushNow()).toMatchObject({ sent: 0, left: 1, error: expect.stringContaining('switched off') });
      expect((await sync.sendAll([m('B')], 'd1')).ok).toBe(false);
      expect(call).not.toHaveBeenCalled();
      expect(logs).toEqual([]);
      expect(store.cfg?.lastError).toBeUndefined();
      expect(await sync.setPaused(false, 'd1')).toEqual({ ok: true });
      expect(call).toHaveBeenCalledTimes(1);
      expect(store.pending).toEqual({});
      expect(store.cfg?.paused).toBeUndefined();
    });

    it('accepts a connection without a token (the script knows the editor), but not a short token', async () => {
      const store: SheetStore = { pending: {} };
      const sync = sheetSync(host(store).h);
      expect(await sync.configure(cfg.webAppUrl, 'short')).toMatchObject({ ok: false, error: 'Invalid Sheet connection' });
      expect(await sync.configure(cfg.webAppUrl, '  ')).toEqual({ ok: true });
      expect(store.cfg).toMatchObject({ webAppUrl: cfg.webAppUrl, token: '' });
    });

    it('keeps a valid text color for this browser, or clears it', async () => {
      const store: SheetStore = { cfg: { ...cfg, destination: 'd1' }, pending: {} };
      const sync = sheetSync(host(store).h);
      expect(await sync.setColor('#1A73E8', 'd1')).toEqual({ ok: true });
      expect(store.cfg?.color).toBe('#1a73e8');
      expect((await sync.setColor('red', 'd1')).ok).toBe(false);
      expect((await sync.setColor('#00ff00', 'other')).ok).toBe(false);
      expect(store.cfg?.color).toBe('#1a73e8');
      expect(await sync.setColor('', 'd1')).toEqual({ ok: true });
      expect(store.cfg?.color).toBeUndefined();
    });

    it('tests the connection and keeps the Sheet link or the error', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const ok = host(store, vi.fn(async () => ({ ok: true, sheetUrl: 'https://docs.google.com/s', user: 'editor@example.org', scriptVersion: '0.9.13' })));
      expect((await sheetSync(ok.h).test()).ok).toBe(true);
      expect(store.cfg?.sheetUrl).toBe('https://docs.google.com/s');
      expect(store.cfg?.lastAttempt).toMatchObject({ kind: 'test', ok: true, user: 'editor@example.org', scriptVersion: '0.9.13' });
      const bad = host(store, vi.fn(async () => Promise.reject(new Error('offline'))));
      expect((await sheetSync(bad.h).test()).error).toMatch(/offline/);
      expect(store.cfg?.lastError).toMatch(/offline/);
      expect(store.cfg?.lastAttempt).toMatchObject({ kind: 'test', ok: false, detail: expect.stringMatching(/offline/) });
      expect((await sheetSync(host({ pending: {} }).h).test()).error).toMatch(/No web app URL/);
      const blocked = host(store);
      blocked.h.allowed = async () => false;
      expect((await sheetSync(blocked.h).test()).error).toMatch(/not allowed/);
    });

    it('sends every manuscript in the database', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const { h, call } = host(store);
      expect(await sheetSync(h).sendAll([m('A'), m('B')])).toEqual({ ok: true, queued: 2, sent: 2, left: 0 });
      expect(call).toHaveBeenCalledTimes(1);
    });

    it('preserves an unchanged connection and never transfers pending rows to a replacement', async () => {
      const original: SheetConfig = { ...cfg, sentRows: 10, sheetUrl: 'https://docs.google.com/example' };
      const store: SheetStore = { cfg: original, pending: { A: row('A') } };
      const { h, call } = host(store);
      const sync = sheetSync(h);
      expect(await sync.configure(' ' + cfg.webAppUrl, cfg.token)).toEqual({ ok: true });
      expect(store.cfg).toBe(original);
      const url = 'https://script.google.com/macros/s/B/exec';
      const preview = await sync.configure(url, cfg.token, undefined, original);
      expect(preview).toMatchObject({ ok: false, pending: 1, confirmation: expect.any(String) });
      expect(store.pending.A).toEqual(row('A'));
      await sync.queue(undefined, async () => [m('A')]);
      expect(await sync.configure(url, cfg.token, preview.confirmation, original)).toMatchObject({ ok: false, error: expect.stringContaining('unsent rows changed') });
      const updated = await sync.configure(url, cfg.token, undefined, original);
      expect(await sync.configure(url, cfg.token, updated.confirmation, original)).toEqual({ ok: true });
      expect(await sync.configure(cfg.webAppUrl, cfg.token, undefined, original)).toMatchObject({ ok: false });
      // Old parses and panel commands may arrive after replacement or worker restart.
      const restarted = sheetSync(h);
      await restarted.queue(original.destination, async () => [m('A')]);
      expect((await restarted.sendAll([m('A')], original.destination)).ok).toBe(false);
      expect(store).toEqual({ cfg: { webAppUrl: url, token: cfg.token, destination: expect.any(String) }, pending: {} });
      await sync.flushNow();
      expect(call).not.toHaveBeenCalled();
    });

    it('completes a clear after in-flight writes and stops later batches', async () => {
      const store: SheetStore = { cfg, pending: Object.fromEntries(Array.from({ length: 101 }, (_, i) => [String(i), row(String(i))])) };
      let started!: () => void, complete!: () => void;
      const called = new Promise<void>((resolve) => { started = resolve; });
      const response = new Promise<void>((resolve) => { complete = resolve; });
      const call = vi.fn(async () => { started(); await response; return { ok: true } as ScriptReply; });
      const sync = sheetSync(host(store, call).h);
      const flushing = sync.flushNow();
      await called;
      const clearing = sync.clear();
      complete();
      await Promise.all([flushing, clearing]);
      expect(call).toHaveBeenCalledTimes(1);
      expect(store).toEqual({ pending: {} });
    });

    it('holds queued rows and blocks manual requests after developer mode is turned off', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const { h, timers, call } = host(store);
      const sync = sheetSync(h);
      await sync.queue(undefined, async () => [m('A')]);
      h.developer = async () => false;
      timers[0]!();
      expect((await sync.test()).ok).toBe(false);
      expect((await sync.sendAll([m('B')])).ok).toBe(false);
      expect(call).not.toHaveBeenCalled();
      expect(Object.keys(store.pending)).toEqual(['A']);
      h.developer = async () => true;
      expect(await sync.flushNow()).toEqual({ sent: 1, left: 0 });
    });
  });
});
