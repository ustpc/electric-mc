+++
title = "A quick guide"
description = "Install Electric MC, open the side panel, and adjust it for your editorial work."
template = "page.html"
+++

## Install and open

1. [Install Electric MC from the Chrome Web Store](https://chromewebstore.google.com/detail/jihifdamelimkliohjickcjhcocblaij).
2. In Chrome's Extensions menu, pin Electric MC to the toolbar.
3. Open your journal's ScholarOne Manuscripts (formerly Manuscript Central, "MC") site and log in as usual. Reload any MC tabs that were already open when you installed or updated the extension.
4. Click the Electric MC icon to open its side panel. It is available on MC tabs. **Pop out** opens it in its own window; **Pop in** returns it to the browser.

There is no Electric MC account to create. Your journal's existing MC permissions still determine which pages you can open. Journals configure MC differently, so some features may not recognize every journal's layout.

## Read and navigate

Electric MC widens the page, replaces many picture buttons with readable text, and gives tabs useful titles. Revisions stand out in bold on a light yellow background. Click a manuscript ID in a manuscript list to use its **Take Action** control.

The **Page** tab shows details read from the page you have open. **Seen** is a searchable list built from pages visited in this browser; it is not a complete journal database. Click a manuscript ID in Seen to open its latest observed version through MC's search; the active MC page must have a search box. Earlier-version AE names and milestones appear after you open those versions yourself.

To get every submission on a list at once, use **Download N submissions** beside the list's title or next to **Export to CSV**. Electric MC opens each submission's View Submission page in a background tab, saves the PDF as `<ID>.pdf` and closes the tab, half a second apart; you'll see tabs open and close. Files go to Downloads unless you pick a folder with **Settings → Set download directory**. Only the rows MC is showing are downloaded: choose to show all rows in MC's **Manuscripts** control first.

PDFs open at 150% by default. **Settings → Page layout → Open PDFs at** changes that. The word count estimates the article's body text, excluding recognized cover pages, line numbers and references. Check the count's explanation: scans and unusual layouts can limit it.

## Know which actions are automatic

On a fresh installation, these settings are enabled:

- **Log me in** presses Log In after your password manager fills the form.
- A search with exactly one manuscript automatically opens its **Take Action** result.
- Selecting an upload file presses **Attach**.
- Submitting a recommendation or committing a decision can open the next manuscript on the same task.
- **Keep me logged in** sends MC keepalives after 10 idle minutes, for up to 48 idle hours. **Ctrl+Shift+K** sends one immediately.

Change these in **Settings**; single-result opening and automatic attachment are under **Show advanced settings**. Existing profiles keep their saved choices. Electric MC also asks before a recognized recommendation or decision goes out with an empty Comments to the Author box, and blocks a recognized form with no decision selected. Review your choice and comments before submitting.

## Keep manuscript notes

Open a manuscript, choose **E-MC notes**, and set your display name when asked. Notes save as you type and show the author and time. After an hour away, typing starts a new note.

These are Electric MC's notes, separate from MC's **Add a Note** feature. With the default settings, they stay in this Chrome profile on this computer. They do not sync with other editors.

**Leave Notes server blank for confidential work.** The optional server is a prototype: notes are readable by its operator, identities are not verified, and assignment-based access control is not implemented. See the [privacy policy](@/privacy.md#5-1-e-mc-notes-extension-0-0-40).

## For assigning editors

**Team** opens the editorial team window. Use **Edit team** to build your tree, or load a team file. The extension ships with no editorial roster. Save a team file to share or back it up; it contains people and organization, not manuscript assignments.

**People & assignments** shows assignments this browser has observed. Workload counts come from MC's Assign Associate Editor drop-down and show when they were read. They may be newer or more complete than the individual manuscripts Electric MC has seen.

Use **AE menu** or **Settings → AE assignment menu** to arrange and label MC's Assign Associate Editor drop-down. It changes the presentation while preserving MC's submitted option values. Suggested AEs require separately prepared public-publication profiles and the bundled model; matching runs on your computer. These team and matching features remain in development.

Co-chairs also get a **To EIC** list of observed recommendations awaiting action. It updates when you revisit the relevant MC pages.

**One-button review is experimental.** On supported co-chair workflows, opening the PDF and checking the review box enables it. It assigns the manuscript to your own AE entry and opens the AE recommendation, with nothing picked. After you pick a recommendation, write comments and submit as AE, it picks the same recommendation, copies those comments and automatically submits the co-chair recommendation. Pressing Stop, disabling one-button review or turning Electric MC off for the site cancels the run, including a co-chair Submit still waiting to happen. Turning it back on does not resume the canceled run. A submission already sent to MC cannot be undone by Stop. Use MC's manual workflow if your journal differs or you need to control each submission.

## Settings, privacy and troubleshooting

- To turn Electric MC off, use the side panel's **On/Off for this site** switch, or right-click its toolbar icon. The switch applies to the hostname, including other journals on that hostname.
- **Settings → Stored data → Clear all data** removes the extension's browser data and signing keys while keeping settings. Downloaded files, browser history/cache and notes already sent to a server are separate copies.
- Manuscripts not viewed for two years, and their local notes, are pruned when the extension next runs its daily cleanup.
- If a tab runs an older build, reload it. If a feature misreads a page, turn that feature off and [report the problem](https://github.com/ustpc/electric-mc/issues). Include your extension version and a description of the controls involved.
- Keep page captures, full logs and manuscript material private. Developer mode is for diagnosis. Inspect even a redacted export before sharing it.

Read the [privacy policy](@/privacy.md) for storage and optional-server details. [Release notes](@/releases.md) explain changes and fixes.
