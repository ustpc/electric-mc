+++
title = "Minor UI improvements"
description = "The small fixes to the pages of ScholarOne Manuscripts (formerly Manuscript Central, \"MC\") that add up: every one Electric MC makes, grouped by what you're doing."
template = "page.html"
+++

The big features (one-button review, word counts, the AE team, notes, Download all) are on the [homepage](@/_index.md). This page lists the small improvements to MC's pages that save a click or a squint, and the version that brought each one. Almost all are on by default and can be turned off in **Settings**. Everything Electric MC adds to a page is bold burnt auburn, so you can tell what came from MC and what came from us.

## Logging in and staying logged in

- **Your password manager works on the login page.** 1Password and Chrome's own password manager recognize MC's login form and fill it ([0.0.15](../releases/#v0.0.15)). MC's "Create an Account" links made 1Password offer a new password instead; they still work but are drawn as pictures of the words "New Account" ([0.0.39](../releases/#v0.0.39)).
- **Log In is pressed for you** once your password manager fills the form ([0.0.15](../releases/#v0.0.15)).
- **Straight to the Co-Chair Center.** If you can pick either the Associate Editor Center or the Co-Chair Center, logging in takes you to the Co-Chair Center ([0.0.74](../releases/#v0.0.74)).
- **Stay logged in.** After 10 idle minutes Electric MC keeps your MC session alive, for up to 48 hours, and restarts the logout countdown each MC page runs ([0.0.45](../releases/#v0.0.45), [0.0.97](../releases/#v0.0.97)).

## Reading the page

- **Use the whole window.** MC's narrow fixed column stretches to the window (since the first release).
- **Bigger text.** Pick a body text size from 12 to 18 pixels instead of MC's 11 (since the first release).
- **Readable tab titles.** Each page's title says what it is, so the tab strip, Back menu and history are useful (since the first release).
- **The page title on top.** "Search Results", "View Manuscripts" and the like move from the left column to the top of the page, and the table gets the column's width back ([0.0.60](../releases/#v0.0.60)).
- **Text buttons.** MC's picture buttons (Save, Edit, Search, Commit Decision, Create Draft E-Mail, Print, …) are drawn as real text buttons that grow with the text size ([0.0.98](../releases/#v0.0.98)), in one font and size on every page ([0.0.99](../releases/#v0.0.99)), brown with white text ([0.0.127](../releases/#v0.0.127)). MC's "Invite All" checkbox beside Save becomes one too ([0.0.134](../releases/#v0.0.134)), and so do "Save and Send" and "Cancel and Close Window" on MC's e-mail pages ([0.0.136](../releases/#v0.0.136)).
- **The Version History box stands out**, with a bold heading and slightly larger text, so a revision's earlier versions are easy to find ([0.0.53](../releases/#v0.0.53)).
- **Web of Science box starts closed.** MC's Reviewer Locator box no longer pushes the reviewer page a screen down; a setting keeps it open or removes it ([0.0.85](../releases/#v0.0.85)).
- **Tight mode** (off unless you turn it on). The journal logo folds away, and MC's instruction line and empty spacing rows go, so more of the manuscript fits on the screen ([0.0.84](../releases/#v0.0.84)).

## Moving around

- **Arrows you can hit.** MC's previous/next manuscript arrows are twice as big ([0.0.44](../releases/#v0.0.44)), drawn as sharp round brown buttons ([0.0.48](../releases/#v0.0.48)). The page arrows beside "Manuscripts 1-10 of 19" are twice as big too ([0.0.49](../releases/#v0.0.49), [0.0.67](../releases/#v0.0.67)).
- **Click the ID to open a manuscript**, instead of aiming for the little Take Action button ([0.0.33](../releases/#v0.0.33)). The IDs are brown so you can see they're links ([0.0.37](../releases/#v0.0.37)).
- **Hover over a manuscript ID** for its title, authors, word count and status, on MC's pages, in the side panel and in the Team window. Right-click it for **Electric MC: Audit**, the full local record and history in a new tab ([0.9.3](../releases/#v0.9.3)).
- **"+ Search" is ready to type in.** Pressing "+ Search" puts the cursor in the search box, so you can type or paste an ID at once ([0.0.131](../releases/#v0.0.131)).
- **One search result opens itself.** When a search finds exactly one manuscript, its Take Action is pressed for you ([0.0.18](../releases/#v0.0.18)).
- **On to the next manuscript.** After you submit a recommendation or commit a decision, the next manuscript in the list opens ([0.0.49](../releases/#v0.0.49), [0.0.55](../releases/#v0.0.55)), on the same task you were on ([0.0.56](../releases/#v0.0.56)).

## Forms and choices

- **Click anywhere in a choice row.** In recommendation and decision tables, a click anywhere on a row picks its choice, not just on the tiny radio button ([0.0.44](../releases/#v0.0.44), [0.0.71](../releases/#v0.0.71)).
- **Choose a file and it's attached**, with no separate Attach click ([0.0.25](../releases/#v0.0.25)).
- **No recommendation without a choice.** MC accepts Submit with nothing picked; Electric MC stops the press and says so ([0.0.76](../releases/#v0.0.76)).
- **No decision without a word to the author.** Submitting with an empty "Comments to the Author" box asks first ([0.0.73](../releases/#v0.0.73)).

## PDFs

- **PDFs at a readable size.** Manuscript PDFs open at 150% instead of fit to width, or at the zoom you pick (125 to 200%); only that tab is zoomed ([0.0.68](../releases/#v0.0.68), [0.0.95](../releases/#v0.0.95)).

## Manuscript lists

- **Revisions stand out.** Rows for revised manuscripts (.R1, .R2, …) are bold on light yellow (since the first release).
- **Flags, named.** MC's flag icons get their labels beside them: "(flagged: 3 or more rejections)" ([0.0.78](../releases/#v0.0.78)).
- **Your decisions, marked.** A decision you made shows under the manuscript's ID in manuscript lists until the decision letter goes out, since MC keeps listing it under Assign AE ([0.0.78](../releases/#v0.0.78)).

## The side panel and Electric MC's own windows

- **The side panel only where it belongs.** It shows on MC tabs only, one per tab, and stays out of the way on other sites ([0.0.64](../releases/#v0.0.64)).
- **An Assigning tab** for co-chairs and the EIC, with the manuscript's editor, earlier AEs and Suggested AEs ([0.0.130](../releases/#v0.0.130)).
- **Seen is searchable** by ID or title ([0.0.24](../releases/#v0.0.24)), and clicking an ID there opens the manuscript ([0.0.18](../releases/#v0.0.18)).
- **Notes save as you type.** No Save button ([0.0.31](../releases/#v0.0.31)).
- **Simpler Settings.** Everyday settings first; "Show advanced settings" reveals the rest ([0.0.61](../releases/#v0.0.61)).
- **Quick tooltips** on Electric MC's own pages, after a fifth of a second instead of Chrome's second or so ([0.0.63](../releases/#v0.0.63)).
- **Cmd-F goes to the search box** in the Team window (Ctrl-F off a Mac); press it again for Chrome's find bar ([0.0.79](../releases/#v0.0.79)).
- **Team window links.** Links to each section sit beside the tabs and stay in view as you scroll ([0.0.115](../releases/#v0.0.115), [0.0.116](../releases/#v0.0.116)), and clicking an assigned manuscript opens it in your MC tab ([0.0.115](../releases/#v0.0.115)).
- **Told when MC changes.** If part of an MC page that a feature relies on stops showing up, the side panel says so and that automation stays off there ([0.0.79](../releases/#v0.0.79)).
- **One switch per site.** Right-click the toolbar icon, or use the side panel, to turn Electric MC off for a site. The icon turns grey when it's off ([0.0.13](../releases/#v0.0.13)).
- **News only when it matters.** A Welcome page on install, and a What's New page only after major updates ([0.0.118](../releases/#v0.0.118)).
- **This website, one click away**: "View E-MC website" on the toolbar icon's right-click menu and a link at the top of the side panel ([0.0.121](../releases/#v0.0.121)).
