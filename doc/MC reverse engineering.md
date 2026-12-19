# MC reverse-engineering notes

What we have learned about how ScholarOne Manuscripts (formerly Manuscript Central, "MC") works, from
recorded pages, the developer log and the ScholarOne Admin Guide. Read this
before writing code that reads or drives an MC page, and add to it when you
learn something new. People and agents (Claude, Codex) both keep it.

Rules for this file: describe MC's own structure (page names, hidden fields,
CSS classes, icon file names, JavaScript calls, MC's own labels). Never copy
anything from a real manuscript: no IDs, titles, names, note text or dates.
Examples use placeholders such as `XYZJ-2026-1001`.

Where the evidence lives (all outside git, in the Mac checkout's `var/`):

- `var/real-pages/<CURRENT_PAGE>.html`: one recent capture per page type;
- `var/electric-mc.log`: the developer live log (page, click, parse events);
- `var/admin-guide.pdf`: ScholarOne Manuscripts Admin Guide 2.16 (2019).

Scripts that read them must print only page names, counts, selectors and
lengths, never page text (see AGENTS.md).

## 1. How MC pages work

Summary; details and counts are in
[doc/audits/2026-11-19 System audit.md](audits/2026-11-19%20System%20audit.md), section 1.

- Every page is one server-rendered form with about 40 hidden fields
  (`XIK_TAGACT`, `PAGE_TOKEN`, `CURRENT_PAGE`, `NEXT_PAGE`,
  `DOCUMENT_HASHCODE`, `XIK_DOCU_ID`, `XIK_CUR_ROLE_ID`, …).
- `CURRENT_PAGE` names the page exactly (`ASSOCIATE_EDITOR_MANUSCRIPT_DETAILS`,
  `ASSOCIATE_EDITOR_VIEW_MANUSCRIPTS`, `MANUSCRIPT_NOTE_POPUP`, …). In CACM's
  setup the co-chair pages also use `ASSOCIATE_EDITOR_*` names.
- Clicks are "set hidden fields, post the form": `setField`,
  `setDataAndNextPage`, `popWindow(url, windowName, width, height)` for
  pop-ups. The answer is a whole new page.
- MC keeps per-session page state. Background navigation in hidden frames
  logged users out (0.0.26–0.0.33); treat any background MC request as
  session-unsafe until proven otherwise.
- Little AJAX: `scholaroneAJAXServlet` (the "+ Search" toggle). Reports are a
  separate Cognos app.
- MC's own Prophy "Add as reviewer (create account)" button opens its pop-up
  with the wrong document ID (MC bug, not E-MC; found 2026-11-26). Simson
  reported it may be fixed (2026-12-08); E-MC's warning was removed in 0.0.135.

## 2. Manuscript notes

Found 2026-12-05. MC lets Admin and Editor roles attach titled notes to a
manuscript. In CACM's configuration the Opinion co-chair can add them.

### Who sees them

- Admin Guide p. 55: "Notes are only viewable to the Admin and Editor roles.
  Authors and Reviewers will not see the notes section."
- Whether CACM's Associate Editors see them is **not yet verified**; it
  depends on the site configuration. Test with an AE account before relying
  on it.
- The Audit Trail tab shows for Admin, and "may also be configured for the
  EIC or AE" (Admin Guide p. 57).
- When a manuscript is transferred to another journal, its notes go with it
  (Admin Guide, transfers).

### Where they appear

| Place | What shows | How |
|---|---|---|
| Manuscript header (every manuscript tab) | two icons left of the ID: "View Notes" and "Add A Note" | `<a href="#itemMS_NOTES"><img src="/images/en_US/icons/notes.gif" title="View Notes">` and `popWindow('cacm?PARAMS=…','note_details',650,500)` around `icons/notes_add.gif` |
| Bottom of every General Information tab, including the **Assign AE** task tab and the **Manuscript Information** details | a collapsible "Notes" table: Note Title, Updated By, Updated On, Edit, Delete, plus "view all notes" and an "Add a Note" button | anchor `<a name="itemMS_NOTES">`; the rows are in `div#brn7` (toggle image `img#tgl7`; the number is the section's position on the page, so don't hard-code it) |
| Audit Trail tab | one event per note added: "A note was added to this manuscript", then "Note Title:", "Note:" with the **full note text**, and "by Name, Role (Role)" | ordinary audit-trail row; the Manuscript Status column shows the status at that moment |
| Note pop-up | the note's title and text, read-only or editable | `CURRENT_PAGE=MANUSCRIPT_NOTE_POPUP`, window name `note_details`, 650×500 |
| All-notes pop-up | every note on the manuscript | "view all notes" link, window name `all_notes`, 750×700 |

The notes table, row by row:

- Header row: five `td.newsecondary` cells.
- Each note row: five `td.tablelightcolor` cells.
  1. Title link: `<a title="<Note title> :&nbsp; " href="javascript:popWindow(…,'note_details',650,500)">`.
     In the captures the part of the `title` attribute after `:&nbsp;` was
     empty, so the hover text does not carry the note body.
     A note carried over from an earlier manuscript (the original submission
     of a revision or resubmission) is followed by `<font color="blue">(XYZJ-2026-1001)</font>`,
     the ID of the manuscript it was written on.
  2. Updated By: "First Last Role-account - Role".
  3. Updated On: `DD-Mon-YYYY h:mm:ss AM`; the newest note is shown bold
     and coloured.
  4. Edit: `icons/edit.gif` inside a `note_details` pop-up link, or
     `icons/edit_gray.gif` with no link for carried-over notes.
  5. Delete: `icons/delete.gif` (link) or `icons/delete_grey.gif` (no link).
     Carried-over notes can't be edited or deleted from the new manuscript.
- Last row: one cell holding the "Add a Note" button (another `note_details`
  pop-up).
- One recorded details page had 19 notes; there is no paging.

### The note pop-up (`MANUSCRIPT_NOTE_POPUP`)

- Opened from the header icon, the "Add a Note" button, a title link or an
  Edit icon. `PAGE_NAME` is the page it was opened from.
- Form fields: `MANUSCRIPT_NOTE_TITLE` (text input, label "Title:"), the
  note text area, a "Save" link, and (Admin Guide) optional file
  attachments.
- Hidden fields specific to notes: `XIK_MANUSCRIPT_NOTE_ID` (a short
  value when adding, a longer `xik_` token when viewing an existing note),
  `MANUSCRIPT_OLD_NOTE` and `MANUSCRIPT_OLD_NOTE_TITLE` (the previous
  text when editing; empty when adding), `DOCNOTE2FILE_ID_TO_DELETE`
  (attachment removal).
- Saving posts the pop-up's form; the audit-trail event is stamped with the
  save time.

### Configuration (Admin Guide p. 55)

A site can configure notes to accept file attachments and to carry over from
the original submission to revisions. CACM's site carries notes over (the
blue IDs above).

### Open questions

- Can CACM AEs see the Notes section and the audit-trail note events?
- Does deleting a note remove its audit-trail event? (Probably not: the
  audit trail is meant to be permanent.)
- Is there a length limit on the note text?
- Are note attachments enabled for CACM?
- Does adding a note send any email? (None was seen in the audit trail.)
