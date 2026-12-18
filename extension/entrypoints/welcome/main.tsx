// The Welcome page, opened once when Electric MC is installed (background.ts,
// lib/whatsnew.ts) and from Settings. Bundled, so it needs no network.

import { render } from 'preact';

function App() {
  const v = chrome.runtime.getManifest().version;
  return (
    <div class="wrap">
      <h1>Welcome to <span class="emc">Electric MC</span></h1>
      <p class="lead">Version {v}. Electric MC makes ScholarOne Manuscripts (formerly Manuscript Central, "MC") easier to use. It isn't made by or affiliated with ScholarOne, Silverchair (which owns ScholarOne) or Clarivate.</p>
      <div class="card">
        <h2>Getting started</h2>
        <ol>
          <li>Pin Electric MC: click the puzzle piece in Chrome's toolbar, then the pin beside Electric MC.</li>
          <li>Go to your journal's MC site (an address ending in <code>manuscriptcentral.com</code>) and log in. Your password manager now fills MC's login form.</li>
          <li>Click the Electric MC icon to open the side panel. It shows what E-MC knows about the page you're on, and its <b>Settings</b> tab has every switch.</li>
          <li>Use MC as usual. Everything E-MC adds to a page is <b class="emc">bold brown</b>, so you can always tell it from MC's own.</li>
        </ol>
      </div>
      <div class="card">
        <h2>Good to know</h2>
        <ul>
          <li>To turn E-MC off for a site, right-click its toolbar icon, or use the switch in the side panel.</li>
          <li>E-MC changes only how MC's pages look and work in your browser. What it reads from MC stays in your Chrome profile and isn't sent anywhere.</li>
          <li>If something looks wrong on an MC page, turn E-MC off for the site to see MC's own page, and tell us what you saw.</li>
        </ul>
      </div>
      <p class="muted">You can open this page again from the side panel's Settings tab.</p>
    </div>
  );
}

render(<App />, document.getElementById('app')!);
