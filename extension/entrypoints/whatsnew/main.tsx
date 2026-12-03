// The What's New page: the major releases (lib/whatsnew.ts) since the version
// the person updated from (?since=), or all of them when opened from Settings.
// Bundled, so it needs no network.

import { render } from 'preact';
import { MAJOR, releasesSince } from '../../lib/whatsnew';

function App() {
  const v = chrome.runtime.getManifest().version;
  const since = new URLSearchParams(location.search).get('since') ?? undefined;
  const list = releasesSince(since, v);
  return (
    <div class="wrap">
      <h1>What's new in <span class="emc">Electric MC</span></h1>
      <p class="lead">You now have version {v}{since ? `, updated from ${since}` : ''}.</p>
      {(list.length ? list : MAJOR.slice(0, 1)).map((r) => (
        <div class="card">
          <h2>Version {r.version}<span class="date">{r.date}</span></h2>
          <ul>{r.items.map((t) => <li>{t}</li>)}</ul>
        </div>
      ))}
      <p class="muted">This page opens only after updates with changes worth knowing about. You can open it again from the side panel's Settings tab.</p>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
