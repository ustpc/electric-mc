// @vitest-environment node
// Verify that a forged pager marker cannot activate a page-owned script.
// A real loopback server supplies a harmless, synthetic script payload.
// jsdom enables script execution so a bad restoration would actually run it.
// The test waits for document load and checks both requests and execution.
// No MC data, external server or browser API mock is involved.
import { createServer } from 'node:http';
import { JSDOM } from 'jsdom';
import { expect, it } from 'vitest';
import { enlargePagerArrows } from '../lib/restyle';

it('does not load or execute a script carrying a forged saved-image marker', async () => {
  let requests = 0;
  const server = createServer((_req, res) => {
    requests++;
    res.setHeader('Content-Type', 'text/javascript');
    res.end('window.__electricMcProbe = true;');
  });
  await new Promise<void>((resolve) => server.listen(0, '127.0.0.1', resolve));
  let dom: JSDOM | undefined;
  try {
    const address = server.address();
    if (!address || typeof address === 'string') throw new Error('Missing loopback server port');
    const origin = `http://127.0.0.1:${address.port}`;
    dom = new JSDOM(`<script data-emc-pager-src="${origin}/synthetic.js"></script>`, {
      url: origin, resources: 'usable', runScripts: 'dangerously',
    });
    const loaded = new Promise<void>((resolve) => dom!.window.addEventListener('load', () => resolve(), { once: true }));
    enlargePagerArrows(dom.window.document, false);
    await loaded;
    expect(dom.window.document.querySelector('script')!.hasAttribute('src')).toBe(false);
    expect(requests).toBe(0);
    expect((dom.window as unknown as { __electricMcProbe?: boolean }).__electricMcProbe).toBeUndefined();
  } finally {
    dom?.window.close();
    await new Promise<void>((resolve, reject) => server.close((error) => error ? reject(error) : resolve()));
  }
});
