import { defineConfig } from 'wxt';
import preact from '@preact/preset-vite';
import { defaultClientConditions } from 'vite';
import { execSync } from 'node:child_process';
import pkg from './package.json' with { type: 'json' };
import { localRuntime } from './scripts/local-runtime';

// Electric MC test extension. See doc/planning/Technical Stack and Architecture.md.
// STORE=1 builds the Chrome Web Store package: its name and description
// are the listing's. Without it the build is labeled as a test build.
const STORE = !!process.env.STORE;

// Test builds carry their commit and build time, shown in the side panel in
// developer mode, so it's clear which build Chrome is running.
function commit(): string {
  try {
    return execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] }).toString().trim();
  } catch {
    return '';
  }
}
const BUILD = STORE ? null : { commit: commit(), at: new Date().toISOString() };

export default defineConfig({
  // Builds go to build/chrome-mv3 (WXT's default is .output/).
  outDir: 'build',
  manifest: {
    // Semantic versioning; the version lives in package.json.
    name: STORE ? 'Electric MC' : `Electric MC (test build v${pkg.version})`,
    description: STORE
      ? 'Makes ScholarOne Manuscripts easier for editors: readable titles, revisions, a grouped AE menu, notes and on to the next manuscript.'
      : 'Parses ScholarOne Manuscripts (MC) pages, rewrites page titles, and logs what it finds so the parsers can be validated.',
    // Test builds may also write a live log file through tools/log-host.
    permissions: ['storage', 'sidePanel', 'downloads', 'tabs', 'contextMenus', ...(STORE ? [] : ['nativeMessaging', 'declarativeNetRequestWithHostAccess'])],
    host_permissions: ['https://*.manuscriptcentral.com/*'],
    // Test builds only: the manuscript database Sheet (developer mode, lib/sheetdb.ts)
    // writes through an Apps Script web app. Optional: Chrome asks when the
    // person presses Allow in the PIF tab, never at install.
    ...(STORE ? {} : { optional_host_permissions: ['https://script.google.com/*', 'https://script.googleusercontent.com/*'] }),
    // The project's website (the store listing points there too).
    homepage_url: 'https://ustpc.github.io/electric-mc/',
    icons: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    action: {
      default_title: `Electric MC v${pkg.version}`,
      default_icon: { 16: 'icon/16.png', 32: 'icon/32.png', 48: 'icon/48.png', 128: 'icon/128.png' },
    },
    side_panel: { default_path: 'sidepanel.html' },
    // pdf.js, which the content script imports on PDF pages only, for the
    // word count (lib/pdfcount.ts). Not a permission: it lets MC's pages
    // load these two files from the extension.
    web_accessible_resources: [{ resources: ['pdfjs/pdf.min.mjs', 'pdfjs/pdf.worker.min.mjs'], matches: ['https://*.manuscriptcentral.com/*'] }],
    // The side panel runs the bundled embedding model in WebAssembly for AE
    // suggestions (lib/embed.ts). Only the extension's own files can run.
    content_security_policy: { extension_pages: "script-src 'self' 'wasm-unsafe-eval'; object-src 'self';" },
  },
  vite: () => ({
    define: { __EMC_BUILD__: JSON.stringify(BUILD) },
    // localRuntime() strips the CDN and Hugging Face addresses from
    // Transformers.js (MV3: no remotely hosted code).
    plugins: [preact(), localRuntime()],
    resolve: {
      // AE suggestions run the model on the CPU, so use ONNX's plain WASM
      // build, loaded from public/ort (scripts/fetch-model.mjs), instead of
      // the WebGPU build with its own 27 MB copy.
      alias: { 'onnxruntime-web/webgpu': 'onnxruntime-web/wasm' },
      conditions: ['onnxruntime-web-use-extern-wasm', ...defaultClientConditions],
    },
  }),
});
