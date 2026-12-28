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
import { SHEET_ORIGINS, callScript, supportsSheet, type SheetConfig, type SheetRow, type SheetSource } from '../lib/sheetdb';
import { CURRENT_DESTINATION, ERASURE_HOLD, sheetSync } from '../lib/sheetsync';
import { applyEic, mergeFlags, mergeSeen, mergeVersion, seenUpdates, type SeenStore } from '../lib/model';
import { allManuscripts, clearDb, findByBaseId, sheetSources, importFrom, importRecords, once, openDb, prune as pruneDb, record, summariesFor, type ManuscriptRecord, type Observation } from '../lib/db';
import { observationFromVersion, observationsFromParse } from '../lib/dbobserve';
import { manuscriptKey } from '../lib/seen';
import { siteFromUrl } from '../parsers';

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
    // Right-click a manuscript ID (MID) on an MC page, in the side panel or the Team window: its audit page (lib/midhover.ts).
    chrome.contextMenus.create({
      id: MENU_AUDIT,
      title: 'Electric MC: Audit this manuscript',
      contexts: ['page', 'link', 'selection'],
      documentUrlPatterns: ['https://*.manuscriptcentral.com/*', chrome.runtime.getURL('*')],
    }, () => void chrome.runtime.lastError);
  });

  chrome.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === MENU_AUDIT) {
      bg(openAudit(info, tab));
      return;
    }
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
    { setZoom: (id, f) => chrome.tabs.setZoom(id, f), getZoomSettings: (id) => chrome.tabs.getZoomSettings(id), getZoom: (id) => chrome.tabs.getZoom(id) },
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
    if (msg.type === 'clear-all-data' || msg.type === 'sheet-configure' || msg.type === 'sheet-clear' || msg.type === 'sheet-test' || msg.type === 'sheet-send-all' || msg.type === 'sheet-pause' || msg.type === 'sheet-color') {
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
        case 'sheet-pause': action = sheet.setPaused(msg.paused, msg.destination); break;
        case 'sheet-color': action = sheet.setColor(msg.color, msg.destination); break;
      }
      action.then(reply, (e: unknown) => reply({ ok: false, error: String(e) }));
      return true;
    }
    if (msg.type === 'mid-summary') {
      const site = msg.site !== undefined ? msg.site : tabId !== undefined && !sender.url?.startsWith('chrome-extension:') ? siteFromUrl(sender.url ?? '') : null;
      openDb().then((db) => summariesFor(db, msg.ids.slice(0, 500), site)).then(reply, () => reply({}));
      return true;
    }
    if (msg.type === 'mid-context') {
      const fromPage = !sender.url?.startsWith('chrome-extension:');
      const site = msg.site !== undefined ? msg.site : fromPage ? siteFromUrl(sender.url ?? '') : null;
      // Kept under the tab (MC pages, Team, a popped-out panel) and the page's
      // address (the docked panel has no tab); openAudit takes the newer.
      const hit = { id: msg.id, site, at: Date.now() };
      if (tabId !== undefined && tabId >= 0) lastMid.set(tabId, hit);
      const page = sender.url?.split(/[?#]/, 1)[0];
      if (page) lastMid.set(page, hit);
      chrome.contextMenus.update(MENU_AUDIT, { title: msg.id ? `Electric MC: Audit ${msg.id}` : 'Electric MC: Audit this manuscript' }, () => void chrome.runtime.lastError);
      return false;
    }
    if (msg.type === 'word-count') {
      bg(observe([{ site: siteFromUrl(sender.url ?? ''), baseId: msg.id.replace(/\.R\d+$/, ''), id: msg.id, fields: { wordCount: { words: msg.words, withReferences: msg.withReferences, pages: msg.pages, countedAt: new Date().toISOString(), counter: chrome.runtime.getManifest().version } }, event: { kind: 'word-count', detail: { words: msg.words } } }]));
      return false;
    }
    if (msg.type === 'folder-saved') {
      // One file the savepdfs page wrote. A job forgotten by Clear all data (or unknown) records nothing.
      if (sender.url?.split(/[?#]/, 1)[0] === chrome.runtime.getURL('savepdfs.html')) bg(recordFolderSave(msg.job, msg.id, msg.last));
      return false;
    }
    if (msg.type === 'notes') {
      updateNotes(msg.m, msg.op).then(
        () => {
          reply({ ok: true });
          // Only a saved note goes into the history, and never its text; a
          // database failure is logged and doesn't touch the reply.
          if (msg.op.op === 'upsert') bg(observe([{ site: null, baseId: msg.m.replace(/\.R\d+$/, ''), id: msg.m, fields: {}, event: { kind: 'note' } }]));
        },
        (e: unknown) => reply({ error: String(e) }),
      );
      return true; // reply comes later
    }
    if (msg.type === 'download-all') {
      // Answer at once and report the result to the tab later: a batch can
      // take longer than the five minutes Chrome allows one message.
      reply({ started: true });
      void startDownloadAll(msg.items, (items) => downloadAll(items, msg.site), (result) => {
        const failed = new Set(result.failed);
        // Saving into a picked folder goes on in the savepdfs tab, which reports each file it wrote ('folder-saved').
        if (!result.error && !result.inTab) bg(observe(msg.items.filter((i) => !failed.has(i.id)).map((i) => ({ site: msg.site, baseId: i.id.replace(/\.R\d+$/, ''), id: i.id, fields: {}, event: { kind: 'downloaded' as const } }))));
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
      const site = siteFromUrl(sender.url ?? '');
      bg(rememberVersion(site, msg.baseId, msg.id, msg.ae, msg.status, msg.info));
      bg(observe([observationFromVersion(site, msg.baseId, msg.id, msg.ae, msg.status, msg.info)], msg.destination));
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

function downloadAll(list: { id: string; url: string }[], site: string | null = null): Promise<DownloadResult> {
  return runDownloadAll(list, {
    open: (url) => pdfTabs.open(url),
    folder: async () => (await downloadDir().catch(() => undefined))?.name,
    toFolder: (items) => handToFolder(items, chrome.storage.session, (job) => chrome.tabs.create({ url: chrome.runtime.getURL(`savepdfs.html?job=${job}`), active: true }), undefined, site),
    toDownloads: (items, note) => saveToDownloads(items, chrome.downloads, note),
    log: (level, event, data) => log({ level, source: 'background', event, data }),
  });
}

const MENU_TOGGLE = 'toggle-site';
const MENU_WEBSITE = 'website';
const MENU_AUDIT = 'audit';
/** The MID under the pointer at the last right-click, by tab (or extension page). */
const lastMid = new Map<number | string, { id: string | null; site: string | null; at: number }>();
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
    const before = set && all[set.id];
    if (set && (!before || before.recommendation !== set.recommendation || before.kind !== set.kind)) {
      bg(observe([{ site: set.site, baseId: set.baseId, id: set.id, fields: { title: set.title }, event: { kind: set.kind === 'decision' ? 'decided' : 'recommended', detail: { choice: set.recommendation } } }]));
    }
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
    bg(dbTask(async (db) => {
      const n = await pruneDb(db, new Date(Date.now() - 730 * 86_400_000).toISOString());
      if (n) await log({ level: 'info', source: 'background', event: 'pruned old manuscript records', data: { dropped: n } });
    }));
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
function rememberVersion(site: string | null, baseId: string, id: string, ae?: string, status?: string, info?: VersionInfo): Promise<void> {
  if (!ae && !status && !info) return Promise.resolve();
  return serial(async () => {
    const seen = ((await chrome.storage.local.get(KEY.seen))[KEY.seen] as SeenStore | undefined) ?? {};
    const next = mergeVersion(seen, site, baseId, id, new Date().toISOString(), ae, status, info);
    if (!next) return;
    await chrome.storage.local.set({ [KEY.seen]: next });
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
  bg(observe(observationsFromParse(r, sheetExtras), destination));
  const updates = seenUpdates(r);
  if (!updates.length) return Promise.resolve();
  return serial(async () => {
    const seen = ((await chrome.storage.local.get(KEY.seen))[KEY.seen] as SeenStore | undefined) ?? {};
    const next = mergeSeen(seen, updates, r.site, r.pageType, new Date().toISOString());
    await chrome.storage.local.set({ [KEY.seen]: next });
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
        await chrome.storage.session.remove(Object.keys(session).filter((key) => key.startsWith('tab:') || key.startsWith('dljob:') || key.startsWith('dlrec:')));
      }),
      forgetKeys(), forgetTeamFile(), forgetDownloadDir(),
      // Behind every earlier database write, without the Seen import, and a
      // failure fails the erasure (it stays pending and the Sheet stays held).
      drained.then(() => dbQueue(async () => {
        await clearDb(await openDb());
        dbChanged();
      })),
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
  return sheet.sendAll(await storedSources(), destination);
}


// ---- The manuscript database (lib/db.ts) ----

const dbQueue = makeQueue();

/** One database task at a time; a failure is logged, never thrown at the caller. */
function dbTask(fn: (db: IDBDatabase) => Promise<unknown>): Promise<void> {
  return dbQueue(async () => {
    try {
      const db = await openDb();
      await migrateOnce(db);
      await fn(db);
    } catch (e) {
      await log({ level: 'error', source: 'background', event: 'manuscript database', data: String(e) });
    }
  });
}

/**
 * Observations and events, unless local data is being cleared. Then the PIF
 * Sheet rows of the manuscripts they touched are queued, built from the
 * database (developer mode, Sheet set up for `destination`).
 */
function observe(obs: Observation[], destination: string | null | undefined | typeof CURRENT_DESTINATION = CURRENT_DESTINATION): Promise<void> {
  if (!obs.length || clearing) return Promise.resolve();
  const done = dbTask(async (db) => {
    await record(db, obs);
    dbChanged();
  });
  // Outside the database queue: building the rows reads the database through it.
  bg(done.then(() => sheet.queue(destination, () => storedSources(obs))));
  return done;
}

/** Tell open extension pages (the Seen tab) that the database changed, after the commit. */
function dbChanged(): void {
  try {
    void chrome.runtime.sendMessage({ type: 'db-changed' } satisfies Msg).catch(() => undefined);
  } catch {
    /* no page open */
  }
}

let migrated = false;
/** Copy Seen and To EIC into the database, once per database. */
async function migrateOnce(db: IDBDatabase): Promise<void> {
  if (migrated) return;
  migrated = true;
  let imported = 0;
  await once(db, 'import-seen', async () => {
    const got = await chrome.storage.local.get([KEY.seen, KEY.eic]);
    const { records, events } = importFrom((got[KEY.seen] as SeenStore | undefined) ?? {}, (got[KEY.eic] as Record<string, EicItem> | undefined) ?? {});
    await importRecords(db, records, events);
    imported = records.length;
  });
  if (imported) await log({ level: 'info', source: 'background', event: 'manuscript database: Seen imported', data: { manuscripts: imported } });
}

const MID_IN_TEXT = /[A-Z][A-Z0-9]{1,15}(?:-[A-Z]{1,6})?-\d{2,4}(?:-\d{2})?-\d{3,6}(?:\.R\d{1,2})?/;

/** The Audit right-click item: the MID right-clicked, else a selected MID, else the manuscript on the page, else every manuscript. */
async function openAudit(info: chrome.contextMenus.OnClickData, tab?: chrome.tabs.Tab): Promise<void> {
  const fromExtension = info.pageUrl?.startsWith('chrome-extension:') ?? false;
  const page = info.pageUrl?.split(/[?#]/, 1)[0];
  const hits = [tab?.id !== undefined && tab.id >= 0 ? lastMid.get(tab.id) : undefined, page ? lastMid.get(page) : undefined]
    .filter((h): h is NonNullable<typeof h> => !!h && Date.now() - h.at < 30_000)
    .sort((a, b) => b.at - a.at);
  let id = hits[0]?.id ?? null;
  let site: string | null = hits[0]?.site ?? null;
  if (!id && info.selectionText) {
    id = MID_IN_TEXT.exec(info.selectionText)?.[0] ?? null;
    site = fromExtension ? null : siteFromUrl(info.pageUrl ?? '');
  }
  if (!id && !fromExtension && tab?.id !== undefined && tab.id >= 0) {
    const state = (await chrome.storage.session.get(KEY.tab(tab.id)))[KEY.tab(tab.id)] as { result?: ParseResult } | undefined;
    id = state?.result?.manuscript?.id ?? null;
    site = state?.result?.site ?? null;
  }
  // With the journal unknown, the page shows every journal that has the ID, each on its own.
  const q = id ? `?id=${encodeURIComponent(id.replace(/\.R\d+$/, ''))}${site ? `&site=${encodeURIComponent(site)}` : ''}` : '';
  const next = !fromExtension && tab?.index !== undefined ? { index: tab.index + 1 } : {};
  await chrome.tabs.create({ url: chrome.runtime.getURL(`audit.html${q}`), ...next });
}

/**
 * PIF Sheet sources (records and latest actions) after prior observations
 * commit: for these observations' manuscripts (a siteless one: every journal
 * with its ID), or every manuscript. A failed read queues nothing.
 */
function storedSources(obs?: Observation[]): Promise<SheetSource[]> {
  return dbQueue(async () => {
    const db = await openDb();
    let recs: ManuscriptRecord[];
    if (obs) {
      const wanted = new Set(obs.map((o) => manuscriptKey(o.site, o.baseId)));
      const anySite = new Set(obs.filter((o) => !o.site).map((o) => o.baseId));
      const found = (await Promise.all([...new Set(obs.map((o) => o.baseId))].map((id) => findByBaseId(db, id)))).flat();
      recs = found.filter((r) => anySite.has(r.baseId) || wanted.has(manuscriptKey(r.site, r.baseId)));
    } else recs = await allManuscripts(db);
    return sheetSources(db, recs);
  }).catch(() => []);
}

/** A file saved into the picked folder: one `downloaded` event, if its job is still known. */
async function recordFolderSave(job: string, id: string | null, last?: boolean): Promise<void> {
  const key = `dlrec:${job}`;
  const got = (await chrome.storage.session.get(key))[key] as { site: string | null } | undefined;
  if (!got) return;
  if (id) await observe([{ site: got.site, baseId: id.replace(/\.R\d+$/, ''), id, fields: {}, event: { kind: 'downloaded' } }]);
  if (last) await chrome.storage.session.remove(key);
}
