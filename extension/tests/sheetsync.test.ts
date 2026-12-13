import { describe, expect, it, vi } from 'vitest';
import { KEY_HEADER, type ScriptReply, type SheetConfig, type SheetRow } from '../lib/sheetdb';
import { SHEET_DELAY_MS, enqueue, flush, rowsFor, sheetSync, type SheetHost, type SheetStore, type SyncDeps } from '../lib/sheetsync';
import type { SeenManuscript } from '../lib/messages';

function deps(store: SheetStore, call: (cfg: SheetConfig, rows: SheetRow[]) => Promise<ScriptReply>, allowed = true): SyncDeps & { store: SheetStore } {
  return {
    store,
    load: async () => ({ cfg: store.cfg && { ...store.cfg }, pending: { ...store.pending } }),
    savePending: async (p) => void (store.pending = p),
    saveCfg: async (c) => void (store.cfg = c),
    allowed: async () => allowed,
    call,
    now: () => 'NOW',
  };
}

const cfg: SheetConfig = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'secret-secret-secret' };
const row = (id: string, extra: SheetRow = {}): SheetRow => ({ [KEY_HEADER]: id, ...extra });

describe('sheet sync', () => {
  it('builds rows only for known manuscripts, with page extras on their own manuscript', () => {
    const m = (id: string): SeenManuscript => ({ baseId: id, latestId: id, site: null, firstSeen: 't', lastSeen: 't', seenOn: [] });
    const rows = rowsFor(['A', 'B', 'A', 'C'], { A: m('A'), B: m('B') }, { id: 'B', baseId: 'B', revision: 0, type: 'Opinion', reviewers: [], fields: {} }, '1');
    expect(rows.map((r) => [r[KEY_HEADER], r['Manuscript type']])).toEqual([
      ['A', undefined],
      ['B', 'Opinion'],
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
    const m = (id: string): SeenManuscript => ({ baseId: id, latestId: id, site: null, firstSeen: 't', lastSeen: 't', seenOn: [] });
    function host(store: SheetStore, call = vi.fn(async () => ({ ok: true }) as ScriptReply), dev = true) {
      const timers: Array<() => void> = [];
      const logs: unknown[] = [];
      const h: SheetHost = {
        ...deps(store, call),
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
      await s.queue(['A'], { A: m('A') }, undefined);
      await s.queue(['A'], { A: m('A') }, undefined);
      expect(timers).toHaveLength(2);
      expect(h.clearTimer).toHaveBeenCalledTimes(1);
      timers[1]!();
      await s.flushNow();
      expect(call).toHaveBeenCalledTimes(1);
      expect(store.pending).toEqual({});
      expect(logs).toEqual([['debug', { sent: 1, left: 0, error: undefined }]]);
      const off = host({ cfg, pending: {} }, undefined, false);
      await sheetSync(off.h).queue(['A'], { A: m('A') }, undefined);
      expect(off.timers).toHaveLength(0);
    });

    it('tests the connection and keeps the Sheet link or the error', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const ok = host(store, vi.fn(async () => ({ ok: true, sheetUrl: 'https://docs.google.com/s' })));
      expect((await sheetSync(ok.h).test()).ok).toBe(true);
      expect(store.cfg?.sheetUrl).toBe('https://docs.google.com/s');
      const bad = host(store, vi.fn(async () => Promise.reject(new Error('offline'))));
      expect((await sheetSync(bad.h).test()).error).toMatch(/offline/);
      expect(store.cfg?.lastError).toMatch(/offline/);
      expect((await sheetSync(host({ pending: {} }).h).test()).error).toMatch(/No web app URL/);
      const blocked = host(store);
      blocked.h.allowed = async () => false;
      expect((await sheetSync(blocked.h).test()).error).toMatch(/not allowed/);
    });

    it('sends every Seen manuscript', async () => {
      const store: SheetStore = { cfg, pending: {} };
      const { h, call } = host(store);
      expect(await sheetSync(h).sendAll({ A: m('A'), B: m('B') })).toEqual({ ok: true, queued: 2, sent: 2, left: 0 });
      expect(call).toHaveBeenCalledTimes(1);
    });
  });
});
