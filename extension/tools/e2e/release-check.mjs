// Verify release-reader behavior in an actual packaged extension origin.
// A fresh Chromium profile loads the current build without changing permissions.
// Opening the bundled page must not request public release information.
// A real local HTTP server checks ordinary CORS without host permissions;
// it returns the generated public feed, not a mocked browser response.
// Website generation precedes this check through the root Makefile target.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { mkdtemp, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { chromium } from 'playwright';

const dir = resolve('build/chrome-mv3');
const feed = await readFile('../website/static/releases.json', 'utf8');
const profile = await mkdtemp(join(tmpdir(), 'emc-releases-'));
let requests = 0;
const server = createServer((req, res) => {
  requests++;
  assert.equal(req.headers.cookie, undefined);
  assert.equal(req.headers.referer, undefined);
  res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*' });
  res.end(feed);
});
let context;
try {
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const url = `http://127.0.0.1:${server.address().port}/releases.json`;
  context = await chromium.launchPersistentContext(profile, { headless: true, channel: 'chromium', args: [`--disable-extensions-except=${dir}`, `--load-extension=${dir}`] });
  const worker = context.serviceWorkers()[0] ?? await context.waitForEvent('serviceworker', { timeout: 15_000 });
  const id = new URL(worker.url()).host;
  const page = await context.newPage();
  let downloads = 0;
  page.on('request', (r) => { if (r.url() === 'https://ustpc.github.io/electric-mc/releases.json') downloads++; });
  await page.goto(`chrome-extension://${id}/whatsnew.html`);
  await page.getByRole('button', { name: 'Download release notes', exact: true }).waitFor();
  assert.equal(await page.getByRole('alert').count(), 0);
  assert.equal(downloads, 0, 'Opening the bundled page made a release request');
  assert.equal(requests, 0);
  // Evaluate only the transport from the real page origin: public feed is not
  // deployed until merge, and the production URL must stay fixed in the package.
  const received = await page.evaluate(async (url) => {
    const r = await fetch(url, { mode: 'cors', credentials: 'omit', referrerPolicy: 'no-referrer' });
    if (!r.ok) throw new Error(`HTTP ${r.status}`);
    return r.json();
  }, url);
  assert.equal(received.schema_version, 1);
  assert.equal(received.source.version, JSON.parse(feed).source.version);
  assert.equal(requests, 1);
  console.log('release-check: bundled page opens without downloading; real CORS fetch succeeds with unchanged host permissions');
} finally {
  await context?.close();
  await new Promise((resolve) => server.close(resolve));
  await rm(profile, { recursive: true, force: true });
}
