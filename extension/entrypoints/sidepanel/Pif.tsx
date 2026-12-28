// The side panel's Publication In-Flight (PIF) tab (developer mode, 0.0.138; renamed from Dashboards in 0.9.0): the manuscript
// database Google Sheet. Where to send rows (the Apps Script web app URL and
// its token), Chrome's permission to reach it, a connection test, sending
// every manuscript in the database, and the column list with the AI-only columns marked.
// Rows are sent by the background (lib/sheetsync.ts).

import { useEffect, useRef, useState } from 'preact/hooks';
import { KEY, type Msg } from '../../lib/messages';
import scriptSource from '../../../tools/sheets/Code.gs?raw';
import { COLUMNS, olderScript, REQUIRED_SCRIPT_VERSION, SHEET_ORIGINS, supportsSheet, validWebAppUrl, type ColumnSource, type ScriptReply, type SheetAttempt, type SheetConfig, type SheetConfigReply, type SheetRow } from '../../lib/sheetdb';

const SETUP_URL = 'https://github.com/ustpc/electric-mc/blob/main/tools/sheets/README.md';

const SOURCE: Record<ColumnSource, string> = {
  mc: 'MC page',
  emc: 'E-MC',
  pdf: 'PDF word count',
  ai: 'AI (not until approved)',
};

function useLocal<T>(key: string, fallback: T): T {
  const [v, setV] = useState<T>(fallback);
  useEffect(() => {
    let live = true;
    void chrome.storage.local.get(key).then((got) => live && setV((got[key] as T) ?? fallback));
    const on = (ch: Record<string, chrome.storage.StorageChange>, area: string) => {
      if (area === 'local' && key in ch) setV((ch[key]?.newValue as T) ?? fallback);
    };
    chrome.storage.onChanged.addListener(on);
    return () => {
      live = false;
      chrome.storage.onChanged.removeListener(on);
    };
  }, [key]);
  return v;
}

export function PifView({ flash }: { flash: (s: string) => void }) {
  const cfg = useLocal<SheetConfig | null>(KEY.sheetDb, null);
  const pending = useLocal<Record<string, SheetRow>>(KEY.sheetPending, {});
  const [url, setUrl] = useState('');
  const [token, setToken] = useState('');
  const [allowed, setAllowed] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [saved, setSaved] = useState(false);
  const savedTimer = useRef<ReturnType<typeof setTimeout>>(undefined);

  useEffect(() => {
    setUrl(cfg?.webAppUrl ?? '');
    setToken(cfg?.token ?? '');
  }, [cfg?.webAppUrl, cfg?.token]);
  useEffect(() => void chrome.permissions.contains({ origins: SHEET_ORIGINS }).then(setAllowed, () => setAllowed(false)), []);

  // The URL and token fields are "dirty" when they differ from what is saved: Revert and Save
  // then appear beside them, and leaving the fields (Tab, or a click elsewhere) saves them.
  // Compared trimmed, as the background saves them.
  const dirty = url.trim() !== (cfg?.webAppUrl ?? '') || token.trim() !== (cfg?.token ?? '');
  const revert = () => {
    setUrl(cfg?.webAppUrl ?? '');
    setToken(cfg?.token ?? '');
  };
  const leave = (e: FocusEvent) => {
    const next = e.relatedTarget as Node | null;
    // Moving between the two fields, or onto Revert or Save, is not leaving.
    if (next && (e.currentTarget as HTMLElement).contains(next)) return;
    if (dirty && !busy && supportsSheet()) void save();
  };
  const save = async () => {
    setSaved(false);
    if (!validWebAppUrl(url)) return flash('That is not an Apps Script web app URL (https://script.google.com/…/exec).');
    if (token.trim() && token.trim().length < 16) return flash('A token is 16 characters or more. Leave it empty if the Sheet\'s script has none.');
    const configure = (confirmation?: string) => chrome.runtime.sendMessage({
      type: 'sheet-configure', webAppUrl: url, token, confirmation,
      previous: cfg ? { webAppUrl: cfg.webAppUrl, token: cfg.token, destination: cfg.destination } : undefined,
    } satisfies Msg) as Promise<SheetConfigReply>;
    setBusy(true);
    try {
      let result = await configure();
      if (result.pending && result.confirmation) {
        if (!window.confirm(`Discard ${result.pending} unsent rows for the previous connection and save this one?`)) return;
        result = await configure(result.confirmation);
      }
      flash(result.ok ? 'Saved.' : result.error ?? 'Could not save the Sheet connection.');
      if (result.ok) {
        setSaved(true);
        clearTimeout(savedTimer.current);
        savedTimer.current = setTimeout(() => setSaved(false), 4000);
      }
    } catch {
      flash('Could not reach the extension to save the connection.');
    } finally {
      setBusy(false);
    }
  };
  const allow = async () => {
    const ok = await chrome.permissions.request({ origins: SHEET_ORIGINS }).catch(() => false);
    setAllowed(ok);
    flash(ok ? 'E-MC may now reach Google Apps Script.' : 'Not allowed.');
  };
  const run = async (type: 'sheet-test' | 'sheet-send-all') => {
    setBusy(true);
    try {
      const r = (await chrome.runtime.sendMessage({ type, destination: cfg?.destination })) as (ScriptReply & { sent?: number; queued?: number }) | undefined;
      if (!r?.ok) flash(`Failed: ${r?.error ?? 'no answer'}`);
      else if (type === 'sheet-test')
        flash(
          r.scriptVersion
            ? `Connected to PIF script ${r.scriptVersion}${r.user ? ` as ${r.user}` : ''}. The sheet has ${r.columns?.length ?? 0} columns.`
            : `Connected, but the Sheet's script is older than 0.9.11: paste the current Code.gs, then Deploy → Manage deployments → pencil → Version: New version.`,
        );
      else flash(`Sent ${r.sent ?? 0} rows.`);
    } finally {
      setBusy(false);
    }
  };

  const setPaused = async (paused: boolean) => {
    setBusy(true);
    try {
      const r = (await chrome.runtime.sendMessage({ type: 'sheet-pause', paused, destination: cfg?.destination } satisfies Msg)) as ScriptReply | undefined;
      flash(r?.ok ? (paused ? 'Sending to the Sheet is off. Rows wait in this browser.' : 'Sending to the Sheet is on.') : `Failed: ${r?.error ?? 'no answer'}`);
    } finally {
      setBusy(false);
    }
  };

  const setColor = async (color: string) => {
    const r = (await chrome.runtime.sendMessage({ type: 'sheet-color', color, destination: cfg?.destination } satisfies Msg)) as ScriptReply | undefined;
    flash(r?.ok ? (color ? 'Cells you write from now on use this color.' : 'Cells you write from now on use the Sheet\'s default color.') : `Failed: ${r?.error ?? 'no answer'}`);
  };

  const waiting = Object.keys(pending).length;
  const configured = !!cfg?.webAppUrl;

  return (
    <>
      <section>
        <h2>Publication In-Flight (PIF): manuscript database in a Google Sheet</h2>
        <p>
          One row per manuscript, keyed by journal and manuscript ID, updated from the MC pages you open. Build views on other sheets of the same
          spreadsheet (<code>QUERY()</code>, <code>FILTER()</code>). <a href={SETUP_URL} target="_blank" rel="noreferrer">How to set up the Sheet and its script</a>.
        </p>
        {!supportsSheet() && <p class="muted">This build can't reach Google Apps Script: the Sheet works in test builds only for now.</p>}
      </section>
      <section>
        <h2>Connection</h2>
        <div onFocusOut={leave}>
        <p>
          <label>
            Web app URL
            <br />
            <input type="url" style="width:100%" placeholder="https://script.google.com/macros/s/…/exec" disabled={busy} value={url} onInput={(e) => setUrl((e.target as HTMLInputElement).value)} />
          </label>
        </p>
        <p>
          <label>
            Token (only if the Sheet's script has one)
            <br />
            <input type="password" style="width:100%" autocomplete="off" disabled={busy} value={token} onInput={(e) => setToken((e.target as HTMLInputElement).value)} />
          </label>
        </p>
        {dirty ? (
          <p style="display:flex;gap:6px;align-items:center">
            <button class="act" disabled={busy} onClick={revert} title="Put back the saved URL and token">Revert</button>
            <button class="act" disabled={busy || !supportsSheet()} onClick={() => void save()}>Save</button>
            <span class="muted">Not saved yet. Leaving the field saves it.</span>
          </p>
        ) : (
          saved && <p class="muted" role="status">Saved.</p>
        )}
        </div>
        {configured && (
          <p>
            <label title="One-way: E-MC sends rows from this browser to the Sheet. Nothing comes back from the Sheet.">
              <input type="checkbox" checked={!cfg?.paused} disabled={busy} onChange={(e) => void setPaused(!(e.target as HTMLInputElement).checked)} /> Send from this browser to
              the Sheet
            </label>
            {cfg?.paused && <span class="muted"> Off: rows wait here and go when you switch it back on.</span>}
          </p>
        )}
        {configured && (
          <p>
            <label title="The text color of the cells this browser writes, so editors sharing the Sheet can tell who updated what">
              My text color in the Sheet{' '}
              <input type="color" value={cfg?.color ?? '#000000'} disabled={busy} onChange={(e) => void setColor((e.target as HTMLInputElement).value)} />
            </label>{' '}
            {cfg?.color ? (
              <button class="act" disabled={busy} onClick={() => void setColor('')}>Use default</button>
            ) : (
              <span class="muted">Sheet default</span>
            )}
          </p>
        )}
        <p style="display:flex;gap:6px;flex-wrap:wrap">
          {supportsSheet() && !allowed && (
            <button class="act" onClick={() => void allow()} title="Chrome asks you to let E-MC reach script.google.com">
              Allow Google Apps Script
            </button>
          )}
          <button
            class="act"
            disabled={!configured}
            onClick={() => void chrome.tabs.create({ url: cfg!.webAppUrl })}
            title="Opens the Sheet's web app once, so Google can ask you to approve it. Electric MC then writes as you."
          >
            Authorize
          </button>
          <button class="act" disabled={!configured || !allowed || busy} onClick={() => void run('sheet-test')}>
            Test connection
          </button>
          <button class="act" disabled={!configured || !allowed || busy} onClick={() => void run('sheet-send-all')} title="Queue a row for every manuscript in the manuscript database and send them">
            Send all manuscripts
          </button>
        </p>
        <p class="muted">
          {allowed ? 'Chrome allows E-MC to reach Google Apps Script.' : 'Chrome has not allowed E-MC to reach Google Apps Script yet.'}
          {cfg?.sheetUrl && (
            <>
              {' '}
              <a href={cfg.sheetUrl} target="_blank" rel="noreferrer">
                Open the Sheet
              </a>
              .{cfg.scriptVersion && ` Sheet script ${cfg.scriptVersion}.`}
            </>
          )}
        </p>
        <p class="muted">
          {cfg?.lastSent ? `Last sent ${new Date(cfg.lastSent).toLocaleString()}; ${cfg.sentRows ?? 0} rows sent in all.` : 'Nothing sent yet.'} {waiting} waiting.
          {cfg?.lastError && <span style="color:#dc2626"> Last error: {cfg.lastError}</span>}
        </p>
        {cfg?.lastAttempt && <Status a={cfg.lastAttempt} />}
        {configured && cfg?.scriptVersion !== undefined && olderScript(cfg.scriptVersion) && <ScriptUpdate have={cfg.scriptVersion} flash={flash} />}
      </section>
      <section>
        <h2>Columns</h2>
        <table class="log">
          <tr>
            <th align="left">Column</th>
            <th align="left">From</th>
            <th align="left">Note</th>
          </tr>
          {COLUMNS.map((c) => (
            <tr class={c.source === 'ai' || c.source === 'pdf' ? 'muted' : ''}>
              <td>{c.header}</td>
              <td>{SOURCE[c.source]}</td>
              <td>{c.note}</td>
            </tr>
          ))}
        </table>
      </section>
    </>
  );
}

/** The PIF tab's status line: the last call to the script, and the Google account it went out as. */
function Status({ a }: { a: SheetAttempt }) {
  const when = new Date(a.at).toLocaleString();
  return (
    <p class="muted" style="border-left:3px solid;padding-left:6px" title="The last call this browser made to the Sheet's script">
      Status: {a.kind === 'test' ? 'test' : 'send'} at {when},{' '}
      {a.ok ? <span style="color:#16a34a">OK ({a.detail})</span> : <span style="color:#dc2626">failed: {a.detail}</span>}.
      <br />
      Google account: {a.user || (a.scriptVersion || a.ok ? 'not reported (the script may run as its owner)' : 'unknown: the script did not answer')}
      {a.scriptVersion ? ` · script ${a.scriptVersion}` : ''}
    </p>
  );
}

/** The Sheet's script is older than this build needs: how to update it, and its new text to paste. */
function ScriptUpdate({ have, flash }: { have: string; flash: (s: string) => void }) {
  const copy = () =>
    navigator.clipboard.writeText(scriptSource).then(
      () => flash(`Copied Code.gs ${REQUIRED_SCRIPT_VERSION}. Paste it over the script in the Sheet's Apps Script editor.`),
      () => flash('Could not copy to the clipboard.'),
    );
  return (
    <div role="alert" style="border:1px solid #b45309;border-radius:4px;padding:6px 8px;margin:6px 0;background:#fffbeb">
      <b>Your Sheet's script is {have}; this version of Electric MC needs {REQUIRED_SCRIPT_VERSION}.</b> Rows are still sent, but newer columns or
      colors may be missing. To update: <button class="act" onClick={() => void copy()}>Copy Code.gs {REQUIRED_SCRIPT_VERSION}</button>, open the Sheet →
      Extensions → Apps Script, select all of Code.gs and paste, Save, then Deploy → Manage deployments → pencil → Version: New version → Deploy.
      Press Test connection afterwards.
    </div>
  );
}
