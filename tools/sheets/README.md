# Publication In-Flight (PIF) Sheet

Electric MC (developer mode, test builds, 0.0.138+) can keep a Google Sheet, its
Publication In-Flight (PIF) manuscript database,
with one row per manuscript, keyed by **Journal** and **Manuscript ID** together. It writes through
the Apps Script web app in [Code.gs](Code.gs), bound to the Sheet. No GCP
project or OAuth client is needed, and E-MC never holds Google credentials.

## Set up (once)

Read [POLICY.md](../../POLICY.md) first: the Sheet holds confidential
peer-review material. Set it up only with the EIC's agreement.

1. Create a Google Sheet in a shared-drive folder of your organization's
   Google Workspace whose access is granted only through a Google Group the
   EIC approves. Never share it by link or with the whole organization.
   Editors who send rows need **edit** access (the script runs as them).
2. **Extensions → Apps Script**. Replace the editor's contents with
   [Code.gs](Code.gs) and save.
3. Reload the Sheet and choose **Electric MC → Set up and status**
   (authorize the script when asked).
4. **Deploy → New deployment → Web app**.
   - Execute as: **User accessing the web app**. Each editor writes as
     themselves; only people who can edit the Sheet can write; Google's
     version history shows who changed what.
   - Who has access: **Anyone with a Google account**.
5. Reopen **Electric MC → Set up and status** for the web app URL (ends in
   `/exec`).
6. Each editor, in E-MC's side panel (developer mode), opens the **PIF**
   tab, pastes the URL, presses **Save**, **Allow Google Apps Script**,
   **Authorize** (approves Google's screen once in the tab that opens) and
   **Test**. Then **Send all manuscripts** fills the Sheet from E-MC's
   manuscript database.

Optional token: **Make a new token** in the sidebar (or a `TOKEN` script
property) adds a second lock; every editor must then paste it in the PIF tab.
With no token, the script writes only for an editor Google identifies, so an
"Execute as: Me" deployment without a token writes nothing. The options and
reasons are in [POLICY.md](../../POLICY.md#pif-sheet-decisions).

The sidebar (0.9.9) shows whether a token is set, the web app URL, how many
manuscript rows the Sheet has and when E-MC last wrote (time and counts
only). The script uses LockService so two editors' batches never interleave.

E-MC creates a `Manuscripts` sheet with the headers on the first write.
It adds rows for new manuscripts. When a newer revision arrives,
its details replace the older revision’s details. Missing revision fields stay
empty until E-MC sees them for that revision.
The script chooses the manuscript key and column names. It writes only E-MC’s collected fields and preserves custom columns and the reserved AI columns. Since 0.9.3 E-MC also fills **Word count** from the PDFs it has counted (the body only, latest counted version); a count typed into the Sheet stays until E-MC has counted that manuscript, then E-MC’s count replaces it. Build views on other
sheets with `QUERY()` or `FILTER()` over `Manuscripts!A:AF`.

Since 0.9.6 every row is built from the manuscript database in the browser
(lib/db.ts) alone, and four columns were added: **Words incl. references**,
**Pages**, **Last action** and **Last action date** (the latest
recommendation, decision, note or PDF download E-MC recorded). Paste the
current Code.gs and redeploy a new version; until then the PIF tab asks for
it and rows wait in the browser.

Since 0.9.7 a **Record modified** column holds when the sending browser's
record last changed. Several editors can share one Sheet: the same journal
and manuscript ID always update one row, and a row older than the Sheet's
only fills empty cells. A newer revision still wins. The PIF tab's
**Send from this browser to the Sheet** switch pauses sending; rows wait in
the browser. Nothing is read back from the Sheet.

Since 0.9.8 each browser can pick **My text color in the Sheet** in the PIF
tab. The script colors the text of every cell that browser writes, so
editors can tell who updated what; a browser without a color resets the
cells it writes to the default color.

## After changing Code.gs

**Deploy → Manage deployments → Edit → Version: New version**, so the same
URL serves the new code.

**Updating to 0.9.5.** Paste the current [Code.gs](Code.gs) and redeploy
using the steps above. Press **Test**, then **Send all manuscripts**.
Older scripts match by ID alone, so the extension keeps pending rows until
the script acknowledges both keys. There is no need to rename columns or
reformat IDs. An existing row with a blank Journal stays separate from
rows with a known journal. An update cannot recover fields that an older
version already overwrote.

## What is written

Only what the manuscript database in your browser holds: what E-MC read from
the MC pages you opened, the word counts of PDFs it counted and the latest
action it recorded (see the PIF tab
for the column list). The AI columns (Summary, Topics, Suggested section) stay
empty until the use of AI on submissions is approved. See "Publication
In-Flight (PIF) Sheet" in doc/Privacy Policy.md.
