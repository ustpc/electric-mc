// @vitest-environment jsdom
// Linkage: messages from content scripts and the side panel reach the
// background's handlers and end up in storage. A fake chrome; synthetic data.
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { JSDOM } from 'jsdom';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { parsePage } from '../parsers';
import type { Msg } from '../lib/messages';
import { manuscriptKey } from '../lib/seen';
import { SHEET_ORIGINS } from '../lib/sheetdb';
import 'fake-indexeddb/auto';
import { IDBFactory } from 'fake-indexeddb';
import { allManuscripts, openDb } from '../lib/db';
import { fakeChrome, until } from './fakechrome';

vi.mock('wxt/utils/define-background', () => ({ defineBackground: (main: () => void) => main }));

let env: ReturnType<typeof fakeChrome>;

async function boot(permissions: string[] = [], optionalHosts: string[] = []) {
  // Let the previous boot's background work (database writes, Sheet queueing)
  // finish against its own fake chrome, not this one.
  if (env) await new Promise((r) => setTimeout(r, 25));
  vi.resetModules();
  // A fresh database for each boot.
  vi.stubGlobal('indexedDB', new IDBFactory());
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
    await until(() => !!local().seen?.[manuscriptKey(result.site, result.manuscript!.baseId)]);
    expect((env.storage.session.data['tab:7'] as { result: { pageType: string } }).result.pageType).toBe('manuscript');
    expect(local().seen[manuscriptKey(result.site, result.manuscript!.baseId)]).toMatchObject({ latestId: result.manuscript!.id });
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
    await until(() => !!local().sheetPending?.[manuscriptKey(result.site, result.manuscript!.baseId)]);
    expect(local().sheetPending[manuscriptKey(result.site, result.manuscript!.baseId)]).toMatchObject({ 'Manuscript ID': result.manuscript!.baseId });
    await send({ type: 'version-info', baseId: 'XYZJ-26-09-9011', id: 'XYZJ-26-09-9011', info: { id: 'XYZJ-26-09-9011', responded: '01-Jan-2026' }, source: 'page' });
    await until(() => !!local().sheetPending?.['XYZJ-26-09-9011']?.['Date of latest decision']);
    expect(local().sheetPending['XYZJ-26-09-9011']).toMatchObject({ 'Date of latest decision': '01-Jan-2026' });
    // A PDF word count changes no page, yet the row follows the database.
    const key = manuscriptKey(result.site, result.manuscript!.baseId);
    await send({ type: 'word-count', id: result.manuscript!.id, words: 1500, withReferences: 1800, pages: 6 }, 7, 'https://mc.manuscriptcentral.com/cacm/synthetic.pdf');
    await until(() => local().sheetPending?.[key]?.['Word count'] === '1500');
    expect(local().sheetPending[key]).toMatchObject({ 'Words incl. references': '1800', Pages: '6' });
    // The fake chrome grants no optional permission, so nothing is sent.
    expect(await send({ type: 'sheet-test' })).toMatchObject({ ok: false, error: expect.stringMatching(/not allowed/) });
    expect(await send({ type: 'sheet-send-all' })).toMatchObject({ ok: false, queued: 2, sent: 0 });
  });

  it('keeps both journals through parse, revision updates, queueing and Send all', async () => {
    await boot([], SHEET_ORIGINS);
    env.storage.sync.data.settings = { developer: true };
    env.storage.local.data.sheetDb = { webAppUrl: 'https://script.google.com/macros/s/A/exec', token: 'synthetic-test-token' };
    const doc = new JSDOM(readFileSync(join(__dirname, 'fixtures', 'manuscript.html'), 'utf8')).window.document;
    const id = 'TEST-26-01-1001';
    for (const site of ['onej', 'twoj']) {
      const url = 'https://mc.manuscriptcentral.com/' + site;
      const result = parsePage(doc, url);
      Object.assign(result.manuscript!, { id, baseId: id, revision: 0, handlingEditor: 'Editor, Robin', title: 'Synthetic ' + site, authors: 'Author ' + site });
      await send({ type: 'parsed', result, reason: 'load', title: null, sheet: { abstract: 'Abstract ' + site } }, 7, url);
      await until(() => !!local().sheetPending?.[manuscriptKey(site, id)]?.Abstract);
    }
    await send({ type: 'version-info', baseId: id, id, ae: 'Editor, Pat', source: 'page' }, 7, 'https://mc.manuscriptcentral.com/twoj');
    const one = manuscriptKey('onej', id), two = manuscriptKey('twoj', id);
    await until(() => local().sheetPending?.[two]?.['Handling AE'] === 'Editor, Pat');
    expect(local().seen[one].aeByVersion[id]).toBe('Editor, Robin');
    expect(local().seen[two].aeByVersion[id]).toBe('Editor, Pat');
    expect(local().sheetPending[one]).toMatchObject({ Journal: 'onej', Abstract: 'Abstract onej' });
    env.storage.local.data.sheetPending = {};
    // No host permission in this harness. Inspect the actual rows rebuilt by Send all.
    expect(await send({ type: 'sheet-send-all' })).toMatchObject({ queued: 2, sent: 0 });
    for (const site of ['onej', 'twoj']) {
      expect(local().sheetPending[manuscriptKey(site, id)]).toMatchObject({
        Journal: site, 'Manuscript ID': id, Title: 'Synthetic ' + site, Authors: 'Author ' + site, Abstract: 'Abstract ' + site,
      });
    }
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

describe('manuscript database linkage', () => {
  const MC = 'https://mc.manuscriptcentral.com/testj';
  const ID = 'TEST-26-03-9000';
  // Through a wrapper, so this file's copy of lib/db.ts doesn't reuse a connection to an earlier boot's database.
  const db = () => openDb({ open: (name: string, v?: number) => indexedDB.open(name, v) } as IDBFactory);
  const events = async () => {
    const d = await db();
    const all = (await new Promise((ok, fail) => {
      const r = d.transaction('events').objectStore('events').getAll();
      r.onsuccess = () => ok(r.result);
      r.onerror = () => fail(r.error ?? new Error('read failed'));
    })) as Array<{ site: string; id: string; kind: string }>;
    return all.map((e) => `${e.site}|${e.id}|${e.kind}`);
  };
  const count = (n: number) => send({ type: 'word-count', id: ID, words: n, pages: 3 }, 7, `${MC}/synthetic.pdf`);

  it('fails Clear all data, keeps it pending and the Sheet held, when the database cannot be cleared; a retry clears it', async () => {
    await count(1200);
    await until(() => false, 0).catch(() => {});
    const has = async () => (await allManuscripts(await db())).length;
    for (let i = 0; i < 100 && !(await has()); i++) await new Promise((r) => setTimeout(r, 5));
    expect(await has()).toBe(1);
    const proto = Object.getPrototypeOf(await db()) as IDBDatabase;
    const real = proto.transaction;
    const spy = vi.spyOn(proto, 'transaction').mockImplementation(function (this: IDBDatabase, stores, mode, ...rest) {
      if (mode === 'readwrite') throw new Error('synthetic abort');
      return real.call(this, stores, mode, ...rest);
    });
    try {
      expect(await send({ type: 'clear-all-data' })).toMatchObject({ ok: false, error: expect.stringContaining('synthetic abort') });
    } finally {
      spy.mockRestore();
    }
    expect(local().clearPending).toBe(true);
    expect(await has()).toBe(1);
    expect(await send({ type: 'clear-all-data' })).toEqual({ ok: true });
    expect(local().clearPending).toBeUndefined();
    expect(await has()).toBe(0);
    expect(await events()).toEqual([]);
  });

  it('records "note" only after the note is saved, never its text', async () => {
    const note = { m: ID, t: 1, email: 'a@example.org', author: 'A', text: 'synthetic note text', updated: 1 };
    const set = env.storage.local.set;
    const refuse = vi.spyOn(env.storage.local, 'set').mockImplementation(async (items) => {
      if ('notes' in items) throw new Error('synthetic write failure');
      return set(items);
    });
    expect(await send({ type: 'notes', m: ID, op: { op: 'upsert', note } })).toMatchObject({ error: expect.stringContaining('synthetic') });
    refuse.mockRestore();
    await new Promise((r) => setTimeout(r, 30));
    expect(await events()).toEqual([]);
    expect(await send({ type: 'notes', m: ID, op: { op: 'upsert', note } })).toEqual({ ok: true });
    await until(() => false, 0).catch(() => {});
    for (let i = 0; i < 100 && !(await events()).length; i++) await new Promise((r) => setTimeout(r, 5));
    expect(await events()).toEqual([`|${ID}|note`]);
    expect(JSON.stringify(await allManuscripts(await db()))).not.toContain('synthetic note text');
  });

  it('records one "downloaded" per file the folder page wrote, only for a job still known', async () => {
    const page = 'chrome-extension://test/savepdfs.html?job=j1';
    env.storage.session.data['dlrec:j1'] = { site: 'testj' };
    await send({ type: 'folder-saved', job: 'j1', id: `${ID}.R1` }, 80, page);
    await send({ type: 'folder-saved', job: 'j1', id: `${ID}.R1` }, 81, 'https://mc.manuscriptcentral.com/testj');
    await send({ type: 'folder-saved', job: 'gone', id: 'TEST-26-03-9001' }, 80, 'chrome-extension://test/savepdfs.html?job=gone');
    await send({ type: 'folder-saved', job: 'j1', id: null, last: true }, 80, page);
    for (let i = 0; i < 100 && !(await events()).length; i++) await new Promise((r) => setTimeout(r, 5));
    await new Promise((r) => setTimeout(r, 30));
    expect(await events()).toEqual([`testj|${ID}.R1|downloaded`]);
    expect(env.storage.session.data['dlrec:j1']).toBeUndefined();
    // After the job is forgotten (finished, or Clear all data), a late report records nothing.
    await send({ type: 'folder-saved', job: 'j1', id: `${ID}.R1` }, 80, page);
    await new Promise((r) => setTimeout(r, 30));
    expect(await events()).toHaveLength(1);
  });

  it('records "downloaded" for each PDF a Downloads batch saved', async () => {
    const create = vi.fn(async () => ({ id: 51 }));
    const report = vi.fn(async () => {});
    Object.assign(env.chrome.tabs, { create, remove: vi.fn(async () => {}), sendMessage: report });
    Object.assign(env.chrome, { downloads: {
      download: async () => 1, search: async () => [{ id: 1, state: 'complete', mime: 'application/pdf' }],
      onChanged: { addListener() {}, removeListener() {} },
    } });
    const url = 'https://mc.example.org/synthetic-pdf';
    await send({ type: 'download-all', site: 'testj', items: [{ id: ID, url }], job: 'batch' }, 50);
    await until(() => create.mock.calls.length === 1);
    await send({ type: 'pdf-opened' }, 51, url);
    await until(() => report.mock.calls.length === 1);
    for (let i = 0; i < 100 && !(await events()).length; i++) await new Promise((r) => setTimeout(r, 5));
    expect(await events()).toEqual([`testj|${ID}|downloaded`]);
  });

  it('opens Audit for the ID right-clicked in an MC list, the Team tab, a popped-out panel and the docked panel', async () => {
    const create = vi.fn(async () => ({}));
    Object.assign(env.chrome.tabs, { create });
    const click = (env.chrome.contextMenus as unknown as { onClicked: unknown }).onClicked as { listeners: Array<(i: object, t?: object) => void> };
    const audit = async (info: object, tab?: object) => {
      click.listeners[0]!({ menuItemId: 'audit', ...info }, tab);
      await until(() => create.mock.calls.length > 0);
      const url = (create.mock.calls.pop() as unknown as [{ url: string }])[0].url;
      return url.slice(url.indexOf('audit.html'));
    };
    await send({ type: 'mid-context', id: 'TEST-26-03-9002.R1' }, 7, `${MC}?PARAMS=x`);
    expect(await audit({ pageUrl: `${MC}?PARAMS=x` }, { id: 7, index: 0 })).toBe('audit.html?id=TEST-26-03-9002&site=testj');
    const team = 'chrome-extension://test/team.html';
    await send({ type: 'mid-context', id: 'TEST-26-03-9003', site: null }, 70, team);
    expect(await audit({ pageUrl: team }, { id: 70, index: 1 })).toBe('audit.html?id=TEST-26-03-9003');
    const popped = 'chrome-extension://test/sidepanel.html?window=1';
    await send({ type: 'mid-context', id: 'TEST-26-03-9004', site: 'twoj' }, 71, popped);
    expect(await audit({ pageUrl: popped }, { id: 71, index: 2 })).toBe('audit.html?id=TEST-26-03-9004&site=twoj');
    // The docked panel has no tab of its own: Chrome names the window's MC tab.
    await send({ type: 'mid-context', id: 'TEST-26-03-9005', site: 'onej' });
    expect(await audit({ pageUrl: 'chrome-extension://test/sidepanel.html' }, { id: 7, index: 0 })).toBe('audit.html?id=TEST-26-03-9005&site=onej');
  });
});

