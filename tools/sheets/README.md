# Publication In-Flight (PIF) Sheet

Electric MC (developer mode, test builds, 0.0.138+) can keep a Google Sheet, its
Publication In-Flight (PIF) manuscript database,
with one row per manuscript, keyed by **Journal** and **Manuscript ID** together. It writes through
the Apps Script web app in [Code.gs](Code.gs), bound to the Sheet. No GCP
project or OAuth client is needed, and E-MC never holds Google credentials.

## Set up (once)

1. Create a Google Sheet in your ACM Google account.
2. **Extensions → Apps Script**. Replace the editor's contents with
   [Code.gs](Code.gs) and save.
3. **Project Settings → Script Properties → Add script property**: name
   `TOKEN`, value a long random string (for example the output of
   `openssl rand -hex 24`). Keep it; E-MC needs it.
4. **Deploy → New deployment → Web app**.
   - Execute as: **Me**.
   - Who has access: **Anyone** (the token is what keeps others out). If
     ACM only offers "Anyone within ACM", choose that, and make sure the
     ACM account is the *first* Google account signed in to Chrome, or
     Google answers with a sign-in page.
   - Authorize the script when asked.
5. Copy the web app URL (ends in `/exec`).
6. In E-MC's side panel (developer mode), open the **PIF** tab (called **Dashboards** before 0.9.0), paste the URL
   and the token, press **Save**, then **Allow Google Apps Script**, then
   **Test**. Then **Send all Seen manuscripts** fills the Sheet from what
   E-MC has seen so far.

E-MC creates a `Manuscripts` sheet with the headers on the first write.
It adds rows for new manuscripts. When a newer revision arrives,
its details replace the older revision’s details. Missing revision fields stay
empty until E-MC sees them for that revision.
The script chooses the manuscript key and column names. It writes only E-MC’s collected fields and preserves custom columns and the reserved AI columns. Since 0.9.3 E-MC also fills **Word count** from the PDFs it has counted (the body only, latest counted version); a count typed into the Sheet stays until E-MC has counted that manuscript, then E-MC’s count replaces it. Build views on other
sheets with `QUERY()` or `FILTER()` over `Manuscripts!A:Z`.

## After changing Code.gs

**Deploy → Manage deployments → Edit → Version: New version**, so the same
URL serves the new code.

**Updating to 0.9.5.** Paste the current [Code.gs](Code.gs) and redeploy
using the steps above. Press **Test**, then **Send all Seen manuscripts**.
Older scripts match by ID alone, so the extension keeps pending rows until
the script acknowledges both keys. There is no need to rename columns or
reformat IDs. An existing row with a blank Journal stays separate from
rows with a known journal. An update cannot recover fields that an older
version already overwrote.

## What is written

Only what E-MC reads from the MC pages you open and the word counts of PDFs
it has counted, from the manuscript database in your browser (see the PIF tab
for the column list). The AI columns (Summary, Topics, Suggested section) stay
empty until the use of AI on submissions is approved. See "Publication
In-Flight (PIF) Sheet" in doc/Privacy Policy.md.
