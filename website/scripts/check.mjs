// Validate the actual Zola artifact rather than only its source templates.
// Check local links, fragments and assets under the configured project path.
// Ensure every changelog version appears and the guide has current-page state.
// Permit only the homepage's local viewer module; reject other executable content.
// The root site-check target runs this after a successful production build.
import assert from 'node:assert/strict';
import { readFile, readdir, stat } from 'node:fs/promises';
import { join, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('../public/', import.meta.url)));
const read = (path) => readFile(join(root, path), 'utf8');
const home = await read('index.html');
const decode = (s) => s.replace(/&(?:#x([\da-f]+)|#(\d+)|(amp|quot));/gi,
  (_, hex, decimal, named) => hex ? String.fromCodePoint(parseInt(hex, 16))
    : decimal ? String.fromCodePoint(Number(decimal)) : named.toLowerCase() === 'amp' ? '&' : '"');
// An encoded ampersand must not turn the following text into another entity.
assert.equal(decode('&#38;quot;'), '&quot;');
assert.equal(decode('&amp;#x2f;'), '&#x2f;');
const canonical = /<link rel="canonical" href="([^"]+)"/.exec(home);
assert(canonical, 'Missing homepage canonical URL');
const base = new URL(decode(canonical[1]));
if (!base.pathname.endsWith('/')) base.pathname += '/';
const files = (await readdir(root, { recursive: true })).filter((p) => p.endsWith('.html'));
const pages = new Map(await Promise.all(files.map(async (p) => [p, await read(p)])));
const ids = (html) => new Set([...html.matchAll(/\bid="([^"]+)"/g)].map((m) => decode(m[1])));
// Recognize even browser-tolerated closing attributes, then reject them below.
const scriptTags = (html) => [...html.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\b([^>]*)>/gi)];
function checkScripts(file, html) {
  const scripts = scriptTags(html);
  const expectedScripts = file === 'index.html' ? 1 : 0;
  assert.equal((html.match(/<script\b/gi) ?? []).length, expectedScripts, `${file}: unexpected script`);
  assert.equal(scripts.length, expectedScripts, `${file}: malformed script`);
  for (const [, attributes, body, closingAttributes] of scripts) {
    assert.equal(body.trim(), '', `${file}: inline script`);
    assert.equal(closingAttributes.trim(), '', `${file}: script closing attributes`);
    const source = /^\s+type="module"\s+src="([^"]+)"\s*$/.exec(attributes);
    assert(source, `${file}: unexpected script attributes`);
    const url = new URL(decode(source[1]), base);
    assert.equal(url.origin, base.origin, `${file}: remote script`);
    assert.equal(url.pathname, new URL('image-viewer.js', base).pathname, `${file}: unexpected module`);
  }
}
for (const [file, html] of pages) {
  assert.equal((html.match(/<h1\b/g) ?? []).length, 1, `${file}: one h1 required`);
  assert.equal((html.match(/<main\b/g) ?? []).length, 1, `${file}: one main required`);
  checkScripts(file, html);
  const here = new URL(file === 'index.html' ? '' : file.replace(/index\.html$/, ''), base);
  for (const m of html.matchAll(/\b(href|src)="([^"]+)"/g)) {
    const url = new URL(decode(m[2]), here);
    if (url.origin !== base.origin) {
      assert(m[1] !== 'src', `${file}: remote asset ${url.href}`);
      continue;
    }
    assert(url.pathname.startsWith(base.pathname), `${file}: link escapes project path: ${url.href}`);
    let relative = decodeURIComponent(url.pathname.slice(base.pathname.length));
    if (!relative || relative.endsWith('/')) relative += 'index.html';
    const target = resolve(root, relative);
    assert(target.startsWith(root + sep) || target === root, `${file}: link escapes output directory`);
    assert((await stat(target).catch(() => null))?.isFile(), `${file}: missing file for ${m[2]} (${relative})`);
    if (url.hash) {
      assert(pages.has(relative), `${file}: fragment targets non-HTML file`);
      assert(ids(pages.get(relative)).has(decodeURIComponent(url.hash.slice(1))), `${file}: missing anchor ${url.href}`);
    }
  }
}
const { version } = JSON.parse(await readFile(new URL('../../extension/package.json', import.meta.url), 'utf8'));
const changelog = await readFile(new URL('../../extension/CHANGELOG.md', import.meta.url), 'utf8');
const releaseIds = ids(pages.get('releases/index.html'));
for (const m of changelog.matchAll(/^## (\d+\.\d+\.\d+) /gm)) assert(releaseIds.has(`v${m[1]}`), `Missing release ${m[1]}`);
assert(home.includes(`Version ${version}`), 'Homepage version differs from extension');
for (const path of ['guide', 'releases', 'whats-new']) assert(pages.get(`${path}/index.html`).includes('aria-current="page"'), `${path}: missing current-page indication`);
const feed = JSON.parse(await read('releases.json'));
assert.equal(feed.schema_version, 1, 'Unsupported release feed schema');
assert.equal(feed.source.version, version, 'Feed source differs from installed source');
assert.equal(feed.source.date, feed.releases[0].date, 'Feed source date mismatch');
const headings = [...changelog.matchAll(/^## (\d+\.\d+\.\d+) \((\d{4}-\d{2}-\d{2})\)\s*$/gm)];
assert.equal(feed.releases.length, headings.length, 'Feed omits releases');
for (const [i, h] of headings.entries()) {
  const r = feed.releases[i];
  assert.equal(r.version, h[1]);
  assert.equal(r.date, h[2]);
  assert.equal(r.notes, changelog.slice(h.index + h[0].length, headings[i + 1]?.index).trim(), `Feed changed notes for ${r.version}`);
  assert(Array.isArray(r.highlights), 'Missing highlights array');
}
const announcements = JSON.parse(await readFile(new URL('../data/announcements.json', import.meta.url), 'utf8')).releases;
for (const r of announcements) {
  assert(ids(pages.get('whats-new/index.html')).has(`v${r.version}`), `Missing announcement ${r.version}`);
  assert.deepEqual(feed.releases.find((v) => v.version === r.version).highlights, r.items);
}
assert(!/(?:@import|url\()\s*["']?https?:/i.test(await read('style.css')), 'Unexpected remote CSS asset');
// The viewer exception must not admit remote, inline, additional or malformed code.
const moduleTag = scriptTags(home)[0][0];
assert.doesNotThrow(() => checkScripts('index.html', home.replace('</script>', '</SCRIPT \t\n>')));
for (const invalid of [
  '<script type="module" src="https://example.org/image-viewer.js"></script>',
  moduleTag.replace('</script>', 'void 0;</script>'),
  moduleTag.replace('image-viewer.js', 'other.js'),
  moduleTag + moduleTag,
  moduleTag.replace('type="module"', 'type="module" onload="void 0"'),
  moduleTag.replace('</script>', '</script \t\n data-test="x">'),
  moduleTag.replace('</script>', 'void 0;</script foo="bar">'),
  moduleTag.replace('</script>', ''),
]) assert.throws(() => checkScripts('index.html', home.replace(moduleTag, invalid)));
assert.throws(() => checkScripts('guide/index.html', home));
console.log(`Checked ${files.length} pages, local links and fragments, assets, viewer script policy, and all release entries through ${version}`);
