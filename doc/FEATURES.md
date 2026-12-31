# Electric MC features

Electric MC addresses longstanding usability issues observed in ScholarOne Manuscripts (formerly Manuscript Central, "MC"). This list feeds the announcement, the Chrome Web Store page and the
pitch to associate editors. The website's [Minor UI improvements](https://ustpc.github.io/electric-mc/improvements/) page groups the small ones.

## For everyone who uses MC

- **Your password manager works on the login page .** 1Password and
  Chrome's own password manager recognize MC's login form, fill it, and the
  extension can press Log In for you (optional). No more copying passwords by hand!
- **Straight to the Co-Chair Center (now).** If you're both an AE and a
  co-chair, logging in takes you to the Co-Chair Center instead of making
  you pick a center. A switch in Settings turns it off.
- **Readable tab titles and history.** Every page gets a title that
  says what it is ("CACM-24-04-1000.R2 · This is a test!..."), so the Back
  menu, browser history and tab strip are finally useful.
- **Back works (test builds, now).** Back shows the page you came from
  instead of "Confirm Form Resubmission". A switch turns it off.
- **Choose a file and it's attached.** No separate Attach click after
  choosing a file to upload.
- **Use your whole screen.** MC's narrow fixed column can stretch to
  the window, half an inch from each edge, and its 11px text can be made
  bigger. Preferences follow your Chrome profile; no account needed.
- **The page title on top.** MC's left-column title ("Search Results",
  "View Manuscripts") can move to the top of the page, so the table gets
  the column's width back.
- **Text buttons.** MC's picture buttons (Save, Commit Decision,
  Create Draft E-Mail, Close, Print, ...) are drawn as real text buttons
  that grow with the text size, all in one font and size on every page.
  Commit Decision is bold in the E-MC color. "Save and Send", "Cancel and Close Window" and the "Invite All" checkbox get text buttons too. Every replaced control is listed in one table (`TEXT_BUTTONS` in `extension/lib/textbuttons.ts`). Clicks still go to MC's own buttons. On by default.
- **Tight mode** (off unless you turn it on). The journal logo folds away
  a second after each page opens, and MC's instructions line ("The tabs
  below organize…") and its empty spacing rows go, so more of the
  manuscript fits on the screen.
- **Web of Science, your way.** MC's Web of Science Reviewer Locator box,
  which pushes the rest of the reviewer page a screen down, starts closed
  (MC shows it open). A setting keeps it open or removes it entirely; its
  "View full interactive search" line shows only when the box is open.
- **A welcome, and news when it matters.** A Welcome page with
  getting-started steps opens when you install Electric MC, and a What's
  New page opens after updates with changes worth knowing about (not after
  every small fix). Both are built into the extension and can be opened
  again from Settings.
- **Clearly marked.** Everything Electric MC adds to a page is bold brown,
  so you always know what came from MC and what came from us.
- **One switch per site.** Right-click the toolbar icon, or use the
  side panel, to turn Electric MC off for a site.
- **The website, one click away.** Right-click the toolbar icon for "View
  E-MC website", or use the link at the top of the side panel:
  https://ustpc.github.io/electric-mc/ has the guide, release notes and
  privacy policy.
- **A side panel only where it belongs.** Everything known about the
  manuscript on screen, which pops out into its own window. It shows on
  MC tabs only and stays out of the way on every other site.
- **Click the ID to open a manuscript.** No more aiming for the
  little Take Action button.
- **Hover over any manuscript ID (now).** Wherever a manuscript ID shows,
  on MC's pages, in the side panel and in the Team window, resting the
  pointer on it shows what Electric MC has learned: title, authors, word
  count and status. Right-click it and choose **Electric MC: Audit** for
  its full record and history in a new tab.
- **A manuscript database in your browser (now).** Every manuscript you
  open or see in a list gets one local record with each version's
  metadata (authors, abstract, keywords, word count and more) and a history
  of what you did with it. The Seen tab shows the journal, authors and
  word count and searches by author. To open a Seen entry, switch to an
  MC tab for its journal first.
- **"+ Search" is ready to type in (now).** Pressing MC's "+ Search" puts
  the cursor in the search box, so you can type or paste an ID at once.
- **One search result opens itself (optional).** When a search finds
  exactly one manuscript, the extension presses its Take Action for you.
- **Click anywhere in a choice row.** In MC's recommendation and decision
  tables, a click anywhere on a row picks its choice, not just on the tiny
  radio button.
- **Arrows you can hit.** MC's previous/next manuscript arrows and the
  list's page arrows are drawn larger.
- **The Version History box stands out**, so a revision's earlier versions
  are easy to find.
- **Told when MC changes.** If a part of an MC page the extension relies on stops showing up, the side panel says so, and the automations that need it stay off there until it's back.
- **Stay logged in (on by default; can be turned off).** After 10 minutes without
  activity in any MC tab, the extension presses MC's own "+ Search" toggle so
  MC doesn't log you out, and restarts the logout countdown each MC page
  runs from when it loaded; it gives up after 48 hours, so an unattended
  computer is still logged out. Ctrl+Shift+K sends one at once.

## For editors and reviewers

- **Revisions stand out (now).** Rows in manuscript lists for revised manuscripts (.R1,
  .R2, …) are bold on light yellow, so the manuscripts coming back to you are easy
  to spot. A switch turns it off.
- **PDFs at a readable size (now).** Manuscript PDFs open in Chrome's
  viewer at 150% by default, or the zoom you pick in Settings (125 to 200%,
  or Chrome's fit to width); only that tab is zoomed.
- **Download all submissions (now).** On a manuscript list, a button
  next to "Export to CSV" and a "[ Download … ]" link beside the list's
  title save every listed submission's PDF, one after another, as
  `<ID>.pdf`. They go to Downloads, or to a folder you pick with "Set
  download directory" in Settings.
- **Word counts on PDFs (now).** A manuscript PDF shows its body's word
  count in a box over the viewer: no cover page, line numbers, headers,
  watermarks, references, or (in ACM's format) title, authors, abstract and
  copyright notes. A PDF with two copies of the article (clean and marked up) is
  counted once. Counted in the browser; nothing is sent.
- **The history of a revision at a glance (now).** On a revision, the
  extension adds the previous version's submission and decision dates, the
  days it took, and its AE and co-chair to Peer Review Milestones, and puts
  each earlier version's AE next to it in Version History, from the versions
  you've opened. On the Assign AE task it names the original AE in the
  Associate Editor List and puts them at the top of the drop-down, so a
  revision is easy to send back to them.
- **No recommendation without a choice (now).** Submit in a Recommends
  table (or Commit Decision in a Decision box) does nothing until one of the
  choices (Accept, Minor Revision, Major Revision, Reject & Resubmit, Reject)
  is picked. MC itself would accept the empty recommendation; the extension
  stops the press and says so, in bold E-MC brown, above the choices.
- **No decision without a word to the author (now).** When you submit an
  accept, revise or reject recommendation or commit such a decision and the
  "Comments to the Author" box is empty, the extension asks before it goes
  out. Cancel takes you to the box.
- **On to the next manuscript (now).** After you submit a recommendation or
  commit a decision, the extension opens the next manuscript in the list, in
  the direction you're moving, on the same task you were on (Make
  Recommendation, say). A switch turns it off.
- **Signed E-MC notes per manuscript (now).** These are Electric MC's own
  notes, separate from MC's Notes (Add a Note), and they never appear in MC.
  Each note shows who wrote it and
  when. Keep typing and it updates the same note; come back after an hour
  and you start a new one. You can edit or delete your own notes, and
  co-chairs and the EIC can delete any note. Notes stay in your browser
  unless you set a notes server, which shares them with the other editors.
  Each browser signs its notes with its own key, and the manuscript's title
  never leaves your computer.

## For co-chairs

- **What's waiting for the EIC.** Recommend a decision under
  Co-Chair Recommends and the extension keeps it in a To EIC list and marks
  the manuscript in manuscript lists, which MC itself doesn't, until the EIC
  acts. One click copies the list for the EIC.
- **One-button review (testing).** Next to MC's Assign button, after you've
  opened the PDF: check "review" and press "one-button review". The
  extension assigns the manuscript to your own AE entry and takes you to the AE
  recommendation. Nothing is picked for you: after you pick the
  recommendation (Reject, Minor Revision, …), write your comments and press
  Submit, it makes the same co-chair recommendation with the same comments
  and submits it. A banner shows each step; anything unexpected stops it.
- **Flags, named (now).** MC's flag icons carry no words. The extension
  learns each one's label from the "Flag This Manuscript" panel and writes
  it beside the icon in italics: "(flagged: 3 or more rejections)".
- **Decisions you made, marked in manuscript lists (now).** An immediate decision made without
  assigning an AE leaves the manuscript in MC's Assign AE list. The
  extension notes the choice when you press Submit and, in manuscript lists and
  search results, prints your choice and the role you made it in (as AE or
  as co-chair) in blue under its ID until the decision letter goes out. Only
  a decision made as co-chair with no AE assigned also shades the rows light
  red.
- **The Team window, with workloads (in development).** One window (the side
  panel's Team button; it used to be called the Matrix) lists the
  whole section team (column heads, columnists and associate editors) with
  photos, roles, institutions and expertise, and shows next to each editor
  how many manuscripts they have right now, as MC's Assign Associate Editor
  drop-down reports it. Search by name, column or expertise. "Hide
  columnists" leaves only the people who take assignments: the column
  heads and the AEs. Two tabs: Org chart (the team tree) and People &
  assignments, which lists under each editor the manuscripts assigned to
  them (ID and title), as E-MC has seen them in MC. Links under the tabs
  jump to each section (EIC and co-chairs, column heads, AEs, columnists),
  and clicking an assigned manuscript searches for it in your MC tab and
  brings that tab to the front. For the EIC and co-chairs; see [Permission Model](Permission%20Model.md).
  
- **One team database, with its tree (now).** The EIC and Deputy EIC,
  co-chairs, sections with their heads and AEs, and columns with their
  columnists, shown as a tree of pills in the Team window and edited in its
  own window (Edit team). A section can be turned into a column ("Make it a column"),
  and removing one keeps its people on the tree. The Team window can save and load
  the team as a file: the first save asks where, and later saves write over
  that same file (Save as… picks another). The team is kept in the browser
  either way; the file is a copy to share or restore, and Cmd-F there goes to its search box. Every person's details,
  links and photo are editable, and
  the Team window, the AE menu and Suggested AEs all use the same record.
- **An AE menu you can read (now).** MC's Assign Associate Editor
  drop-down is one long alphabetical list of "Last, First". Electric MC
  regroups it under dividers (for the Opinion Co-Chair: column heads, then
  Opinion AEs, then everyone else), relabels people with their sections from the team
  database ("Example Column - Pat Editor" instead of "Editor, Pat"), and gives each
  group its own color, weight and font, using Chrome's new customizable
  select. What MC submits doesn't change. The layout is edited in the
  extension's own editor window and saved as a file; no Python needed.
  Shared configs on the server, which the admin publishes and everyone can
  download, are coming.
- **Suggested AEs for each manuscript (in development).** On the side panel's Assigning tab (co-chairs and the EIC): open a manuscript and the
  side panel ranks your AEs by how close their published work is to its
  title, abstract and keywords, with each AE's current load and the manuscript of
  theirs that matched best. AE profiles are built from public OpenAlex and
  DBLP records; the matching runs on your computer with no AI service and
  nothing about the manuscript leaves it.
- **Publication In-Flight (PIF): a manuscript database in a Google Sheet
  (developer mode, test builds).** The side panel's PIF tab connects E-MC to a Google Sheet you own,
  through a small Apps Script you paste into it (tools/sheets/). Every
  manuscript you open in MC becomes one row keyed by journal and base ID. It includes
  title, type, authors, abstract, keywords, status, revision count,
  submission and decision dates, the date accepted, AEs and more. Rows are
  updated by revision. A new revision clears earlier revision details, and
  user-defined columns are preserved. Turning developer mode off holds
  pending rows on the device and stops further sends. Build views on other sheets with
  `QUERY()`. Columns that need AI (summary, topics, suggested section) stay
  empty until AI use is approved. Word count, words with references and
  pages come from the PDFs E-MC has counted; Last action and its date show
  the latest recommendation, decision, note or PDF download E-MC recorded.
  Since 0.9.6 each row is built from the manuscript database alone and is
  resent whenever the database learns something new about the manuscript.
  Several editors can send to one shared Sheet, with the EIC's agreement:
  one row per journal and manuscript ID, and a **Record modified** time
  (since 0.9.7) keeps an older browser's row from overwriting newer data.
  The sync is one-way, and the PIF tab can switch sending off. Each editor
  can pick a text color for the cells their browser writes (0.9.8), so it's
  easy to tell who updated what. The Sheet's script adds an **Electric MC**
  menu with a setup and status sidebar (0.9.9). Since 0.9.10 it runs as each
  editor (press **Authorize** in the PIF tab once), so Google's version
  history shows who changed what. Access to the Sheet goes
  through a Google Group the EIC approves; see POLICY.md. From 0.9.5, update and redeploy the Sheet's Apps Script to send
  rows. Older scripts can overwrite another journal's row, so E-MC keeps
  pending rows until the script supports both keys.

## Privacy

- The manuscript database, hover cards and Audit page are local to your
  browser: nothing in them is synced or sent anywhere, except to a PIF Sheet
  you set up yourself in developer mode, which gets the stored authors,
  abstract, keywords and word count with each row.
- Nothing leaves your browser unless you set a notes server or, in
  developer mode, the PIF Sheet. The Sheet gets one row of
  MC data per manuscript, including its title, authors and abstract, in a
  Google Sheet you own. A notes server, once set, gets your MC identity and this browser's public key, a hash of
  each manuscript's title (never the title), and your notes. Notes are
  signed in your browser so the server and other readers can tell who wrote
  them, but they are not encrypted: the notes server can read them.
  End-to-end encryption is designed but not built.
- Logs keep only problems unless you turn on developer mode, and the export
  meant for sharing strips names, titles, emails and manuscript IDs.
- No manuscript content ever goes to a third-party AI service.

## Coming

- **Chat per manuscript** with role-based visibility, including for people
  added later.
- **Alerts** for overdue reviews, iThenticate Originality Report results and decisions,
  from MC's own emails.
- **PIF views** of every manuscript each AE is handling, across journals,
  built on the PIF Sheet.
- **Assignment requests for column heads.** A column head picks the AE a
  manuscript should go to, and the co-chairs and staff work through a list of
  those requests; the column head is told when it's done.
- **A message board** in the side panel, with unseen counts and history
  by week for 2 months.
- **When each AE was last active**, next to their workload, when assigning.
- **Optional time tracking** so editors can see where their hours go.
