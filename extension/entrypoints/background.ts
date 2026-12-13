// Background service worker: keeps the latest parse for each tab, the debug
// log (and the live log file in test builds), the "seen manuscripts" index,
// and what content scripts learn (roles, identity, flags, AE loads, the To
// EIC list). All storage writes go through one queue so tabs can't drop each
// other's updates.

import { pageAfterInstall } from '../lib/whatsnew';
import { forgetKeys } from '../lib/notesClient';
import { forgetTeamFile } from '../lib/teamStore';
import { downloadDir, forgetDownloadDir } from '../lib/downloaddir';
import { WEBSITE_URL } from '../lib/releasefeed';
import { runDownloadAll, saveToDownloads, startDownloadAll, handToFolder } from '../lib/savepdfs';
import { PdfTabs } from '../lib/pdftabs';
import type { DownloadResult } from '../lib/bulkdownload';
import { defineBackground } from 'wxt/utils/define-background';
import { appendCapped, type LogEntry } from '../lib/log';
import { PdfZoom } from '../lib/pdfzoom';
import { KEY, LOCAL_DATA_KEYS, SETTINGS_AREA, getSettings, isEnabledFor, panelEnabledFor, panelOptionsFor, setHostEnabled, type Msg, type SeenManuscript } from '../lib/messages';
import type { VersionInfo } from '../lib/milestones';
import { pruneSeen } from '../lib/seen';
import { closeLiveLog, liveLog, liveLogPage } from '../lib/livelog';
import { sampleDue } from '../lib/pagesample';
import { applyProbes, type ProbeResults, type ProbeStore } from '../lib/probes';
import { makeQueue } from '../lib/queue';
import { AFTER_POPUP_MS, PopupTabs, setBackPages } from '../lib/backcache';
import { addRoles, type KnownRoles, type Role } from '../lib/roles';
import type { EicItem } from '../lib/recommend';
import type { AeLoad, AeLoadEntry } from '../lib/aeload';
import type { ParseResult } from '../parsers/types';
import type { McIdentity } from '../lib/identity';
import { applyNoteOpToStore, migrateNotes, needsMigration, nowS, type NoteOp, type NotesStore } from '../lib/notes';
import { bg, isWorkerGone } from '../lib/worker';
import { SHEET_ORIGINS, callScript, supportsSheet, type SheetConfig, type SheetRow } from '../lib/sheetdb';
import { ERASURE_HOLD, sheetSync } from '../lib/sheetsync';
import { applyEic, mergeFlags, mergeSeen, mergeVersion, seenUpdates, type SeenStore } from '../lib/model';

const BADGE: Record<string, string> = {
  login: 'LOG',
  'main-menu': 'MENU',
  'role-center': 'CTR',
  'queue-list': 'LIST',
  manuscript: 'MS',
  popup: 'POP',
  unknown: '?',
};

export default defineBackground(() => {
  // Anything else left uncaught at an update: drop it the same way.
  self.addEventListener('unhandledrejection', (e) => {
    if (isWorkerGone(e.reason)) e.preventDefault();
  });
  chrome.sidePanel.setPanelBehavior({ openPanelOnActionClick: true }).catch(() => {});
  // No window-wide panel: refreshTab gives each MC tab its own, so other
  // sites never show it.
  chrome.sidePanel.setOptions({ enabled: false }).catch(() => {});
  // No alarms permission, so old data is pruned when the worker starts, at most daily.
  bg(pruneOld());
  bg(chrome.tabs.query({}).then((tabs) => tabs.forEach((t) => t.id !== undefined && bg(refreshTab(t.id)))));

  chrome.runtime.onInstalled.addListener((d) => {
    bg(log({ level: 'info', source: 'background', event: 'installed', data: { reason: d.reason, version: chrome.runtime.getManifest().version } }));
    // The Welcome page on first install; What's New after an update that crosses a major release (lib/whatsnew.ts).
    const page = pageAfterInstall(d.reason, d.previousVersion, chrome.runtime.getManifest().version);
    if (page) bg(chrome.tabs.create({ url: chrome.runtime.getURL(page) }).then(() => {}));
    // Right-click the toolbar icon to switch the extension off or on for this site.
    chrome.contextMenus.create({ id: MENU_TOGGLE, title: 'Turn off on this site', contexts: ['action'] }, () => void chrome.runtime.lastError);
    chrome.contextMenus.create({ id: MENU_WEBSITE, title: 'View E-MC website', contexts: ['action'] }, () => void chrome.runtime.lastError);
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU_WEBSITE) {
      bg(chrome.tabs.create({ url: `${WEBSITE_URL}/` }).then(() => {}));
      return;
    }
    if (info.menuItemId !== MENU_TOGGLE || !tab?.url) return;
    bg((async () => {
      const host = new URL(tab.url!).hostname;
      const enabled = isEnabledFor(await getSettings(), tab.url);
      await setHostEnabled(host, !enabled);
      await log({ level: 'info', source: 'background', event: enabled ? 'turned off for site' : 'turned on for site', data: host });
    })());
  });

  // Keep the icon (brown on, grey off) and the menu label in step with the current tab.
  chrome.tabs.onActivated.addListener(({ tabId }) => bg(refreshTab(tabId)));
  chrome.tabs.onUpdated.addListener((tabId, change) => {
    if (change.url || change.status === 'complete') bg(refreshTab(tabId));
  });
  // Back's cache rule (lib/backcache.ts) leaves popups and their openers alone.
  const popupTabs = new PopupTabs();
  const syncBackPages = () => bg(getSettings().then((s) => setBackPages(s.backPages, popupTabs.excluded(Date.now()))).catch(() => {}));
  syncBackPages();
  // Download all: a window MC opens from one of its tabs joins that tab's group.
  chrome.tabs.onCreated.addListener((t) => pdfTabs.created(t));
  chrome.tabs.onCreated.addListener((tab) => {
    if (tab.id === undefined) return;
    const id = tab.id;
    bg((async () => {
      const win = await chrome.windows.get(tab.windowId).catch(() => null);
      if (tab.openerTabId === undefined && win?.type !== 'popup') return;
      popupTabs.opened(id, tab.openerTabId);
      syncBackPages();
    })());
  });
  chrome.tabs.onRemoved.addListener((id) => {
    if (!popupTabs.closed(id, Date.now())) return;
    syncBackPages();
    // Let the opener back in once MC has reloaded it.
    setTimeout(syncBackPages, AFTER_POPUP_MS + 1000);
  });
  chrome.storage.onChanged.addListener((ch, area) => {
    if (area === SETTINGS_AREA && ch[KEY.settings]) {
      syncBackPages();
      if (!(ch[KEY.settings]!.newValue as { developer?: boolean } | undefined)?.developer) closeLiveLog();
      bg(chrome.tabs.query({}).then((tabs) => tabs.forEach((t) => t.id !== undefined && bg(refreshTab(t.id)))));
    }
  });

  const pdfZoom = new PdfZoom(
    { setZoom: (id, f) => chrome.tabs.setZoom(id, f), getZoomSettings: (id) => chrome.tabs.getZoomSettings(id) },
    Date.now,
    (event, data) => bg(log({ level: 'info', source: 'background', event, data })),
  );
  chrome.tabs.onZoomChange.addListener((z) => pdfZoom.changed(z));
  chrome.tabs.onRemoved.addListener((id) => pdfZoom.closed(id));
  chrome.runtime.onMessage.addListener((msg: Msg, sender, reply) => {
    const tabId = sender.tab?.id;
    // An accepted batch still owns these tabs. Its PDF notification only
    // releases an in-memory wait, including while local data is being cleared.
    if (msg.type === 'pdf-opened' && tabId !== undefined && pdfTabs.pdfOpened(tabId, sender.url ?? sender.tab?.url)) return false;
    if (clearing && msg.type !== 'clear-all-data') {
      reply({ ok: false, error: 'Clearing local data. Try again when it finishes.' });
      return false;
    }
    if (msg.type === 'clear-all-data' || msg.type === 'sheet-configure' || msg.type === 'sheet-clear' || msg.type === 'sheet-test' || msg.type === 'sheet-send-all') {
      if (sender.url?.split(/[?#]/, 1)[0] !== chrome.runtime.getURL('sidepanel.html')) {
        reply({ ok: false, error: 'Open the extension side panel to use this control' });
        return false;
      }
      let action: Promise<unknown>;
      switch (msg.type) {
        case 'clear-all-data': action = clearAllData().then(() => ({ ok: true })); break;
        case 'sheet-clear': action = sheet.clear().then(() => ({ ok: true })); break;
        case 'sheet-configure': action = sheet.configure(msg.webAppUrl, msg.token, msg.confirmation, msg.previous); break;
        case 'sheet-test': action = sheet.test(msg.destination); break;
        case 'sheet-send-all': action = sheetSendAll(msg.destination); break;
      }
      action.then(reply, (e: unknown) => reply({ ok: false, error: String(e) }));
      return true;
    }
    if (msg.type === 'notes') {
      updateNotes(msg.m, msg.op).then(
        () => reply({ ok: true }),
        (e: unknown) => reply({ error: String(e) }),
      );
      return true; // reply comes later
    }
    if (msg.type === 'download-all') {
      // Answer at once and report the result to the tab later: a batch can
      // take longer than the five minutes Chrome allows one message.
      reply({ started: true });
      void startDownloadAll(msg.items, downloadAll, (result) => {
        if (tabId !== undefined) chrome.tabs.sendMessage(tabId, { type: 'download-all-done', job: msg.job, result } satisfies Msg, { frameId: sender.frameId ?? 0 }).catch(() => {});
      });
      return false;
    }
    if (msg.type === 'parsed' && tabId !== undefined) {
      const parse = onParsed(tabId, msg.result, msg.reason, msg.title, msg.sheet, msg.destination);
      pendingParses.add(parse);
      bg(parse.finally(() => { pendingParses.delete(parse); }));
    } else if (msg.type === 'roles') {
      bg(rememberRoles(msg.site, msg.roles));
    } else if (msg.type === 'identity') {
      bg(rememberIdentity(msg.site, msg.identity));
    } else if (msg.type === 'eic') {
      bg(updateEic(msg.set, msg.remove));
    } else if (msg.type === 'flags') {
      bg(rememberFlags(msg.journal, msg.map));
    } else if (msg.type === 'version-info') {
      bg(rememberVersion(msg.baseId, msg.id, msg.ae, msg.status, msg.info, msg.destination));
    } else if (msg.type === 'ae-load') {
      bg(rememberAeLoad(msg.journal, msg.entries));
    } else if (msg.type === 'pdf-opened' && tabId !== undefined) {
      bg(getSettings().then((s) => pdfZoom.opened(tabId, s.pdfZoom)));
    } else if (msg.type === 'probes') {
      bg(rememberProbes(msg.page, msg.results));
    } else if (msg.type === 'page-sample') {
      bg(savePageSample(msg.name, msg.url, msg.html));
    } else if (msg.type === 'disabled' && tabId !== undefined) {
      bg(chrome.storage.session.remove(KEY.tab(tabId)));
    } else if (msg.type === 'log') {
      if (msg.level === 'debug' || msg.level === 'info') {
        bg(getSettings().then((s) => {
          if (s.developer) bg(log({ level: msg.level, source: sender.tab ? 'content' : 'sidepanel', event: msg.event, tabId, data: msg.data }));
        }));
        return false;
      }
      bg(log({ level: msg.level, source: sender.tab ? 'content' : 'sidepanel', event: msg.event, tabId, data: msg.data }));
    }
    return false;
  });

  chrome.tabs.onRemoved.addListener((tabId) => {
    bg(chrome.storage.session.remove(KEY.tab(tabId)));
  });
});

/**
 * "Download all submissions": into Downloads from here, one after another;
 * into a folder picked in Settings through the bundled savepdfs page,
 * which alone can write there (lib/savepdfs.ts).
 */
const pdfTabs = new PdfTabs({ create: (o) => chrome.tabs.create(o), remove: (id) => chrome.tabs.remove(id) });

function downloadAll(list: { id: string; url: string }[]): Promise<DownloadResult> {
  return runDownloadAll(list, {
    open: (url) => pdfTabs.open(url),
    folder: async () => (await downloadDir().catch(() => undefined))?.name,
    toFolder: (items) => handToFolder(items, chrome.storage.session, (job) => chrome.tabs.create({ url: chrome.runtime.getURL(`savepdfs.html?job=${job}`), active: true })),
    toDownloads: (items, note) => saveToDownloads(items, chrome.downloads, note),
    log: (level, event, data) => log({ level, source: 'background', event, data }),
  });
}

const MENU_TOGGLE = 'toggle-site';
const MENU_WEBSITE = 'website';
const ICON = (dir: string) => ({ 16: `${dir}/16.png`, 32: `${dir}/32.png`, 48: `${dir}/48.png`, 128: `${dir}/128.png` });

/** Add roles seen on a site; roles are never forgotten (except by Clear all data). */
function rememberRoles(site: string, roles: Role[]): Promise<void> {
  return serial(async () => {
    const all = ((await chrome.storage.local.get(KEY.roles))[KEY.roles] as Record<string, KnownRoles> | undefined) ?? {};
    const next = addRoles(all[site] ?? {}, roles, new Date().toISOString().slice(0, 10));
    if (Object.keys(next).length === Object.keys(all[site] ?? {}).length) return;
    await chrome.storage.local.set({ [KEY.roles]: { ...all, [site]: next } });
    await log({ level: 'info', source: 'background', event: 'roles learned', data: { site, roles: Object.keys(next) } });
  });
}

/** Who is logged in on a site; the latest page wins (people switch accounts). */
function rememberIdentity(site: string, identity: McIdentity): Promise<void> {
  return serial(async () => {
    const all = ((await chrome.storage.local.get(KEY.identity))[KEY.identity] as Record<string, McIdentity> | undefined) ?? {};
    if (JSON.stringify(all[site]) === JSON.stringify(identity)) return;
    await chrome.storage.local.set({ [KEY.identity]: { ...all, [site]: identity } });
    // Notes from before 0.0.40 had no author: they become this person's.
    const notes = (await chrome.storage.local.get(KEY.notes))[KEY.notes];
    if (needsMigration(notes)) {
      const { displayName } = await getSettings();
      const author = displayName.trim() || [identity.firstName, identity.lastName].filter(Boolean).join(' ') || identity.email;
      await chrome.storage.local.set({ [KEY.notes]: migrateNotes(notes, { email: identity.email, author }, nowS()) });
      await log({ level: 'info', source: 'background', event: 'notes migrated to authored notes' });
    }
  });
}

/** Merge flag labels learned from a Flag This Manuscript panel (lib/flags.ts). */
function rememberFlags(journal: string, map: Record<string, string>): Promise<void> {
  return serial(async () => {
    const all = ((await chrome.storage.local.get(KEY.flags))[KEY.flags] as Record<string, Record<string, string>> | undefined) ?? {};
    const next = mergeFlags(all, journal, map);
    if (next) await chrome.storage.local.set({ [KEY.flags]: next });
  });
}

/** Add or update one To EIC item, or remove one. */
function updateEic(set?: EicItem, remove?: string): Promise<void> {
  return serial(async () => {
    const all = ((await chrome.storage.local.get(KEY.eic))[KEY.eic] as Record<string, EicItem> | undefined) ?? {};
    const next = applyEic(all, set, remove);
    if (next) await chrome.storage.local.set({ [KEY.eic]: next });
  });
}

/** One change to a manuscript's notes, in the storage queue (lib/notes.ts NoteOp). */
function updateNotes(m: string, op: NoteOp): Promise<void> {
  return serial(async () => {
    const all = ((await chrome.storage.local.get(KEY.notes))[KEY.notes] as NotesStore | undefined) ?? {};
    await chrome.storage.local.set({ [KEY.notes]: applyNoteOpToStore(all, m, op) });
  });
}

/** Drop manuscripts not viewed in two years, and their notes. At most once a day. */
function pruneOld(): Promise<void> {
  return serial(async () => {
    const got = await chrome.storage.local.get([KEY.seen, KEY.notes, KEY.lastPrune]);
    const last = got[KEY.lastPrune] as number | undefined;
    if (last && Date.now() - last < 86_400_000) return;
    const r = pruneSeen(
      (got[KEY.seen] as Record<string, SeenManuscript> | undefined) ?? {},
      (got[KEY.notes] as Record<string, unknown> | undefined) ?? {},
      new Date(),
    );
    await chrome.storage.local.set({ ...(r.dropped ? { [KEY.seen]: r.seen, [KEY.notes]: r.notes } : {}), [KEY.lastPrune]: Date.now() });
    // To EIC items normally leave when the EIC acts; drop any left after two years too.
    const eic = ((await chrome.storage.local.get(KEY.eic))[KEY.eic] as Record<string, EicItem> | undefined) ?? {};
    const cutoff = new Date(Date.now() - 730 * 86_400_000).toISOString().slice(0, 10);
    const keep = Object.fromEntries(Object.entries(eic).filter(([, m]) => m.seen >= cutoff));
    if (Object.keys(keep).length !== Object.keys(eic).length) await chrome.storage.local.set({ [KEY.eic]: keep });
    if (r.dropped) await log({ level: 'info', source: 'background', event: 'pruned old manuscripts', data: { dropped: r.dropped } });
  });
}

async function refreshTab(tabId: number) {
  const tab = await chrome.tabs.get(tabId).catch(() => undefined);
  if (!tab) return;
  const onMc = panelEnabledFor(tab.url);
  // Every tab is set each time, so nothing depends on remembering what was
  // set before an extension reload (0.0.35).
  await chrome.sidePanel.setOptions({ tabId, ...panelOptionsFor(tab.url) }).catch(() => {});
  const enabled = isEnabledFor(await getSettings(), tab.url);
  // setIcon reports a vanished tab through runtime.lastError even when its
  // promise is caught, so it gets a callback that reads the error.
  await new Promise<void>((done) =>
    chrome.action.setIcon({ tabId, path: ICON(onMc && !enabled ? 'icon-off' : 'icon') }, () => {
      void chrome.runtime.lastError;
      done();
    }),
  );
  if (onMc && !enabled) await chrome.action.setBadgeText({ tabId, text: 'OFF' }).catch(() => {});
  if (tab.active) {
    chrome.contextMenus.update(MENU_TOGGLE, { title: enabled ? 'Turn off on this site' : 'Turn on for this site', enabled: onMc }, () => void chrome.runtime.lastError);
  }
}

async function onParsed(tabId: number, result: ParseResult, reason: string, title: string | null, sheetExtras?: { abstract?: string; keywords?: string }, destination?: string | null) {
  await chrome.storage.session.set({ [KEY.tab(tabId)]: { result, reason, title, at: Date.now() } });
  const { developer } = await getSettings();
  const level = result.pageType === 'unknown' || result.warnings.length ? 'warn' : 'info';
  // Outside developer mode, log only problems, and only their summary.
  if (developer) await log({ level, source: 'content', event: `parsed (${reason})`, tabId, data: result });
  else if (level === 'warn') await log({ level, source: 'content', event: 'parse problem', tabId, data: { pageType: result.pageType, warnings: result.warnings, fingerprint: result.fingerprint } });
  // The tab can be gone by now (closed, or a prerendered page that was never shown).
  await chrome.action.setBadgeText({ tabId, text: developer ? BADGE[result.pageType] ?? '?' : '' }).catch(() => {});
  await chrome.action.setBadgeBackgroundColor({ tabId, color: level === 'warn' ? '#b45309' : '#2563eb' }).catch(() => {});
  await remember(result, sheetExtras, destination);
}

/** AE (and status) of an earlier version, looked up by the content script. */
function rememberVersion(baseId: string, id: string, ae?: string, status?: string, info?: VersionInfo, destination?: string | null): Promise<void> {
  if (!ae && !status && !info) return Promise.resolve();
  return serial(async () => {
    const seen = ((await chrome.storage.local.get(KEY.seen))[KEY.seen] as SeenStore | undefined) ?? {};
    const next = mergeVersion(seen, baseId, id, new Date().toISOString(), ae, status, info);
    if (!next) return;
    await chrome.storage.local.set({ [KEY.seen]: next });
    bg(sheet.queue([baseId], next, undefined, destination));
  });
}

/** The latest AE workloads for one journal; each reading replaces the last. */
function rememberAeLoad(journal: string, entries: AeLoadEntry[]): Promise<void> {
  return serial(async () => {
    const got = await chrome.storage.local.get(KEY.aeLoad);
    const all = (got[KEY.aeLoad] as Record<string, AeLoad> | undefined) ?? {};
    all[journal] = { at: new Date().toISOString(), journal, entries };
    await chrome.storage.local.set({ [KEY.aeLoad]: all });
  });
}


// Storage writes are serialized so concurrent tabs don't drop each other's
// entries. The log has its own queue, so data tasks can log (lib/queue.ts).
const serial = makeQueue();
const logQueue = makeQueue();

function log(e: Omit<LogEntry, 'ts'>): Promise<void> {
  const entry: LogEntry = { ts: new Date().toISOString(), ...e };
  return logQueue(async () => {
    const got = await chrome.storage.local.get(KEY.log);
    const list = (got[KEY.log] as LogEntry[] | undefined) ?? [];
    await chrome.storage.local.set({ [KEY.log]: appendCapped(list, entry) });
    // Developer mode in a test build: also append it to the live log file.
    if (liveLogAllowed() && (await getSettings()).developer) liveLog(entry);
  });
}

/** Count one page load's probe results; log when MC seems to have changed a page, or changed it back. */
function rememberProbes(page: string, results: ProbeResults): Promise<void> {
  return serial(async () => {
    const store = ((await chrome.storage.local.get(KEY.probes))[KEY.probes] as ProbeStore | undefined) ?? {};
    const next = applyProbes(store, page, results);
    await chrome.storage.local.set({ [KEY.probes]: next.store });
    for (const probe of next.broke) bg(log({ level: 'warn', source: 'background', event: 'MC changed', data: { page, probe } }));
    for (const probe of next.recovered) bg(log({ level: 'info', source: 'background', event: 'MC page part back', data: { page, probe } }));
  });
}

/** A weekly page sample to the live-log helper, in a test build in developer mode (lib/pagesample.ts). */
function savePageSample(name: string, url: string, html: string): Promise<void> {
  return serial(async () => {
    if (!liveLogAllowed() || !(await getSettings()).developer) return;
    const last = (await chrome.storage.local.get(KEY.pageSamples))[KEY.pageSamples] as Record<string, number> | undefined;
    const now = Date.now();
    if (!sampleDue(last, name, now)) return;
    if (!liveLogPage({ name, url, html })) return;
    await chrome.storage.local.set({ [KEY.pageSamples]: { ...last, [name]: now } });
    bg(log({ level: 'debug', source: 'background', event: 'page sample saved', data: { name } }));
  });
}

/** Test builds only: the Web Store build has no nativeMessaging permission. */
function liveLogAllowed(): boolean {
  return chrome.runtime.getManifest().permissions?.includes('nativeMessaging') ?? false;
}

function remember(r: ParseResult, sheetExtras?: { abstract?: string; keywords?: string }, destination?: string | null): Promise<void> {
  const updates = seenUpdates(r);
  if (!updates.length) return Promise.resolve();
  return serial(async () => {
    const seen = ((await chrome.storage.local.get(KEY.seen))[KEY.seen] as SeenStore | undefined) ?? {};
    const next = mergeSeen(seen, updates, r.site, r.pageType, new Date().toISOString());
    await chrome.storage.local.set({ [KEY.seen]: next });
    bg(sheet.queue(updates.map((u) => u.baseId), next, r.manuscript && { ...r.manuscript, ...sheetExtras }, destination));
  });
}

// The manuscript database Sheet (developer mode, lib/sheetdb.ts, lib/sheetsync.ts).
const sheet = sheetSync({
  load: async () => {
    const got = await chrome.storage.local.get([KEY.sheetDb, KEY.sheetPending]);
    return { cfg: got[KEY.sheetDb] as SheetConfig | undefined, pending: (got[KEY.sheetPending] as Record<string, SheetRow> | undefined) ?? {} };
  },
  savePending: (p) => chrome.storage.local.set({ [KEY.sheetPending]: p }),
  saveCfg: (cfg) => chrome.storage.local.set({ [KEY.sheetDb]: cfg }),
  replaceConnection: (cfg) => chrome.storage.local.set({ [KEY.sheetDb]: cfg, [KEY.sheetPending]: {}, [KEY.sheetDestination]: cfg.destination }),
  clearConnection: () => chrome.storage.local.remove([KEY.sheetDb, KEY.sheetPending, KEY.sheetDestination]),
  allowed: () => chrome.permissions.contains({ origins: SHEET_ORIGINS }).catch(() => false),
  erasurePending: async () => !!(await chrome.storage.local.get(KEY.clearPending))[KEY.clearPending],
  call: (cfg, rows) => clearing ? Promise.resolve({ ok: false, error: ERASURE_HOLD }) : callScript(cfg, rows),
  now: () => new Date().toISOString(),
  developer: async () => supportsSheet() && (await getSettings()).developer,
  version: chrome.runtime.getManifest().version,
  log: (level, data) => log({ level, source: 'background', event: 'sheet sync', data }),
  setTimer: (fn, ms) => setTimeout(fn, ms),
  clearTimer: (t) => clearTimeout(t as ReturnType<typeof setTimeout>),
});

const pendingParses = new Set<Promise<void>>();
let clearing: Promise<void> | undefined;

/** Finish a confirmed erasure after the panel closes. Only a new confirmation can retry it. */
function clearAllData(): Promise<void> {
  clearing ??= (async () => {
    await chrome.storage.local.set({ [KEY.clearPending]: true });
    const sheetKeys: string[] = [KEY.sheetDb, KEY.sheetPending, KEY.sheetDestination];
    // A parse can still be awaiting its badge before it writes Seen or a tab record.
    const drained = Promise.allSettled([...pendingParses]);
    const results = await Promise.allSettled([
      sheet.clear(),
      drained.then(() => serial(() => chrome.storage.local.remove(LOCAL_DATA_KEYS.filter((key) => !sheetKeys.includes(key) && key !== KEY.log)))),
      drained.then(async () => {
        const session = await chrome.storage.session.get(null);
        await chrome.storage.session.remove(Object.keys(session).filter((key) => key.startsWith('tab:') || key.startsWith('dljob:')));
      }),
      forgetKeys(), forgetTeamFile(), forgetDownloadDir(),
    ]);
    // A finishing Sheet request may have logged its result while the other stores cleared.
    await logQueue(() => chrome.storage.local.remove(KEY.log));
    const failure = results.find((r) => r.status === 'rejected');
    if (failure) throw failure.reason;
    await chrome.storage.local.remove(KEY.clearPending);
  })().finally(() => { clearing = undefined; });
  return clearing;
}

async function sheetSendAll(destination?: string) {
  const seen = ((await chrome.storage.local.get(KEY.seen))[KEY.seen] as SeenStore | undefined) ?? {};
  return sheet.sendAll(seen, destination);
}

