// Content script for every Manuscript Central page. It parses the page,
// rewrites the title, helps password managers on the login page, reports to
// the background, and (optionally) shows a small debug badge. It re-parses
// when MC changes the page in place. Nothing runs on sites switched off.

import { defineContentScript } from 'wxt/utils/define-content-script';
import { supportsSheet } from '../lib/sheetdb';
import { openManuscript, singleResultAction, takePending } from '../lib/search';
import { annotateLogin, findLoginFields, pictureAccountLinks, watchForAutofill } from '../lib/login';
import { coChairLanding, watchLoginSubmit } from '../lib/landing';
import { decisionLettersIn } from '../lib/milestones';
import { toast } from '../lib/ui';
import { KEY, SETTINGS_AREA, getSettings, isEnabledFor, type CaptureReply, type Msg, type Settings } from '../lib/messages';
import { TitleKeeper, titleFor } from '../lib/title';
import { parsePage } from '../parsers';
import type { ParseResult } from '../parsers/types';
import { pageClick } from '../lib/click';
import { watchFileAttach } from '../lib/attach';
import { watchRadioRows } from '../lib/radiorow';
import { findSearchToggle, keepaliveDue, sendKeepalive } from '../lib/keepalive';
import { RESTART_EVENT, RESTARTED_ATTR } from '../lib/pagetimer';
import { watchRecommendations } from '../lib/advance';
import { watchMissingChoice } from '../lib/needchoice';
import { watchAuthorComments } from '../lib/authorcomment';
import { describePage, watchClicks, watchRequests } from '../lib/devtrace';
import { abstractAndKeywords } from '../parsers/extract';
import { showPdfWordCount } from '../lib/pdfcount';
import { currentPage } from '../lib/mcpage';
import { clickBus } from '../lib/clickbus';
import { deliverStored, featuresOff, runFeatures, startFeatures, watchedKeys, type Feature, type PageContext } from '../lib/features/feature';
import { versionHistory } from '../lib/features/versions';
import { aeAssignMenu } from '../lib/features/aemenu';
import { cancelRun } from '../lib/onebutton';
import { oneButtonReject } from '../lib/features/onebutton';
import { eicList } from '../lib/features/eic';
import { flagLabels } from '../lib/features/flags';
import { pageLook } from '../lib/features/look';
import { midCards } from '../lib/features/midcards';
import { searchFocus } from '../lib/features/searchfocus';
import { autoAdvance } from '../lib/features/advance';
import { backLinkExperiment } from '../lib/features/backexp';
import { queueMarks } from '../lib/features/queuemarks';
import { downloadAllSubmissions } from '../lib/features/downloadall';
import { recordIdentity, recordRoles } from '../lib/features/recorders';
import { runProbes } from '../lib/probes';
import { sampleDue, snapshotHtml } from '../lib/pagesample';

export default defineContentScript({
  matches: ['https://*.manuscriptcentral.com/*'],
  runAt: 'document_idle',
  // Top frame only for now; frames would overwrite each other's tab state.
  allFrames: false,
  main() {
    // Diagnostic builds only (0.0.106, Create and Add): built with
    // WXT_EMC_DIAG=no-content, this script does nothing at all, so a test
    // shows whether the problem is here or in the two early scripts
    // (login.content.ts, page-click.content.ts). Never set for the store.
    if (DIAG.has('no-content')) {
      chrome.runtime.sendMessage({ type: 'log', level: 'warn', event: 'diagnostic build: main page script off', data: {} } satisfies Msg).catch(() => {});
      return;
    }
    void start();
  },
});

const MARK = 'data-electric-mc';

// Diagnostic builds only (Create and Add, 0.0.106+): WXT_EMC_DIAG is a
// comma-separated list of parts to leave out (no-content, no-features,
// no-look, no-watchers). Empty in every normal and store build.
const DIAG = new Set(String((import.meta.env as Record<string, string | undefined>).WXT_EMC_DIAG ?? '').split(',').filter(Boolean));
const diagKeep = (fs: Feature[]): Feature[] => (DIAG.has('no-features') ? [] : DIAG.has('no-look') ? fs.filter((f) => f.id !== 'look') : fs);

async function start() {
  const pdf = document.contentType === 'application/pdf';
  // An accepted batch is waiting for this tab. Optional PDF features read settings separately.
  if (pdf) send({ type: 'pdf-opened' });
  let settings: Settings = await getSettings();
  if (!isEnabledFor(settings, location.href) || !settings.oneButtonReject) cancelRun(document);
  // A PDF from MC opens in Chrome's viewer; the background sets its zoom.
  // It also gets a word count (lib/pdfcount.ts).
  if (pdf) {
    if (settings.pdfWordCount && isEnabledFor(settings, location.href)) {
      showPdfWordCount(document, settings.idPattern).then(
        ({ record, ...data }) => {
          send({ type: 'log', level: 'info', event: 'PDF words', data });
          if (record) send({ type: 'word-count', ...record });
        },
        (e: unknown) => send({ type: 'log', level: 'warn', event: 'PDF words', data: { error: String(e) } }),
      );
    }
    return;
  }
  // Only the lengths: a page title can hold a manuscript's title, which the log never shows.
  const titles = new TitleKeeper(document, (from, to) => send({ type: 'log', level: 'debug', event: 'title reapplied', data: { fromLength: from.length, toLength: to.length } }));
  let last: ParseResult | null = null;
  let overlay: Overlay | null = null;
  let stopLogin: (() => void) | null = null;
  let observer: MutationObserver | null = null;
  let timer: number | undefined;

  const enabled = () => isEnabledFor(settings, location.href);
  // Every click handler of ours, in phases (lib/clickbus.ts): trace, guard, record, act.
  const clicks = clickBus(document);
  // Features as modules (lib/features/): those that record what the page
  // says run early in each run, the queue marks where they always did, and
  // those that change how the page looks last.
  const recorders: Feature[] = diagKeep([versionHistory(), aeAssignMenu(), recordRoles(), recordIdentity()]);
  const actions: Feature[] = diagKeep([oneButtonReject()]);
  const navigation: Feature[] = diagKeep([autoAdvance(), backLinkExperiment(), searchFocus()]);
  const queue: Feature[] = diagKeep([queueMarks(), eicList(), downloadAllSubmissions()]);
  const look: Feature[] = diagKeep([flagLabels(), pageLook(), midCards()]);
  if (DIAG.size) send({ type: 'log', level: 'warn', event: 'diagnostic build', data: { off: [...DIAG] } });
  const features = [...recorders, ...actions, ...navigation, ...queue, ...look];
  // The latest run's context, for click handlers and stored-value changes.
  let current: PageContext | null = null;
  const live = () => (chrome.runtime?.id && enabled() ? current : null);
  const getStored = async <T,>(key: string) => (await stored(key))[key] as T | undefined;
  startFeatures(features, { doc: document, clicks, current: live }, send);
  const watched = watchedKeys(features);
  deliverStored(features, await stored(watched), null, send);
  // The public ID can be observed without exposing a Sheet token to this script.
  // Subscribe before the initial read so a later storage change always wins.
  let sheetDestination: string | null | undefined = null;
  const sheetSupported = supportsSheet();
  let destinationRead: Promise<void> | undefined;
  const readDestination = () => destinationRead ??= chrome.storage.local.get(KEY.sheetDestination).then((data) => {
    if (sheetDestination === null) sheetDestination = data[KEY.sheetDestination] as string | undefined;
  }, () => {}).finally(() => { destinationRead = undefined; });
  if (sheetSupported) {
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area === 'local' && changes[KEY.sheetDestination]) sheetDestination = changes[KEY.sheetDestination]!.newValue as string | undefined;
    });
    await readDestination();
  }
  const run = (reason: string) => {
    // After the extension is reloaded, this copy keeps running in open tabs
    // until they are reloaded. Stop it so it can't fight the new version.
    if (!chrome.runtime?.id) {
      observer?.disconnect();
      titles.restore();
      return;
    }
    if (!enabled()) return;
    // Capture the destination before parsing. A delayed message may only enqueue
    // for this connection, even across a background worker restart.
    const destination = settings.developer ? sheetDestination : null;
    if (settings.developer && sheetSupported && destination === null) void readDestination();
    const sendForPage = (msg: Msg) => send(msg.type === 'parsed' || msg.type === 'version-info' ? { ...msg, destination } : msg);
    let r: ParseResult;
    try {
      r = parsePage(document, location.href, { idPattern: settings.idPattern });
    } catch (e) {
      send({ type: 'log', level: 'error', event: 'parse threw', data: String(e) });
      return;
    }
    const changed = !last || last.fingerprint !== r.fingerprint || last.pageType !== r.pageType || idsKey(last) !== idsKey(r);
    last = r;
    // The page's decision letters (Audit Trail), read at most once per run: several features use them.
    let letters: Map<string, string> | undefined;
    const ctx: PageContext = { doc: document, result: r, reason, settings, send: sendForPage, letters: () => (letters ??= decisionLettersIn(document, settings.idPattern)), get: getStored };
    current = ctx;
    // A popup MC opened (Create Account On The Fly, ...) is left as MC drew
    // it (0.0.104): no title rewrite, no recorders or actions, only the text
    // buttons (lib/features/look.ts) and the developer trace.
    const popup = !!window.opener;
    const title = settings.rewriteTitle && !popup ? titleFor(r) : null;
    if (settings.rewriteTitle && !popup) titles.set(title);
    if (changed || reason !== 'mutation') {
      // The whole abstract and keywords, for the manuscript database (lib/db.ts) and, in developer mode, the PIF Sheet (lib/sheetdb.ts).
      const sheet = r.manuscript ? abstractAndKeywords(document) : undefined;
      sendForPage({ type: 'parsed', result: r, reason, title, ...(sheet && (sheet.abstract || sheet.keywords) ? { sheet } : {}) });
    }
    if (settings.developer) (overlay ??= new Overlay()).show(r, title);
    else overlay?.hide();
    // Any page with one password field gets login help, whatever the classifier
    // thought (a maintenance notice can make the login page look like something else).
    // Each step on its own: one that throws is logged and the rest still run
    // (features guard themselves in runFeatures).
    const step = (name: string, fn: () => void) => {
      try {
        fn();
      } catch (e) {
        console.warn('[electric-mc]', name, 'failed:', e);
        send({ type: 'log', level: 'error', event: `${name} failed`, data: String(e) });
      }
    };
    if (popup) {
      if (settings.developer && reason === 'load') step('page trace', () => send({ type: 'log', level: 'debug', event: 'page', data: describePage(document) }));
      runFeatures(look.filter((f) => f.id === 'look'), ctx);
      return;
    }
    if (!stopLogin && (r.pageType === 'login' || document.querySelectorAll('input[type=password]').length === 1)) step('login help', setUpLogin);
    runFeatures(recorders, ctx);
    if (reason === 'load') step('follow search', () => followSearch(r));
    runFeatures(actions, ctx);
    if (reason === 'load') step('landing after login', landAfterLogin);
    if (settings.developer && (reason === 'load' || reason === 'bfcache')) step('page trace', () => send({ type: 'log', level: 'debug', event: 'page', data: describePage(document) }));
    if (settings.developer && reason === 'load') samplePage().catch((e) => send({ type: 'log', level: 'error', event: 'page sample failed', data: String(e) }));
    if (reason === 'load') step('probes', sendProbes);
    runFeatures(navigation, ctx);
    runFeatures(queue, ctx);
    runFeatures(look, ctx);
    console.debug('[electric-mc]', reason, r.pageType, r.confidence, r);
  };

  // After a search: press Take Action when it found exactly one manuscript,
  // either because the side panel asked for that ID or because the person
  // turned it on for every search. Never when they came Back to the results.
  const followSearch = (r: ParseResult) => {
    const pending = takePending(document);
    const crumb = r.breadcrumb[r.breadcrumb.length - 1] ?? '';
    const nav = performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined;
    if (nav?.type === 'back_forward') return;
    if (!pending && !(settings.autoTakeAction && /search results/i.test(crumb))) return;
    const hit = singleResultAction(document, settings.idPattern);
    if (!hit || (pending && hit.id !== pending)) {
      if (pending) send({ type: 'log', level: 'warn', event: 'search did not find exactly that manuscript', data: pending });
      return;
    }
    send({ type: 'log', level: 'info', event: 'take action after search', data: hit.id });
    pageClick(hit.action);
  };

  const setUpLogin = () => {
    const f = findLoginFields(document);
    if (!f) {
      send({ type: 'log', level: 'warn', event: 'login fields not found' });
      return;
    }
    annotateLogin(f);
    const pictured = pictureAccountLinks(document);
    send({ type: 'log', level: 'info', event: 'login form annotated for password managers', data: { submit: !!f.submit, pageType: last?.pageType, pictured } });
    const stopSubmit = watchLoginSubmit(f.password, f.submit);
    const stopAutofill = settings.autoLogin
      ? watchForAutofill(f, (how) => send({ type: 'log', level: 'info', event: 'auto-submitted login', data: how }))
      : () => {};
    stopLogin = () => {
      stopSubmit();
      stopAutofill();
    };
  };

  // The first page after a login goes on to the Co-Chair Center (lib/landing.ts).
  const landAfterLogin = () => {
    const link = coChairLanding(document);
    if (!link || !settings.loginToCoChair) return;
    send({ type: 'log', level: 'info', event: 'to the Co-Chair Center after login' });
    pageClick(link);
  };

  const turnOn = () => {
    // MC sometimes swaps content without a navigation (tabs, expanders, AJAX
    // panels). Re-parse after the page settles.
    observer ??= new MutationObserver((records) => {
      // Ignore changes we made ourselves (badge, notes in the page, hidden frames).
      const ours = (n: Node) => n.nodeType === 1 && !!(n as Element).closest?.(`[${MARK}]`);
      if (records.every((m) => ours(m.target) || ([...m.addedNodes, ...m.removedNodes].length > 0 && [...m.addedNodes, ...m.removedNodes].every(ours))))
        return;
      clearTimeout(timer);
      timer = window.setTimeout(() => run('mutation'), 500);
    });
    observer.observe(document.body, { subtree: true, childList: true, characterData: true });
    run('load');
  };

  const turnOff = () => {
    observer?.disconnect();
    clearTimeout(timer);
    titles.restore();
    featuresOff(features, document);
    overlay?.hide();
    stopLogin?.();
    stopLogin = null;
    last = null;
    current = null;
    send({ type: 'disabled' });
  };

  if (enabled()) turnOn();
  else send({ type: 'disabled' });

  // Press Attach once a file is chosen. File names are never logged.
  if (!DIAG.has('no-watchers')) watchFileAttach(
    document,
    () => !!chrome.runtime?.id && enabled() && settings.autoAttach,
    (found) => send({ type: 'log', level: 'info', event: 'auto attach', data: { found } }),
  );

  // Developer trace: every click, for replaying a session from the log.
  watchClicks(document, () => !!chrome.runtime?.id && enabled() && settings.developer, (c) => send({ type: 'log', level: 'debug', event: 'click', data: { ...c, hashLen: hashLen() } }), clicks);
  watchRequests(window, () => !!chrome.runtime?.id && enabled() && settings.developer, (r) => send({ type: 'log', level: 'debug', event: 'request', data: r }));

  // Stop a recommendation or decision that has no choice picked
  // (lib/needchoice.ts). A guard: a stopped press reaches nothing else.
  if (!DIAG.has('no-watchers')) watchMissingChoice(document, () => !!chrome.runtime?.id && enabled(), (data) =>
    send({ type: 'log', level: 'info', event: 'no recommendation picked', data }),
  clicks);

  // Ask before a decision or recommendation goes out with no comment to the
  // author (lib/authorcomment.ts). A guard too, so a cancelled press doesn't count
  // as a recommendation for auto-advance.
  if (!DIAG.has('no-watchers')) watchAuthorComments(document, () => !!chrome.runtime?.id && enabled(), (m) => window.confirm(m), (data) =>
    send({ type: 'log', level: 'info', event: 'no comment to author', data }),
  clicks);

  // After a recommendation, go on to the next manuscript (lib/advance.ts).
  if (!DIAG.has('no-watchers')) watchRecommendations(document, () => last?.manuscript?.id, () => !!chrome.runtime?.id && enabled() && settings.autoAdvance, clicks);

  // Clicking anywhere in a radio-button row picks its radio button.
  if (!DIAG.has('no-watchers')) watchRadioRows(document, () => !!chrome.runtime?.id && enabled(), (data) => send({ type: 'log', level: data.picked ? 'debug' : 'warn', event: 'radio row', data }), clicks);

  // Keepalives (lib/keepalive.ts). Activity is shared through storage, at
  // most once a minute; our own clicks fire no mousedown, so they don't count.
  let activityWritten = 0;
  const onActivity = () => {
    if (!chrome.runtime?.id || Date.now() - activityWritten < 60_000) return;
    activityWritten = Date.now();
    void store({ [KEY.lastActivity]: activityWritten });
  };
  for (const t of ['keydown', 'mousedown', 'mousemove', 'wheel', 'touchstart']) window.addEventListener(t, onActivity, { passive: true, capture: true });
  onActivity();
  const restartPageTimers = (): number | undefined => {
    document.documentElement.removeAttribute(RESTARTED_ATTR);
    document.dispatchEvent(new CustomEvent(RESTART_EVENT));
    const n = document.documentElement.getAttribute(RESTARTED_ATTR);
    return n === null ? undefined : Number(n);
  };
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && changes[KEY.keepaliveAnswered] && alive() && enabled() && settings.keepAlive) restartPageTimers();
  });
  const keepalive = async (trigger: 'idle' | 'hotkey') => {
    if (!alive()) return;
    await store({ [KEY.lastKeepalive]: Date.now() });
    const r = await sendKeepalive(document);
    const got = await stored(KEY.lastActivity);
    const activity = got[KEY.lastActivity] as number | undefined;
    // Minutes since the person last used MC and since this page loaded, to
    // compare with when MC logs them out.
    const idleMin = activity ? Math.round((Date.now() - activity) / 60_000) : undefined;
    const pageMin = Math.round(performance.now() / 60_000);
    // MC answered: start this page's own logout countdown again too, as a
    // page load would (lib/pagetimer.ts). Any MC tab whose countdown ran out
    // would log the whole session out, so every tab does the same.
    let timersRestarted: number | undefined;
    if (r.requests > 0 && (r.statuses ?? []).every((s) => s === 0 || s === 200)) {
      timersRestarted = restartPageTimers();
      // The other MC tabs restart theirs when they see this (below).
      await store({ [KEY.keepaliveAnswered]: Date.now() });
    }
    send({ type: 'log', level: r.found ? 'info' : 'warn', event: 'keepalive', data: { trigger, ...r, idleMin, pageMin, timersRestarted } });
    if (trigger === 'hotkey') toast(document, r.found ? `E-MC keepalive sent: ${r.requests} request${r.requests === 1 ? '' : 's'} to MC` : 'E-MC keepalive: no "+ Search" on this page');
  };
  window.setInterval(() => {
    if (!chrome.runtime?.id || !enabled() || !settings.keepAlive) return;
    void stored([KEY.lastActivity, KEY.lastKeepalive]).then((got) => {
      const activity = (got[KEY.lastActivity] as number | undefined) ?? Date.now();
      const sent = (got[KEY.lastKeepalive] as number | undefined) ?? 0;
      // Only a tab whose page has the "+ Search" toggle sends; the others
      // leave the turn to it rather than claiming it and sending nothing.
      if (keepaliveDue(Date.now(), activity, sent) && findSearchToggle(document)) void keepalive('idle');
    });
  }, 60_000);
  window.addEventListener('keydown', (e) => {
    if (!e.ctrlKey || !e.shiftKey || e.altKey || e.metaKey || e.key.toLowerCase() !== 'k' || !enabled()) return;
    e.preventDefault();
    void keepalive('hotkey');
  });

  // Back/forward cache restores don't re-run content scripts.
  window.addEventListener('pageshow', (e) => {
    if (e.persisted) run('bfcache');
  });

  chrome.runtime.onMessage.addListener((msg: Msg, _sender, reply) => {
    if (msg.type === 'open') {
      reply({ ok: openManuscript(document, msg.id) });
    } else if (msg.type === 'ping') {
      reply({ version: alive() ? chrome.runtime.getManifest().version : null });
    } else if (msg.type === 'reparse') {
      run('manual');
      reply({ ok: enabled() });
    } else if (msg.type === 'capture') {
      const r = parsePage(document, location.href, { idPattern: settings.idPattern });
      const out: CaptureReply = { url: location.href, title: document.title, html: snapshot(), result: r };
      reply(out);
    } else if (msg.type === 'abstract') {
      reply(abstractAndKeywords(document));
    }
    return false;
  });

  chrome.storage.onChanged.addListener((changes, area) => {
    if (area === 'local' && watched.some((k) => changes[k])) {
      const values = Object.fromEntries(watched.filter((k) => changes[k]).map((k) => [k, changes[k]!.newValue]));
      deliverStored(features, values, live(), send);
      return;
    }
    if (area !== SETTINGS_AREA || !changes[KEY.settings]) return;
    void getSettings().then((s) => {
      const was = enabled();
      settings = s;
      if (was && !enabled()) return turnOff();
      if (!was && enabled()) return turnOn();
      if (!s.rewriteTitle) titles.restore();
      if (!s.autoLogin) {
        stopLogin?.();
        stopLogin = null;
      }
      run('settings');
    }, () => {});
  });
}


function idsKey(r: ParseResult): string {
  return r.manuscriptIds.map((m) => m.id).join(',');
}

/** Whether this copy can still reach E-MC (not left behind by a reload of the extension). */
function alive(): boolean {
  try {
    return !!chrome.runtime?.id;
  } catch {
    return false;
  }
}

/** chrome.storage.local.get that never rejects: {} once this copy is stale. */
async function stored(keys: string | string[]): Promise<Record<string, unknown>> {
  if (!alive()) return {};
  try {
    return await chrome.storage.local.get(keys);
  } catch {
    return {};
  }
}

/** chrome.storage.local.set that never rejects. */
async function store(items: Record<string, unknown>): Promise<void> {
  if (!alive()) return;
  try {
    await chrome.storage.local.set(items);
  } catch {
    /* extension context invalidated */
  }
}

/** How long MC's DOCUMENT_HASHCODE value is right now (diagnosing Create and Add, 0.0.104); -1 when there is none. */
function hashLen(): number {
  const f = document.querySelector<HTMLInputElement>('input[name="DOCUMENT_HASHCODE"]');
  return f ? f.value.length : -1;
}

function send(m: Msg) {
  // After E-MC is reloaded, this copy lives on in open tabs with no extension to talk to.
  if (!alive()) return;
  try {
    chrome.runtime.sendMessage(m).catch(() => {});
  } catch {
    /* extension context invalidated */
  }
}

// A stale copy (E-MC reloaded while this tab stayed open) can't reach
// chrome.* any more; its pending calls reject with "Extension context
// invalidated". That's expected: keep it out of the page's console.
window.addEventListener('unhandledrejection', (e) => {
  if (/extension context invalidated/i.test(String((e.reason as Error | undefined)?.message ?? e.reason))) e.preventDefault();
});

/** Each load: which of the page parts our features rely on are there (lib/probes.ts). Names and booleans only. */
function sendProbes(): void {
  const page = currentPage(document);
  if (page) send({ type: 'probes', page, results: runProbes(document) });
}

/**
 * Test builds in developer mode: once a week per kind of page (CURRENT_PAGE),
 * send this page's snapshot to be saved on this computer for the local
 * real-data tests (lib/pagesample.ts). The background checks again.
 */
async function samplePage(): Promise<void> {
  if (!alive() || !chrome.runtime.getManifest().permissions?.includes('nativeMessaging')) return;
  const name = currentPage(document);
  if (!name) return;
  const last = (await stored(KEY.pageSamples))[KEY.pageSamples] as Record<string, number> | undefined;
  if (!sampleDue(last, name, Date.now())) return;
  send({ type: 'page-sample', name, url: location.origin + location.pathname, html: snapshot() });
}

/** Page HTML without our overlay, scripts, or anything typed into fields. */
function snapshot(): string {
  return snapshotHtml(document);
}

/**
 * Debug badge: a small pill in the corner that expands on click, in a shadow
 * root so MC's CSS can't touch it. Off by default; the side panel shows the
 * same information.
 */
class Overlay {
  private host: HTMLElement;
  private pill: HTMLElement;
  private pre: HTMLElement;
  private open = false;
  private dismissed = false;

  constructor() {
    this.host = document.createElement('div');
    this.host.setAttribute(MARK, 'overlay');
    this.host.style.cssText = 'all:initial;position:fixed;left:8px;bottom:8px;z-index:2147483647';
    const root = this.host.attachShadow({ mode: 'open' });
    root.innerHTML = `<style>
      .b{font:11px/1.3 system-ui,sans-serif;background:rgba(17,24,39,.85);color:#f9fafb;border-radius:999px;padding:3px 8px;
         cursor:pointer;display:inline-flex;gap:6px;align-items:center}
      .open .b{border-radius:8px}
      .x{opacity:.6} .x:hover{opacity:1}
      pre{display:none;white-space:pre-wrap;margin:4px 0 0;max-height:300px;max-width:380px;overflow:auto;font:11px ui-monospace,monospace;
          background:rgba(17,24,39,.95);color:#f9fafb;padding:6px;border-radius:8px}
      .open pre{display:block}
    </style><div class="w"><span class="b"><span class="t"></span><span class="x" title="Hide on this page">×</span></span><pre></pre></div>`;
    const wrap = root.querySelector('.w') as HTMLElement;
    this.pill = root.querySelector('.t')!;
    this.pre = root.querySelector('pre')!;
    root.querySelector('.b')!.addEventListener('click', () => {
      this.open = !this.open;
      wrap.classList.toggle('open', this.open);
    });
    root.querySelector('.x')!.addEventListener('click', (e) => {
      e.stopPropagation();
      this.dismissed = true;
      this.hide();
    });
    document.documentElement.appendChild(this.host);
  }

  show(r: ParseResult, title: string | null) {
    if (this.dismissed) return;
    this.host.style.display = '';
    this.pill.textContent = `EMC ${r.pageType} ${Math.round(r.confidence * 100)}%${r.warnings.length ? ` ⚠${r.warnings.length}` : ''}`;
    this.pre.textContent = JSON.stringify(
      {
        title,
        ids: r.manuscriptIds.map((m) => m.id),
        alternatives: r.alternatives,
        signals: r.signals.map((s) => `${s.pageType}: ${s.name} +${s.weight}${s.detail ? ` (${s.detail})` : ''}`),
        strategies: r.strategies,
        warnings: r.warnings,
        fingerprint: r.fingerprint,
        ms: r.elapsedMs,
      },
      null,
      1,
    );
  }

  hide() {
    this.host.style.display = 'none';
  }
}
