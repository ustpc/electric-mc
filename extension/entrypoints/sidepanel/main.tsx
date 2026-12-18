// Side panel (and pop-out window). Shows what the parsers found on the
// current Manuscript Central tab, the seen-manuscripts index, authored notes,
// the debug log and its export, and capture of page HTML for the validator.

import { PifView } from './Pif';
import { brokenProbes, NEEDS, type ProbeName, type ProbeStore } from '../../lib/probes';
import { canKeepBackPages } from '../../lib/backcache';
import { WEBSITE_URL, WHATS_NEW_URL, RELEASE_NOTES_URL } from '../../lib/releasefeed';
import { render } from 'preact';
import { useCallback, useEffect, useRef, useState } from 'preact/hooks';
import { buildExport, type Level, type LogEntry } from '../../lib/log';
import { DEFAULT_SETTINGS, KEY, SETTINGS_AREA, getSettings, isEnabledFor, panelEnabledFor, saveSettings, setHostEnabled, type CaptureReply, type Msg, type SeenManuscript, type Settings } from '../../lib/messages';
import { FONT_CHOICES, MC_FONT_PX } from '../../lib/restyle';
import type { ParseResult } from '../../parsers/types';
import { journalOf } from '../../lib/mctab';
import { filterSeen, manuscriptKey, seenFor } from '../../lib/seen';
import { canDelete, canEdit, nowS, sessionNote, titleHash, type Note, type NoteOp, type NotesStore } from '../../lib/notes';
import { authorLabel, mcName, type McIdentity } from '../../lib/identity';
import { banKey, deleteNote, listNotes, myKeyId, putNote, type Me } from '../../lib/notesClient';
import { downloadDir, forgetDownloadDir, pickDownloadDir } from '../../lib/downloaddir';
import type { KnownRoles } from '../../lib/roles';
import { eicSummary, waitsForEic, type EicItem } from '../../lib/recommend';
import { LIVE_LOG_KEY, type LiveLogState } from '../../lib/livelog';
import { SuggestedAes } from './SuggestedAes';
import { AeMenuSettings } from './AeMenuSettings';
import { openAeMenuEditor, openMatrix } from '../../lib/windows';
import { installQuickTips } from '../../lib/quicktip';
import { installMidHoverViaRuntime } from '../../lib/midhover';
import { allManuscripts, openDb, summarize, type Summary } from '../../lib/db';

const params = new URLSearchParams(location.search);
const POPOUT = params.has('popout');

type Tab = 'page' | 'assigning' | 'seen' | 'eic' | 'notes' | 'log' | 'pif' | 'settings';
const TAB_LABEL: Partial<Record<Tab, string>> = { eic: 'To EIC', notes: 'E-MC notes', pif: 'PIF' };
// Test builds carry the native-messaging permission; Web Store builds don't.
const TEST_BUILD = chrome.runtime.getManifest().permissions?.includes('nativeMessaging') ?? false;

interface TabState {
  result: ParseResult;
  reason: string;
  title: string | null;
  at: number;
}

async function currentTabId(): Promise<number | undefined> {
  if (POPOUT) {
    // The pop-out is its own window, so follow the last focused normal window.
    const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] }).catch(() => undefined);
    if (!win?.id) return undefined;
    const [t] = await chrome.tabs.query({ active: true, windowId: win.id });
    return t?.id;
  }
  const [t] = await chrome.tabs.query({ active: true, currentWindow: true });
  return t?.id;
}

function useStorage<T>(area: 'local' | 'session' | 'sync', key: string | null, fallback: T): T {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => {
    if (!key) {
      setV(fallback);
      return;
    }
    let live = true;
    void chrome.storage[area].get(key).then((g) => live && setV((g[key] as T) ?? fallback));
    const on = (ch: Record<string, chrome.storage.StorageChange>, a: string) => {
      if (a === area && key in ch) setV((ch[key]?.newValue as T) ?? fallback);
    };
    chrome.storage.onChanged.addListener(on);
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(on);
    };
  }, [area, key]);
  return v;
}

function useCurrentTab(): number | undefined {
  const [id, setId] = useState<number | undefined>();
  useEffect(() => {
    const refresh = () => void currentTabId().then(setId);
    refresh();
    chrome.tabs.onActivated.addListener(refresh);
    chrome.windows.onFocusChanged.addListener(refresh);
    chrome.tabs.onUpdated.addListener(refresh);
    return () => {
      chrome.tabs.onActivated.removeListener(refresh);
      chrome.windows.onFocusChanged.removeListener(refresh);
      chrome.tabs.onUpdated.removeListener(refresh);
    };
  }, []);
  return id;
}

/** URL of the tracked tab, refreshed as it navigates. */
function useTabUrl(tabId: number | undefined): string | undefined {
  const [url, setUrl] = useState<string | undefined>();
  useEffect(() => {
    if (tabId === undefined) return setUrl(undefined);
    void chrome.tabs.get(tabId).then((t) => setUrl(t.url)).catch(() => setUrl(undefined));
    const on = (id: number, ch: chrome.tabs.OnUpdatedInfo) => id === tabId && ch.url && setUrl(ch.url);
    chrome.tabs.onUpdated.addListener(on);
    return () => chrome.tabs.onUpdated.removeListener(on);
  }, [tabId]);
  return url;
}

/** The per-site on/off switch at the top of the panel. */
function SiteSwitch({ url }: { url?: string }) {
  const settings = useStorage<Partial<Settings>>(SETTINGS_AREA, KEY.settings, {});
  let host: string | null = null;
  try {
    host = url ? new URL(url).hostname : null;
  } catch {
    host = null;
  }
  if (!host || !/(^|\.)manuscriptcentral\.com$/.test(host)) return <span class="muted">Not an MC page</span>;
  const on = isEnabledFor({ ...DEFAULT_SETTINGS, ...settings }, url);
  return (
    <label class="switch" title={`Electric MC on ${host}`}>
      <input type="checkbox" checked={on} onChange={() => void setHostEnabled(host!, !on)} />
      <span class="track"><span class="knob" /></span>
      {on ? 'On' : 'Off'} for this site
    </label>
  );
}

/** Messages to the content script go to the tab's top frame only. */
const TOP = { frameId: 0 };

/**
 * Chrome doesn't put a new build into tabs that were already open, so they
 * keep running the old code until reloaded. Ask the tab which version it
 * runs. A different version is stale at once; no answer may just mean MC is
 * between pages (its URL often doesn't change), so the tab is asked again,
 * and asked afresh whenever it finishes loading.
 */
function StaleTab({ tabId, url }: { tabId?: number; url?: string }) {
  const [stale, setStale] = useState<string | null>(null);
  useEffect(() => {
    setStale(null);
    if (tabId === undefined || !panelEnabledFor(url)) return;
    const mine = chrome.runtime.getManifest().version;
    const timers: number[] = [];
    const ask = (triesLeft: number) =>
      chrome.tabs
        .sendMessage(tabId, { type: 'ping' }, TOP)
        .then((r: { version?: string } | undefined) => r?.version ?? Promise.reject(new Error('no version')))
        .then((v: string) => setStale(v === mine ? null : v))
        .catch(async () => {
          if (triesLeft > 0) return void timers.push(window.setTimeout(() => void ask(triesLeft - 1), 1500));
          // E-MC starts on a page only once MC has sent all of it; on a slow
          // connection that can take a while. It's asked again when loaded.
          const tab = await chrome.tabs.get(tabId).catch(() => undefined);
          setStale(tab?.status === 'loading' ? null : 'an older build');
        });
    const check = () => {
      timers.splice(0).forEach(clearTimeout);
      timers.push(window.setTimeout(() => void ask(2), 800));
    };
    const loaded = (id: number, change: { status?: string }) => {
      if (id === tabId && change.status === 'complete') check();
    };
    chrome.tabs.onUpdated.addListener(loaded);
    check();
    return () => {
      chrome.tabs.onUpdated.removeListener(loaded);
      timers.forEach(clearTimeout);
    };
  }, [tabId, url]);
  if (!stale || tabId === undefined) return null;
  return (
    <div class="stale">
      This tab is running {stale.startsWith('an') ? stale : `v${stale}`}.{' '}
      <button class="act" onClick={() => void chrome.tabs.reload(tabId).catch(() => {})}>Reload tab</button>
    </div>
  );
}

async function download(name: string, body: string, type: string, saveAs: boolean) {
  const url = URL.createObjectURL(new Blob([body], { type }));
  try {
    await chrome.downloads.download({ url, filename: `electric-mc/${name}`, saveAs, conflictAction: 'uniquify' });
  } finally {
    setTimeout(() => URL.revokeObjectURL(url), 30_000);
  }
}

function stamp(): string {
  return new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
}

function logFromPanel(level: Level, event: string, data?: unknown) {
  void chrome.runtime.sendMessage({ type: 'log', level, event, data }).catch(() => {});
}

/** Tabs shown only with Developer on in Settings; they get a box and a tooltip. */
const DEV_ONLY = new Set<Tab>(['page', 'log', 'pif']);

function App() {
  const [tab, setTab] = useState<Tab>('page');
  const [toast, setToast] = useState<string | null>(null);
  const tabId = useCurrentTab();
  const state = useStorage<TabState | null>('session', tabId !== undefined ? KEY.tab(tabId) : null, null);
  const url = useTabUrl(tabId);
  const saved = useStorage<Partial<Settings>>(SETTINGS_AREA, KEY.settings, {});
  const dev = !!saved.developer;
  // The To EIC list is for co-chairs: shown once co-chair privileges were seen on any site.
  const roles = useStorage<Record<string, KnownRoles>>('local', KEY.roles, {});
  const coChair = Object.values(roles).some((r) => !!r.coChair);
  // Assigning editors (co-chairs and the EIC) get the Assigning tab.
  const assigning = Object.values(roles).some((r) => !!r.coChair || !!r.eic);
  const flash = useCallback((s: string) => {
    setToast(s);
    setTimeout(() => setToast(null), 3500);
  }, []);

  const popOut = async () => {
    await chrome.windows.create({ url: chrome.runtime.getURL('sidepanel.html?popout=1'), type: 'popup', width: 440, height: 820 });
    window.close();
  };
  // The panel is set per MC tab (background refreshTab), so it opens on the
  // browser window's active tab, and only when that tab is an MC page.
  const popIn = async () => {
    try {
      const win = await chrome.windows.getLastFocused({ windowTypes: ['normal'] });
      const [tab] = await chrome.tabs.query({ active: true, windowId: win.id });
      if (tab?.id === undefined || !panelEnabledFor(tab.url)) return flash('Switch your browser window to an MC tab, then press Pop in again.');
      await chrome.sidePanel.open({ tabId: tab.id });
      window.close();
    } catch (e) {
      flash(`Couldn't open the side panel there: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  return (
    <>
      <header>
        <div class="row">
          <h1>Electric MC <span class="muted">{TEST_BUILD ? 'test build ' : ''}v{chrome.runtime.getManifest().version}{dev && buildLabel()}</span></h1>
          {dev && state && <span class={`pill ${state.result.warnings.length ? 'warn' : ''}`}>{state.result.pageType}</span>}
          <button class="act" onClick={() => void openMatrix()} title="The team: each person's role, column and current assignments">Team</button>
          <button class="act" onClick={() => void openAeMenuEditor()} title="Edit how MC's Assign Associate Editor drop-down is grouped and labeled">AE menu</button>
          <button class="act" onClick={() => void (POPOUT ? popIn() : popOut())} title={POPOUT ? 'Back into the side panel' : 'Open in its own window'}>
            {POPOUT ? 'Pop in' : 'Pop out'}
          </button>
        </div>
        <div class="row" style="margin-top:6px">
          <SiteSwitch url={url} />
          <a href={`${WEBSITE_URL}/`} target="_blank" rel="noreferrer" style="margin-left:auto" title="Guide, release notes and privacy policy">E-MC website</a>
        </div>
        <StaleTab tabId={tabId} url={url} />
        <McChanged />
        <nav>
          {([...(dev ? ['page'] : []), ...(assigning ? ['assigning'] : []), 'seen', ...(coChair ? ['eic'] : []), 'notes', ...(dev ? ['log', 'pif'] : []), 'settings'] as Tab[]).map((t) => (
            <button class={`${(tab === 'page' && !dev ? 'seen' : tab) === t ? 'on' : ''}${DEV_ONLY.has(t) ? ' dev-only' : ''}`} onClick={() => setTab(t)} title={t === 'pif' ? 'Publication In-Flight (developer only)' : DEV_ONLY.has(t) ? 'Developer only' : undefined}>
              {TAB_LABEL[t] ?? t[0]!.toUpperCase() + t.slice(1)}
            </button>
          ))}
        </nav>
      </header>
      <main>
        {tab === 'page' && dev && <PageView state={state} tabId={tabId} flash={flash} dev={dev} />}
        {(tab === 'seen' || (tab === 'page' && !dev)) && <SeenView tabId={tabId} url={url} flash={flash} />}
        {tab === 'assigning' && assigning && <AssigningView state={state} tabId={tabId} />}
        {tab === 'eic' && coChair && <EicView tabId={tabId} url={url} flash={flash} />}
        {tab === 'notes' && <NotesView current={state?.result.manuscript?.baseId ?? state?.result.manuscriptIds[0]?.baseId} title={state?.result.manuscript?.title} site={state?.result.site} />}
        {tab === 'log' && dev && <LogView flash={flash} />}
        {tab === 'pif' && dev && <PifView flash={flash} />}
        {tab === 'settings' && <SettingsView flash={flash} />}
      </main>
      {toast && <div class="toast">{toast}</div>}
    </>
  );
}

/** MC seems to have changed parts of its pages that features rely on (lib/probes.ts). */
function McChanged() {
  const store = useStorage<ProbeStore>('local', KEY.probes, {});
  const broken = brokenProbes(store);
  if (!broken.length) return null;
  return (
    <p class="mc-changed" style="color:#b45309;font-weight:700;margin:6px 0">
      MC changed: {broken.map((b) => `${PROBE_LABEL[b.probe] ?? b.probe} not found on ${b.page}`).join('; ')}.
      {broken.some((b) => NEEDS.oneButtonReject!.includes(b.probe)) ? ' One-button review stays off there until it is back.' : ''}
    </p>
  );
}

const PROBE_LABEL: Partial<Record<ProbeName, string>> = {
  editorBlock: 'the AE/CC lines', taskLinks: 'the task links', navBar: 'the next/previous arrows', aeSelect: 'the Assign Associate Editor drop-down',
  recommendsForm: 'the Recommends form', takeActionGrid: 'the Take Action list', searchForm: 'the search bar', searchToggle: 'the "+ Search" toggle', identity: 'who is logged in',
};

/** For assigning editors (co-chairs, the EIC): who could handle this manuscript. */
function AssigningView({ state, tabId }: { state: TabState | null; tabId?: number }) {
  const m = state?.result.manuscript;
  if (!m) return <p class="muted">Open a manuscript in MC to see suggested AEs and the AEs of its earlier versions.</p>;
  return (
    <>
      <section>
        <h2>{m.id}</h2>
        <table>
          <tr><th>Editor</th><td>{m.handlingEditor ?? '—'}</td></tr>
          <EarlierAes site={state.result.site} baseId={m.baseId} current={m.id} />
        </table>
      </section>
      <SuggestedAes manuscript={m} tabId={tabId} pageUrl={state.result.url} />
    </>
  );
}

function PageView({ state, tabId, flash, dev }: { state: TabState | null; tabId?: number; flash: (s: string) => void; dev: boolean }) {
  const [raw, setRaw] = useState(false);
  const [saveAs, setSaveAs] = useState(false);
  if (!state) {
    return <p class="muted">No MC page parsed in this tab yet. Open a page on *.manuscriptcentral.com.</p>;
  }
  const r = state.result;

  const reparse = async () => {
    if (tabId === undefined) return;
    await chrome.tabs.sendMessage(tabId, { type: 'reparse' }, TOP).catch((e) => flash(`Re-parse failed: ${e}`));
  };
  const capture = async () => {
    if (tabId === undefined) return;
    try {
      const c = (await chrome.tabs.sendMessage(tabId, { type: 'capture' }, TOP)) as CaptureReply;
      const meta = {
        url: c.url,
        title: c.title,
        capturedAt: new Date().toISOString(),
        parserVersion: c.result.parserVersion,
        pageType: c.result.pageType,
        fingerprint: c.result.fingerprint,
      };
      // The header is a comment so the file still opens as a page. The
      // validator reads it to know what the page was classified as.
      const body = `<!-- electric-mc-capture ${JSON.stringify(meta).replace(/--/g, '\\u002d\\u002d')} -->\n${c.html}`;
      const name = `captures/${r.site ?? 'mc'}-${c.result.pageType}-${stamp()}.capture.html`;
      await download(name, body, 'text/html', saveAs);
      logFromPanel('info', 'captured page', { pageType: c.result.pageType, bytes: body.length });
      flash(`Saved Downloads/electric-mc/${name}. It contains manuscript data: keep it private.`);
    } catch (e) {
      flash(`Capture failed: ${String(e)}`);
    }
  };

  return (
    <>
      {dev && (
      <section class="row" style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="act" onClick={() => void reparse()}>Re-parse</button>
        <button class="act" onClick={() => void capture()}>Capture page HTML</button>
        <label class="chk"><input type="checkbox" checked={saveAs} onChange={(e) => setSaveAs((e.target as HTMLInputElement).checked)} />Ask where to save</label>
      </section>
      )}
      {dev && (
        <>
      <section>
        <h2>Classification</h2>
        <table>
          <tr><th>Type</th><td>{r.pageType} ({Math.round(r.confidence * 100)}%)</td></tr>
          <tr><th>Runner-up</th><td>{r.alternatives.slice(1).map((a) => `${a.pageType} ${a.score}`).join(', ')}</td></tr>
          <tr><th>Heading</th><td>{r.heading ?? '—'}</td></tr>
          <tr><th>Context</th><td>{r.context ?? '—'}</td></tr>
          <tr><th>New title</th><td>{state.title ?? '(unchanged)'}</td></tr>
          <tr><th>Site</th><td>{r.site ?? '—'}</td></tr>
          <tr><th>Fingerprint</th><td><code>{r.fingerprint}</code></td></tr>
          <tr><th>Parsed</th><td>{new Date(r.parsedAt).toLocaleTimeString()} ({state.reason}, {r.elapsedMs} ms)</td></tr>
        </table>
      </section>
      {r.warnings.length > 0 && (
        <section>
          <h2>Warnings</h2>
          <ul class="warn">{r.warnings.map((w) => <li>{w}</li>)}</ul>
        </section>
      )}
        </>
      )}
      {r.manuscript && (
        <section>
          <h2>Manuscript</h2>
          <table>
            <tr><th>ID</th><td>{r.manuscript.id}{r.manuscript.revision ? ` (revision ${r.manuscript.revision})` : ''}</td></tr>
            <tr><th>Title</th><td>{r.manuscript.title ?? '—'}</td></tr>
            <tr><th>Status</th><td>{r.manuscript.status ?? '—'}</td></tr>
            <tr><th>Type</th><td>{r.manuscript.type ?? '—'}</td></tr>
            <tr><th>Submitted</th><td>{r.manuscript.submitted ?? '—'}</td></tr>
            <tr><th>Authors</th><td>{r.manuscript.authors ?? '—'}</td></tr>
            <tr><th>Editor</th><td>{r.manuscript.handlingEditor ?? '—'}</td></tr>
            <EarlierAes site={r.site} baseId={r.manuscript.baseId} current={r.manuscript.id} />
            <tr><th>Reviewers</th><td>{r.manuscript.reviewers.map((p) => `${p.name}${p.status ? ` (${p.status})` : ''}`).join('; ') || '—'}</td></tr>
          </table>
        </section>
      )}
      {r.manuscript && <SuggestedAes manuscript={r.manuscript} tabId={tabId} pageUrl={r.url} />}
      {r.queues && (
        <section>
          <h2>Queues</h2>
          <table>{r.queues.map((q) => <tr><td>{q.name}</td><td>{q.count}</td></tr>)}</table>
        </section>
      )}
      {r.rows && (
        <section>
          <h2>Rows ({r.rows.length})</h2>
          <table>{r.rows.map((x) => <tr><td>{x.id}</td><td>{x.title ?? '—'}</td><td>{x.status ?? ''}</td></tr>)}</table>
        </section>
      )}
      {dev && (
        <>
      <section>
        <h2>Signals</h2>
        <table>{r.signals.map((s) => <tr><td>{s.pageType}</td><td>{s.name}</td><td>+{s.weight}</td><td class="muted">{s.detail ?? ''}</td></tr>)}</table>
      </section>
      <section>
        <h2>Strategies</h2>
        <table>{Object.entries(r.strategies).map(([k, v]) => <tr><th>{k}</th><td>{v}</td></tr>)}</table>
      </section>
      <section>
        <button class="act" onClick={() => setRaw(!raw)}>{raw ? 'Hide' : 'Show'} raw JSON</button>
        {raw && <pre>{JSON.stringify(r, null, 2)}</pre>}
      </section>
        </>
      )}
    </>
  );
}

/** AEs of earlier versions of this manuscript, from pages seen before. */
function EarlierAes({ site, baseId, current }: { site: string | null; baseId: string; current: string }) {
  const seen = useStorage<Record<string, SeenManuscript>>('local', KEY.seen, {});
  const byVersion = seenFor(seen, site, baseId)?.aeByVersion ?? {};
  const earlier = Object.entries(byVersion).filter(([id]) => id !== current).sort(([a], [b]) => b.localeCompare(a));
  return (
    <tr>
      <th>Earlier AEs</th>
      <td>
        {earlier.length ? earlier.map(([id, ae]) => <div>{id.slice(baseId.length) || 'original'}: {ae}</div>) : <span class="muted">none seen yet</span>}
      </td>
    </tr>
  );
}

function SeenView({ tabId, url, flash }: { tabId?: number; url?: string; flash: (s: string) => void }) {
  // Search only in the journal that owns this Seen entry.
  const open = async ({ latestId: id, site }: SeenManuscript) => {
    if (site && journalOf(url) !== site) return flash('Switch to an MC tab for ' + site + ' first.');
    if (tabId === undefined || !url || !/^https:\/\/([^/]+\.)?manuscriptcentral\.com\//.test(url)) return flash('Switch to an MC tab first.');
    const r = (await chrome.tabs.sendMessage(tabId, { type: 'open', id }, TOP).catch(() => null)) as { ok?: boolean } | null;
    if (!r?.ok) flash('No search box on this page. Go to a dashboard page and try again.');
  };
  const seen = useStorage<Record<string, SeenManuscript>>('local', KEY.seen, {});
  const [query, setQuery] = useState('');
  // Authors and word counts come from the manuscript database, read again whenever Seen changes.
  const [known, setKnown] = useState<Record<string, Summary>>({});
  // The background says when a database write has committed (a PDF count changes no Seen entry).
  const [dbRev, setDbRev] = useState(0);
  useEffect(() => {
    let t: ReturnType<typeof setTimeout> | undefined;
    const on = (m: Msg) => {
      if (m?.type !== 'db-changed') return;
      clearTimeout(t);
      t = setTimeout(() => setDbRev((n) => n + 1), 300);
    };
    chrome.runtime.onMessage.addListener(on);
    return () => {
      clearTimeout(t);
      chrome.runtime.onMessage.removeListener(on);
    };
  }, []);
  useEffect(() => {
    let live = true;
    void openDb()
      .then(allManuscripts)
      .then((recs) => {
        // By journal and ID: two journals can use the same ID.
        const out: Record<string, Summary> = {};
        for (const s of recs.map(summarize)) out[manuscriptKey(s.site, s.baseId)] = s;
        if (live) setKnown(out);
      })
      .catch(() => undefined);
    return () => { live = false; };
  }, [seen, dbRev]);
  const knownFor = (m: SeenManuscript): Summary | undefined => known[manuscriptKey(m.site, m.baseId)];
  const all = Object.values(seen).sort((a, b) => b.lastSeen.localeCompare(a.lastSeen));
  const list = filterSeen(all, query, (m) => knownFor(m)?.authors ?? '');
  return (
    <section>
      <h2>Manuscripts seen in this browser ({query.trim() ? `${list.length} of ${all.length}` : all.length})</h2>
      <p class="muted">Built from the pages you visit.</p>
      <input
        class="search"
        type="search"
        placeholder="Search ID, title or authors"
        value={query}
        onInput={(e) => setQuery((e.target as HTMLInputElement).value)}
      />
      <table>
        <tr><th>ID</th><th>Title</th><th>Authors</th><th>Words</th><th>Status</th><th>Seen</th></tr>
        {list.map((m) => (
          <tr data-site={m.site ?? ''}>
            <td><a href="#" onClick={(e) => { e.preventDefault(); void open(m); }}>{m.latestId}</a>{m.site && <div class="muted">{m.site}</div>}</td>
            <td>{m.title ?? '—'}</td>
            <td>{knownFor(m)?.authors ?? ''}</td>
            <td class="muted" title={knownFor(m)?.wordsFor ? `Counted on ${knownFor(m)?.wordsFor}` : undefined}>{knownFor(m)?.words?.toLocaleString('en-US') ?? ''}</td>
            <td class="lines">{m.status ?? m.queue ?? ''}</td>
            <td class="muted" title={m.seenOn.join(', ')}>{new Date(m.lastSeen).toLocaleString()}</td>
          </tr>
        ))}
      </table>
      {all.length > 0 && <button class="act" onClick={() => void chrome.storage.local.remove(KEY.seen)}>Clear</button>}
    </section>
  );
}

/**
 * Manuscripts the person has recommended to the EIC and that are still
 * waiting for the EIC. Kept only in this browser for now.
 */
function EicView({ tabId, url, flash }: { tabId?: number; url?: string; flash: (s: string) => void }) {
  const items = useStorage<Record<string, EicItem>>('local', KEY.eic, {});
  // A recommendation made as AE waits for the co-chair's, not the EIC.
  const list = Object.values(items).filter(waitsForEic).sort((a, b) => a.seen.localeCompare(b.seen));
  const open = async (id: string) => {
    if (tabId === undefined || !panelEnabledFor(url)) return flash('Switch to an MC tab first.');
    const r = (await chrome.tabs.sendMessage(tabId, { type: 'open', id }, TOP).catch(() => null)) as { ok?: boolean } | null;
    if (!r?.ok) flash('No search box on this page. Go to a dashboard page and try again.');
  };
  const remove = (id: string) => void chrome.runtime.sendMessage({ type: 'eic', remove: id });
  const copy = async () => {
    await navigator.clipboard.writeText(eicSummary(list));
    flash('Copied. Paste it into a message to the EIC.');
  };
  return (
    <section>
      <h2>Waiting for the EIC ({list.length})</h2>
      <p class="muted">Your recommendations, read from each manuscript's Recommendations box. An item leaves the list when the recommendation is gone (rescinded or acted on) or the decision letter is sent. Only the recommendation is kept, never your comments.</p>
      <table>
        <tr><th>ID</th><th>Title</th><th>Recommended</th><th>Seen</th><th /></tr>
        {list.map((m) => (
          <tr data-site={m.site ?? ''}>
            <td><a href="#" onClick={(e) => { e.preventDefault(); void open(m.id); }}>{m.id}</a></td>
            <td>{m.title ?? '—'}</td>
            <td>{m.recommendation}</td>
            <td class="muted">{m.seen}</td>
            <td><button class="act" title="Remove from this list" onClick={() => remove(m.id)}>×</button></td>
          </tr>
        ))}
      </table>
      {list.length > 0 && <button class="act" onClick={() => void copy()}>Copy summary for the EIC</button>}
    </section>
  );
}

/** The note being typed saves itself shortly after typing stops, on leaving the box, and on switching manuscript. */
const NOTE_SAVE_MS = 600;

/** Change one manuscript's notes. The background applies it in its storage queue, so no other writer's change is lost. */
async function updateNotes(m: string, op: NoteOp): Promise<void> {
  const r = (await chrome.runtime.sendMessage({ type: 'notes', m, op } satisfies Msg)) as { ok?: boolean; error?: string } | undefined;
  if (!r?.ok) throw new Error(r?.error ?? 'the extension did not answer');
}

function when(t: number): string {
  return new Date(t * 1000).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' });
}

/** The person writing notes on a site, once MC has shown who is logged in and they've given a name. */
function useMe(site: string | null | undefined): Me | null {
  const ids = useStorage<Record<string, McIdentity>>('local', KEY.identity, {});
  const saved = useStorage<Partial<Settings>>(SETTINGS_AREA, KEY.settings, {});
  const identity = (site && ids[site]) || Object.values(ids)[0];
  if (!identity || !saved.displayName?.trim()) return null;
  const mc = mcName(identity);
  return { identity, mcName: mc, label: authorLabel(saved.displayName, mc) };
}

/** First use: ask for the name to sign notes with, suggesting MC's. */
function AskName({ site }: { site?: string | null }) {
  const ids = useStorage<Record<string, McIdentity>>('local', KEY.identity, {});
  const identity = (site && ids[site]) || Object.values(ids)[0];
  const [name, setName] = useState('');
  useEffect(() => {
    if (identity && !name) setName(mcName(identity));
  }, [identity]);
  if (!identity) return <p class="muted">Open any MC page while logged in, so Electric MC can see who you are. Notes are signed in your MC account's name.</p>;
  const save = async () => {
    if (!name.trim()) return;
    await saveSettings({ ...(await getSettings()), displayName: name.trim() });
  };
  return (
    <section>
      <h2>Your name on notes</h2>
      <p>MC knows you as <b>{mcName(identity)}</b>. If you give a different name, notes show both: <i>{authorLabel(name || mcName(identity), mcName(identity))}</i>.</p>
      <input class="search" value={name} onInput={(e) => setName((e.target as HTMLInputElement).value)} onKeyDown={(e) => e.key === 'Enter' && void save()} />
      <button class="act" onClick={() => void save()}>Save</button>
    </section>
  );
}

function NotesView({ current, title, site }: { current?: string; title?: string; site?: string | null }) {
  const me = useMe(site);
  const all = useStorage<NotesStore>('local', KEY.notes, {});
  const seen = useStorage<Record<string, SeenManuscript>>('local', KEY.seen, {});
  const roleMap = useStorage<Record<string, KnownRoles>>('local', KEY.roles, {});
  const saved = useStorage<Partial<Settings>>(SETTINGS_AREA, KEY.settings, {});
  const server = saved.notesServer?.trim() ?? '';
  const roles: KnownRoles = (site && roleMap[site]) || (Object.assign({}, ...Object.values(roleMap)) as KnownRoles);
  const knownTitle = title ?? (current ? seenFor(seen, site, current)?.title : undefined);
  const [draft, setDraft] = useState('');
  const [status, setStatus] = useState('');
  const [editing, setEditing] = useState<{ t: number; text: string } | null>(null);
  // The session note's time, once this session has written one.
  const session = useRef<{ m: string; t: number } | null>(null);
  const pending = useRef<{ m: string; text: string } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const meRef = useRef(me);
  meRef.current = me;
  const list = current ? all[current] ?? [] : [];

  /** Send one note (or its deletion) to the server, if there is one; says how it went. */
  const share = async (m: string, n: Note | null, del?: { t: number; email: string }) => {
    const who = meRef.current;
    if (!server || !who) return setStatus(server ? '' : 'Saved in this browser only (no notes server set in Settings).');
    if (!knownTitle) return setStatus("Saved here, not shared: open the manuscript's details so Electric MC can read its title.");
    try {
      const h = await titleHash(knownTitle);
      if (n) {
        await putNote(server, who, n, h);
        await updateNotes(m, { op: 'synced', t: n.t, email: n.email, updated: n.updated });
      } else if (del) await deleteNote(server, who, m, h, del.t, del.email);
      setStatus('Saved and shared');
    } catch (e) {
      setStatus(`Saved here, not shared: ${e instanceof Error ? e.message : String(e)}`);
    }
  };

  /** Save the session note: the first edit starts it, later ones overwrite it. */
  const flush = () => {
    clearTimeout(timer.current);
    const p = pending.current;
    const who = meRef.current;
    pending.current = null;
    if (!p || !who) return;
    void (async () => {
      const now = nowS();
      const all = ((await chrome.storage.local.get(KEY.notes))[KEY.notes] as NotesStore | undefined) ?? {};
      const email = who.identity.email;
      let t = session.current?.m === p.m ? session.current.t : sessionNote(all[p.m] ?? [], email, now)?.t;
      if (!p.text.trim()) {
        if (t === undefined) return;
        await updateNotes(p.m, { op: 'remove', t, email });
        session.current = null;
        return share(p.m, null, { t, email });
      }
      t ??= now;
      session.current = { m: p.m, t };
      const note: Note = { m: p.m, t, email, author: who.label, text: p.text, updated: now, keyId: await myKeyId(email) };
      await updateNotes(p.m, { op: 'upsert', note });
      await share(p.m, note);
    })().catch((e) => setStatus(`Not saved: ${e}`));
  };

  // A new manuscript: save the old one's note, pick up this session's note
  // if it's still under an hour old, and fetch the shared notes.
  useEffect(() => {
    flush();
    setStatus('');
    setEditing(null);
    session.current = null;
    if (!current || !me) return setDraft('');
    const open = sessionNote(list, me.identity.email, nowS());
    if (open) session.current = { m: current, t: open.t };
    setDraft(open?.text ?? '');
    if (!server || !knownTitle) return;
    let live = true;
    void titleHash(knownTitle)
      .then((h) => listNotes(server, me, current, h))
      .then((got) => (live ? updateNotes(current, { op: 'merge', server: got }) : undefined))
      .catch((e) => live && setStatus(`Couldn't fetch shared notes: ${e instanceof Error ? e.message : e}`));
    return () => {
      live = false;
    };
  }, [current, !!me, server, knownTitle]);
  useEffect(() => {
    addEventListener('pagehide', flush);
    return () => {
      removeEventListener('pagehide', flush);
      flush();
    };
  }, []);

  if (!current) return <p class="muted">Open a manuscript to see its notes.</p>;
  if (!me) return <AskName site={site} />;
  const email = me.identity.email;
  const type = (text: string) => {
    setDraft(text);
    setStatus('Saving…');
    pending.current = { m: current, text };
    clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, NOTE_SAVE_MS);
  };
  const saveEdit = async (n: Note, text: string) => {
    setEditing(null);
    if (!text.trim()) return remove(n);
    const next: Note = { ...n, text, updated: nowS(), synced: false, keyId: await myKeyId(email) };
    await updateNotes(current, { op: 'upsert', note: next });
    if (session.current?.t === n.t) setDraft(text);
    await share(current, next);
  };
  const remove = async (n: Note) => {
    if (!window.confirm(`Delete this note by ${n.author}?`)) return;
    await updateNotes(current, { op: 'remove', t: n.t, email: n.email });
    if (n.email === email && session.current?.t === n.t) {
      session.current = null;
      setDraft('');
    }
    await share(current, null, { t: n.t, email: n.email });
  };
  const ban = async (n: Note) => {
    if (!n.keyId || !window.confirm(`Ban the key ${n.author} wrote this note with? It won't be able to send notes again.`)) return;
    await banKey(server, me, n.keyId).then(() => setStatus('Key banned')).catch((e) => setStatus(`Not banned: ${e instanceof Error ? e.message : e}`));
  };
  // The session note shows in the box below, not in the list.
  const shown = list.filter((n) => !(n.email === email && n.t === session.current?.t));
  return (
    <section>
      <h2>E-MC notes on {current}</h2>
      <p class="muted">E-MC's own notes, separate from MC's Notes (Add a Note). They never appear in MC.</p>
      {shown.length === 0 && <p class="muted">No other notes yet.</p>}
      {shown.map((n) => (
        <div class="note">
          <div class="note-head">
            {n.author} · {when(n.t)}
            {n.updated - n.t > 60 && <span class="muted"> (edited {when(n.updated)})</span>}
          </div>
          {editing?.t === n.t && n.email === email ? (
            <>
              <textarea value={editing.text} onInput={(e) => setEditing({ t: n.t, text: (e.target as HTMLTextAreaElement).value })} />
              <button class="act" onClick={() => void saveEdit(n, editing.text)}>Save</button>{' '}
              <button class="act" onClick={() => setEditing(null)}>Cancel</button>
            </>
          ) : (
            <div class="note-text">{n.text}</div>
          )}
          <div class="note-actions">
            {canEdit(n, email) && editing?.t !== n.t && <button class="act" onClick={() => setEditing({ t: n.t, text: n.text })}>Edit</button>}
            {canDelete(n, email, roles) && <button class="act" onClick={() => void remove(n)}>Delete</button>}
            {server && n.keyId && n.email !== email && (roles.coChair || roles.eic) && <button class="act" title="Project owner only" onClick={() => void ban(n)}>Ban key</button>}
          </div>
        </div>
      ))}
      <h2 style="margin-top:10px">{session.current ? `Your note · ${when(session.current.t)}` : 'New note'}</h2>
      <textarea
        value={draft}
        placeholder={`Signed as ${me.label}`}
        onInput={(e) => type((e.target as HTMLTextAreaElement).value)}
        onBlur={flush}
      />
      <p class="muted">{status || (server ? 'Saved as you type and shared with the notes server.' : 'Saved as you type, in this browser only.')} After an hour away, your next note starts fresh.</p>
    </section>
  );
}

/** " · 1898ea0 · 20 Nov 10:17" for a test build in developer mode: which build Chrome is running. */
function buildLabel(): string {
  const b = typeof __EMC_BUILD__ === 'undefined' ? null : __EMC_BUILD__;
  if (!b) return '';
  const at = new Date(b.at).toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  return `${b.commit ? ` · ${b.commit}` : ''} · ${at}`;
}

/** Whether the live log file is being written (test builds, developer mode). */
function LiveLogStatus() {
  const s = useStorage<LiveLogState | null>('session', LIVE_LOG_KEY, null);
  if (!chrome.runtime.getManifest().permissions?.includes('nativeMessaging')) return null;
  return (
    <p class="muted">
      Live log file:{' '}
      {s?.state === 'writing' ? <code>{s.path}</code> : s ? `not available (${s.error ?? 'unknown'}). In Terminal: cd ~/gits/electric-mc/extension && make install-log-host, then reload E-MC in chrome://extensions. Needed again only if the checkout moves or the helper script loses its execute permission.` : 'nothing written yet'}
    </p>
  );
}

function LogView({ flash }: { flash: (s: string) => void }) {
  const log = useStorage<LogEntry[]>('local', KEY.log, []);
  const [level, setLevel] = useState<Level | 'all'>('all');
  const [saveAs, setSaveAs] = useState(false);
  const order: Level[] = ['debug', 'info', 'warn', 'error'];
  const shown = log.filter((e) => level === 'all' || order.indexOf(e.level) >= order.indexOf(level)).slice(-300).reverse();

  const exp = async (redacted: boolean) => {
    const data = buildExport(log, redacted, chrome.runtime.getManifest().version, navigator.userAgent);
    const name = `logs/electric-mc-log-${redacted ? 'redacted' : 'FULL'}-${stamp()}.json`;
    await download(name, JSON.stringify(data, null, 1), 'application/json', saveAs);
    flash(redacted ? `Saved Downloads/electric-mc/${name}. This one is safe to send us.` : `Saved Downloads/electric-mc/${name}. It contains names and titles: don't share it.`);
  };

  return (
    <>
      <section style="display:flex;gap:6px;flex-wrap:wrap;align-items:center">
        <button class="act" onClick={() => void exp(true)}>Export for sharing (redacted)</button>
        <button class="act" onClick={() => void exp(false)}>Export full</button>
        <button class="act" onClick={() => void chrome.storage.local.set({ [KEY.log]: [] })}>Clear</button>
        <label class="chk"><input type="checkbox" checked={saveAs} onChange={(e) => setSaveAs((e.target as HTMLInputElement).checked)} />Ask where to save</label>
      </section>
      <LiveLogStatus />
      <section>
        <h2>Log ({log.length} entries, newest first)</h2>
        <select value={level} onChange={(e) => setLevel((e.target as HTMLSelectElement).value as Level | 'all')}>
          <option value="all">all</option>
          {order.map((l) => <option value={l}>{l}+</option>)}
        </select>
        <table class="log">
          {shown.map((e) => (
            <tr class={e.level}>
              <td>{e.ts.slice(11, 19)}</td>
              <td>{e.level}</td>
              <td>{e.event}</td>
              <td>{summary(e.data)}</td>
            </tr>
          ))}
        </table>
      </section>
    </>
  );
}

function summary(d: unknown): string {
  if (!d || typeof d !== 'object') return d === undefined ? '' : String(d as string | number | boolean | null);
  const r = d as Partial<ParseResult>;
  if (r.pageType) {
    const n = r.rows ? ` ${r.rows.length} rows` : r.queues ? ` ${r.queues.length} queues` : r.manuscript ? ` ${r.manuscript.id}` : '';
    return `${r.pageType} ${Math.round((r.confidence ?? 0) * 100)}%${n}${r.warnings?.length ? ` ⚠ ${r.warnings.join('; ')}` : ''}`;
  }
  return JSON.stringify(d).slice(0, 160);
}

/**
 * Remove everything Electric MC stored in this browser except the settings:
 * every storage.local key, each tab's latest parse, and the note-signing keys
 * in IndexedDB. The record of tabs whose side panel is switched off stays,
 * since Chrome needs it to put the panel back.
 */
async function clearAllData() {
  if (!window.confirm('Clear all Electric MC data in this browser: the Seen list, your notes, the To EIC list, the roles and flags learned, who is logged in, the log, AE assignment counts, the Opinions roster, the AE profiles, the team database, the AE menu config, the manuscript database and each manuscript’s history, the Publication In-Flight (PIF) Sheet settings and unsent rows, the activity times and this browser\'s note-signing keys (a new key is made the next time you post)? Your settings are kept. This cannot be undone.')) return;
  const cleared = (await chrome.runtime.sendMessage({ type: 'clear-all-data' } satisfies Msg)) as { ok: boolean; error?: string } | undefined;
  if (!cleared?.ok) throw new Error(cleared?.error ?? 'Could not finish clearing local data');
}

/** Where "Download all submissions" saves PDFs (lib/downloaddir.ts): Downloads unless a folder was picked. */
function DownloadDirSetting({ flash }: { flash: (s: string) => void }) {
  const [dir, setDir] = useState<string | null>(null);
  useEffect(() => void downloadDir().then((d) => setDir(d?.name ?? null)), []);
  return (
    <p>
      Downloaded submissions go to <b>{dir ?? 'Downloads'}</b>.{' '}
      <button
        class="act"
        onClick={() => {
          pickDownloadDir().then((name) => {
            if (!name) return;
            setDir(name);
            flash(`Submissions will be saved in ${name}`);
          }, (e: unknown) => flash(`Couldn't set the folder: ${String(e)}`));
        }}
      >
        Set download directory
      </button>
      {dir && (
        <>
          {' '}
          <button class="act" onClick={() => void forgetDownloadDir().then(() => { setDir(null); flash('Submissions will be saved in Downloads'); }, (e: unknown) => flash(`Could not forget the folder: ${String(e)}`))}>Use Downloads</button>
        </>
      )}
    </p>
  );
}

function SettingsView({ flash }: { flash: (s: string) => void }) {
  const erasurePending = useStorage<boolean>('local', KEY.clearPending, false);
  const [s, setS] = useState<Settings>(DEFAULT_SETTINGS);
  useEffect(() => void getSettings().then(setS), []);
  // Changes made elsewhere (the toolbar menu, another window) show up here too.
  const synced = useStorage<Partial<Settings> | null>(SETTINGS_AREA, KEY.settings, null);
  useEffect(() => {
    if (synced) setS({ ...DEFAULT_SETTINGS, ...synced });
  }, [synced]);
  const update = (p: Partial<Settings>) => {
    const next = { ...s, ...p };
    setS(next);
    void saveSettings(next);
  };
  const box = (k: 'developer' | 'rewriteTitle' | 'autoLogin' | 'loginToCoChair' | 'autoTakeAction' | 'highlightRevisions' | 'flagLabels' | 'oneButtonReject' | 'lookupEarlierVersions' | 'autoAttach' | 'keepAlive' | 'autoAdvance' | 'backPages' | 'pdfWordCount' | 'midTooltips' | 'backLinkExperiment', label: string) => (
    <label class="chk"><input type="checkbox" checked={s[k]} onChange={(e) => update({ [k]: (e.target as HTMLInputElement).checked })} />{label}</label>
  );
  const adv = s.showAdvanced;
  return (
    <section>
      <h2>Page layout</h2>
      <label class="chk"><input type="checkbox" checked={s.fullWidth} onChange={(e) => update({ fullWidth: (e.target as HTMLInputElement).checked })} />Use the full window width (half an inch margin)</label>
      <label class="chk">
        Text size
        <select value={String(s.fontSize)} onChange={(e) => update({ fontSize: Number((e.target as HTMLSelectElement).value) })}>
          {FONT_CHOICES.map((n) => <option value={String(n)}>{n ? `${n}px` : `MC default (${MC_FONT_PX}px)`}</option>)}
        </select>
      </label>
      <label class="chk">
        Open PDFs at
        <select value={String(s.pdfZoom)} onChange={(e) => update({ pdfZoom: Number((e.target as HTMLSelectElement).value) })}>
          {[0, 125, 150, 175, 200].map((n) => <option value={String(n)}>{n ? `${n}%` : "Chrome's fit to width"}</option>)}
        </select>
      </label>
      <label class="chk"><input type="checkbox" checked={s.hidePageHeader} onChange={(e) => update({ hidePageHeader: (e.target as HTMLInputElement).checked })} />Put the page title ("View Manuscripts", "Search Results") on top, not in a left column</label>
      <label class="chk"><input type="checkbox" checked={s.textButtons} onChange={(e) => update({ textButtons: (e.target as HTMLInputElement).checked })} />Text buttons: draw MC's picture buttons as text that follows the text size, with Commit Decision bold in the E-MC color</label>
      <label class="chk"><input type="checkbox" checked={s.tightMode} onChange={(e) => update({ tightMode: (e.target as HTMLInputElement).checked })} />Tight mode: fold away the journal logo after a second, and drop MC's instructions line and empty space</label>
      <label class="chk">
        Web of Science Reviewer Locator{' '}
        <select value={s.webOfScience} onChange={(e) => update({ webOfScience: (e.target as HTMLSelectElement).value as Settings['webOfScience'] })}>
          <option value="closed">closed</option>
          <option value="open">open</option>
          <option value="removed">removed</option>
        </select>
      </label>
      <h2 style="margin-top:12px">Features</h2>
      {box('highlightRevisions', 'Highlight revisions (bold, yellow row) in manuscript lists')}
      {box('oneButtonReject', 'One-button review next to MC\'s Assign button (co-chairs)')}
      {box('flagLabels', 'Name MC\'s flag icons (learned from the Flag This Manuscript panel)')}
      {box('pdfWordCount', "Count the words in manuscript PDFs (the body only: no cover page, line numbers or references)")}
      {box('midTooltips', 'Show what Electric MC knows (title, authors, word count) when the pointer rests on a manuscript ID on MC’s pages; right-click one for its audit log')}
      {box('autoLogin', 'Log me in once my password manager fills the login form')}
      {box('loginToCoChair', 'After I log in, go to the Co-Chair Center (when I could also pick the Associate Editor Center)')}
      {box('autoAdvance', 'After I submit a recommendation or commit a decision, go on to the next manuscript in the list, on the same task')}
      {box('keepAlive', 'Keep me logged in (after 10 idle minutes, for up to 48 hours; Ctrl+Shift+K sends one now)')}
      <label>
        Your name on notes (MC's name is shown with it when they differ)
        <input class="search" value={s.displayName} onChange={(e) => update({ displayName: (e.target as HTMLInputElement).value.trim() })} />
      </label>
      <DownloadDirSetting flash={flash} />
      <AeMenuSettings flash={flash} advanced={adv} />
      {s.disabledHosts.length > 0 && <p>Off on: {s.disabledHosts.join(', ')}</p>}
      <label class="chk" style="margin-top:12px"><input type="checkbox" checked={adv} onChange={(e) => update({ showAdvanced: (e.target as HTMLInputElement).checked })} />Show advanced settings</label>
      {adv && <>
        <h2 style="margin-top:12px">More features</h2>
        {box('lookupEarlierVersions', "On a revision, show earlier versions' AEs (from versions you've opened)")}
        {box('rewriteTitle', 'Rewrite page titles (history and Back menu)')}
        {box('autoTakeAction', 'Always Take Action after a search that finds a single manuscript')}
        {box('autoAttach', 'Press Attach as soon as I select a file')}
        {canKeepBackPages() && box('backPages', 'Back shows the page as it was, instead of "Confirm Form Resubmission" (test builds; MC pages stay in Chrome\'s cache)')}
        <h2 style="margin-top:12px">Notes server</h2>
        <label>
          Notes server (blank keeps notes in this browser)
          <input class="search" value={s.notesServer} placeholder="https://….lambda-url.us-east-2.on.aws/" onChange={(e) => update({ notesServer: (e.target as HTMLInputElement).value.trim() })} />
        </label>
        <h2 style="margin-top:12px">Developer</h2>
        {box('developer', 'Developer mode: debug badge, full log, capture, raw data')}
        {s.developer && canKeepBackPages() && box('backLinkExperiment', 'Back-link experiment: mark pages shown by Back and log what MC does with their links (needs "Back shows the page as it was")')}
        {s.developer && <label>
          Manuscript ID pattern (blank for default)
          <input style="width:100%" value={s.idPattern ?? ''} onChange={(e) => update({ idPattern: (e.target as HTMLInputElement).value || undefined })} />
        </label>}
      </>}
      <h2 style="margin-top:12px">About Electric MC</h2>
      <p>
        <a href="#" onClick={(e) => { e.preventDefault(); void chrome.tabs.create({ url: chrome.runtime.getURL('welcome.html') }); }}>Welcome and getting started</a>
        {' · '}
        <a href="#" onClick={(e) => { e.preventDefault(); void chrome.tabs.create({ url: chrome.runtime.getURL('whatsnew.html') }); }}>What's new</a>
        {' · '}
        <a href={`${WEBSITE_URL}/`} target="_blank" rel="noreferrer">E-MC website</a>
        {' · '}
        <a href={WHATS_NEW_URL} target="_blank" rel="noreferrer">What's new online</a>
        {' · '}
        <a href={RELEASE_NOTES_URL} target="_blank" rel="noreferrer">Release notes online</a>
      </p>
      <h2 style="margin-top:12px">Stored data</h2>
      <p>Manuscripts you haven't viewed in 2 years are removed automatically.</p>
      {erasurePending && <p role="status">Data erasure hasn't finished. Sheet transfers are paused. If it was interrupted, choose Clear all data again to confirm.</p>}
      <button class="act" onClick={() => void clearAllData().catch((e: unknown) => flash(String(e)))}>Clear all data</button>
      <p class="muted">Saved in your Chrome profile, so they follow you to any computer where you're signed in to Chrome. Version v{chrome.runtime.getManifest().version}</p>
    </section>
  );
}

installMidHoverViaRuntime(document);
render(<App />, document.getElementById('app')!);
installQuickTips();
