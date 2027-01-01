# Electric MC extension changelog

Newest first. Every version bump gets an entry here.

## 0.9.24 (2027-01-01)

- PDF zoom: opening a PDF with PDF zoom off now cancels a zoom still pending from an earlier PDF in the same tab (found by PR-Agent's review).

## 0.9.23 (2026-12-31)

- Word count on ACM-format proofs is closer to the body's real length:
  - A diagonal watermark ("For Review Only") is no longer glued into the line it crosses. Turned text is left out.
  - Running heads that alternate (authors on even pages, title on odd ones) are left out when they carry the page number, also on small journal pages where they sit lower.
  - A header whose parts swap sides from page to page ("Page 2 of 3" and the journal name) counts as the same header.
  - The title, authors and abstract, up to the end of the "ACM Reference Format" citation, are left out, and so are the author addresses, permission and copyright notes at the foot of the first page. The badge says how many words each of these was.

## 0.9.22 (2026-12-28)

- PDF zoom: the zoom is also read back 0.5, 1.5, 3 and 6 seconds after a PDF opens, and put back to your PDF zoom if the viewer changed it. Chrome doesn't always report the viewer's own fit as a zoom change, so some PDFs stayed at 100%.
- Word count: some proofs use fonts that store the space as a control character (U+0001), so whole lines read as one or two words and the count came out far too low. The commonest control character is now read as a space. When a PDF's fonts also hide its letters, the end heading (Acknowledgments, References) is found by its letter pattern, and the badge says the count came from the gaps between words.

## 0.9.21 (2026-12-28)

- PIF tab warns when the Sheet's script is older than this build needs ("Your Sheet's script is 0.9.15; this version of Electric MC needs 0.9.19"), with the update steps and a **Copy Code.gs** button that puts the bundled script on the clipboard. The script's version comes back with every send and test; rows are still sent meanwhile. Each build names the script version it needs, raised only when Code.gs changes.

## 0.9.20 (2026-12-28)

- Manuscript lists where each manuscript takes two rows (MC's queue lists: Manuscript Type under the ID, Submitting Author under the title) now give the **type** and **submitting author** too, written in brown in the PIF Sheet like the date. The submitting author only fills an empty Authors field; the manuscript's own page gives the full list.
- PDF zoom: the viewer's own fit-to-page zoom is overridden for 10 seconds after a PDF opens (was 4), for large PDFs that load slowly. The log now records each zoom change it leaves alone, with numbers only.

## 0.9.19 (2026-12-28)

- Manuscript lists fill in what they show: a manuscript seen only in a list now gets its **date submitted** from the list's own column (and type and authors, where a list has those columns). These only fill empty fields; the manuscript's own page replaces them.
- PIF Sheet: those list-only values are written in **E-MC brown**; once the manuscript's page has been opened they are written in your own color. Needs PIF script 0.9.19 (paste and deploy a new version); an older script still writes them, in your color.

## 0.9.18 (2026-12-27)

- Version History: the note "AE: open this version once to record it" under an earlier version is now a link. Clicking it does what that row's Switch Details icon does: it opens that version, and E-MC records its AE.

## 0.9.17 (2026-12-26)

- PIF tab: the URL and Token fields are greyed out while a test or send runs, so an edit can't be skipped; a URL that differs only by spaces no longer counts as changed.
- Authors: an address in parentheses or angle brackets after a name is removed with its brackets ("Example, Pat (pat@…)" becomes "Example, Pat").

## 0.9.16 (2026-12-26)

- PIF tab: when you change the **Web app URL** or **Token**, **Revert** and **Save** buttons appear beside them. Revert puts back the saved values; leaving the fields (Tab, or a click elsewhere) saves them, and "Saved." shows for a few seconds. The buttons go away once the fields match what is saved. The old always-there Save button is gone.

## 0.9.15 (2026-12-23)

- PIF Sheet: a new **Author e-mail** column, right after Authors, holds the e-mail addresses MC shows with the authors (often only the contact author's), "; "-separated. **Authors** holds names only, always. A Sheet without the column gets it added at the right end on the next write, like any E-MC column it lacks; columns are still found by their header text.
- PIF script 0.9.15 knows the new column: paste it and deploy a new version. Until then the old script refuses the rows (they wait in the browser) and the PIF tab says to update and redeploy.

## 0.9.14 (2026-12-23)

- PIF Sheet: **one-line columns stay one line**. Status, Queue, Latest decision, Manuscript type, Handling AE, Co-chair, Journal and Latest version ID never get a value with a line break: E-MC doesn't send one, and the script (0.9.14) refuses one and **clears one already in the Sheet** whenever that row is updated. This removes the queue-list Status cells (editors and tasks) that older builds wrote and that 0.9.12 could not overwrite when it had no status to send.
- PIF **Authors** no longer carry e-mail addresses ("E-Mail: …") that some MC fields put after a name; the hover card is cleaned the same way.
- The script finds every column by its header text on every write, so columns people add (such as "Notes") or move are left alone; a test now inserts a column among E-MC's and writes again.
- Paste the new Code.gs and deploy a new version, then press **Send all manuscripts** to clean existing rows.

## 0.9.13 (2026-12-20)

- PIF tab **status line**: the time and kind of the last call to the Sheet's script (test or send), whether it worked or why not, the **Google account** the script saw the call come from, and the script's version. **Test** is now **Test connection** and names that account.
- Clearer failures: when Google answers with a page instead of the script's reply, the error says which (a sign-in page, or "this account may not use the script", for example when the Sheet's Workspace allows only its own accounts) with the HTTP status and the page's host.
- PIF script 0.9.13: every reply names the caller's Google account. Paste the new Code.gs and deploy a new version to see it; older scripts still work, without the account.
- Calls still carry Google's cookies: the script runs as the editor (0.9.10), and without cookies Google can't tell who is calling.

## 0.9.12 (2026-12-19)

- PIF Sheet **Status**: on queue lists MC's Status cell holds the editors ("AE: …", "CC: …") and the next tasks ("• Assign AE (Due …)"), not a status. E-MC now keeps only a real status ("In Review"); when there is none, the Sheet's Status shows the list heading (for example "Awaiting AE Assignment"). Records saved earlier are cleaned when rows are built, so **Send all manuscripts** fixes the Sheet. The manuscript ID hover card and Latest decision are cleaned the same way.
- The PIF script keeps its own version (still 0.9.11): it changes only when Code.gs changes, so this update needs no redeploy.

## 0.9.11 (2026-12-19)

- PIF Sheet script: Code.gs now starts with its version ("// Electric MC PIF script, version 0.9.11") and keeps it in `SCRIPT_VERSION` (a test checks the two agree). The web app reports it in every reply, on the Authorize confirmation page, and in the Set up and status sidebar.
- PIF tab: **Test** says which script version the web app runs, and the tab shows it next to Open the Sheet. A script older than 0.9.11 gets a message to paste the current Code.gs and deploy a **new version** (Manage deployments → pencil), because a deployment keeps running the code it was made with.

## 0.9.10 (2026-12-19)

- PIF Sheet: the script's web app now runs as **the user accessing it** (Simson's decision). Each editor writes as themselves, only people with edit access to the Sheet (its Google Group) can write, and Google's version history shows who changed what. Text colors stay.
- PIF tab: an **Authorize** button opens the web app once so Google can ask you to approve it; the script answers with a confirmation page. The token is now optional; if the Sheet's script has one, every editor still pastes it. Sign-in and approval errors say to press Authorize.
- Code.gs refuses to write with neither a token nor an identified user, so an "Execute as: Me" deployment without a token can't be written by anyone.
- [POLICY.md](https://github.com/ustpc/electric-mc/blob/main/POLICY.md) now records the PIF Sheet decisions, with the options considered.
- PIF users need to paste the current `tools/sheets/Code.gs` and deploy a new version with Execute as: User accessing the web app, Who has access: Anyone with a Google account.

## 0.9.9 (2026-12-19)

- New [POLICY.md](https://github.com/ustpc/electric-mc/blob/main/POLICY.md): the ACM publication policies that bear on Electric MC (peer review confidentiality and AI use, conflicts of interest, editors' duties, plagiarism, investigations, authorship) and, for each, what E-MC does or doesn't do.
- PIF Sheet script: an **Electric MC** menu in the Sheet with a **Set up and status** sidebar. It makes or shows the token, shows the web app URL once deployed, and shows how many manuscripts the Sheet holds and when E-MC last wrote (time and counts only). Pasting Code.gs by hand and setting TOKEN by hand still work.
- PIF documentation: access goes through a Google Group the EIC approves, on a shared-drive folder; never by link or to a whole organization. The web app's "Who has access: Anyone" is explained as who may call the script, not who may read the Sheet.

## 0.9.8 (2026-12-19)

- PIF tab: **My text color in the Sheet**. The cells this browser writes get that text color, so editors sharing a Sheet can tell who updated what. **Use default** goes back to the Sheet's default; a browser without a color resets the cells it writes to the default. The color applies to cells written from then on.
- PIF users need to paste the current `tools/sheets/Code.gs` and redeploy a new version.

## 0.9.7 (2026-12-19)

- Every manuscript database record now has an mtime: when its content last changed (a new value, a new version or a new history entry; a page view that changes nothing doesn't count). Records from before keep their last sighting until they next change. The Audit page shows it.
- New PIF column **Record modified** carries it. Several editors can send to one Sheet: the same journal and manuscript ID always update one row, and a row from a browser whose record is older than the Sheet's only fills empty cells, so it never overwrites newer information. A newer revision still replaces the old revision's details.
- PIF tab: a **Send from this browser to the Sheet** switch. Off, rows keep queuing in the browser and go when it's switched back on. The sync stays one-way: nothing comes back from the Sheet.
- PIF users need to paste the current `tools/sheets/Code.gs` and redeploy a new version.

## 0.9.6 (2026-12-19)

- PIF Sheet rows are now built from the manuscript database alone, not from Seen plus the current page. A new PDF word count, a saved note or a download now updates the manuscript's row too, without another MC page visit. **Send all manuscripts** (renamed from Send all Seen manuscripts) sends every manuscript in the database.
- Four new PIF columns: **Words incl. references** and **Pages** from the counted PDF, and **Last action** and **Last action date**: the latest recommendation or decision sent (with its choice), note saved or PDF downloaded. Page views don't count.
- PIF users need to paste the current `tools/sheets/Code.gs` and redeploy a new version; until then the PIF tab says so and rows wait in the browser.

## 0.9.5 (2026-12-18)

- Seen and the PIF Sheet now keep separate rows when two journals use the same manuscript ID. Seen shows the journal and checks it before opening the manuscript. Earlier editor assignments follow the journal too.
- PIF waits for database writes before rebuilding rows so Send all includes newly saved authors and abstracts.
- PIF users need to update and redeploy the Sheet's Apps Script. Pending rows stay in the browser until the script supports both keys. Existing columns and manuscript IDs stay unchanged.

## 0.9.4 (2026-12-18)

- Review fixes for the manuscript database. Clear all data now fails, stays pending and keeps Sheet transfers held if the database can't be cleared; choosing it again finishes the job. The confirmation names the manuscript database and its history.
- Two journals that use the same manuscript ID are kept apart everywhere: hover cards, the Audit page, the Seen tab and PIF rows use the journal the ID was shown for. Where the journal isn't known (the Team window), the hover card names the journals instead of guessing.
- PIF: the Sheet script accepts the Word count column. A script deployed before 0.9.3 refuses it; E-MC then sends the rows without word counts and the PIF tab says to update the script, instead of retrying the same batch forever.
- Download all into a picked folder records one history entry for each file actually written; a refused folder or a failed file records nothing, and a late report after Clear all data is ignored. Downloads batches record each saved PDF.
- "Note saved" goes into the history only after the note is stored. Right-click Audit keeps the ID right-clicked in the Team window and a popped-out side panel. An open Seen tab refreshes when a word count is saved. The unused "PDF opened" history entry is gone.

## 0.9.3 (2026-12-18)

- A manuscript database in the browser (IndexedDB): one record per manuscript with each version's title, type, authors, abstract, keywords, status, dates, AE and co-chair assignments, reviewer names and PDF word count, plus a history of what was done with it (viewed, seen in a manuscript list at most once a day, words counted, recommendation or decision seen, downloaded, note saved). The Seen list and the To EIC list are imported once. Records not viewed in 2 years are deleted with their history; Clear all data deletes everything. Nothing in it leaves the browser.
- Hover over a manuscript ID, on MC's pages, in the side panel, the Team window or the matrix, for a card with its title, authors, word count and status. A setting turns the cards off on MC's pages.
- Right-click a manuscript ID and choose "Electric MC: Audit" for its full record and history in a new tab, with a Copy as text button. With no ID under the pointer it uses the manuscript on the page; elsewhere it lists every manuscript in the database.
- PDF word counts are saved for the manuscript whose ID is on the cover page. The Seen tab shows Authors and Words columns and searches by author. PIF rows get authors, abstract, keywords and word count from the database.

## 0.9.2 (2026-12-18)

- Review fixes: the PIF tab describes the Queue column as the last manuscript list heading recorded for that revision, which is what it holds. The website says "manuscript" throughout one-button review and spells out ScholarOne Manuscripts on the Minor UI improvements page.

## 0.9.1 (2026-12-18)

- Dependency updates folded in from Dependabot: preact 11.3.0, and for development jsdom 31.2.0, Oxlint 1.97.0, Playwright 1.66.0 and Chrome types 0.3.10; the notes server gets serde 1.0.230 and serde_json 1.0.157. No change in behavior.

## 0.9.0 (2026-12-18)

- Version 0.9: closing in on 1.0. The extension, the website and the documentation now use one set of terms, following ScholarOne's own names.
- "ScholarOne Manuscripts (formerly Manuscript Central, "MC")" on first mention, then "MC". "Drop-down" everywhere instead of "pull-down"; MC's assignment control is the "Assign Associate Editor drop-down".
- "Manuscript lists" for the View Manuscripts and Search Results pages, with "queue" kept for the dashboard entries; "Manuscript Details page" for a manuscript's page; "manuscript", not "paper", in messages and the one-button review banner.
- The person number MC gives each account is the "MC Person ID" (MCID), and plagiarism results are MC's "iThenticate Originality Report".
- The developer-mode Dashboards tab is now Publication In-Flight (PIF), so it no longer shares a name with MC's own Dashboards.

## 0.0.147 (2026-12-12)

- Testing a Sheet connection from an older dashboard now reports a changed destination before contacting its replacement.

## 0.0.146 (2026-12-12)

- An unfinished local erasure holds every Sheet request, including after a browser restart. A PDF announces readiness before loading its optional settings.

## 0.0.145 (2026-12-12)

- A batch already accepted by Download all still receives its PDF-ready notifications while local data is being cleared.

## 0.0.144 (2026-12-12)

- Download all shows the worker’s refusal and enables retry when a data erasure is in progress.

## 0.0.143 (2026-12-12)

- Clear all data waits for earlier page parses before deleting their records. After an interrupted erasure, Settings asks for a fresh confirmation so newer notes and connections survive a restart.
- A failed Sheet destination lookup is retried. Repeated page scans keep a labelled Invite All checkbox in sync with MC.

## 0.0.142 (2026-12-12)

- Clear all data finishes in the background after confirmation, including when Settings closes. An interrupted erasure resumes when the worker restarts.
- Text buttons preserve independently labelled checkboxes and adjacent image links. A parse takes its Sheet destination from the last observed local connection before reading the page.

## 0.0.141 (2026-12-12)

- Opening a page with Electric MC disabled clears a saved one-button run. Invite All honors the checkbox named by its label.
- Seen keeps each revision’s status when a new revision opens. The optional Sheet checks the destination captured at the start of each operation, asks again if unsent rows change, and limits a stalled request to 25 seconds.
- The bundled Apps Script now controls which columns it can write. Existing test installations using a Sheet need the updated `tools/sheets/Code.gs`.

## 0.0.140 (2026-12-12)

- Pressing Stop, disabling one-button review, or disabling Electric MC for the site cancels a pending co-chair Submit. A submission that already reached MC is final.
- The optional developer-mode Sheet holds queued rows when developer mode is off. Changing the destination or clearing local data prevents pending rows and connection details from carrying over. The Apps Script grows the grid for new manuscripts and removes stale revision details when a newer revision appears. Existing test installations using a Sheet need the updated `tools/sheets/Code.gs`.

## 0.0.139 (2026-12-11)

- Manuscript database Sheet, from review of PR #109:
  - The Apps Script widens a new sheet before writing the headers. A new sheet has 26 columns and E-MC sends 27, so the first Test failed. Paste the new `tools/sheets/Code.gs` and deploy a new version.
  - The Apps Script stores text that starts like a formula (`=`, `+`, `-`, `@`) as text.
  - The details page supplies up to 6,000 characters of abstract and 1,000 characters of keywords. Previously both used 300-character excerpts.
  - Opening an earlier version's page no longer overwrites the latest version's abstract, authors, keywords or type.
  - Decision columns require a response date. For the latest version, the manuscript status supplies the decision if the version status is missing.
  - Rows are also queued when E-MC learns a version's dates or editors.
  - A request that finishes after you changed or cleared the connection no longer brings back the old one.
  - The setup steps say to press Save before Allow.

## 0.0.138 (2026-12-11)

- Manuscript database Sheet (developer mode, test builds): a new Dashboards tab in the side panel connects E-MC to a Google Sheet through an Apps Script web app you deploy on it (`tools/sheets/Code.gs`, with setup steps in its README). Every manuscript a parsed MC page shows is queued as one row keyed by the manuscript ID and sent a few seconds later; cells E-MC has no value for are left alone. "Send all Seen manuscripts" fills the Sheet from the Seen list. The AI columns (Summary, Topics, Suggested section) stay empty; word count isn't collected yet.
- New optional permission, test builds only: `https://script.google.com/*` and `https://script.googleusercontent.com/*`, asked for when you press "Allow Google Apps Script". The store build doesn't have it. Privacy Policy updated.

## 0.0.137 (2026-12-11)

- Text buttons: the "Invite All" checkbox on MC's reviewer invitation page now gets its text button when MC puts the words in the next table cell or inside other markup, not only right beside the box (0.0.136 missed it on the real page).
- Text buttons: a link's text button now follows the link's current words on every scan, and is removed if the words stop matching (review on PR #109).

## 0.0.136 (2026-12-08)

- Text buttons: every MC control E-MC replaces with a text button is now listed in one table, `TEXT_BUTTONS` in `lib/textbuttons.ts`, and the code works from it: button pictures, the "Invite All" checkbox, and links drawn as an icon and words.
- New text buttons: "Save and Send" (bold) and "Cancel and Close Window" at the foot of MC's e-mail pages, and MC's Attach, Cancel, Clear, Finish, Go to Merge, Modify Search, New Search, Next, Previous and Special Characters pictures, which appear on saved MC pages.

## 0.0.135 (2026-12-08)

- Removed: the warning on MC's Prophy "Add as reviewer (create account)" button (added in 0.0.107). MC may have fixed the bug where that button's popup lost the manuscript, so E-MC no longer outlines the button or asks before it opens. See issue #91.

## 0.0.134 (2026-12-08)

- Text buttons: MC's "Invite All" checkbox beside Save on the reviewer invitation list is now a brown text button too. It shows its state ("☑ Invite All" or "☐ Invite All"), and a press goes to MC's own checkbox, so MC does exactly what it did before. Turning text buttons off brings back MC's checkbox and words.

## 0.0.133 (2026-12-07)

- AE menu: an editor whose MC name uses a different first name than the team file ("Editor, Timothy" for a team's "Tim Editor") now lands in the team's groups instead of "Other AEs", when exactly one person on the team has that family name and no one else in the pull-down shares it. Before, a nickname always sent the person to "Other AEs". The Team window already matched names this way.

## 0.0.132 (2026-12-07)

Fixes from Copilot's review of PR #105:
- Download all into a picked folder: two batches saving at once could choose the same free file name and overwrite one another's PDF. Choosing the name and writing the file now hold one lock shared by every Electric MC page.
- Download all: an earlier batch's status reset, 10 seconds after it finished, could clear a newer batch's "Downloading…" and re-enable its button mid-batch. It now leaves a newer batch alone.
- Set download directory said the folder was set even when the browser couldn't store it, and PDFs then went to Downloads. It now says it couldn't set the folder.
- A batch handed to the folder-saving tab is dropped if that tab can't open, and Clear all data also removes any such batch left behind.
- Privacy Policy: a section on Download all (where the PDFs go, that Clear all data doesn't delete them, the folder handle and the short-lived batch).

## 0.0.131 (2026-12-06)

- Pressing MC's "+ Search" in the breadcrumb bar now puts the cursor in the search box once it opens, with any old text selected, so you can type or paste an ID at once. Only your own press does this: the keepalive's presses leave the focus alone, and a press that closes the bar does nothing.
- Website: a new [Minor UI improvements](https://ustpc.github.io/electric-mc/improvements/) page lists every small improvement, grouped (logging in, reading the page, moving around, forms, PDFs, lists, the side panel), with the version that brought each one. The homepage and the menu link to it.

## 0.0.130 (2026-12-05)

- Side panel: a new **Assigning** tab for assigning editors (co-chairs and the EIC; shown once E-MC has seen either role). On a manuscript it shows the current editor, the AEs of its earlier versions, and Suggested AEs, which 0.0.129 had left only on the developer-only Page tab.

## 0.0.129 (2026-12-05)

- Side panel: the Page tab (parse details, Suggested AEs, earlier versions' AEs) is now developer only, like Log: it shows only with Developer on, boxed and with the "Developer only" tooltip. Without Developer, the panel opens on Seen.

## 0.0.128 (2026-12-05)

- Side panel: tabs that only show with Developer on (Log) have a dashed box around them and the tooltip "Developer only".

## 0.0.127 (2026-12-05)

- Every text button E-MC adds (Edit, Pick, Search, Save and the other replaced MC picture buttons, Download all submissions, and one-button review) is now brown with white text, so E-MC's controls are easy to tell apart from MC's. Commit Decision and Create and Add stay bold.

## 0.0.126 (2026-12-05)

- Website: a list of the most important improvements at the top of the homepage, and one-button review featured first under For Assigning Editors. No change to the extension's behavior.

## 0.0.125 (2026-12-05)

- "One-button reject" is now "one-button review" (the checkbox next to Assign says "review"), since it can be used for any recommendation, not only Reject. It no longer picks Reject on the AE recommendation: you pick the recommendation yourself, write the comments and press Submit, and it makes the same co-chair recommendation ("Immediate Reject" counts as Reject) with the same comments. If the co-chair form has no such choice, it copies the comments in and stops so you can pick and submit by hand. The setting keeps its place in Settings under the new name.

## 0.0.124 (2026-12-04)

Download all, after a code review of PR #105:

- A long batch no longer risks being cut off: the MC tab is answered at once and told the result when the PDFs are saved, instead of one message held open for the whole batch (Chrome stops the background after five minutes on one message).
- Saving into a picked folder never overwrites a PDF already there: a second copy is saved as `<ID> (1).pdf`, as the Downloads folder already did.
- With a picked folder, the status on the MC page also lists submissions that failed before saving began (no PDF from MC).
- Changing the manuscript ID pattern in Settings now also changes which rows the button and the title link download, not only their counts.

## 0.0.123 (2026-12-04)

- Download all now goes through MC's own pages, the way a person would: each submission's View Submission page opens in a background tab, MC makes the PDF there, E-MC saves it as `<ID>.pdf` and closes the tab (and any window MC opened from it), then goes on to the next after half a second. 0.0.122's log showed why asking for the page directly failed: View Submission answers with a page whose scripts produce the PDF, not the PDF itself. A tab that shows no PDF within 90 seconds is closed and the submission reported as failed.
- The log's "not a PDF" entry also gives a structure-only outline of such a page (tag counts, ids, classes, the functions its scripts call, address shapes); no text, names or parameter values.

## 0.0.122 (2026-12-04)

- Download all: in 0.0.120 every file failed (Chrome showed each and dropped it, since it wasn't a PDF). The link behind View Submission is now followed in the MC tab first, where MC's login always goes with the request; when MC answers with a page that holds the PDF (a frame or embedded viewer), the PDF's own address inside it is used.
- Download all: half a second between files.
- Download all: the log says what MC sent back when it isn't a PDF (status, content type, size, how many frames, whether it's a login page, and the shape of the links in it: path and parameter names only, never values, titles or names), and what Chrome reported for each failed file.

## 0.0.121 (2026-12-04)

- The E-MC website (https://ustpc.github.io/electric-mc/) is one click away: "View E-MC website" when you right-click the toolbar icon, an "E-MC website" link at the top of the side panel and in Settings > About, and the manifest's homepage (Chrome's own extension details link to it). No new permissions: the right-click menu was already there.
- Store listing doc: the homepage is now the website.

## 0.0.120 (2026-12-04)

- New: "Download all submissions" on MC's manuscript lists. A button to the right of "Export to CSV", and a "[ Download … ]" link to the right of the list's title ("Awaiting AE Assignment"), save the PDF of every row that has a View Submission link, one after another, each named `<ID>.pdf`. The words follow the count: "Download 1 submission", "Download both submissions", "Download 7 submissions". Neither appears when the list has nothing to download. Only the rows MC is showing are counted; to get them all, show all rows in MC's "Manuscripts 1-10 of N" control first.
- Settings: "Set download directory" picks the folder the PDFs go to (Downloads by default); "Use Downloads" goes back. A picked folder is written through a small Electric MC tab, the only place Chrome lets an extension write there. Clear all data forgets the folder.
- A saved file that isn't a PDF (MC's login page after a logout, say) is deleted again and reported as failed. No new permissions: `downloads` was already granted.

## 0.0.119 (2026-12-03)

- What's New: download and read the complete release history on request. Bundled summaries still work offline, and opening the page makes no request. Downloads send no manuscript information, cookies or referrer, validate a versioned JSON feed, and display notes as text. Errors remain visible with the bundled notes available.
- Settings: links to the public What's New and release-notes pages. The reader distinguishes the installed version, latest source and checked Chrome Web Store version.
- Website: technical usability guide with synthetic before-and-after screenshots, assigning-editor examples, major-update summaries, complete release notes and a structured `releases.json` endpoint. The app and website share one set of curated announcements; full notes come from this changelog.
- Website deployment: one Zola workflow validates pull requests and automatically deploys only website changes pushed to main. App-only releases require a website update or an explicit manual rebuild to refresh the public notes.

## 0.0.118 (2026-11-30)

- New: a Welcome page with getting-started steps opens once, when Electric MC is first installed.
- New: a What's New page opens after an update, but only when the update crosses a release listed as major in `lib/whatsnew.ts` (0.0.118 is the first). Small updates open nothing. Both pages are bundled in the extension, so they work offline and nothing is fetched or tracked.
- Settings: an "About Electric MC" section links to both pages.

## 0.0.117 (2026-11-30)

- Team window: the section links now follow the tabs directly on the left, with no gap stretching between them.

## 0.0.116 (2026-11-30)

- Team window: the section links now sit to the right of the Org chart and People & assignments tabs, and the tabs stay in view under the search bar as the page scrolls, so the links are always there.

## 0.0.115 (2026-11-30)

- Team window, People & assignments: links under the tabs jump to each section (Editor-in-Chief and co-chairs, Column heads, Associate Editors, Columnists), just below the search bar.
- Team window: clicking an assigned manuscript opens it in Manuscript Central. E-MC picks your MC tab (one on that journal first, the most recently used), searches for the ID there with MC's own search, and brings the tab to the front. If that tab's page has no search box, the Team window says so.

## 0.0.114 (2026-11-30)

- Fixed: on another journal's decision form, E-MC hid the "Reviewer 1 comments" label and put the page title ("Manuscript Details") above the review box, which broke the form's layout. The setting that moves MC's page title to the top found MC's left title column by counting text (a narrow cell with little text beside a cell with a lot), and the text inside a long review counted. It now goes only by MC's markup: the title image in MC's `page_headers` folder, and the empty first cell of a later row of the same layout table. Cells inside the page's content are never touched.
- Changed: a page title written as plain text, with no title image, now stays where MC puts it. None of the saved CACM page samples has one.

## 0.0.113 (2026-11-28)

No change to what the extension does. Dependency updates, folded from Dependabot's pull requests #94, #95 and #96:

- Development: the notes server (`backend/notes`) uses `sha2` 0.11 and `hmac` 0.13. `hmac` 0.13 moved `new_from_slice` to the `KeyInit` trait, so `title_mac` now imports it from there; the MAC it computes is unchanged. New known-answer tests (`backend/notes/tests/known_answer.rs`) pin `title_mac` and the key ID to fixed values from Python's `hmac`/`hashlib`; they pass on both the old and the new crates.
- Development: CI uploads coverage with `codecov/codecov-action` v7 (was v5).

## 0.0.112 (2026-11-26)

- Fixed: the side panel showed no status, type or authors on MC's manuscript pages, only on the Manuscript Details tab. MC's header labels none of them: the status is the line beside the ID with its time ("In Review: 8d 10h …"), and the authors ("(contact)" after one of them) and the manuscript type are the two rows after the title. E-MC now reads them there, and falls back to labeled fields elsewhere. The status also goes into the Seen list, and the Team window already leaves out manuscripts whose status says they're finished.
- Fixed (privacy): the redacted log export, which is meant to be safe to send, could include the first half of a title or a person's name. On MC's unlabeled header, text with a colon in it ("A Title: The Subtitle") reads as a field label, and the export listed every label. It now lists only MC's own field names and counts the rest.

## 0.0.111 (2026-11-26)

- Fixed: on a resubmitted manuscript, the side panel had no title and warned "manuscript: no title". MC puts a "Resubmitted" link beside the ID, which leaves the ID on a line of its own with nothing after it, so E-MC never reached the title on the next row. It now goes up to the row when the ID's own line has nothing after it.

## 0.0.110 (2026-11-26)

Fixes from the terminology review against the ScholarOne Manuscripts Admin Guide (items 1 to 10; the rest are in issue #92).

- Fixed: the side panel said "test build" in Web Store builds too. It now says it only in test builds.
- Changed: the side panel's Notes tab is now "E-MC notes", with a line saying they're separate from MC's own Notes (Add a Note) and never appear in MC. FEATURES, the store listing, the READMEs and the Privacy Policy say the same.
- Changed wording:
  - Standardized E-MC's own text to "Opinion Co-Chair". MC's role-account name is still quoted as MC writes it.
  - "Take Action button", not "checkbox".
  - "Editor-in-Chief" in the Team window.
  - Settings now say "the Associate Editor Center" and "MC's Assign button".
- Docs:
  - The editorial matrix is called the Team window everywhere.
  - The store listing says the listing is public.
  - The extension README describes the Team window and notes as they are now.
- Removed: a design note on the Seen tab that said a later build would fill the list from a server.
- Development: lint is now Oxlint with tsgolint, the same type-aware rules (floating promises, misused promises, unsafe any, "[object Object]") running on TypeScript 7 itself. The separate TypeScript 5 package for ESLint (`tools/lint`) is gone, and with it Dependabot's TypeScript 7 pull request (#85).

## 0.0.109 (2026-11-26)

- Fixed (review): switching E-MC off for the site now takes the outline and tooltip off MC's Prophy "+Add" too.
- Removed (review): the developer "page scripts" log line from 0.0.104 and 0.0.105, which copied snippets of MC's own scripts. Its scrubbing could let short names or field values through, and it ran even where E-MC was switched off. The Create and Add question it was for is answered (an MC bug), so it's gone rather than patched.

## 0.0.108 (2026-11-26)

- Release candidate. All open pull requests are folded into this one for review, and nothing new is added for users.
- Updated: pdf.js 6.5.438 for word counts on PDFs. Development tools updated too: WXT 0.21.5, Vitest 5.1.1, jsdom 31, Playwright 1.65.1, Preact 11.2 and the Chrome types.
- Notes server (backend/notes, not part of the extension): lambda_http 1.3.2 and base64 0.23.1, with a one-line fix for lambda_http 1.x. The server isn't redeployed by this release.
- Docs: the plan for column-head assignment requests, a message board and AE last-seen dates (doc/planning), listed under "Coming" in FEATURES.md and marked "planned" in the Privacy Policy. None of it is built.
- Left out: TypeScript 7 for the linter. typescript-eslint needs TypeScript 5, so the linter keeps it while the extension builds with TypeScript 7.

## 0.0.107 (2026-11-26)

- Found: the Create and Add problem is a bug in MC, not in E-MC. MC's Prophy reviewer suggestions have an "+Add" button (its full name is "Add as reviewer (create account)"). The Create Account popup it opens carries the wrong document ID: it holds a reviewer source code instead of the manuscript. After Create and Add, MC reloads the manuscript as "Details for null", and later adds fail. It happens the same way with E-MC switched off. MC's other two ways to add a new reviewer, "+Add" in the Web of Science Reviewer Locator box and "+ Add New Reviewer", carry the right ID and work.
- New: E-MC outlines Prophy's create-account "+Add" in a dashed E-MC line, with a tooltip. Pressing it asks first and points to the Web of Science "+Add" or "+ Add New Reviewer". Answer OK to open the Prophy popup anyway. Nothing sent to MC changes.
- Removed: 0.0.105's restore of MC's document code. It didn't help, since MC's server loses the manuscript, and E-MC shouldn't change MC's form values.

## 0.0.106 (2026-11-26)

- Diagnostic, for the Create and Add problem (MC's page says "Details for null" after the first add, and the second add fails). 0.0.105 didn't fix it: MC's server itself loses the manuscript, so putting the code back in the page can't help. Turning off every setting didn't help either, so the cause is in a part of E-MC that runs whatever the settings say. A build made with WXT_EMC_DIAG=no-content leaves out E-MC's main page script entirely (no restyling, no parsing, no side-panel page info, no click watchers); only the two small early scripts run. The test build sent for this version is that build. Store builds never set it.

## 0.0.105 (2026-11-26)

- Tried to fix: the second Create and Add. After the first add, MC reloads the manuscript page with its hidden document code blank (the page then says "Details for None"), and the next popup fails. E-MC now remembers the document code for each manuscript in this tab for 30 minutes, and if MC's manuscript page comes back with it blank, E-MC puts it back and logs "document code restored".
- Log (developers): the "page scripts" line now catches what MC's scripts do with reloads, closing popups, the window that opened them and the document code, on every page as it loads, not only in popups. Code snippets only, with MC's tokens, addresses and text taken out.

## 0.0.104 (2026-11-26)

- Changed: E-MC leaves MC's popups (Create Account On The Fly and the rest) as MC drew them: no restyling, no Tight mode, no title changes, no page-timer watching, nothing recorded. The only exception is the text buttons. Create and Add is one of them now, big and in the E-MC color like Commit Decision.
- Still open: a second Create and Add fails with E-MC on. 0.0.103's change to the Back setting didn't fix it. For developers, the log now shows how long MC's document code is at each click, and in a popup, what MC's own scripts do with the window that opened it. Code snippets only, with MC's tokens, addresses and text taken out.

## 0.0.103 (2026-11-25)

- Tried to fix: adding reviewers with Create Account On The Fly (Add as reviewer, create account) worked for the first person and then failed: each Create and Add just redrew the popup. The suspected cause was the Back setting (test builds), which changes MC's "don't cache" header. After the first add, MC reloads the manuscript page, and that page came back without MC's hidden document code. The next popup took the empty code, and MC refused its Create and Add. The Back setting now applies only to form posts in the main MC tab. It never touches a popup, the tab that opened it while the popup is open, or that tab for a minute after the popup closes. Back still shows MC pages as they were. (It didn't fix the problem; see 0.0.104.)

## 0.0.102 (2026-11-25)

- Fixed: the "popup message" log line from 0.0.101 said MC's message wasn't hidden when E-MC hid the row around it. It now checks the row as well.

## 0.0.101 (2026-11-25)

- Fixed: E-MC hid the title row of an MC popup when it was empty and kept it hidden if MC later wrote a message there. The row now comes back as soon as anything appears beside the title picture. (This was a first guess at the Create and Add problem below; it wasn't the cause.)
- Log: on an MC popup, a "popup message" line says how many characters MC shows in its instructions and error areas and whether E-MC hides any of them (never the text itself).

## 0.0.100 (2026-11-24)

- New: the Team window has two tabs. Org chart holds the team tree. People & assignments holds the people tables, now in the order Editor-in-Chief and co-chairs, Column heads, Associate Editors, Columnists. Under each person, one line per manuscript assigned to them: the manuscript ID and title, beside their expertise and notes. The list is built from the manuscripts E-MC has seen in MC, so it grows as you work. A manuscript belongs to the AE of its newest version, and finished ones (rejected, accepted, withdrawn) drop off. A title E-MC hasn't seen shows as the ID alone, and when MC's count is higher than what E-MC knows, the window says so. It stays in this browser and is never in the team file.
- Docs: new doc/Permission Model.md, which says who can see what and how it's enforced. Team assignments are for the EIC and co-chairs only.

## 0.0.99 (2026-11-24)

- Fixed: text buttons weren't the same from page to page. Each took the font of the cell around it, so on the decision page they came out in a large serif font, and Commit Decision was drawn larger still. Every text button now has the same font and size everywhere (a little over your text size setting), and Commit Decision is the same size as the others, bold in the E-MC color.

## 0.0.98 (2026-11-24)

- New: text buttons (issue #2, on by default; Settings, Page layout). MC draws its buttons (Save, Commit Decision, Create Draft E-Mail, Close, Print, Edit, Search, Pick, Add a Note, Export to CSV, ...) as pictures with the words baked in, so they stayed small when the text got bigger. E-MC now draws each one it knows as a real text button that follows the text size, and Commit Decision is bigger and in the E-MC color. A click goes to MC's own button underneath, so MC sees the same click as before. Buttons E-MC doesn't know keep MC's picture. Turn it off to get MC's pictures back.

## 0.0.97 (2026-11-24)

- Fixed: MC still logged you out "due to inactivity" with keepalive on. The keepalives reach MC fine, also from background tabs (MC answers each one), but every MC page also runs its own logout countdown from when it loaded (about 3 hours), and a keepalive didn't reset it. The log showed logouts exactly 178 minutes after the last page load with every keepalive in between answered. Now, each time MC answers a keepalive, every open MC tab starts its countdown again, as a page load would. The keepalive log line says how many countdowns it restarted (0 would mean MC counts down some other way).

## 0.0.96 (2026-11-22)

Fixes from Copilot's second review of the open pull request:

- Fixed: one-button reject could still take a step on a slow page after it (or E-MC) was turned off while the page loaded. The step now checks the setting when the page finishes loading.
- Fixed: turning off "show earlier versions' AEs" (or E-MC) left the earlier AEs in Version History and above the AE pull-down, and a read still in progress could put them back. They now go, and come back when the setting is turned on again. When MC redraws Version History, the notes are put back without another read.
- Fixed: the "View full interactive search" line now also follows the box when it's opened or closed with the WoS logo.
- Privacy: a warning about a rejected title no longer quotes the title (it gives its length), and the log export removes old ones whole even when the title holds quotes. The local tests on real pages and PDFs never print a file's path or contents when it fails to load.

## 0.0.95 (2026-11-22)

- Changed: PDFs from MC now open at 150% by default instead of Chrome's fit to width. A browser that already saved its settings keeps its choice; pick 150% under Settings, Page layout, "Open PDFs at".

## 0.0.94 (2026-11-22)

- Changed: one-button reject ends on the paper's Manuscript Information tab. MC left it on its next task (Make Immediate Decision), which looked as if something was still to do. "One-button reject done" now shows there.

## 0.0.93 (2026-11-22)

- Fixed: after E-MC was turned off and on again for the site, Version History lost its earlier-version AE notes until the next paper.

## 0.0.92 (2026-11-22)

Fixes from a code review of the open pull request:

- Fixed: turning off One-button reject (or E-MC for the site) left its controls on the page, and pressing them could still start a run. The controls now go away, and a press checks the setting first.
- Fixed: the "View full interactive search" line in the Web of Science box now follows the box when you open or close it by hand (it showed or hid by the setting only).
- Fixed: turning E-MC off for the site left decided rows red on queue lists.
- Fixed: a Submit or Commit Decision press was added to the To EIC list on any page update, even when MC refused it and showed the form again. It is now added only when MC answers with a new page, and not when that page is the form again.
- Fixed: font size scaling could miss a panel MC replaced with one of the same size.
- Privacy: page snapshots (Capture page HTML, weekly samples) now clear every field a person can type into, including search, phone and untyped fields, and keep the manuscript IDs E-MC made clickable. The local tests on real files never print what a file holds, even when it fails to load, and an empty queue no longer fails them.
- Developer: `make check` now runs what CI runs (coverage floors, a fresh build with its remote-code and permission checks, the Chromium load and page tests).

## 0.0.91 (2026-11-22)

- Renamed: the Matrix is now the Team window (the side panel's Team button), and the window that edits the tree is Edit team.
- Changed: saving the team to a file no longer only downloads. The first save opens Chrome's Save dialog so you choose the folder and name; later saves write over that same file without asking, and the button names it ("Save to team-opinions.json"). Save as… picks a different file. The team itself is still kept in the browser; the file is a copy. Which file was chosen is remembered in this browser only.

## 0.0.90 (2026-11-22)

- Fixed (high priority): with Tight mode on, the login page went blank a second after it opened, so nobody could log in. The login page shows the journal logo a second time inside the box that holds the login form, and Tight mode folded that whole box away along with the logo bar. It now folds away only the logo bar at the top (div.logoBar), and never anything holding a form.

## 0.0.89 (2026-11-21)

- Fixed: one-button reject stopped at the co-chair step with "no co-chair recommendation task on the paper" when MC named that task plain "Make Recommendation" on the co-chair's page (it looked only for a task naming the co-chair). The form it opens is still checked to be the co-chair's Recommends form before anything is pressed.
- Fixed: the side panel said "MC changed: the Assign AE pull-down / the next/previous arrows not found" on manuscript pages, and one-button reject was held back there. MC shows those parts only in some states (the pull-down only while a paper waits for an AE, the arrows only when the paper was opened from a list), so their absence is still counted but no longer reported as a change.

## 0.0.88 (2026-11-20)

- Fixed: one-button reject stopped with "no co-chair recommendation task on the paper" when it reached the paper as co-chair before MC showed that task (it can lag the AE's Submit, and a slow connection can leave the page short). It now opens the paper again, up to twice, before stopping.

## 0.0.87 (2026-11-20)

- Fixed (slow connections): one-button reject could stall when E-MC started on a page MC hadn't finished loading, because MC ignores its own links until then. Each step of a run now waits for the page to finish loading before pressing anything. A run is also kept for 2 hours instead of 30 minutes.
- Fixed: while an MC page was still loading, the side panel said "This tab is running an older build". It now waits for the page.
- Fixed: Pop in threw "No active side panel for windowId" when the browser window's tab wasn't an MC page. It now opens the panel on the window's MC tab, or says to switch to one and leaves the pop-out open.

## 0.0.86 (2026-11-20)

- Fixed: after a Reject recommended as AE, the co-chair's queue said "you recommended Reject as AE …; waiting for the EIC", and the side panel listed it under Waiting for the EIC. A recommendation made as AE waits for the co-chair's own recommendation: the note now says "next, the co-chair recommendation", and only recommendations made as co-chair (or decisions) are listed as waiting for the EIC.

## 0.0.85 (2026-11-20)

- New: a setting for MC's Web of Science Reviewer Locator box (Settings, Page layout): closed (E-MC's default; MC shows it open), open, or removed. Closing and opening press MC's own +/- toggle once per page, so a box you open again by hand stays open. The "View full interactive search on reviewerlocator.webofscience.com" line shows only when the setting is open.

## 0.0.84 (2026-11-20)

- New: Tight mode (Settings, Page layout; off by default), for the EIC. On every MC page the journal logo bar folds away after a second, the row with MC's instructions ("The tabs below organize…") goes, and so do MC's empty spacing rows, with less padding around the main column. The instructions stay on MC's popups, where they are the page. A spacing row comes back if MC later puts something in it.

## 0.0.83 (2026-11-20)

- Changed: one-button reject decides whether MC is showing a Reject choice or Submit button with Chrome's own visibility check, which also catches controls hidden by an enclosing section, not only by their own style.
- Fixed: "Extension context invalidated" could still reach the console from MC tabs left open after E-MC was reloaded. Every storage read and write in those tabs now checks first that E-MC is still there and never throws, and settings changes, the keepalive and the login page do the same. Old errors stay listed on the Extensions page until you press Clear all there.

## 0.0.82 (2026-11-20)

- Fixed: one-button reject reached the AE Recommends form, then stopped with "couldn't find the Recommends form with a Reject choice" and pressed Make Recommendation twice more first. It now counts only the Reject choice and Submit that MC shows (a hidden copy of another form's controls made two of each), takes an image Submit button, stops at once when the form is on the page but can't be read, and says in the banner what it counted.
- Fixed: after E-MC was reloaded, MC tabs left open showed "Uncaught (in promise) Error: Extension context invalidated" in the console. The old copy in those tabs now stays quiet.

## 0.0.81 (2026-11-20)

- Fixed: the developer log's "title reapplied" entries held the page title, which on a manuscript page includes its title. They now hold only the lengths.
- Changed: when the live log helper can't start, the side panel says exactly what to type in Terminal and where, and when it's needed again.

## 0.0.80 (2026-11-20)

- New (test builds, developer mode, off by default): the Back-link experiment, to learn whether a link on a page Back brought up still works later in the session. With it on, a page shown by Back gets a bar at the top to send its links as saved or with the latest live page's tokens (hidden fields other than the page and action ones); each press and MC's answer (page name, logged out, error page) go to the log. Only page names, field names, a kind of link and yes/no results are logged, never values or page text, and nothing is pressed for the person.
- Changed: when one-button reject can't get to Make Recommendation, its banner says which piece was missing: no "reviews required" box, no Save next to it, or the box wouldn't take 0. It also takes a number box and an image Save button.
- New: in developer mode, the side panel's test-build label also shows the build's commit and build time ("test build v0.0.80 · 1898ea0 · 20 Nov 10:17"), so it's clear which build Chrome is running. Store builds carry neither.
- Fixed: a Reject made as AE (by one-button reject) showed in the queue as "you decided Reject" on a red row. The details page lists a "Make Immediate Decision" task link next to every other task, and that link made any Submit there count as a decision. Now a press on the AE's "… Recommends" form is never a decision, and the task link doesn't count. Each press also records the role it was made in and whether the paper had an AE; the blue note says "as AE" or "as co-chair", and only a decision made as co-chair with no AE shades the row red. An entry from an older build that says "decided" on a row that shows an AE is shown as a recommendation, without the red.
- Fixed: one-button reject stopped with "no Make Recommendation task" on a paper whose "# reviews required to make decision" was 2. MC shows that task only once the number is 0 and saved; the run didn't recognize MC's wording, and set the box without pressing Save. It now sets it to 0, presses the Save beside the Reviewer List, and opens Make Recommendation when the page comes back.
- Changed: every feature is on by default (Simson): one-button reject, full window width, page title on top, log in once the password manager fills the form, Take Action after a one-result search, stay logged in, and the grouped Assign AE pull-down (the shipped config until one is saved). Developer mode and Show advanced settings stay off. Saved settings are kept; the defaults matter for a new install, or after the extension is removed and loaded again, which clears its settings.
- Changed: one-button reject says in the page's Console (and the log) why it isn't shown on a manuscript page: no AE pull-down, no Assign control next to it, a run already in progress, or a popup window. It also finds an Assign control one or two table rows out from the pull-down, never an "Assign Reviewers" one. Each step of a page's run is now guarded on its own, so one that fails is logged (also in the Console) and the rest, such as the full-width styling, still run.

## 0.0.79 (2026-11-20)

- Fixed: on real MC pages the classifier never saw MC's page name (CURRENT_PAGE), so pages it alone settles weren't recognized: a co-chair's Assign AE details page was not taken for a manuscript page, and one-button reject didn't appear. The parser classifies a cleaned copy of the page without hidden elements, and in Chrome every hidden input counts as hidden; jsdom, which the tests use, doesn't, so the tests passed. The name is now read from the live page. A new check loads the built extension in real Chromium on a synthetic details page and fails unless it is read as a manuscript page and the one-button controls appear (`npm run test:page`, also in CI).
- New: in the Editorial matrix, Cmd-F (Ctrl-F on Windows and Linux) goes to the matrix's search box and selects its text, instead of opening Chrome's find bar. Press it again in the box for Chrome's find bar.
- New: "Save team file…" in the Editorial matrix, beside "Load a team file…", saves the whole team (the same file as the Team editor's Save to file).
- Fixed: in developer mode, Chrome listed "Permissions policy violation: unload is not allowed in this document" on MC pages, again on every load. The page snapshot (for weekly page samples and Capture page HTML) cloned the whole live page, and cloning MC's body, which carries an onunload attribute, registered an unload handler in the page. The snapshot is now made in a separate, inert document, and also leaves out event-handler attributes. A test fails if any source adds an unload listener, sets onunload or clones the whole page.
- Fixed: flag labels went on the wrong things. Reading the "Flag This Manuscript" panel took any icon near its heading, so MC's bullets, "req" marks, expanders and person icons were learned as flags, and pages showed "(flagged: …)" with a name, a manuscript ID, checklist text or "Reviewer Locator", in large type in Version History. Now only flag icons (an image with "flag" in its address) are learned and labeled, a label is taken from the words beside the icon or its tooltip or alt text, and names and manuscript IDs are never labels. Reading the panel again replaces the journal's flags, so the bad entries go; until then they're ignored. Labels are 12px, go after the icon's link instead of inside it, and are never added in Version History.
- Fixed: in the Team editor, removing a section left its head off the tree ("Not on the tree") though the confirm said only that its columns would report to the co-chairs. Its heads and AEs who are nowhere else now become AEs in no section, reporting to the co-chairs, and the confirm says by name what happens to each of them and to its columns. New: "Make it a column" turns a section into a column of the same name that reports to the co-chairs, with its heads as the columnists.
- Fixed: the redacted log export (the one meant for sharing) kept manuscript IDs that some events log as plain text ("take action after search", "no version links found", "search did not find exactly that manuscript"), and the quoted text of a rejected title in parse warnings. Text in a redacted export now has its manuscript IDs replaced by the same hashes as the rest of the export, and quoted text replaced by "<text>". Found by the new local tests on real data, which redact the whole live log and look for IDs, emails and titles (counts only).
- Safer one-button reject: each step now goes on only once MC has taken the Submit. If MC sends the AE recommendation form back (a required field, an error), the run waits for your next Submit instead of going on to the co-chair step; if it sends the co-chair form back, the run stops and says so instead of reporting "done". And the run presses Submit only on its own role's form: the co-chair step needs "Co-Chair" in the "… Recommends" heading, the AE step needs a heading without it. Before, any "… Recommends" form would do.
- New: a warning when MC changes its pages. On each page load the extension checks that the parts its features rely on are there (the AE/CC lines, task links, the Assign AE pull-down, the Recommends form, the Take Action list, the search bar, who is logged in, and so on), and learns, per MC page name, which ones that page always has. When one that had been found at least 20 times is missing three loads in a row, the side panel says in E-MC brown "MC changed: … not found on …", the log records it ("MC changed"), and one-button reject won't start on that page until it's back. Only the check names and found/not found are kept, in local storage; Clear all data removes them (`lib/probes.ts`).
- Development: every click handler of ours now runs from one listener in fixed phases (trace, guard, record, act; `lib/clickbus.ts`), so a guard that stops a press is sure to stop everything after it.
- Development: the content script's features are now modules in `lib/features/` (versions and milestones, the AE menu, the To EIC list, flag labels, one-button reject, auto-advance, queue marks, the page look, and the role and identity recorders). The content script parses, builds each run's context and runs them in order; features follow the stored values they name instead of reading storage themselves. It went from 722 to about 430 lines, and the moved code is now tested on its own. No change in behavior.
- Better page recognition: the classifier now reads MC's own name for each page (the hidden CURRENT_PAGE field, such as ASSOCIATE_EDITOR_MANUSCRIPT_DETAILS) and gives it the most weight (parser 0.3.0). Checked against the live log, the old signals alone had called 22 of 377 manuscript details pages queue lists (a details page that also lists other manuscripts with Take Action), so the side panel, notes and the page features saw no manuscript there; a few queue pages came out unknown and two dashboards as manuscripts. A manuscript's details in a popup (a reviewer's view) now counts as a manuscript page. A local test on real data checks that MC's page names and the classifier agree.
- Fixed: a note saved in the side panel could be lost if another panel, the daily cleanup of old manuscripts, or the one-time notes migration wrote at the same moment, since the panel wrote the whole notes store itself. The panel now sends each change (add or edit, delete, merge with the server, mark as sent) to the background, which applies it in the same queue as every other storage write.
- Fixed: Clear all data left some data behind: the last-activity and keepalive times, the last cleanup time, the matrix's "Hide columnists" choice, and this browser's note-signing keys (in IndexedDB; a new key is made the next time you post a note). Its confirmation now lists everything it removes. A test checks that every storage key is either cleared or deliberately kept, so a new one can't be missed.
- Development: developer mode logs each request MC's own page scripts make (XHR, fetch, beacons), by path and parameter names, never values ("request" events, from the browser's resource timing), so we can learn which parts of MC run in the browser. The audit found only one so far, the "+ Search" toggle's AJAX servlet.
- Development: test builds in developer mode save one copy of each kind of MC page (by MC's own page name, CURRENT_PAGE) each week, through the live-log helper, as `var/real-pages/<page>.html`, so the local real-data tests always run on recent pages (`lib/pagesample.ts`). Scripts and anything typed into fields are left out. Reinstall the helper (`make install-log-host`) to get this.
- Development: ESLint with type-aware rules (`npm run lint`, its own packages in `tools/lint` because typescript-eslint needs the TypeScript 5 API), stricter TypeScript settings (unused locals and parameters, implicit returns), a coverage floor for `lib/` and `parsers/`, a manifest permission guard (`permissions.json`, checked after every build and zip), a scan for real MC data with git hooks (`make install-hooks`), and local-only tests on real data in `../var` (`npm run test:real`, `tests-real/README.md`). `make check-all` runs every check, including the notes server's `cargo fmt`, `clippy` and tests and the Python tools' `ruff`, `pyright` and `pytest`; CI runs the same.

## 0.0.78 (2026-11-18)

- New: decisions you made are marked on queue lists and search results. When a co-chair makes an immediate decision without assigning an AE, MC keeps the manuscript under "Assign AE" until the EIC acts, and MC's Recommendations box doesn't show the decision, so the extension never knew about it. Now it notes your choice when you press Submit (or Commit Decision) with a choice picked, once MC answers with a new page (a press MC refuses, or one the extension's own guards stop, isn't kept). In queue grids and search results, that manuscript's rows get a light red background (10% red) and under its ID, where MC shows "(Resubmitted)", it says in blue "E-MC: you decided Reject (2026-10-23); MC still lists it until the EIC acts". Recommendations from the Recommendations box show the same way ("you recommended …"); that note used to sit in the Status cell in E-MC brown. A decision noted at Submit leaves the list when a decision letter for the manuscript has gone out. Only the choice is kept, in this browser, never the comments. The log records each one ("decision recorded at submit").
- Decisions made before this version, or in another browser, are found from MC's own list: a row whose Status has a "Make Decision (Due …)" task next to "Assign AE" (MC adds that task after a co-chair's immediate decision) is marked the same way, with "E-MC: decision made; MC still lists it until the EIC acts" (MC's list doesn't say which decision).
- New: MC's flag icons, named. When a manuscript's details page shows the "Flag This Manuscript" panel, the extension learns each icon and its label (per journal, by the icon's file name) and from then on puts the label beside that icon on lists and details pages, in italic E-MC brown: "(flagged: 3 or more rejections)". Hover for where it came from. Settings → Features → "Name MC's flag icons" is on by default. Only MC's own flag labels are kept, in local storage; Clear all data removes them. The log records how many were learned ("flags learned").
- New (test it before relying on it): one-button reject for co-chairs. Settings → Features → "One-button reject next to MC's Assign AE button" (off by default) puts "| [ ] reject [one-button reject]" after MC's Assign button in the Associate Editor List. The button works only after you've opened the PDF on this visit to the paper (leaving the paper resets it) and checked "reject". Pressing it picks your own AE entry in the pull-down (found from who is logged in, so it works for any co-chair), presses Assign, switches to the Associate Editor Center, opens the paper by search, sets the reviewers needed to 0 if the page has such a field, opens Make Recommendation, picks Reject and puts the cursor in "Comments to the Author". A banner says you're in one-button reject mode, with a Stop button. Write your comments (and anything for the editor) and press Submit. The extension then switches to the Co-Chair Center, opens the paper by search, opens the co-chair recommendation, picks Reject, copies both comment boxes and presses Submit itself. Every step runs in the tab you're looking at, one page at a time. Anything unexpected (another paper opens, no Reject choice, a missing link, a choice other than Reject at the AE step) stops the run and says why; the comments you wrote are still on MC's AE recommendation. The log records each step ("one-button reject step") with no text from the paper.
- Known gap: rescinding a decision that MC's Recommendations box never showed doesn't clear it; it stays red until the decision letter goes out.

## 0.0.77 (2026-11-18)

- Fix for the Chrome Web Store's "Blue Argon" warning (remotely hosted code). Transformers.js, which runs the AE-suggestion model, contains a default that points ONNX's WebAssembly runtime at cdn.jsdelivr.net and models at huggingface.co. The extension always replaced those with its own bundled files before loading the model, and its CSP allows only its own scripts, so nothing was ever loaded from there; but MV3 doesn't allow the address in the package at all. The build now rewrites those defaults to the bundled runtime (`ort/`) and turns off remote models (`scripts/local-runtime.ts`), and stops if a Transformers.js upgrade changes that code. AE suggestions work as before.
- New build check: `scripts/check-no-remote-code.mjs` runs after every build and zip and in CI, and fails if the built extension names a CDN or model host, imports a script or worker from a URL (including a bare `import "https://…"`), has a remote `<script>`, or has a CSP that allows other script sources. The CSP check reads each directive by its full name and covers `default-src` (the fallback), `script-src`, `script-src-elem`, `script-src-attr` and `worker-src`, in every policy the manifest has. Tests in `tests/noremotecode.test.ts` (from Copilot's review of PR #80).

## 0.0.76 (2026-11-16)

- New: a recommendation can't go out without a choice. MC accepts Submit in a Recommends table (and Commit Decision in a Decision box) with none of the choices picked, and records an empty recommendation. Now, when the page has choices and none is picked, the extension stops the press and shows "pick one of the choices below before you submit. Nothing was sent." in bold E-MC brown above the choices. Picking a choice removes the message. Save as Draft isn't affected, and the no-comment warning and auto-advance never see a stopped press. The log records each one ("no recommendation picked").

## 0.0.75 (2026-11-12)

- New: a word count on manuscript PDFs. When a PDF from MC opens, a box at the lower left of Chrome's PDF viewer gives the body's word count ("2,898 words") and says what it counted. It skips the cover page (page 1), MC's line numbers (digit-only text stacked in a column in the margin or between two columns), running headers and footers, and everything from the References heading on (also Acknowledgments and author bios). When a PDF holds the article twice, such as a clean copy and a marked-up one, it notices the second copy (a later page opens the way the article opened) and counts only the first; the box gives the other copy's count too. It also gives the count including references ("1,820 including references"). The box ends with "(Cover page and marginal line numbers excluded from count.)". Click the box to hide it. Settings → Features → "Count the words in manuscript PDFs" (on by default) turns it off.
- How it works: Chrome's viewer can't be read, so the extension asks MC for the same PDF again (one more request for a file you just opened) and reads it with pdf.js (`pdfjs-dist`, bundled; about 1.7 MB, loaded only on PDF pages). The text and the count stay in the tab; nothing is stored or sent. The log records the numbers only ("PDF words").
- The manifest now lists pdf.js's two files under `web_accessible_resources` for MC's pages, so the content script can load them. That isn't a permission and adds no install warning.
- `tools/wordcount/count.ts` counts PDFs on your own computer the same way, printing numbers only.

## 0.0.74 (2026-11-10)

- New: a "Hide columnists" checkbox at the top of the editorial matrix. It hides the columns in the tree and the Columnists section of the table, so only the people who take assignments are left: the EIC and co-chairs, the column heads and the AEs. A columnist who is also a head or an AE stays. The box remembers its setting.
- New setting "After I log in, go to the Co-Chair Center" (Settings → Features, on by default). On the first page after you log in, if you could pick either the AE Center or the Co-Chair Center, the extension opens the Co-Chair Center for you. It does this only right after a login in that tab (not when you go back to the welcome page later), waits through MC's emailed-code check, and does nothing for people without both centers. The log records it ("to the Co-Chair Center after login").

## 0.0.73 (2026-11-09)

- New: a warning before a decision or recommendation goes out with no comment to the author. Pressing Submit in a Recommends table, or Commit Decision in a Decision box, with an accept, revise or reject choice and an empty "Comments to the Author" box now asks "Send it anyway?". Cancel stops the press (auto-advance doesn't count it) and puts the cursor in the box. Other choices, and pages without such a box, aren't affected. The log records each warning and the answer ("no comment to author").

## 0.0.72 (2026-11-09)

- The log's keepalive lines now give the HTTP status and size of each request MC answered, the minutes since you last used MC, and how long the page has been open. MC still logs people out now and then with keepalives running; these numbers should show whether MC was already refusing the keepalives before it did.

## 0.0.71 (2026-11-09)

- Fixed: clicking a choice's label on AE Recommends still didn't pick it in 0.0.70. The row-click check gave up whenever anything around the click had an onclick, and MC puts onclick on whole tables and cells. Now only links, buttons, fields and small clickable items inside the row count, and the click is caught before MC's own handlers can stop it.
- The log records each row click that picks a choice, and why a click in a choice row didn't ("radio row").

## 0.0.70 (2026-11-09)

- Fixed: on AE Recommends (and other choice lists drawn the same way), clicking a choice's label showed the hand cursor but didn't pick it. MC puts each label in a small table of its own inside the row, so the click landed in a row with no radio button. The click now goes to the enclosing row's radio button.

## 0.0.69 (2026-11-09)

- The team database can describe a role account. A person can now have an MC name that isn't their own ("Role, Example"), a title for the AE menu ("Opinion Co-Chair") and "Always at the top of the AE menu"; all three are in the team editor's person form. The AE menu matches such an account only by its MC name, labels it with the person's name ("Opinion Co-Chair - Pat Editor (4)") and puts it above every group. Assigning to the co-chair account is how a co-chair takes a paper to reject it, so it belongs on top.
- The log now records each PDF that opens and what the zoom setting did ("PDF opened", "PDF zoom set").

## 0.0.68 (2026-11-09)

- New setting "Open PDFs at" (Settings → Page layout): PDFs opened from MC (the PDF button, proofs) open in Chrome's viewer at 125, 150, 175 or 200% instead of fit to width. The extension sets that tab's zoom just after the viewer's own fit, for the first few seconds only, so your own zooming afterwards is left alone. Only the PDF's tab is zoomed, never every MC page. Off (Chrome's fit to width) by default. No new permissions.

## 0.0.67 (2026-11-09)

- Fixed: the page arrows beside "Manuscripts 1-10 of 19" still weren't enlarged. On those lists the range text is spread over several cells, so the extension never found the arrows next to it. It now also finds MC's own arrow images (icons/left_arrow.gif and right_arrow.gif) directly and replaces them with brown SVG arrowheads twice their size.

## 0.0.66 (2026-11-08)

- On a revision's Assign AE task, the Associate Editor List now says who handled the earlier versions ("Original Associate Editor: …"), and those AEs go to the top of the pull-down under "Original AE" in bold brown. This works even when the AE menu's grouping is off. As in Peer Review Milestones, an earlier AE is known once you have opened that version in this browser.
- Fixed: the page arrows beside "Manuscripts 1-10 of 19" on MC's lists weren't enlarged. The extension only handled arrows drawn as images or as text characters; arrows drawn with an icon font or CSS now get the same large brown arrowheads. The arrows may also sit in the cell next to the range. In developer mode the log says what it found ("pager arrows").

## 0.0.65 (2026-11-08)

- Fixed: updating the extension could leave "Uncaught (in promise) Error: No SW" on its Errors page. Chrome raises it when a call the old background worker started is still running as the new one replaces it. Every background call now catches it, and anything else left over is still reported.
- CI now loads the built extension into headless Chromium, opens a made-up MC page and another site, reloads the extension twice as an update does, and fails if Chrome records any error (`npm run test:load`).

## 0.0.64 (2026-11-07)

- The side panel shows only on Manuscript Central tabs. It used to stay open on every other site with "Not an MC page". Each MC tab now has its own panel: it hides when you switch to another site and comes back when you return to that tab. In a new MC tab, click the toolbar icon to open it.

## 0.0.63 (2026-11-07)

- Tooltips on the extension's own pages (the Matrix, the team editor, the AE menu editor and the side panel) now show after a fifth of a second instead of Chrome's usual second or so.

## 0.0.62 (2026-11-07)

- Fixed: the AE menu still wasn't styled on MC's Assign AE task. The extension didn't recognize the pull-down there: its row says only "Pick from a list", the "Associate Editor List" title is two rows up, and the "Select an AE" placeholder was being ignored. It now reads the table's title row and the placeholder too, so the pull-down is styled and its counts are read. If a page has a pull-down of counted names that still isn't recognized, the log now says so ("AE menu": not recognized).

## 0.0.61 (2026-11-07)

- The Settings tab is simpler: it shows the everyday settings (layout, text size, page title, revisions, log in, next manuscript, keep me logged in, your name on notes, the AE menu switch, Clear all data). "Show advanced settings" reveals the rest: earlier versions' AEs, title rewriting, single-result Take Action, Attach, Back (test builds), the notes server, the AE menu's config source and editors, and developer mode.

## 0.0.60 (2026-11-07)

- The left-column page title option now moves the title instead of hiding it: "Search Results", "View Manuscripts" and the like show as a bold E-MC heading at the top of the page's main column, and the empty left column goes. Titles drawn as images are turned into text ("view_mss_header.gif" becomes "View Manuscripts").
- Fixed: the "Group, relabel and color the Assign Associate Editor pull-down" checkbox couldn't be ticked until a config existed, so the menu was never styled. Ticking it now starts this browser's config from the shipped one (section heads, then AEs, then everyone else).

## 0.0.59 (2026-11-07)

- Test builds: **Back works on MC.** MC sends every page with "Cache-Control: no-store", so Chrome kept no copy and Back showed "Confirm Form Resubmission". Test builds now replace that header on MC's own pages with "private, max-age=0", so Chrome keeps each page and Back shows it as it was. This adds the `declarativeNetRequestWithHostAccess` permission to test builds only; the Web Store build is unchanged. A setting turns it off. MC pages now stay in Chrome's cache on this computer.
- The log records what the AE menu did on each page with an AE pull-down ("AE menu": styled, or why not), so a menu that isn't styled can be diagnosed.

## 0.0.58 (2026-11-07)

- Fixed: the next manuscript still didn't open on Co-Chair Make Recommendation. The extension thought it was already there, because MC's default view can name the task without showing its form. Now it always opens the task's link, and if MC draws the link late it waits up to 10 seconds for it. The log records what happened ("same task on the next manuscript").

## 0.0.57 (2026-11-07)

- Fixed: the same-task carry-over (0.0.56) missed "Co-Chair Make Recommendation". It didn't count role-prefixed task links, and it looked for the task on MC's recommendation form, which has no task links. Now it remembers the first task link you open on a manuscript and opens that link on the next one.

## 0.0.56 (2026-11-06)

- Moving on to the next manuscript keeps you on the same task: if you were on Make Recommendation (or Make Immediate Decision, Make Decision, …), the next manuscript opens on that task too, when it has one. This works after a recommendation or decision and when you press MC's previous/next arrows. It follows the "go on to the next manuscript" setting.

## 0.0.55 (2026-11-06)

- Going on to the next manuscript now also works after Commit Decision (a co-chair's immediate reject), not only after submitting a recommendation.

## 0.0.54 (2026-11-06)

- **One team database** drives the Matrix, the AE menu and Suggested AEs. It holds the EIC and Deputy EIC, the co-chairs, sections with their heads and AEs (an AE can be in several sections, or none), and columns with their columnists (a column inside a section reports to its heads; one outside reports to the co-chairs as a group). Each person has one MC account email (shared accounts are marked), affiliations, expertise, notes, any number of labeled links, and a photo. It's kept in this browser's local storage; Clear all data removes it.
- **Team window** (Matrix > Edit hierarchy…, or Settings): the team as a tree of pills, editable. Add and remove leaders, sections, heads, AEs, columns and columnists; move a column between sections; load and save the team as a JSON file (an older roster.json is converted).
- **Matrix**: the tree of pills at the top (with each editor's current count), "+ person", and clicking a name opens that person's form: every field, a + for more links, and photo upload (shrunk to 256px).
- **AE menu**: the people table is gone from the AE menu config; groups take parts of the team (EIC and co-chairs, section heads, AEs, columnists), optionally only some sections, and labels show all of a person's sections ("Education / Privacy - Pat Editor"). Older configs still load.

## 0.0.53 (2026-11-04)

- The Version History box on a revision's page is easier to see: its heading is bold and everything in it, including the "View Review Details" links, is one point larger than the rest of the page's text. It follows the text-size setting.

## 0.0.52 (2026-11-04)

- An **AE menu** button at the top of the side panel opens the editor. Choosing an AE menu config in the Matrix window's Load roster… loads it as the AE menu config and opens the editor, instead of failing.
- The Matrix window no longer tells people to run a `make export` that never existed; it just asks for a `roster.json`.
- Loading a file in the AE menu editor saves it at once.

## 0.0.51 (2026-11-04)

- **Grouped, relabeled, colored AE menu.** MC's Assign Associate Editor pull-down can be regrouped under labeled dividers and styled per group (color, bold, italic, menu font and size). The config holds a table of people (given name, family name, section, email); people in it are relabeled, so "Editor, Pat (3)" can read "Example Column - Pat Editor (3)". The co-chair layout puts the table's people (column heads) first, then Opinions AEs from the roster loaded in the Matrix window, then other AEs. MC's option values and selection are unchanged, so assignment submits as before; workload counts still read MC's own text; turning it off puts MC's menu back. The open menu shows the styles in Chrome 135+ (`appearance: base-select`); older Chrome gets the order, labels and dividers.
- **AE menu editor**, in its own window (Settings > AE assignment menu > Edit…): edit the table, paste rows from a spreadsheet, set the label and groups, save to and load from a JSON file, start from the blank config shipped in `config/ae-menu.json`, and preview the result on a copy of the last pull-down MC showed. Rows MC's pull-down doesn't list are flagged.
- Settings picks this browser's config or a downloaded server config, and copies the server's here for editing. The server store (list, download, admin save and delete, in DynamoDB, signed with the admin's key) is planned in `doc/planning/AE menu config.md`; its buttons say it isn't built yet. Configs stay in this browser's local storage; Clear all data removes them. No new permission.

## 0.0.50 (2026-11-04)

- Fixed: a keepalive could be due in a tab whose page has no "+ Search" bar (a popup, the login page); that tab took the turn and sent nothing. Now only a tab that can send takes it.
- Developer mode now records a trace in the log: every click (control, label, section, what its link runs) and every page load (address, MC's action and hidden form fields, embedded JSON). Typed text is never recorded.

## 0.0.49 (2026-11-03)

- After you submit a recommendation, the extension goes on to the next manuscript in the list, in the direction you're moving (forward if you started at the first one, backward if at the last). A setting turns it off.
- The grids' page arrows (beside "Manuscripts 11-12 of 12") are redrawn twice as big.

## 0.0.48 (2026-11-02)

- The bigger previous/next arrows are redrawn as sharp round brown buttons, instead of MC's small pictures scaled up (which looked blurry).

## 0.0.47 (2026-11-01)

- Keepalives now continue for up to 48 hours without activity (was 8).

## 0.0.46 (2026-11-01)

- The page-title setting now also hides titles MC draws as text, such as "View Manuscripts", not just its title images. It's renamed "Hide the left-column page title and the space it wastes".

## 0.0.45 (2026-10-31)

- New setting (off by default): "Send keepalives to prevent auto logout". After 10 idle minutes the extension opens and closes MC's "+ Search" bar, which pings MC's server; it stops after 8 idle hours. Ctrl+Shift+K sends one at once, for testing.

## 0.0.44 (2026-10-31)

- In MC's radio-button tables (Co-Chair Recommends and the like), clicking anywhere in a row picks that row's choice, not just the little button.
- MC's previous/next manuscript arrows ("7 / 8") are twice as big.

## 0.0.43 (2026-10-30)

- **Suggested AEs.** On a manuscript's page, the side panel's Page tab ranks the AEs whose published work is closest to the manuscript's title, abstract and keywords, with each AE's current load from MC's Assign Associate Editor pull-down and the AE paper that matched best. The comparison runs on your computer with a bundled embedding model (bge-small-en-v1.5); the manuscript is never stored or sent.
- AE expertise profiles are built by `make ae-profiles ROSTER=roster.json` from public OpenAlex and DBLP records and loaded from the resulting `ae-profiles.json` (see tools/ae-profiles/README.md). Clear all data removes them.
- The build now bundles the model and the ONNX WebAssembly runtime (about 50 MB), and the extension's pages allow WebAssembly (`wasm-unsafe-eval`). No new permission.

## 0.0.42 (2026-10-28)

- Fixed: once 0.0.37 made the manuscript IDs clickable, the next look at the page no longer found the IDs (it skips what E-MC adds), so the grid read as an unknown page and revisions lost their highlight. The parser now reads the ID text inside those links. (0.0.40 and 0.0.43 are on the authored-notes branch.)

## 0.0.40 (2026-10-28)
- Notes are signed. Each one shows its author and the time its editing session began. Typing keeps updating the same note, and after an hour away your next note starts fresh. Authors can edit or delete their own notes; co-chairs and the EIC can delete any note.
- The extension reads who is logged in from MC's page, and asks once for the name to put on your notes. If it differs from MC's name, notes show both: "Pat Example (MC account name)".
- Optional notes server (Settings > Notes server): notes are shared through a small AWS Lambda (`backend/notes`). Each browser makes its own signing key, which can't be copied out of it. Requests carry a hash of the manuscript's title, never the title. The project owner can ban a key. No new permission.
- Notes from earlier versions become your notes, dated when you upgrade.
## 0.0.39 (2026-10-28)

- On MC's login page, the two "Create an Account" links stay where they were and still work, but are drawn as pictures of the words "New Account". 0.0.38 showed that their wording was what made 1Password offer to generate a password instead of filling your login. The "more..." button is gone.

## 0.0.38 (2026-10-27)

- On MC's login page, the two "Create an Account" links are replaced by one bold brown "more..." button that brings them back when clicked, in case the sign-up wording makes 1Password offer to generate a password instead of filling your login.

## 0.0.37 (2026-10-27)

- Fixed: the side panel wouldn't open on an MC tab that had been on another page before (often the new-tab page), after the extension was reloaded or updated.
- Clickable manuscript IDs on the grids are now bold E-MC brown, so you can see they're links.

## 0.0.36 (2026-10-27)

- Fixed: after the extension learned a new MC role, it stopped saving anything (the log, the Seen list, the To EIC list) until Chrome restarted its background script. With the live log keeping that script awake, it never recovered.

## 0.0.35 (2026-10-27)

- Removed: the background lookup of earlier versions' AEs. It loaded MC pages beside your tab and logged you out. Earlier versions' AEs now come only from versions you've opened; open each original once and its AE shows on the revision.
- The live log helper is now a small Python program, tested end to end with Chrome; the Log tab shows the file it writes to, or why it isn't available.

## 0.0.34 (2026-10-27)

- Live log file for developers: in Developer mode, test builds append every log entry to `var/electric-mc.log` in the repository on your own computer, as it happens. Set it up once with `make install-log-host`. It needs the new `nativeMessaging` permission, in test builds only; the Web Store build doesn't have it.

## 0.0.33 (2026-10-24)

- Manuscript IDs on MC's grids are links that do what the Take Action checkbox does.
- New To EIC tab for co-chairs: your recommendations to the EIC, read from each manuscript's Recommendations box, also noted in the grid's Status column until the EIC acts. Copy summary for the EIC copies the list.
- The extension learns your MC roles (EIC, co-chair, AE, reviewer, author) as you use MC and remembers them across role switches.

## 0.0.32 (2026-10-23)

- New: the Opinions editorial matrix, in its own window (**Matrix** at the top of the side panel). It shows each column head's and AE's current number of assigned manuscripts, read from MC's Assign Associate Editor pull-down whenever you open it.
- The matrix's roster is loaded from a file (`make export` in cacm-opn-dashboard); the extension itself carries no names.
- Clear all data also removes the AE counts and the roster.

## 0.0.31 (2026-10-22)

- Notes save themselves as you type (and when you leave the box or switch manuscripts). The Save button is gone.

## 0.0.30 (2026-10-22)

- Manuscripts you haven't viewed in 2 years are removed automatically, with their notes.
- New "Clear all data" button at the bottom of Settings: removes the Seen list, notes and log, and keeps your settings.

## 0.0.29 (2026-10-22)

- Fixed: the side panel could say "This tab is running an older build" on an up-to-date tab while MC was between pages. It now asks again and checks once more when the page finishes loading.
- Fixed: "AE: Not Assigned" on the current page could be saved as that version's AE.

## 0.0.28 (2026-10-22)

- Fixed: the side panel could not be opened in 0.0.27.
- A tab that comes to MC from another site gets its own panel, which doesn't follow you to other tabs.

## 0.0.27 (2026-10-22)

- The side panel now hides on pages that aren't Manuscript Central, and still follows you across MC tabs.

## 0.0.26 (2026-10-21)

- Earlier versions' AE is looked up offscreen again, in a sealed frame that can't change your page.
- The Version History note says "AE: looking it up…" while the lookup runs.
- Version History drawn after the page loads is picked up too.

## 0.0.25 (2026-10-21)

- Fixed: opening a revision no longer switches the page to the original version.
- Earlier versions' AE now comes from versions you've viewed. Open each earlier version once and its AE shows up on the revision.
- Choosing a file to upload now presses its Attach button for you. You can turn this off in Settings.
- Fixed: a false "reviewers mentioned but not parsed" warning on manuscripts whose notes mention reviewers but that have no reviewers yet.
- New: this changelog.

## 0.0.24 (2026-10-21)

- Search box on the Seen tab: filters by ID or title, ignoring case.

## 0.0.23 (2026-10-21)

- MC's javascript: links are clicked from the page's own world, so Take Action, the Seen search and the Audit Trail lookup no longer fail with CSP errors.
- No more "No tab with id" errors when a tab closes early.

## 0.0.22 (2026-10-21)

- Earlier versions' AE and co-chair are read from MC's editor block.
- A Status | History header no longer reads as status "History".

## 0.0.21 (2026-10-19)

- `STORE=1` builds the Chrome Web Store package.

## 0.0.20 (2026-10-19)

- New setting (off by default): hide MC's page-title image and the empty column beside it.
- Fixed: Take Action after a search was blocked by the Search Criteria line.

## 0.0.19 (2026-10-19)

- A search that finds one manuscript is read as a results list, not a manuscript page.
- Queue status shows as lines in Seen.

## 0.0.18 (2026-10-19)

- Click an ID in Seen to open that manuscript.
- New setting (off by default): Take Action after any search that finds a single manuscript.

## 0.0.17 (2026-10-19)

- Queue rows with per-action Status tables are parsed, so revisions are highlighted there too.
- Full width picks the right column.
- Milestone rows go at the bottom of Peer Review Milestones.

## 0.0.16 (2026-10-18)

- The side panel flags tabs still running an old build and offers to reload them.

## 0.0.15 (2026-10-18)

- Login fields are labeled before password managers scan the page.
- Auto-login is now an opt-in setting.

## 0.0.14 (2026-10-18)

- Login help on any page with exactly one password field.

## 0.0.13 (2026-10-18)

- New icon: MC with a lightning bolt through it, grey when switched off.

## 0.0.12 (2026-10-18)

- Builds go into `build/` (load unpacked from `build/chrome-mv3`).

## 0.0.11 (2026-10-18)

- Page layout preferences moved into the Settings tab.

## 0.0.10 (2026-10-18)

- Renumbered under semantic versioning; the version shows in the name and side panel.
