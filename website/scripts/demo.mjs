// Build and serve the synthetic fixtures used for website screenshots.
// esbuild comes from the extension's existing development dependencies.
// The local server exposes only the generated fixture directory and invented
// legacy icons; neither the repository nor private var/ data is served.
// These bundles are excluded from Zola and the extension package.
// Use make site-demo-build to build or make site-demo to preview on localhost.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { readFile, writeFile, mkdir, copyFile } from 'node:fs/promises';
import { fileURLToPath } from 'node:url';
import { resolve, extname } from 'node:path';
const root = fileURLToPath(new URL('../../', import.meta.url));
const out = resolve(root, '.tmp/website-demo');
const require = createRequire(resolve(root, 'extension/package.json'));
const { build } = require('esbuild');
const { version } = JSON.parse(await readFile(resolve(root, 'extension/package.json'), 'utf8'));
await mkdir(out, { recursive: true });
await build({ absWorkingDir: root, entryPoints: { demo: 'website/examples/demo.mjs', panel: 'website/examples/panel.mjs', releases: 'website/examples/releases.mjs' }, outdir: out, bundle: true, format: 'esm', platform: 'browser', jsx: 'automatic', jsxImportSource: 'preact', external: ['@huggingface/transformers'], define: { __EMC_DEMO_VERSION__: JSON.stringify(version) }, logLevel: 'warning' });
await Promise.all(['demo.html', 'demo.css'].map((name) => copyFile(resolve(root, 'website/examples', name), resolve(out, name))));
await copyFile(resolve(root, 'extension/entrypoints/sidepanel/style.css'), resolve(out, 'panel.css'));
await copyFile(resolve(root, 'extension/entrypoints/whatsnew/style.css'), resolve(out, 'releases.css'));
await copyFile(resolve(root, 'website/static/releases.json'), resolve(out, 'releases.json'));
await writeFile(resolve(out, 'releases.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Electric MC release reader preview</title><link rel="stylesheet" href="releases.css"></head><body><div id="app"></div><script type="module" src="releases.js"></script></body></html>');
await writeFile(resolve(out, 'panel.html'), '<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Synthetic Electric MC panel</title><link rel="stylesheet" href="panel.css"></head><body><div id="app"></div><script type="module" src="panel.js"></script></body></html>');
console.log('Built synthetic screenshot fixtures in .tmp/website-demo');
if (!process.argv.includes('--build')) {
  const types = { '.html': 'text/html', '.css': 'text/css', '.js': 'text/javascript', '.json': 'application/json' };
  const allowed = new Set(['demo.html', 'demo.css', 'demo.js', 'panel.html', 'panel.css', 'panel.js', 'releases.html', 'releases.css', 'releases.js', 'releases.json']);
  createServer(async (req, res) => {
    const path = new URL(req.url, 'http://127.0.0.1').pathname;
    if (/^\/images\/en_US\/(buttons|icons)\/[a-z_]+\.gif$/.test(path)) {
      const arrow = path.includes('mss');
      const prev = path.includes('prev');
      const shape = arrow
        ? `<defs><radialGradient id="face" cx="35%" cy="30%"><stop stop-color="${prev ? '#fff' : '#f5e0bc'}"/><stop offset="1" stop-color="${prev ? '#bcbfb9' : '#c9a574'}"/></radialGradient></defs><circle cx="12" cy="12" r="10.5" fill="#d2d0c8" stroke="#aaa"/><circle cx="12" cy="12" r="9" fill="url(#face)" stroke="#88877f" stroke-width="1.5"/><path d="${prev ? 'M13 6L6 12l7 6v-4h5v-4h-5Z' : 'M11 6l7 6-7 6v-4H6v-4h5Z'}" fill="#77776e"/>`
        : '<rect x="3" y="3" width="12" height="12" rx="1" fill="none" stroke="#888"/><path d="M6 7h6M6 10h6M6 13h4" stroke="#888"/>';
      res.writeHead(200, { 'Content-Type': 'image/svg+xml' }); res.end(`<svg xmlns="http://www.w3.org/2000/svg" width="${arrow ? 24 : 18}" height="${arrow ? 24 : 18}">${shape}</svg>`); return;
    }
    const name = path === '/' ? 'demo.html' : path.slice(1);
    if (!allowed.has(name)) { res.writeHead(404); res.end('Not a fixture asset'); return; }
    try { const data = await readFile(resolve(out, name)); res.writeHead(200, { 'Content-Type': types[extname(name)] }); res.end(data); }
    catch (error) { console.error(error); res.writeHead(500); res.end('Fixture asset unavailable'); }
  }).listen(1112, '127.0.0.1', () => console.log('Synthetic fixtures: http://127.0.0.1:1112/'));
}
