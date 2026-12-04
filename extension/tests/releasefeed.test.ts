// @vitest-environment node
// Exercise the public release contract and its actual HTTP download path.
// Synthetic feeds cover version ordering, source consistency and invalid data.
// A local server supplies real responses, including status, size and UTF-8 errors.
// No network mocking or production request is needed to test these boundaries.
// The shipped announcement data is also checked against the canonical changelog.
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createServer } from 'node:http';
import { readFile } from 'node:fs/promises';
import { downloadReleaseFeed, MAX_FEED_BYTES, parseReleaseFeed } from '../lib/releasefeed';
import { MAJOR } from '../lib/whatsnew';

const feed = () => ({ schema_version: 1, source: { version: '0.0.119', date: '2026-12-03' }, store: { version: '0.0.113', updated: '2026-11-29', checked: '2026-12-03' }, releases: [
  { version: '0.0.119', date: '2026-12-03', notes: '### Added\n\nSynthetic notes — café <script>example</script>', highlights: ['Synthetic update'] },
  { version: '0.0.118', date: '2026-11-30', notes: 'Earlier synthetic notes.', highlights: [] },
] });
let base = '';
let receivedHeaders: { cookie?: string; referer?: string } = {};
const server = createServer((req, res) => {
  receivedHeaders = { cookie: req.headers.cookie, referer: req.headers.referer };
  if (req.url === '/status') { res.writeHead(503); res.end(); return; }
  if (req.url === '/redirect') { res.writeHead(302, { Location: '/valid' }); res.end(); return; }
  res.setHeader('Content-Type', 'application/json');
  if (req.url === '/big') res.end(' '.repeat(MAX_FEED_BYTES + 1));
  else if (req.url === '/utf8') res.end(Buffer.from([0xff]));
  else if (req.url === '/invalid') res.end('{');
  else if (req.url === '/schema') res.end('{"schema_version":2}');
  else res.end(JSON.stringify(feed()));
});
beforeAll(async () => {
  await new Promise<void>((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  const address = server.address();
  if (!address || typeof address === 'string') throw new Error('No local HTTP address');
  base = `http://127.0.0.1:${address.port}`;
});
afterAll(async () => { await new Promise<void>((resolve, reject) => server.close((e) => e ? reject(e) : resolve())); });

describe('release feed', () => {
  it('preserves Markdown as text and keeps source/store versions distinct', () => {
    expect(parseReleaseFeed(feed())).toEqual(feed());
  });
  it('rejects unknown schema, missing notes, wrong source and invalid dates', () => {
    expect(() => parseReleaseFeed({ ...feed(), schema_version: 2 })).toThrow('schema_version');
    const missing = feed(); missing.releases[0]!.notes = '';
    expect(() => parseReleaseFeed(missing)).toThrow('notes');
    expect(() => parseReleaseFeed({ ...feed(), source: { version: '0.0.120', date: '2026-12-03' } })).toThrow('source differs');
    expect(() => parseReleaseFeed({ ...feed(), store: { ...feed().store, checked: '2026-02-30' } })).toThrow('date');
  });
  it('rejects empty, duplicated or ascending release lists and nontext highlights', () => {
    expect(() => parseReleaseFeed({ ...feed(), releases: [] })).toThrow('releases');
    expect(() => parseReleaseFeed({ ...feed(), releases: [feed().releases[0], feed().releases[0]] })).toThrow('duplicate');
    expect(() => parseReleaseFeed({ ...feed(), releases: feed().releases.toReversed() })).toThrow('order');
    expect(() => parseReleaseFeed({ ...feed(), releases: [{ ...feed().releases[0], highlights: [null] }] })).toThrow('highlight');
  });
  it('downloads a real response without cookies or a referrer', async () => {
    expect(await downloadReleaseFeed(`${base}/valid`)).toEqual(feed());
    expect(receivedHeaders).toEqual({ cookie: undefined, referer: undefined });
  });
  it('surfaces HTTP, redirect, malformed JSON, schema, size and encoding failures', async () => {
    await expect(downloadReleaseFeed(`${base}/status`)).rejects.toThrow('HTTP 503');
    await expect(downloadReleaseFeed(`${base}/redirect`)).rejects.toThrow();
    await expect(downloadReleaseFeed(`${base}/invalid`)).rejects.toThrow();
    await expect(downloadReleaseFeed(`${base}/schema`)).rejects.toThrow('schema_version');
    await expect(downloadReleaseFeed(`${base}/big`)).rejects.toThrow('2 MiB');
    await expect(downloadReleaseFeed(`${base}/utf8`)).rejects.toThrow();
  });
  it('ships only announcements with matching canonical release dates and descending versions', async () => {
    const changelog = await readFile(new URL('../CHANGELOG.md', import.meta.url), 'utf8');
    for (const r of MAJOR) expect(changelog).toContain(`## ${r.version} (${r.date})`);
    for (let i = 1; i < MAJOR.length; i++) expect(Number(MAJOR[i - 1]!.version.split('.')[2])).toBeGreaterThan(Number(MAJOR[i]!.version.split('.')[2]));
  });
});
