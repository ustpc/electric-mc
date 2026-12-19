# Electric MC extension

The Electric MC Chrome extension. It parses every `*.manuscriptcentral.com`
page you open, rewrites the page title so history and the Back menu make
sense, highlights revisions, fills in what earlier versions of a revision
looked like, moves you on to the next manuscript, regroups the AE menu,
keeps notes, and logs problems. Nothing leaves your machine unless you set a
notes server. The full list is in [FEATURES.md](../doc/FEATURES.md).

Design notes are in
[Technical Stack and Architecture.md](../doc/planning/Technical%20Stack%20and%20Architecture.md#65-test-extension-built-2026-10-18).

## Version


The version is set in `package.json`. It shows
in the extension's name, the toolbar tooltip and the side panel header.
Bump it with every build you hand out. Every version bump gets an entry in
[CHANGELOG.md](CHANGELOG.md).

## Chrome Web Store package

`npm run zip:store` (the same as `STORE=1 npm run zip`) builds the package
for the Chrome Web Store, named "Electric MC" with the listing's description.
Every other build is named "Electric MC (test build vX)". The zip lands in
`build/`. Adding a permission later disables the extension for existing
users until they accept it, so any new permission needs agreeing first.

## Build and load

```sh
make update            # git pull, install packages if they changed, build
make build             # just build, into build/chrome-mv3
make                   # list every command (test, check, store, dev, clean…)
```

The same commands work from the top of the repository, and the `npm run`
scripts in `package.json` still work too.

In Chrome, open `chrome://extensions`, turn on **Developer mode**, click
**Load unpacked**, and pick `extension/build/chrome-mv3`. Pin the extension
and click its icon to open the side panel. `make dev` gives a live-reloading
build instead.

## Using it

- **On/off per site.** The switch at the top of the side panel, or
  right-clicking the toolbar icon, turns the extension off for the current
  site. The icon goes grey and shows `OFF`, and MC pages are left untouched.
- **Login.** On the login page the extension adds the hints password
  managers look for (`autocomplete="username"` and `current-password`), so
  1Password and Chrome should offer to fill it. The hints go on as the
  page loads, before the password manager looks. With automatic login enabled
  (Settings, on by default) it presses Log In once they fill both fields, at most once a minute
  so a wrong saved password can't loop. The extension
  can't read Chrome's saved passwords: Chrome has no API for that. MC's two
  "Create an Account" links are drawn as pictures of the words "New
  Account", in the same place and style, and still work. The sign-up wording
  made 1Password offer to generate a password instead of filling your
  login; a picture has no words for it to read.
- **Revisions.** Rows in manuscript lists for revisions (.R1, .R2, …) are bold on light
  yellow. Turn it off in Settings.
- **Earlier versions.** Every Manuscript Details page you open records that
  version's AE and dates. On a revision's Manuscript Details page the extension writes
  each earlier version's AE under its ID in Version History. For a version
  it hasn't seen, the note asks you to open that version once. Nothing is
  looked up in the background any more: loading MC pages beside your tab
  logged you out (0.0.26 to 0.0.33). It also adds two rows at the bottom of Peer Review
  Milestones: when the previous version was submitted and its decision sent
  (with the days between), and that version's AE and co-chair. The decision
  date comes from the decision letter in the Audit Trail. When the
  backend exists it will answer from the assignment emails first. Everything
  Electric MC adds to a page is bold in its brown (#b45309).
- **Attach.** When you choose a file on an upload page, the extension
  presses that file's Attach button for you. It's on by default, and you can
  turn it off in Settings.
- **Live log file** (test builds, developer mode): see "Live log file"
  below. The Log tab shows whether the file is being written.
- **Developer trace** (developer mode). Every click (which control, its
  label, the section it's in, what its link runs) and every page load (the
  address, MC's action and hidden form fields, any JSON MC embeds) go into
  the log and the live log file, so a session can be replayed. Typed text is
  never recorded.
- **Developer mode** (Settings, off by default). Turns on the on-page debug
  pill, the page type on the toolbar icon, full parse results in the log, the
  Log tab, capture and the raw JSON. With it off, the log holds only problems.
- **Side panel only on MC.** The side panel appears only on Manuscript
  Central tabs. It hides when you switch to any other tab, follows you from
  one MC tab to the next, and the popped-out window stays.
- **Side panel, Page tab.** Everything parsed from the current tab. **Pop
  out** moves the panel into its own window, which follows whatever MC tab you
  are on; **Pop in** puts it back.
- **Seen tab.** Manuscripts seen so far, built from the pages you visit.
  Click an ID to open it: the extension runs MC's own search for it and
  presses Take Action on the result. Settings can also press Take Action
  after any search that finds a single manuscript (on by default).
- **Keepalives** (Settings, on by default). MC logs you out after a
  period of inactivity. With "Send keepalives to prevent auto logout" on,
  after 10 minutes with no keyboard or mouse activity in any MC tab, the
  extension presses MC's "+ Search" toggle twice (open, close), which sends
  MC a small request. It stops after 48 idle hours, so an unattended computer
  is still logged out. **Ctrl+Shift+K** sends one at once and shows how many
  requests went to MC.
- **Next manuscript after a recommendation** (Settings, on by default).
  After you press Submit on a recommendation, or Commit Decision on a
  co-chair's immediate decision, the extension goes on to the next
  manuscript in the list. It remembers the direction you're moving:
  starting at the first one goes forward, starting at the last one goes
  backward, and pressing MC's arrows sets it. It also opens the task you
  were on: the first task link you opened on a manuscript (Co-Chair Make
  Recommendation, say) is opened on the next one, if it has one. The log
  says what happened ("same task on the next manuscript").
- **Version History.** On a revision, the Version History box's heading is
  bold and everything in it is one point larger than the page's text.
- **Back** (test builds, Settings, on by default). MC sends every page with
  `Cache-Control: no-store`, so Back showed "Confirm Form Resubmission". A
  session rule (`lib/backcache.ts`, `declarativeNetRequestWithHostAccess`)
  replaces that header on MC pages with `private, max-age=0`, so Chrome
  keeps them and Back shows them as they were. MC pages then stay in
  Chrome's cache on this computer.
- **AE assignment menu** (Settings > AE assignment menu, co-chairs). MC's
  Assign Associate Editor drop-down is regrouped, relabeled from the team
  database and colored per group (`lib/aemenu.ts`). The default grouping is
  enabled; the shipped config contains no real
  people. Load or build a team to add its labels and group membership.
  **Edit the team…** and **Edit the AE menu config…** open their editors in
  their own windows. Each page with the drop-down logs an "AE menu" line
  saying whether it was styled, or why not.
- **Bigger arrows.** MC's previous/next manuscript arrows ("7 / 8") are
  redrawn twice as big, as sharp round brown buttons, and so are the manuscript lists'
  page arrows beside "Manuscripts 11-12 of 12".
- **Radio-button rows.** In MC's choice tables (Co-Chair Recommends and
  the like), click anywhere in a row to pick it.
- **Clickable IDs.** In MC's manuscript lists, the manuscript ID is a link that does
  what the Take Action button does.
- **To EIC tab** (co-chairs only). When you recommend a decision under
  Co-Chair Recommends, the extension reads it from the manuscript's
  Recommendations box, adds it to the To EIC list, and notes it in brown in
  the manuscript list's Status column ("you recommended Reject …; waiting for the
  EIC"), since MC keeps the manuscript in Awaiting AE Assignment. It leaves
  the list when the recommendation is gone (rescinded or acted on) or the
  decision letter is sent. **Copy summary for the EIC** copies the list as
  text. Only the recommendation is kept, never your comments.
- **Roles.** The extension learns which MC roles you have (EIC, co-chair,
  AE, reviewer, author) from the role switcher and the pages you visit, and
  remembers them when you switch roles. The To EIC tab appears once it has
  seen that you're a co-chair.
- **E-MC notes tab.** Signed per-manuscript notes, kept in this browser
  unless you set a notes server in Settings. They are separate from MC's own
  Notes and never appear in MC. They save as you type; there's no Save button.
- **Team window.** **Team** (top of the side panel) opens the team in its
  own window, formerly the editorial matrix. Org chart shows the team tree,
  and People & assignments lists every column head, columnist and associate
  editor with each one's current number of assigned manuscripts in bold
  brown. The counts are read from MC's Assign Associate Editor drop-down
  whenever it is on the page, and the window shows when they were read. The
  extension ships no names: the people come from the team database, which
  you build in the extension (Edit team) or load from a file. Editors in
  MC's list who aren't in the team are listed at the bottom.
- **Stored data.** Manuscripts you haven't viewed in 2 years, and their
  notes, are removed automatically. **Clear all data** (bottom of Settings)
  removes the Seen list, notes, log, AE counts and team at once, and keeps
  your settings.
- **Log tab** (developer mode). The debug log. **Export for sharing (redacted)** saves a JSON
  file without names, titles, emails or manuscript IDs; send that one to us.
  **Export full** keeps everything, for your own use only.
- **Capture page HTML** (Page tab, developer mode) saves the current page to
  `Downloads/electric-mc/captures/`. Captures hold confidential manuscript
  data: keep them private and never commit them.
- **Settings tab.** Page layout: use
  the full window width (MC's column grows to half an inch from each edge)
  and a bigger text size than MC's 11px. Also each feature's switch, and
  developer mode. Preferences are kept in Chrome's sync storage, so they
  follow your Chrome profile to other computers; no Electric MC account is
  needed.

## Live log file (developer mode)

Chrome doesn't let an extension write files, so the log normally lives
inside the browser until you export it. For a live file instead, run once:

```sh
make install-log-host
```

It registers a small helper (`tools/log-host/`) with Chrome. In Developer
mode the extension connects to it, Chrome starts it, and each log entry is
sent to it as a message and appended as one JSON line to
`var/electric-mc.log` at the top of the repository (git ignores `var/`).
Chrome stops the helper when the extension goes idle and restarts it with
the next entry. The file holds real manuscript data in Developer mode: it
stays on your computer. It needs the `nativeMessaging` permission, which
only test builds have. If chrome://extensions shows Electric MC with an ID
other than the one the command prints, run
`make install-log-host EXT_ID=<that ID>`. `make uninstall-log-host` removes it.

## Checking the parsers

```sh
npm test                 # fixtures + simulated template changes
npm run typecheck
npm run coverage         # tests plus a coverage report in coverage/index.html
npm run test:load        # after a build: load it in headless Chromium, reload twice, fail on any error
npm run validate -- ~/Downloads/electric-mc/captures --mutate
```

`validate` re-parses captured pages, flags any whose page type changed since
capture, and with `--mutate` reports any capture whose result changes under
the simulated ScholarOne template changes in `tests/mutate.ts`. Add
`--json --redact` for output you can share.

GitHub runs the typecheck, the tests with coverage, the build and the load test on every
push and pull request (`.github/workflows/ci.yml`). Each run's summary shows
the coverage table, pull requests get it as a comment, and the full HTML
report is attached to the run as the `coverage` artifact.

When a real page parses wrongly, the fix is usually a new label or signal in
`parsers/classify.ts` or `parsers/extract.ts`, plus a synthetic fixture in
`tests/fixtures/` (made-up names and titles only) that reproduces it.
