// Show installed-version announcements without requiring a network connection.
// The optional download reads a validated public JSON feed on explicit request.
// Source versions and checked store availability remain separate from installed
// software, and downloaded Markdown is displayed as escaped text, never HTML.
// The loader prop lets the synthetic local preview exercise real HTTP delivery;
// the extension uses the fixed GitHub Pages endpoint by default.
import { useState } from 'preact/hooks';
import { releasesSince } from '../../lib/whatsnew';
import { downloadReleaseFeed, WHATS_NEW_URL, RELEASE_NOTES_URL, type ReleaseFeed } from '../../lib/releasefeed';

export function App({ loadFeed = downloadReleaseFeed }: { loadFeed?: () => Promise<ReleaseFeed> }) {
  const v = chrome.runtime.getManifest().version;
  const since = new URLSearchParams(location.search).get('since') ?? undefined;
  const list = releasesSince(since, v);
  const [feed, setFeed] = useState<ReleaseFeed | null>(null);
  const [selected, setSelected] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const release = feed?.releases.find((r) => r.version === selected);
  async function download() {
    setBusy(true);
    setError('');
    try {
      const next = await loadFeed();
      setFeed(next);
      setSelected(next.releases.some((r) => r.version === v) ? v : next.source.version);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Release notes could not be downloaded.');
    } finally { setBusy(false); }
  }
  return (
    <main class="wrap">
      <h1>What's new in <span class="emc">Electric MC</span></h1>
      <p class="lead">Installed version {v}{since ? `, updated from ${since}` : ''}.</p>
      {(list.length ? list : releasesSince(undefined, v).slice(0, 1)).map((r) => (
        <section class="card" key={r.version}>
          <h2>Version {r.version}<span class="date">{r.date}</span></h2>
          <ul>{r.items.map((t) => <li key={t}>{t}</li>)}</ul>
        </section>
      ))}
      <p class="muted">The summaries above are bundled and work offline. This page opens after updates with changes worth knowing about; reopen it from Settings.</p>
      <section class="card" aria-labelledby="release-history">
        <h2 id="release-history">Complete release history</h2>
        <p>Download current notes from the public website. No manuscript information is sent. Source releases may reach the Chrome Web Store later.</p>
        <button type="button" disabled={busy} onClick={() => void download()}>{busy ? 'Downloading…' : 'Download release notes'}</button>
        <p role="status">{busy ? 'Downloading release notes…' : feed && !error ? 'Release notes downloaded.' : ''}</p>
        {error && <p role="alert">Download failed: {error} Your bundled notes remain available. Try again when connected.</p>}
        {feed && <>
          <p>Latest in source: <b>{feed.source.version}</b> ({feed.source.date}).<br />Latest checked in Chrome Web Store: <b>{feed.store.version}</b> (checked {feed.store.checked}).</p>
          {error && <p class="muted">Showing the previous download below.</p>}
          <label for="release-version">Release version</label>{' '}
          <select id="release-version" value={selected} onChange={(e) => setSelected(e.currentTarget.value)}>
            {feed.releases.map((r) => <option key={r.version} value={r.version}>{r.version}{r.version === v ? ' (installed)' : ''} — {r.date}</option>)}
          </select>
          {release && <article><h3>Version {release.version}</h3><div class="release-notes">{release.notes}</div></article>}
        </>}
        <p><a href={WHATS_NEW_URL} target="_blank" rel="noreferrer">What's new on the website</a>{' · '}<a href={RELEASE_NOTES_URL} target="_blank" rel="noreferrer">All release notes on the website</a></p>
      </section>
    </main>
  );
}
