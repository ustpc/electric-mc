// @vitest-environment jsdom
// Linkage: messages from content scripts and the side panel reach the
// background's handlers and end up in storage. A fake chrome; synthetic data.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePage } from '../parsers';
import type { Msg } from '../lib/messages';
import { SHEET_ORIGINS } from '../lib/sheetdb';
import 'fake-indexeddb/auto';
import { fakeChrome, until } from './fakechrome';

vi.mock('wxt/utils/define-background', () => ({ defineBackground: (main: () => void) => main }));

let env: ReturnType<typeof fakeChrome>;

async function boot(permissions: string[] = [], optionalHosts: string[] = []) {
  vi.resetModules();
  env = fakeChrome({ permissions, optional_host_permissions: optionalHosts });
  vi.stubGlobal('chrome', env.chrome);
  const main = (await import('../entrypoints/background')).default as unknown as () => void;
  main();
}

function send(msg: Msg, tab?: number, url?: string): Promise<unknown> {
  return new Promise((reply) => {
    const listener = env.onMessage.listeners[0] as (m: Msg, s: { url?: string; tab?: { id: number } }, r: (x: unknown) => void) => boolean;
    const async = listener(msg, tab === undefined ? { url: env.chrome.runtime.getURL('sidepanel.html') } : { tab: { id: tab }, url }, reply);
    if (!async) setTimeout(() => reply(undefined), 0);
  });
}

const local = () => env.storage.local.data as Record<string, any>;

beforeEach(async () => {
  await boot();
});

describe('background linkage', () => {
  it('changes and clears Sheet storage only for commands from the side panel', async () => {
    env.storage.sync.data.settings = { developer: true };
    const msg = { type: 'sheet-configure', webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'synthetic-test-token' } as const;
    expect(await send(msg)).toMatchObject({ ok: false });
    await boot([], SHEET_ORIGINS);
    env.storage.sync.data.settings = { developer: true };
    expect(await send(msg, 7)).toMatchObject({ ok: false });
    expect(await send(msg)).toEqual({ ok: true });
    expect(local().sheetDb).toEqual({ webAppUrl: msg.webAppUrl, token: msg.token, destination: expect.any(String) });
    expect(local().sheetDestination).toBe(local().sheetDb.destination);
    expect(await send({ type: 'sheet-clear' }, 7)).toMatchObject({ ok: false });
    expect(local().sheetDb).toBeDefined();
    expect(await send({ type: 'sheet-clear' })).toEqual({ ok: true });
    expect(local().sheetDb).toBeUndefined();
    expect(local().sheetPending).toBeUndefined();
    expect(local().sheetDestination).toBeUndefined();
  });
  it('binds Test to the Sheet shown in the initiating panel', async () => {
    await boot([], SHEET_ORIGINS);
    env.storage.sync.data.settings = { developer: true };
    const cfg = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'synthetic-test-token', destination: 'current' };
    env.storage.local.data.sheetDb = cfg;
    expect(await send({ type: 'sheet-test', destination: 'previous' })).toEqual({ ok: false, error: 'Sheet connection changed' });
    expect(await send({ type: 'sheet-test' })).toEqual({ ok: false, error: 'Sheet connection changed' });
    expect(local().sheetDb).toEqual(cfg);
    expect(await send({ type: 'sheet-test', destination: 'current' })).toMatchObject({ ok: false, error: expect.stringMatching(/not allowed/) });
  });

  it('holds surviving Sheet rows after an interrupted erasure even with permission and developer mode', async () => {
    await boot([], SHEET_ORIGINS);
    env.storage.sync.data.settings = { developer: true };
    Object.assign(env.chrome, { permissions: { contains: async () => true } });
    Object.assign(env.storage.local.data, {
      clearPending: true, sheetDb: { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'synthetic-test-token' },
      sheetPending: { A: { 'Manuscript ID': 'A' } },
    });
    const fetch = vi.spyOn(globalThis, 'fetch').mockRejectedValue(new Error('Unexpected network call'));
    try {
      expect(await send({ type: 'sheet-send-all' })).toMatchObject({ ok: false, sent: 0, error: expect.stringContaining('erasure') });
      expect(await send({ type: 'sheet-test' })).toMatchObject({ ok: false, error: expect.stringContaining('erasure') });
      expect(fetch).not.toHaveBeenCalled();
      expect(local().sheetPending).toHaveProperty('A');
    } finally {
      fetch.mockRestore();
    }
  });

  it('routes the PDF of an accepted batch while local erasure is in progress', async () => {
    const create = vi.fn(async () => ({ id: 51 }));
    const remove = vi.fn(async () => {});
    const report = vi.fn(async () => {});
    Object.assign(env.chrome.tabs, { create, remove, sendMessage: report });
    Object.assign(env.chrome, { downloads: {
      download: async () => 1, search: async () => [{ id: 1, state: 'complete', mime: 'application/pdf' }],
      onChanged: { addListener() {}, removeListener() {} },
    } });
    const url = 'https://mc.example.org/synthetic-pdf';
    await expect(send({ type: 'download-all', site: 'test', items: [{ id: 'TEST-24-04-1000', url }], job: 'batch' }, 50)).resolves.toEqual({ started: true });
    await until(() => create.mock.calls.length === 1);

    // Keep erasure pending independently of the PDF message.
    const get = env.storage.session.get;
    let release!: () => void;
    const paused = new Promise<void>((resolve) => { release = resolve; });
    vi.spyOn(env.storage.session, 'get').mockImplementation(async (keys) => {
      if (keys === null) await paused;
      return get(keys);
    });
    const clearing = send({ type: 'clear-all-data' });
    try {
      await until(() => !!local().clearPending);
      expect(await send({ type: 'pdf-opened' }, 52, url)).toMatchObject({ ok: false });
      await send({ type: 'pdf-opened' }, 51, url);
      await until(() => report.mock.calls.length === 1);
      expect(remove).toHaveBeenCalledWith(51);
      expect(report).toHaveBeenCalledWith(50, expect.objectContaining({ type: 'download-all-done', result: expect.objectContaining({ saved: 1, failed: [] }) }), { frameId: 0 });
    } finally {
      release();
      await clearing;
    }
  });

  it('keeps each tab\'s parse and adds the manuscript to Seen', async () => {
    const html = readFileSync(join(__dirname, 'fixtures', 'manuscript.html'), 'utf8');
    const dom = new JSDOM(html, { url: 'https://mc.manuscriptcentral.com/cacm' });
    const result = parsePage(dom.window.document, 'https://mc.manuscriptcentral.com/cacm');
    expect(result.manuscript).toBeTruthy();
    await send({ type: 'parsed', result, reason: 'load', title: 't' }, 7);
    await until(() => !!local().seen?.[result.manuscript!.baseId]);
    expect((env.storage.session.data['tab:7'] as { result: { pageType: string } }).result.pageType).toBe('manuscript');
    expect(local().seen[result.manuscript!.baseId]).toMatchObject({ latestId: result.manuscript!.id });
  });

  it('applies note changes from the side panel in order, without losing any', async () => {
    const note = (t: number, text: string) => ({ m: 'XYZJ-26-09-9011', t, email: 'a@example.org', author: 'A', text, updated: t });
    const replies = await Promise.all([
      send({ type: 'notes', m: 'XYZJ-26-09-9011', op: { op: 'upsert', note: note(1, 'one') } }),
      send({ type: 'notes', m: 'XYZJ-26-09-9011', op: { op: 'upsert', note: note(2, 'two') } }),
      send({ type: 'notes', m: 'XYZJ-26-09-9011', op: { op: 'upsert', note: note(3, 'three') } }),
    ]);
    expect(replies).toEqual([{ ok: true }, { ok: true }, { ok: true }]);
    expect(local().notes['XYZJ-26-09-9011'].map((n: { text: string }) => n.text)).toEqual(['one', 'two', 'three']);
    await send({ type: 'notes', m: 'XYZJ-26-09-9011', op: { op: 'remove', t: 2, email: 'a@example.org' } });
    expect(local().notes['XYZJ-26-09-9011'].map((n: { text: string }) => n.text)).toEqual(['one', 'three']);
  });

  it('remembers roles, identity, flags and the To EIC list', async () => {
    await send({ type: 'roles', site: 'xyzj', roles: ['coChair'] });
    await send({ type: 'identity', site: 'xyzj', identity: { email: 'a@example.org', firstName: 'Pat', lastName: 'Editor' } });
    await send({ type: 'flags', journal: 'xyzj', map: { 'flag_red.gif': 'synthetic label' } });
    await send({ type: 'eic', set: { id: 'XYZJ-26-09-9011', baseId: 'XYZJ-26-09-9011', site: 'xyzj', recommendation: 'Reject', seen: '2026-11-19' } });
    await until(() => !!local().eic?.['XYZJ-26-09-9011'] && !!local().flags && !!local().identity);
    expect(local().identity.xyzj.email).toBe('a@example.org');
    await until(() => !!local().roles?.xyzj?.coChair);
    expect(local().flags.xyzj).toBeTruthy();
    await send({ type: 'eic', remove: 'XYZJ-26-09-9011' });
    await until(() => !local().eic['XYZJ-26-09-9011']);
  });

  it('queues manuscript rows for the Sheet in developer mode, and answers the PIF tab', async () => {
    await boot([], SHEET_ORIGINS);
    env.storage.sync.data.settings = { developer: true };
    expect(await send({ type: 'sheet-test' })).toEqual({ ok: false, error: 'No web app URL set' });
    env.storage.local.data.sheetDb = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'secret-secret-secret' };
    const html = readFileSync(join(__dirname, 'fixtures', 'manuscript.html'), 'utf8');
    const dom = new JSDOM(html, { url: 'https://mc.manuscriptcentral.com/cacm' });
    const result = parsePage(dom.window.document, 'https://mc.manuscriptcentral.com/cacm');
    await send({ type: 'parsed', result, reason: 'load', title: 't' }, 7);
    await until(() => !!local().sheetPending?.[result.manuscript!.baseId]);
    expect(local().sheetPending[result.manuscript!.baseId]).toMatchObject({ 'Manuscript ID': result.manuscript!.baseId });
    await send({ type: 'version-info', baseId: 'XYZJ-26-09-9011', id: 'XYZJ-26-09-9011', info: { id: 'XYZJ-26-09-9011', responded: '01-Jan-2026' }, source: 'page' });
    await until(() => !!local().sheetPending?.['XYZJ-26-09-9011']);
    expect(local().sheetPending['XYZJ-26-09-9011']).toMatchObject({ 'Date of latest decision': '01-Jan-2026' });
    // The fake chrome grants no optional permission, so nothing is sent.
    expect(await send({ type: 'sheet-test' })).toMatchObject({ ok: false, error: expect.stringMatching(/not allowed/) });
    expect(await send({ type: 'sheet-send-all' })).toMatchObject({ ok: false, queued: 2, sent: 0 });
  });

  it('logs only problems outside developer mode', async () => {
    await send({ type: 'log', level: 'info', event: 'quiet one' }, 1);
    await send({ type: 'log', level: 'warn', event: 'a problem' }, 1);
    await until(() => (local().log ?? []).length > 0);
    await new Promise((r) => setTimeout(r, 20));
    expect(local().log.map((e: { event: string }) => e.event)).toEqual(['a problem']);
  });

  it('never saves page samples in the Web Store build', async () => {
    env.storage.sync.data.settings = { developer: true };
    await send({ type: 'page-sample', name: 'ASSOCIATE_EDITOR_DASHBOARD', url: 'https://mc.manuscriptcentral.com/xyzj', html: '<p>x</p>' }, 1);
    await new Promise((r) => setTimeout(r, 20));
    expect(local().pageSamples).toBeUndefined();
  });

  it('learns probes per MC page and logs when MC changed one', async () => {
    for (let i = 0; i < 20; i++) await send({ type: 'probes', page: 'ASSOCIATE_EDITOR_ASSIGN', results: { editorBlock: true } }, 1);
    for (let i = 0; i < 3; i++) await send({ type: 'probes', page: 'ASSOCIATE_EDITOR_ASSIGN', results: { editorBlock: false } }, 1);
    await until(() => (local().log ?? []).some((e: { event: string }) => e.event === 'MC changed'));
    expect(local().probes.ASSOCIATE_EDITOR_ASSIGN.editorBlock).toMatchObject({ pass: 20, fail: 3, failStreak: 3 });
  });

  it('turns the site off and on from the toolbar menu', async () => {
    const menu = (env.chrome as unknown as { contextMenus: { onClicked: { listeners: Array<(i: unknown, t: unknown) => void> } } }).contextMenus.onClicked.listeners[0]!;
    menu({ menuItemId: 'toggle-site' }, { url: 'https://mc.manuscriptcentral.com/xyzj' });
    await until(() => !!(env.storage.sync.data.settings as { disabledHosts?: string[] } | undefined)?.disabledHosts?.length);
    expect((env.storage.sync.data.settings as { disabledHosts: string[] }).disabledHosts).toEqual(['mc.manuscriptcentral.com']);
  });
});
