# Electric MC Privacy Policy

Status: draft; current-behavior clarification reviewed 2026-12-04. This page explains, in plain language, what
Electric MC collects, where it is kept, who can see it, and what it never
does. It is updated whenever a design decision changes any of this. The
technical details are in the design documents linked from each section.

## Current release

The extension has **no default backend connection** and uses no analytics or
tracking service. It reads and interacts with ScholarOne Manuscripts (formerly
Manuscript Central, "MC"), and
Chrome can sync your settings. An optional notes server can be configured
explicitly; its limitations are described in section 5.1. It reads
MC pages in your browser to restyle them and rename tabs.
Your settings are stored in `chrome.storage.sync`, so they follow your Chrome
profile. Page data and debug logs are stored in `chrome.storage.local`, in
that browser only, and leave it only if you export a log yourself. Test
builds can also append the log, in developer mode only, to a file on the
same computer through a helper you install yourself (`make
install-log-host`); nothing is sent anywhere else. In developer mode the log
also records a trace of each click (which control and its label) and each
page load (address, MC's hidden form fields and page metadata), and each
request the page's own scripts make (its address and the names, not values,
of its parameters). Full logs and captures must be treated as confidential:
they can contain page text, identities and form values. Test builds in developer mode with that helper installed also
save, once a week for each kind of MC page, a copy of the page's HTML (scripts
and typed text left out) next to the log file, in `var/real-pages/`, replacing
the previous week's copy; it is read only by local tests on that computer and
never committed or sent anywhere (extension 0.0.79).
Seen removes each journal's entry after 2 years without a view. Notes
use the base manuscript ID and expire with the last Seen entry for that ID.
**Clear all data** in Settings removes all of it at once (extension 0.0.30),
including, since 0.0.79, the
activity times and this browser's note-signing keys.

Sharing manuscript data requires **shared notes** (extension 0.0.40), and only if you
enter a notes server address in Settings. Without one, notes stay in your
browser as before. See section 5.1.

The rest of this page also covers **planned** features: the shared backend,
chat, activity tracking, AE recruitment and email. The on-device Suggested AEs
prototype and optional shared-notes protocol are implemented; their current
behavior is described in sections 3 and 5.1. Other backend behavior in sections
4–10 is planned unless expressly described as current.

Electric MC is a Chrome extension for ScholarOne Manuscripts (MC), with an optional notes-server implementation that can be
deployed to Amazon Web Services. The implementation is not operated by
Clarivate, Silverchair, or any AI company.

**Public documentation website.** The site is designed for GitHub Pages.
Its homepage uses a local script to enlarge synthetic screenshots in a dialog;
the script and images come from the same site. It adds no analytics, storage,
third-party code or access to extension or MC data. GitHub logs
visitors' IP addresses for security purposes, as described in its
[Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/what-is-github-pages#data-collection).
The bundled What's New page works offline and makes no request when opened.
Its optional **Download release notes** button requests public release JSON from
`https://ustpc.github.io/electric-mc/releases.json`, without cookies, referrer,
manuscript data or extension settings. GitHub receives the network request and
IP address. Downloaded notes stay in the page's memory until it closes; they
are displayed as text and never executed. Links to online documentation make
ordinary website visits. These release-reader changes are in source version
0.0.119; Chrome Web Store delivery may follow later.

## 1. Planned backend data policy

- We store only what Electric MC needs to help editors run peer review:
  manuscript IDs, titles, statuses, who is assigned to what, chat messages,
  and (if you opt in) how long you worked on each manuscript.
- We never store manuscript files, email bodies, reviews, reviewer comments,
  or author email addresses.
- **No manuscript, author, or reviewer information is ever sent to an AI or
  LLM service.** Any AI analysis runs on your own computer.
- Activity tracking is off unless you turn it on, and you can see and delete
  your own records.
- For now, every automatic email Electric MC sends goes to one person, the
  journal's co-chair (currently Simson).

## 2. Planned backend coverage

| Person | What we hold about them |
|--------|-------------------------|
| Editors, AEs, staff who use Electric MC | Name, email address(es), journal roles, assignments, chat messages they write, and opt-in activity records |
| Reviewers | Their assignment to a manuscript, invitation and due dates, and (later, if they use the extension) their chat messages. Reviewer identity is hidden from authors and, on double-blind journals, follows the journal's blind-review settings. |
| Authors | Only what identifies the manuscript: its ID and title, and the submitting author's surname from the assignment email. **No author email addresses.** |
| Prospective AEs | See section 7. |

## 3. What the extension reads in your browser

The extension runs only on `*.manuscriptcentral.com` pages. Unless you
turn it off for a site, it:

- reads the page to find the manuscript ID, title, status, and the people
  assigned, so it can show the current manuscript and rename the browser tab (the tab
  title rewrite makes your browser history readable);
- restyles the page. Styling rules are data, never remote code;
- reads the Assign Associate Editor drop-down when it is on the page, and
  keeps each editor's name and current number of assigned manuscripts, the
  latest reading only, for the Team window, formerly the editorial matrix (extension 0.0.32);
- (planned) if you opt in, notes when the tab is visible and you are active (mouse,
  keyboard, focus, Chrome idle state). It never records keystrokes, page
  content, or screenshots.

**Word counts on PDFs** (extension 0.0.75). When a manuscript PDF from MC
opens, the extension fetches the same PDF from MC again and reads its text
with pdf.js, bundled in the extension and run in that tab, to count the
body's words. The text is kept only in that tab while it is open: it is not
stored, sent anywhere, or given to any AI model. Since 0.9.3, when the PDF's
cover page carries the manuscript ID, the counts (words, words including
references, pages) are saved in the manuscript database below, in that
browser only. The log records only the numbers (words, pages, line numbers
dropped). A setting turns it off.

**The manuscript database** (extension 0.9.3). The extension keeps one local
record per manuscript, in the browser's IndexedDB, with everything it has
read on MC's pages for each version: ID, title, type, authors, abstract,
keywords, status, the manuscript list it was last listed in, submission and
decision dates, AE and co-chair assignments, reviewer names, and the PDF
word count. Next to that it keeps a history of what was done with the
manuscript in this browser: viewed, seen in a manuscript list (at most once
a day), words counted, recommendation or decision seen, each PDF saved by
Download all, note saved (never the note's text). Two journals can use the
same manuscript ID; their records are kept apart, and where the journal isn't
known (the Team window) the hover card names the journals and shows nothing
else. Before 0.9.3 the abstract and keywords were read
only in developer mode, for the PIF Sheet; they are now read for every
manuscript, for this database. The database never leaves the browser: it is
not synced, not sent to any server, and not given to any AI model. Its only
outputs are the hover cards on manuscript IDs, the Seen tab's Authors and
Words columns, the Audit page (right-click a manuscript ID and choose
"Electric MC: Audit"), which opens in a browser tab and can copy the record
as text to the clipboard when you press its button, and, in developer mode
in test builds only, the PIF Sheet you set up yourself, which receives the
stored authors, abstract, keywords, type and word count (see the PIF Sheet
below). Manuscripts not viewed in 2 years
are deleted with their history, and **Clear all data** deletes all of it.

**Debug logs** stay on your computer. The side panel can export them to your
Downloads folder. The *redacted* export replaces manuscript IDs with hashes
and drops names, titles, email addresses and URL query strings, so it is
intended for sharing with the developers. Inspect the export before sharing:
redaction is not a guarantee that every unfamiliar page format is safe.
The *full* export is for your own use only.

**Preferences sync** through your Chrome profile (`chrome.storage.sync`), so
they follow you to other computers where you are signed in to Chrome. They
are only feature switches, layout options, and the list of Manuscript
Central sites where you turned the extension off. No manuscript data is
synced: page data and logs stay in `chrome.storage.local`, in that browser
only.

**The Team window** (formerly the editorial matrix) shows the people in the
team database below, with their AE counts. The roster file the matrix used
to load was replaced by the team database in extension 0.0.54. Any old
roster is kept in `chrome.storage.local` in that browser only, like the AE
counts, and Clear all data removes both.

**The team database** (extension 0.0.54). The Team window, the AE menu
and Suggested AEs read one record of the editorial team: names, MC account
email addresses, roles, sections and columns, affiliations, expertise,
notes, links and photos. You build it in the extension or load it from a
file; the extension ships with none. It is kept in `chrome.storage.local` in
that browser only, and uploaded photos are shrunk to 256 pixels first.
Clear all data removes it. When you save the team to a file (0.0.91), the
file goes where you choose in Chrome's Save dialog, and the extension keeps
a handle to that file in the browser's IndexedDB so later saves can write
over it; the handle holds no team data, and Clear all data forgets it.

**The AE assignment menu's config** (extension 0.0.51). The extension can
regroup, relabel and color MC's Assign Associate Editor drop-down by a
config you keep in `chrome.storage.local` in that browser only. It names
editors only if you type names into it; otherwise it draws on the team
database. It changes how the options are labeled, ordered and drawn, never
what MC submits. A shared store on the notes server is planned but not
built, so nothing about it leaves the browser. Clear all data removes it.

**Suggested AEs** (extension 0.0.43). On a Manuscript Details page, the side panel
reads the title, abstract and keywords, turns them into an embedding vector
with the model bundled in the extension, compares it with the AE profiles
you loaded, and shows the ranking. The abstract and the vector are kept only
in memory for the matching operation and are not sent to an AI service.
Separately, the general page parser can retain excerpts of labeled fields,
including abstracts, in the tab's session record and in developer-mode full
logs. The AE profiles file (each AE's name, expertise keywords,
titles and years of up to 20 recent papers, and vectors made from their
public papers) is built on your own computer by `make ae-profiles`, which
fetches public records from OpenAlex and DBLP by AE name, ORCID or DBLP id;
no manuscript data is part of that. The file is kept in
`chrome.storage.local` in that browser only. Clear all data removes it.

**The To EIC list and your roles.** The extension keeps, in
`chrome.storage.local` only, each recommendation you sent to the EIC and
each decision you submitted (manuscript ID, title, the choice you picked,
and when it was first seen) and
which MC roles you have. It never keeps your comments to the EIC or the
author. Items leave the list when the EIC acts; Clear all data removes the
list and the roles.

**MC's flag labels** (extension 0.0.78). When a Manuscript Details page shows MC's
"Flag This Manuscript" panel, the extension keeps each flag icon's file name
and label, per journal, in `chrome.storage.local`, so it can name the icons
on other pages. Only MC's own labels are kept, nothing about the manuscript.
Clear all data removes them.

**Who is logged in** (extension 0.0.40). MC's pages carry the logged-in
person's name, email address and MC Person ID (MCID) in the setup call for MC's
analytics service (Pendo, which MC uses; the extension never contacts it).
The extension reads them from the page and keeps them per MC site in
`chrome.storage.local`, whether or not a notes server is set: they sign your
notes, find your own entry in the Assign Associate Editor drop-down for one-button review, and
pick the page to land on after login. Clear all data removes them.

**One-button review** (called one-button reject before 0.0.125; extension 0.0.78; on by default since 0.0.80). While a run is in
progress, the recommendation you picked (MC's label, such as "Reject") and the comments you wrote to the author and to the editor are kept in
that tab's `sessionStorage` (cleared when the tab closes), so they can be
copied from the AE recommendation into the co-chair
recommendation on the next pages. The log records each step without any text
from the manuscript or your comments. A run expires after two hours, but expiry
is checked only when the run is next read; it is not a timed deletion.
Clear all data does not clear MC-origin sessionStorage in open tabs, downloaded
files, browser history or Chrome's page cache. Close MC tabs to discard their
per-tab automation state.

**Download all submissions** (extension 0.0.120). When you press it, the
extension opens each listed submission's View Submission page from MC in a
background tab, takes the PDF MC produces there and closes the tab. It uses
the `downloads` permission it already had; nothing goes anywhere but MC and
your own disk. The PDFs are confidential copies of the manuscripts: they go
to your Downloads folder, or to a folder you pick with "Set download
directory", and stay there until you delete them yourself. Clear all data
does **not** delete them. A picked folder is remembered as a File System
Access handle in the extension's IndexedDB (the handle, not the files);
"Use Downloads" or Clear all data forgets it, and Chrome asks again before
writing there after a restart. While a batch is handed to the folder-saving
tab, the manuscript IDs and PDF addresses wait in `chrome.storage.session`
(memory only, gone when Chrome closes); the saving tab removes them when it
starts, and Clear all data removes any left behind. The log records counts,
IDs that failed and the shape of an unexpected page (tag and parameter
names), never titles, names or parameter values.

**Page checks** (extension 0.0.79). On each MC page the extension checks
whether the page parts its features rely on are there, and keeps, per MC page
name, how often each check passed or failed, in `chrome.storage.local`. Only
the check names and counts are kept, never page text. Clear all data removes
them.

**Keepalive** (on by default since 0.0.80; can be turned off). While it is on, after 10 minutes without
keyboard or mouse activity in any MC tab the extension presses MC's own
"+ Search" toggle, which sends MC a small request, so MC doesn't log you out;
it stops after 48 hours without activity. When MC answers, each open MC
page's own logout countdown is started again (0.0.97); nothing about the
page is read or kept for that. The times of your last activity, last
keepalive and last answered keepalive are kept in `chrome.storage.local`; Clear all data
removes them. Nothing is sent anywhere but MC.

**Publication In-Flight (PIF) Sheet** (extension 0.0.138; test builds,
developer mode only, off until you set it up). In the side panel's PIF tab you
can give E-MC the address of a Google Apps Script web app bound to a Google
Sheet you own (tools/sheets/ in the repository) and a token you chose. E-MC
then sends that script, for every manuscript the MC pages you open show, one
row keyed by the journal and base manuscript ID. It includes the ID, version, journal, title, type,
authors, the authors' e-mail addresses MC shows with them, abstract, keywords, status, queue, submission and decision dates,
handling AE and AEs of earlier versions, co-chair, number of reviewers, the
PDF word count (body, with references, and pages), the latest action E-MC
recorded for the manuscript (a recommendation or decision sent with its
choice, a note saved, or a PDF downloaded, with its time; page views are not
sent), when E-MC saw it, and when its record last changed. Nothing is read
back from the Sheet. A switch in the PIF tab stops sending; rows then wait
in the browser. Since 0.9.6 every row is built from the
manuscript database in your browser (section 3) alone, so a row carries what
E-MC learned on earlier visits too, and a new word count, note or download
queues the row as well as a page visit. Only the database record of the
row's own journal is used. Other history entries and earlier versions'
details other than their AE and dates stay in the browser. This is submission data: it lands in that Google Sheet,
under your Google account and your organization's Google Workspace terms, and
anyone you share the Sheet with can read it. Keep it in a shared-drive
folder whose access is granted only through a Google Group the EIC approves,
never by link or to a whole organization (see POLICY.md). Nothing is sent until you press **Allow Google Apps Script**
(Chrome asks for access to script.google.com and
script.googleusercontent.com, an optional permission in test builds only) and
save a web app address. The request carries your Google cookies for those two
hosts, as any visit to the script would. Since 0.9.10 the script runs as you,
so Google records your account as the author of the cells it writes. Since 0.9.13
the script's reply names the Google account it saw, which is your own; the PIF
tab keeps it with the time and result of the last call, on this device only, to
show which account a call went out as. The extension checks developer mode
before each request. Turning it off holds queued rows on the device. A
request already sent can finish. Changing the Sheet connection asks before
discarding unsent rows for the previous connection. If the rows change while
the confirmation is open, review them again. A local identifier ties each
parse to its original connection. Test and Send all use the destination shown
in the panel. Rows waiting to be sent, the address and the token are kept in
`chrome.storage.local`; Clear all data
removes them. After confirmation the worker finishes local erasure even if the
panel closes. If the worker restarts before it finishes, Settings shows the
interruption. Sheet requests remain paused until erasure finishes. A fresh
confirmation is required to clear the current data.
The remote Sheet is kept. The log records only how many rows were sent and
any error, never row contents. No AI is used: the Summary, Topics and
Suggested section columns stay empty until the use of AI on submissions is
approved (section 8). The store build has no access to Google at all.

Details: [Technical Stack and Architecture.md](planning/Technical%20Stack%20and%20Architecture.md)
sections 2 and 6.

## 4. Notification emails (planned)

MC's notification emails to the co-chair mailbox are passed
to the backend (Amazon SES, then a Lambda function). From each email we
**extract a few fields** (manuscript ID, title, status, who was assigned,
due dates, decision type, iThenticate Originality Report percentage) and **discard the
rest**:

- the email body, personal notes, reviewer comments, and attachments are
  never stored;
- account, password-reset and one-time-code emails are deleted at once,
  never stored, logged or forwarded;
- the raw message is deleted from temporary storage right after it has been
  processed;
- a small processing log (message ID, type, result) is kept for 90 days to
  avoid processing the same email twice.

Details: [Email ingestion.md](planning/Email%20ingestion.md).

## 5. Chat (planned)

Chat messages are stored in the backend with their author and a visibility
setting (for example "handling AE and EiC only"). The server enforces
visibility, so you only ever receive messages meant for a role you hold.
When a message's visibility is changed later, the change is logged with who
made it. Messages are capped at 2 KB. How long they are kept after a final
decision is still to be decided (Design Goals open question 9).

## 5.1 E-MC notes (extension 0.0.40)

These are Electric MC's own notes. They are separate from MC's Notes (the
Add a Note icon in the manuscript header) and never appear in MC.

Each note on a manuscript is signed with its author's name and the time its
editing session began.

**Who you are.** The extension reads who is logged in from information MC
puts in its own pages: your MC email, first and last name, MCID
and role type. The first time you write a note, it asks for the name you
want on notes. If that name differs from MC's, notes show both, like "Pat
Example (MC account name)". Your name is kept in your Chrome profile's
synced settings, and the MC details in this browser's local storage.

**Without a notes server** (the default), notes stay in this browser.

**With a notes server** set in Settings, the extension sends the server:
- once per browser, a public key it made for you, with your MC email, MC
  name, MCID, role type, journal and the name you chose. The
  matching private key can't be exported and never leaves the browser.
  You may have several keys (one per browser profile);
- for each note: the manuscript's base ID, the session time, the text and
  when it was last edited. The server records the author from your key,
  not from anything the request says;
- with every request, a SHA-256 hash of the manuscript's title. **The title
  itself is never sent or stored.** The server keeps only an HMAC (a keyed
  hash, with a secret only the server knows) of the ID and that hash, to
  check that later requests are about the same manuscript.

The server lets you edit and delete your own notes. Co-chairs and the EIC
can delete anyone's. The project owner can ban a key or an email, and a
banned key can't send anything more. Notes sent to the server stay there
until they are deleted; Clear all data removes only this browser's copy.

**Current limit.** For now, the first upload of a key is taken as
legitimate. Anyone could register a key with someone else's MC details, and
the person who knows a manuscript's ID and exact title (including its authors)
can read its notes. Until the owner approves identities, use the notes
server only for notes that wouldn't harm anyone if read. Approval and
per-assignment visibility come later (sections 5, 5.2 and 10).

## 5.2 Who can see manuscript notes (planned)

This is planned for the backend and is not in the current release. The
design is in [Technical Stack and Architecture.md](planning/Technical%20Stack%20and%20Architecture.md)
section 5.5.

- An editor or AE sees notes only for the manuscripts assigned to them.
- Assignments come from ScholarOne's assignment emails, not from what the
  extension reads on MC pages, so a page can't be used to
  claim access.
- A sign-in is linked to a person only after they verify the email address
  that ScholarOne uses for them.
- When an assignment ends (a reassignment or a final decision), the person
  can still read every note they could see up to the moment it ended,
  including notes posted before they were assigned, but nothing posted
  after that. They can no longer post.
- The co-chair can see all notes, and can grant or revoke anyone's access.

## 5.3 Assignment requests and the message board (planned)

Not in the current release. Design: [Column-head assignment requests and
message board.md](planning/Column-head%20assignment%20requests%20and%20message%20board.md).

- When a column head asks for a manuscript to be assigned to another AE, the
  server keeps the manuscript ID, who asked, the AE asked for, an optional
  note of up to 500 characters, and who claimed the task. The request is
  deleted once the assignment is made, declined or cancelled; a short record
  of the outcome is kept for 2 years.
- Only the people who can make assignments in MC (the
  co-chairs and editorial staff) see the list of requests.
- Message-board messages name a manuscript by its ID only; the title is
  filled in from your own browser and never reaches the server. Messages are
  limited to 1 KB and never contain email bodies, reviews or author names.
- The server records when you have seen each message. A message is deleted
  once you have seen it and it is more than 6 months old, and after 12
  months even if unseen.

## 6. Activity tracking (planned, opt-in)

If you opt in, the extension records sessions: which manuscript, when, and
how many seconds you were active. You can see your own history and delete
it. By default it is visible to you, the EiC, and staff admins. Sessions are
deleted automatically after one year.

**AE last-seen (planned).** For assignment, co-chairs, staff and column
heads will see, for each AE, the date of the AE's latest action that appears
in MC's own emails, and, only if the AE turns it on, the date
(not the time) they last used MC with the extension. Only the
latest date is kept.

## 7. AE recruitment (planned)

When the journal approaches someone about becoming an associate editor,
Electric MC keeps:

- their name, email, affiliation, ORCID iD, DBLP and Google Scholar
  identifiers, who suggested them, a short staff note (1 KB maximum), and
  where the invitation stands (contacted, followed up, accepted, declined);
- an **expertise profile** built from their **public** publication list. It
  comes from DBLP, ORCID and OpenAlex. Google Scholar is used only when a
  staff member opens the person's Scholar page themselves; we never fetch
  Scholar automatically.

Records of people who declined or never answered are kept for 2 years, so
we don't ask the same person again too soon, and are then deleted
automatically. Anyone can ask to have their record deleted sooner. People
who accept become regular users (section 2).

Invitations may list **titles** of open submissions the person would be well
suited to handle, never author names, manuscript IDs, or abstracts. A
journal can turn this off (`showTitlesToProspects`), and a person reviews
every invitation before it is sent.

Details: [AE recruitment and matching.md](planning/AE%20recruitment%20and%20matching.md).

## 8. AI and matching

The following were decided by Simson on 2026-10-18, following the
[ACM Peer Review Policy](https://www.acm.org/publications/policies/peer-review).
Item 1 of that policy forbids uploading confidential submissions, authors'
technical approaches, or information about authors into third-party
systems, including LLMs, that do not promise confidentiality.

- **Matching manuscripts to AEs uses no LLM.** It compares numeric
  "embedding" vectors made from titles and abstracts. The model that makes
  them is **bundled inside the extension and runs on your computer**. The
  manuscript's text never leaves your computer for this purpose. The
  resulting vector is stored in our backend under the same access rules as
  the manuscript's title. The abstract itself is not stored. (In extension
  0.0.43 there is no backend yet: the vector isn't stored at all, and AE
  profiles are a file you load; see section 3.)
- **Optional writing help** (for example, drafting an invitation) uses only
  the **on-device** model built into Chrome, where your computer supports it.
- **We never send manuscript titles, abstracts, author names, reviewer
  information, or anything about a submission to a server-side AI service**
  (Gemini, Claude, ChatGPT or others). If a server-side model is ever used
  for text that contains none of this, it will be off by default, switchable
  per journal, capped by a monthly spending limit, and listed here first.
- Apple Intelligence may be supported later through a small Mac helper app.
  It also runs on-device.

## 9. Emails Electric MC sends (planned)

Electric MC sends a daily digest of reminders and alerts (follow-ups due,
overdue items, iThenticate Originality Report over its threshold). **For now, every such email
goes only to the co-chair** (currently Simson), even when it is about someone
else's task. That person is named in the email. Direct delivery to other
staff will be switched on later, and this page will say so.

## 10. Planned backend hosting and test-build caching

- Amazon Web Services, account controlled by the journal's Electric MC
  administrators, region us-east-2 (Ohio, USA).
- DynamoDB (data), Cognito (sign-in), Lambda (code), SES (email), S3
  (temporary email storage only).
- Data is encrypted at rest (AWS defaults) and in transit (HTTPS).
- Sign-in is through Amazon Cognito. Electric MC never sees your Manuscript
  Central password.
- No advertising, analytics, or tracking services are used, and no data is
  sold or shared.
- Test builds only (extension 0.0.59): so that Back works, the extension
  replaces MC's "Cache-Control: no-store" header on MC pages
  with "private", so Chrome keeps those pages in its own cache on your
  computer. Since 0.0.103 this covers only pages reached by a form post in
  the main MC tab, never popups. Nothing is sent anywhere. After you log out, Back can still show
  them until Chrome clears its cache. The setting "Back shows the page as it
  was" turns this off. The Web Store build does not do this.

## 11. Your choices

- Turn the extension off for a hostname from its toolbar context menu or side panel.
- Planned: opt in or out of activity tracking, and delete your history.
- Ask the co-chair to correct or delete what Electric MC holds about you.

## 12. Change log

| Date | Change |
|------|--------|
| 2026-12-23 | PIF rows have an Author e-mail column (0.9.15): the e-mail addresses MC shows with the authors, kept out of the Authors names. |
| 2026-12-23 | PIF rows no longer carry e-mail addresses inside the Authors names (0.9.14); one-line columns never receive multi-line text, and such text already in the Sheet is cleared when its row is updated. |
| 2026-12-20 | The PIF script's replies name the Google account that made the call (0.9.13): only the caller's own address, shown in the PIF tab's status line with the time, result and script version of the last call, and kept on the device. Calls still carry Google's cookies, because the script runs as the editor. |
| 2026-12-19 | The PIF Sheet's web app runs as the editor who calls it (0.9.10): rows are written under that editor's own Google account, which needs edit access to the Sheet, and Google's version history records who wrote them. The token is optional. Options and reasons are in POLICY.md. |
| 2026-12-19 | Added POLICY.md (0.9.9), which checks E-MC against ACM's publication policies. The PIF Sheet's script keeps the time and counts of its last write (no row contents) in its own script properties for its setup sidebar. PIF access is through an EIC-approved Google Group on a shared drive, never by link or organization-wide. |
| 2026-12-19 | The PIF tab can set a text color for the cells this browser writes (0.9.8); the color is sent with each batch. It identifies the browser to anyone who can read the Sheet, which is its purpose. |
| 2026-12-19 | Each manuscript database record keeps when its content last changed (0.9.7), sent to the PIF Sheet as Record modified. The PIF tab can switch sending off; rows then stay queued in the browser. The sync is one-way: nothing is read back from the Sheet. |
| 2026-12-19 | PIF rows are built from the local manuscript database alone (0.9.6) and add the words with references, page count, and the latest recorded action (recommendation or decision with its choice, note saved, PDF downloaded) with its time. Page views and other history stay in the browser. A new word count, note or download now also queues the row. |
| 2026-12-18 | Seen, pending PIF rows and the Sheet use the journal and base manuscript ID together (0.9.5). An unknown journal stays separate. Notes still use the base ID and expire when the last Seen entry for that ID expires. |
| 2026-12-18 | Clarified (0.9.4): the PIF Sheet can carry stored authors, abstract, keywords, type and word count from the manuscript database, of the row's own journal only; same IDs in two journals are kept apart; no "PDF opened" history entry; a note's history entry is written only once the note is saved. |
| 2026-12-18 | Added the local manuscript database (0.9.3): per-version metadata (now including authors, abstract, keywords and word count for every user, not only developer mode) and a history of actions, kept in IndexedDB in that browser only, shown in hover cards, the Seen tab and the Audit page, deleted after 2 years without a view or by Clear all data. |
| 2026-12-18 | Terminology only, no change in what is collected (0.9.0): the manuscript database Sheet is now the Publication In-Flight (PIF) Sheet, MC's account number is called the MC Person ID (MCID), and plagiarism results are MC's iThenticate Originality Report. |
| 2026-12-11 | Added the manuscript database Sheet (0.0.138): developer mode in test builds only, sends one row per manuscript to an Apps Script web app the person sets up; optional script.google.com permission; AI columns left empty. |
| 2026-12-07 | Documented Download all submissions (0.0.120): where PDFs go, that Clear all data doesn't delete them, the folder handle in IndexedDB and the short-lived job in session storage (from Copilot's review of PR #105). |
| 2026-12-05 | One-button reject renamed one-button review (0.0.125); during a run the tab's sessionStorage also keeps MC's label for the recommendation you picked, so the co-chair recommendation can match it. |
| 2026-12-04 | Added a local screenshot viewer to the public website; no analytics, storage, third-party code or extension/MC access. |
| 2026-12-03 | Documented the optional, user-requested public release-note download: no cookies, referrer or manuscript information; offline summaries remain bundled. |
| 2026-12-01 | Clarified current versus planned features, optional-server limitations, confidential full logs, parsed field excerpts, two-hour run expiry and copies outside Clear all data. Added a static documentation website designed for GitHub Pages with no scripts, remote assets or analytics; visiting it gives it no access to extension or MC data. |
| 2026-10-18 | First draft. Added AE recruitment, on-device-only AI and vector matching, and co-chair-only emails. Preferences sync through the Chrome profile (extension 0.2.6); manuscript data stays local. |
| 2026-10-19 | Added "Current release": the published extension has no backend and sends nothing off the device. |
| 2026-10-23 | Added 5.1, who can see manuscript notes (planned; design in PR #21). |
| 2026-10-22 | Local manuscript data (Seen list and its notes) is removed after 2 years without a view; added Clear all data (extension 0.0.30). |
| 2026-10-23 | The editorial matrix: AE assignment counts read from MC's drop-down, and a roster loaded from a file, both kept in local storage only; Clear all data removes them (extension 0.0.32). |
| 2026-10-24 | The To EIC list (your recommendations, without comments) and the MC roles you have, kept in local storage only; Clear all data removes them (extension 0.0.33). |
| 2026-10-27 | Test builds in developer mode can append the log to a local file through a helper the user installs (native messaging; not in the Web Store build) (extension 0.0.34). |
| 2026-10-28 | Authored notes (section 5.1): the extension reads the logged-in person from MC's page metadata; with a notes server set, notes, a public key per browser and the person's MC details go to the server; titles never leave the browser, only a hash, which the server stores as an HMAC (extension 0.0.40). |
| 2026-10-28 | Suggested AEs: the manuscript is embedded on-device and not stored; AE profiles are built locally from public OpenAlex and DBLP data and kept in local storage only; Clear all data removes them (extension 0.0.43). |
| 2026-11-03 | Split the planned note-access rules into their own section 5.2, after the current notes behavior in 5.1, and said that people whose assignment ended keep the notes they could see up to then, including those from before they were assigned. |
| 2026-11-03 | Planned: column-head assignment requests, a message board (IDs only, deleted 6 months after being seen), and AE last-seen dates (email-derived, plus an opt-in extension date) (section 5.3 and section 6). |
| 2026-11-04 | Developer mode also logs a trace of clicks and page loads (controls and labels, addresses, MC's hidden form fields and page metadata), never typed text, in local storage and the local log file only (extension 0.0.50). |
| 2026-11-04 | The AE assignment menu's config, which can hold a table of editors' names, sections and emails, kept in local storage only (a server store is planned, not built); Clear all data removes it (extension 0.0.51). |
| 2026-11-04 | The team database (names, MC emails, roles, links, photos) replaces the loaded roster and the AE menu's people table; local storage only; Clear all data removes it (extension 0.0.54). |
| 2026-11-07 | Test builds let Chrome cache MC pages (no-store replaced with private) so Back works; pages stay in Chrome's cache on the computer; a setting turns it off (extension 0.0.59). |
| 2026-11-12 | Word counts on PDFs: the extension fetches the PDF again and reads its text on-device with pdf.js; text and count stay in the tab, the log keeps numbers only (extension 0.0.75). |
| 2026-11-18 | The To EIC list also keeps the choice you picked when you press Submit or Commit Decision (no comments), so decisions made without an AE can be marked on queue lists; local storage only (extension 0.0.78). |
| 2026-11-20 | Test builds in developer mode with the log helper save one HTML copy per kind of MC page each week (scripts and typed text removed) in `var/real-pages/` on the computer, for local tests only. Clear all data now also removes the activity times, the flag labels and this browser's note-signing keys (extension 0.0.79). |
| 2026-11-20 | Added what was missing from this policy: MC's flag labels (0.0.78), the logged-in identity read from MC's analytics metadata and kept even without a notes server, one-button reject's comments in the tab's sessionStorage for up to 30 minutes, and the keepalive's requests to MC and activity times (from the 2026-11-19 system audit). |
| 2026-11-20 | Developer mode also logs the requests MC's own page scripts make, by address and parameter names only, in local storage and the local log file (extension 0.0.79). |
| 2026-11-20 | Page checks: per MC page name, counts of which page parts were found, no page text, local storage only; Clear all data removes them (extension 0.0.79). |
| 2026-11-20 | Back-link experiment (test builds, developer mode, off unless turned on): this tab's sessionStorage holds the latest MC page's hidden form fields so a press on a page shown by Back can reuse them; the log gets MC page names, field names, a kind of link and yes/no results only (extension 0.0.80). |
| 2026-11-22 | Saving the team to a file: the file goes where you choose, and a handle to it (no team data) is kept in the browser's IndexedDB so later saves overwrite it; Clear all data forgets it (extension 0.0.91). |
| 2026-11-26 | Wording only: the extension's notes are called E-MC notes, separate from MC's own Notes; the editorial matrix is now the Team window, and its old roster file was replaced by the team database (0.0.54). Nothing collected or stored changed. |
| 2026-12-01 | Navigation image restoration targets images only and accepts parsed HTTP(S) URLs; malformed or active saved URLs are discarded. Public DBLP XML is parsed locally with no script execution or external-resource loading. No new permissions, collection or remote-code sources are introduced. |
| 2026-11-26 | Fixed: the redacted log export could include part of a title or a name that the parser had mistaken for a field label. It now lists only MC's own field names and counts the others (extension 0.0.112). |
