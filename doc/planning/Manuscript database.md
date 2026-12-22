# Manuscript database: one local record per manuscript, plus its history

Status: approved by Simson 2026-12-18 and **implemented in extension 0.9.3** for the 1.0 release (lib/db.ts, lib/dbobserve.ts, lib/midhover.ts, entrypoints/audit/).

Since 0.9.5, Seen, pending PIF rows and the Sheet use the same journal
and base ID pair as IndexedDB. Existing rows retain their recorded journal.
The table below describes the stores before the database was introduced.

Electric MC (E-MC) learns a lot about each manuscript as the person works in
ScholarOne Manuscripts (formerly Manuscript Central, "MC"), but originally kept it
in separate `chrome.storage.local` blobs, each written whole on every change:

| Store (key) | Keyed by | Holds |
|---|---|---|
| `seen` | base ID | latest version's title, status, queue, reviewer count; AE and status per version; earlier versions' dates, AE and co-chair; first/last seen; page kinds |
| `notes` | base ID | E-MC notes |
| `eic` | manuscript ID | recommendations and decisions the person made |
| `sheetPending` | manuscript ID | PIF rows not yet sent (the only place authors, abstract and keywords survive, and only until sent) |
| `log` | — | debug log; not a usable history |

Gaps: authors, type, abstract, keywords and word count are parsed but not
kept; a new revision overwrites the previous one's fields; and there is no
record of what the person did with a manuscript.

## Goal

Everything E-MC knows about each manuscript, kept locally in one place:
its metadata for every version, and the history of the person's
interactions with it. Seen, To EIC, Earlier Versions and the Publication
In-Flight (PIF) Sheet become views of it.

## Storage: IndexedDB

IndexedDB is Chrome's built-in database for web pages and extensions. In
Chrome it is stored inside the person's Chrome profile on disk. Chrome
has long implemented it on LevelDB and is moving it to SQLite internally
(a Blink PSA in December 2025, starting with in-memory contexts), which
changes nothing for the extension's code. It is private to the extension's origin
(`chrome-extension://<id>`), and shared by the service worker and the side
panel. It needs **no new permission**. Its quota is a share of free disk
space, far beyond `chrome.storage.local`'s 10 MB. Uninstalling the extension
deletes it. It is not synced between computers.

It is not SQL: it stores JavaScript objects in **object stores** (the
equivalent of tables) with a primary key and secondary **indexes**, and
supports transactions across stores. Two object stores give Simson's two
tables. A thin wrapper (the `idb` package, ~1 KB, shipped in the bundle)
keeps the code readable.

SQLite compiled to WebAssembly (stored in OPFS) was considered: real SQL,
but it adds a ~1 MB WASM file to the package and a second storage system,
for queries IndexedDB indexes already cover. Not chosen. (Either way the
code ships in the package; nothing is loaded remotely.)

## Schema

Database `emc`, version 1.

### `manuscripts` (one record per manuscript)

Key: `[site, baseId]` (for example `["cacm", "CACM-26-12-1000"]`).

```ts
interface ManuscriptRecord {
  site: string;              // MC site (journal) the ID belongs to
  baseId: string;            // ID without .Rn
  latestId: string;          // highest version seen
  firstSeen: string;         // ISO time
  lastSeen: string;          // ISO time; drives the 2-year deletion
  mtime?: string;            // ISO time the content last changed (0.9.7); PIF "Record modified"
  versions: Record<string, VersionRecord>;   // by full ID, ".R1" etc.
  earlierIds?: string[];     // resubmission links from Version History (issue #92 item 21)
}

interface VersionRecord {
  id: string;
  title?: string;
  type?: string;             // manuscript type
  authors?: string;          // as MC lists them
  abstract?: string;
  keywords?: string;
  status?: string;           // latest status seen for this version
  queue?: string;            // last manuscript list heading it appeared under
  submitted?: string;        // dates as MC shows them, plus parsed ISO
  decided?: string;
  decision?: string;
  ae?: string;
  coChair?: string;
  reviewers?: number;
  wordCount?: WordCountRecord;
  fieldsSeenAt: Record<string, string>;   // when each field was last read
}

interface WordCountRecord {
  words: number;             // body, cover page and line numbers excluded
  withReferences?: number;   // the "N including references" figure
  countedAt: string;
  counter: string;           // E-MC version that counted it
}
```

Rules: a field read from a page replaces the stored value for **that
version only**; a blank never replaces a value; older versions are never
overwritten by a newer one.

### `events` (one record per action)

Key: auto-increment. Indexes: `byManuscript` on `[site, baseId, at]`,
`byKind` on `[kind, at]`.

```ts
interface EventRecord {
  site: string;
  baseId: string;
  id: string;                // full version ID
  at: string;                // ISO time
  kind:
    | 'viewed'               // a Manuscript Details page or tab
    | 'listed'               // seen in a manuscript list (at most once a day)
    | 'word-count'
    | 'recommended' | 'decided' | 'one-button'
    | 'assigned'             // AE assigned by the person
    | 'downloaded'           // Download all
    | 'note'                 // E-MC note posted (text stays in notes)
    | 'pif-sent';
  detail?: Record<string, string | number | boolean>;   // e.g. { page: 'Make Recommendation', choice: 'Minor Revision' }
}
```

Events hold what the person did and what MC showed, never note text,
review text or comments. `listed` and `viewed` are rate-limited so the
store grows with work done, not page loads.

## Word count

E-MC computes the count whenever a manuscript PDF is opened
(`lib/pdfcount.ts`) but cannot tell which manuscript it is. Fix:

1. Read the manuscript ID from MC's cover page (page 1), which the counter
   already reads in order to skip it. Match it with the site's ID pattern.
2. Fallback: the tab that opened the PDF (`openerTabId`) and its tab state,
   usually a Manuscript Details page.
3. Store the count on that version's `wordCount`, add a `word-count` event,
   and fill PIF's Word count column.
4. Download all counts each PDF as it saves it, so a whole list is counted
   without opening each PDF.

## What becomes a view

- **Seen tab:** a query over `manuscripts` by `lastSeen`; search also matches
  authors. Shows authors for the latest version.
- **Earlier Versions rows and AE-of-earlier-version:** read from `versions`.
- **To EIC:** `recommended`/`decided` events not yet followed by a decision
  letter (kept in its own store until the migration is proven, then folded in).
- **PIF Sheet:** an export of `manuscripts`; "Send all" fills every column,
  including authors, abstract, keywords and word count.
- **A manuscript's history**: the audit page, in its own tab (below).

## Manuscript ID (MID) tooltips and the audit page

Simson, 2026-12-18. Wherever E-MC shows or recognizes a manuscript ID (MID
on second reference) it adds two things:

1. **A tooltip** with what the database knows: title, authors and word count
   of the latest version (plus version and status when known). It appears
   on every MID in MC's pages (manuscript lists, the Manuscript Header,
   Version History, search results) and every MID in the side panel and the
   Team window.
2. **An "Audit" right-click item** that opens the manuscript's audit page
   **in a new browser tab** (not the side panel): an extension page,
   `audit.html?site=…&id=…`, listing the manuscript record (every version's
   fields, with when each was read) and its `events`, newest first, with a
   copy-as-text button.

In the side panel a left click on a MID keeps today's behavior (search MC and
open the Manuscript Details page in the person's MC tab); the tooltip and the
Audit right-click item are added.

**Permissions: none new.** The extension already has `contextMenus` (for the
toolbar icon's "Turn off on this site"). Audit is added to Chrome's own
right-click menu, not a replacement menu:

- `chrome.contextMenus.create({ id: 'emc-audit', title: 'Electric MC: Audit
  this manuscript', contexts: ['link', 'selection', 'page'], documentUrlPatterns:
  ['https://*.manuscriptcentral.com/*', '<side panel and Team page URLs>'], visible: false })`.
- Chrome's menu can't ask the page what was clicked, so the content script
  (and the side panel) listen for `contextmenu`: if the target is, or is
  inside, a recognized MID, they send its ID to the background, which makes
  the item visible with the ID in its title ("Audit CACM-26-12-1000");
  otherwise it hides it. On click the background opens the audit tab for
  the last ID sent from that tab. If the update races the menu, the item
  still opens the right ID; at worst it shows on a non-MID once.
- The Chrome Web Store justification for `contextMenus` gets one more line.

**Tooltip privacy.** A tooltip drawn into MC's page is part of MC's DOM, so
MC's own scripts could read it. Title and authors are MC's data already;
word count and anything else of ours are not. The hover card is therefore
rendered in a closed shadow root attached by the content script, filled
only on hover, and removed on mouse-out; MC's page never gets a `title`
attribute with our data. E-MC notes never appear in tooltips. In the side
panel and Team window (extension pages) an ordinary tooltip is fine.

The content script asks the background for a MID's summary on hover
(cached per page), so pages don't load the whole database.

## Writing

Content scripts already send each parse to the background. The background
is the only writer: one IndexedDB transaction per parse updates the
manuscript record and appends events, so concurrent tabs can't overwrite
each other (today's whole-blob writes can).

## Migration

On first start of the new version, in one transaction: copy `seen` into
`manuscripts` (one version record per known version, with its AE, status and
dates), turn `eic` items into `recommended`/`decided` events, and mark the
migration done. `seen` stays for one release as a fallback, then is removed.
Notes stay in `notes` (their own sync and signing rules).

## Privacy and data rules

- Local only, in this Chrome profile. Nothing new leaves the browser; the
  PIF Sheet stays developer-mode only and opt-in.
- New stored data: authors, abstract, keywords, type and word count, and an
  interaction history. Each needs a Privacy Policy entry before release.
  The Permission Model is unchanged: the person only stores what MC showed them.
- Manuscripts not seen for 2 years are deleted with their events
  (`MAX_AGE_DAYS`, as today). **Clear all data** deletes the database.
- The redacted log export never includes database content.
- Fixtures and tests use synthetic data only (AGENTS.md).

## Plan (built in 0.9.3)

1. `lib/db.ts`: open/upgrade, typed get/put, event append, prune; Vitest with
   `fake-indexeddb` (dev dependency).
2. Background writer from parses; migration from `seen`/`eic`.
3. Word count keyed by cover-page ID; Download all counts.
4. Seen tab, Earlier Versions and PIF read from the database.
5. MID tooltips (MC pages, side panel, Team window), the Audit right-click
   item and the audit page in its own tab.
6. Privacy Policy, FEATURES and store-listing (`contextMenus`) entries;
   remove `seen` one release later.

Done in 0.9.3 except: Download all doesn't count words yet (it records a
`downloaded` event), Earlier Versions still reads `seen`, and `seen` stays
until a later release.

Open questions, with the defaults 0.9.3 uses until Simson decides: `listed`
events are kept, at most one a day per version; events are deleted with
their record after 2 years without a view; notes stay in their own store
(only a `note` event goes into the database).
