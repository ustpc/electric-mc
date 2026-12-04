// Preview the real bundled release reader using only local synthetic transport.
// The component and validator are unchanged; its loader fetches a local feed.
// The server copies generated public release JSON into its whitelisted output.
// A fixed installed version mirrors the package without accessing Chrome data.
// This fixture is local-only and is never published by Zola or the extension.
import { h, render } from '../../extension/node_modules/preact/dist/preact.mjs';
import { App } from '../../extension/entrypoints/whatsnew/app';
import { downloadReleaseFeed } from '../../extension/lib/releasefeed';
globalThis.chrome = { runtime: { getManifest: () => ({ version: __EMC_DEMO_VERSION__ }) } };
render(h(App, { loadFeed: () => downloadReleaseFeed(`${location.origin}/releases.json`) }), document.getElementById('app'));
