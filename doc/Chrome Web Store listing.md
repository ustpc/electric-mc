# Chrome Web Store listing

Everything needed to submit the Electric MC extension to the Chrome Web Store,
field by field, in the order the developer dashboard asks for it. Paste the
text blocks as they are. The listing is **Public** (it started out Unlisted;
public since 2026-11-12).

Publisher account: simsong@gmail.com (non-trader), created 2026-10-19.
Dashboard: <https://chrome.google.com/webstore/devconsole>

## 0. Before submitting

| Item | Status |
|------|--------|
| Developer account, 2-Step Verification, contact email | Done (2026-10-19) |
| Store build without "(test build …)" in the name | Done in 0.0.21: `npm run zip:store` (same as `STORE=1 npm run zip`). |
| Public privacy policy URL | Done: `doc/Privacy Policy.md` is on `main` (see section 3). |
| Screenshots | One placeholder from synthetic test data (`doc/store/`). Better ones are listed in section 2. |
| Package | `cd extension && npm run zip:store` writes `build/electric-mc-extension-<version>-chrome.zip`. Upload that file. |

## 1. Package (from the manifest)

These come from `extension/wxt.config.ts` in a store build (`STORE=1`), not from the dashboard, so they
change only with a new upload.

- **Name:** `Electric MC`
- **Summary** (manifest `description`, 132 characters at most):

  > Makes ScholarOne Manuscripts easier for editors: readable titles, revisions, a grouped AE menu, notes and on to the next manuscript.

## 2. Store listing tab

**Category:** Productivity → Workflow & Planning. **Language:** English.

**Description:**

```text
Electric MC makes ScholarOne Manuscripts (formerly Manuscript Central, "MC") easier to use for the editors and associate editors who run peer review.

For everyone:
• Easier login. Adds hints so that 1Password and Chrome's password manager work properly on the MC login form, and Electric MC can press Log In for you.
• Readable tab titles. Each tab is named for the manuscript or manuscript list it shows, so your history and Back menu make sense.
• Choose a file and it's attached, with no separate Attach click.
• Many user interface tweaks for improved usability: larger fonts, larger buttons, tables that resize horizontally with your browser, and PDFs that open at the zoom you choose.
• Click a manuscript ID to open it; bigger previous/next arrows; click anywhere in a choice row to pick it.
• Optional keepalives so MC doesn't log you out while you read (stops after 48 idle hours).
• A side panel with everything known about the manuscript on screen, which can pop out into its own window.
• A per-site on/off switch. Everything Electric MC adds is bold brown, so you can tell it from MC.

For editors and associate editors:
• Highlights revisions (.R1, .R2, …) in your manuscript lists.
• Provides word count for PDFs of submitted manuscripts.
• Earlier versions at a glance: on a revision, who handled each earlier version, when it was submitted and when its decision went out, and a clearer Version History box.
• On to the next manuscript: after you submit a recommendation or commit a decision, Electric MC opens the next manuscript in the list, on the same task you were on.
• Allows editors to keep per-manuscript and per-author notes. (Currently notes stay on your computer, but soon you will be able to exchange them with other editors and have the notes protected with end-to-end encryption.) They're separate from MC's own Notes and never appear in MC.

For section editors (co-chairs):
• A readable AE menu: the Assign Associate Editor drop-down regrouped under dividers, relabeled with each editor's section, and colored by group, with role accounts you choose pinned at the top. What MC submits doesn't change.
• On a revision's Assign AE task, the earlier version's AE is named in the Associate Editor List and listed first, so the revision can go back to them.
• One team database, and a Team window with each editor's current load.
• Suggested AEs: the side panel ranks your AEs by how close their published work is to the manuscript. The matching runs on your computer with a model bundled in the extension.
• A To EIC list of the recommendations you've sent, marked in your manuscript lists until the EIC acts.

Privacy: everything stays in your browser unless you set an optional notes server to share notes with your editors. Electric MC uses no analytics and sends nothing about your manuscripts to any AI service. Settings sync through your Chrome profile; manuscript data stays on this computer.

Electric MC works with ScholarOne Manuscripts. It is an independent project and is not affiliated with or endorsed by Silverchair (which owns ScholarOne) or Clarivate.

Source code: https://github.com/ustpc/electric-mc
```

**Graphic assets:**

| Asset | Required | File |
|-------|----------|------|
| Store icon 128×128 | Yes | `extension/public/icon/128.png` |
| Screenshot 1280×800 (1–5) | Yes, at least 1 | `doc/store/screenshot-revisions-1280x800.png` (placeholder) |
| Small promo tile 440×280 | Yes | `doc/store/promo-tile-440x280.png` |
| Marquee tile 1400×560 | No | — |
| YouTube video | No | — |

The placeholder screenshot is a manuscript list page built from the synthetic test
fixtures, with a revision highlighted. Better screenshots would show the side
panel next to a real-looking manuscript list and the Earlier Versions rows on a
Manuscript Details page. **Never use a screenshot of a real manuscript:** titles,
author and reviewer names are confidential.

**Additional fields:**

- **Homepage URL:** `https://ustpc.github.io/electric-mc/` (the project website; the manifest's `homepage_url` matches)
- **Support URL:** `https://github.com/ustpc/electric-mc/issues`
- **Official URL:** none (it needs a site verified in Google Search Console).
- **Mature content:** off.

## 3. Privacy practices tab

**Single purpose:**

```text
Improves the ScholarOne Manuscripts (formerly Manuscript Central, "MC") web pages for journal editors: clearer tab titles and navigation, highlighted revisions, information about earlier manuscript versions, a readable AE assignment menu, its own per-manuscript notes, and password-manager-friendly login.
```

**Permission justifications:**

| Permission | Justification to paste |
|------------|------------------------|
| `storage` | Saves the user's settings (synced through their Chrome profile) and, locally, the manuscripts they have viewed, their notes, the team database and AE menu layout, AE profiles for suggestions, and a debug log. Nothing is sent off the device unless the user sets a notes server. |
| `sidePanel` | The extension's interface is a side panel that shows what it found on the current MC page, the manuscripts seen so far, and settings. |
| `tabs` | The side panel follows the active tab, so it needs to know which tab is active and when its URL changes, and it can reload the tab after a setting changes. It also opens the Team window and the team and AE-menu editors in their own windows. |
| `downloads` | Lets the user save the extension's debug log to their Downloads folder so they can send it with a bug report. Only on an explicit button click. |
| `contextMenus` | Adds "Turn off on this site" / "Turn on for this site" to the toolbar icon's right-click menu, and "Electric MC: Audit" to the right-click menu on MC pages and the extension's own pages, which opens the local audit log of the manuscript ID clicked. |
| Host permission `https://*.manuscriptcentral.com/*` | The extension only works on ScholarOne Manuscripts (MC). It reads those pages to find manuscript IDs, titles and assignments, and changes them (tab title, highlighting, extra rows). Journals each have their own subdomain, hence the wildcard. |

**Remote code:** No, I am not using remote code. All JavaScript is in the package. The Suggested AEs model and its WebAssembly runtime are bundled too (hence `wasm-unsafe-eval` in the extension's content security policy); nothing is downloaded at run time.

**Test builds only:** `nativeMessaging` (the live log file) and `declarativeNetRequestWithHostAccess` (so Back works on MC) are never in the store build; don't list them here.

**Data usage.** The form asks what data the extension collects "now or in the
future". Today nothing leaves the browser, but the planned backend will
receive manuscript and assignment data, so tick:

- **Personally identifiable information:** names of editors, reviewers and authors shown on MC pages.
- **Website content:** manuscript IDs, titles and statuses.

Leave everything else unticked: health, financial, authentication information,
personal communications, location, web history, and user activity. Activity
tracking will need its box ticked when it ships.

Then tick all three certifications: data is not sold to third parties, not
used or transferred for purposes unrelated to the single purpose, and not used
to determine creditworthiness.

**Privacy policy URL:**
`https://github.com/ustpc/electric-mc/blob/main/doc/Privacy%20Policy.md`
(live on `main`; the repository is public).

## 4. Distribution tab

- **Visibility:** Public.
- **Regions:** All regions.
- **Payment:** free.

## 5. Submitting and updating

1. Upload the zip on the Package tab, fill in the tabs above, and click **Submit for review**. Review usually takes from a few days to a few weeks.
2. For each update, bump `version` in `extension/package.json`, then run `npm run zip:store` and upload on the Package tab. Chrome rejects an upload whose version isn't higher than the published one.
3. Adding a permission makes Chrome disable the extension for existing users until they accept it. Avoid adding permissions in small updates.

## 6. Automated releases

`.github/workflows/chrome-web-store.yml` builds the store package, runs the
tests, uploads the zip through the Chrome Web Store API and submits it for
review. To release:

1. Bump `version` in `extension/package.json` and merge to `main`.
2. Push a tag that matches it: `git tag extension-v0.0.22 && git push origin extension-v0.0.22`.
   You can also run the workflow by hand from the Actions tab. Tick
   "staged" to hold the approved version until you publish it from the
   dashboard.

Before it builds anything, the workflow waits (up to 40 minutes) for CI's
jobs and CodeQL's two analyses to pass on the same commit, and stops without
uploading if any of them fails or is cancelled. So it's safe to tag or press
"Run workflow" right after a merge, while CI on `main` is still running.

The store keeps the visibility set in the dashboard. After changing
visibility, publish once by hand before the workflow can publish again.

**One-time setup** (Simson, signed in as simsong@gmail.com):

1. In the [Google Cloud console](https://console.cloud.google.com/), create a
   project (e.g. `electric-mc-publishing`) and enable the **Chrome Web Store API**
   and the **IAM Service Account Credentials API** (the workflow's sign-in
   step needs the second one to turn the key into an access token).
2. Under IAM & Admin → Service accounts, create a service account
   (e.g. `cws-publisher`), open it, and under Keys → Add key → JSON download a key.
   Then, on the same account's **Permissions** tab, click **Grant access**, enter
   the service account's own email as the principal, and give it the role
   **Service Account Token Creator** (`roles/iam.serviceAccountTokenCreator`).
   The sign-in step turns the key into an access token by asking for a token
   for this same account, and an account can't do that for itself without
   this grant. In Cloud Shell the same grant is:

   ```sh
   SA=cws-publisher@<project-id>.iam.gserviceaccount.com
   gcloud iam service-accounts add-iam-policy-binding "$SA" \
     --member="serviceAccount:$SA" --role=roles/iam.serviceAccountTokenCreator
   ```
3. In the [developer dashboard](https://chrome.google.com/webstore/devconsole),
   click **Settings** under PUBLISHER in the left column (not the account's
   Profile page) and add the service account's email in the Service account
   section.
4. In GitHub, ustpc/electric-mc → Settings → Environments, create an environment
   named `chrome-web-store`, add the secret `CWS_SERVICE_ACCOUNT_KEY` (the whole
   JSON key), then add the variables `CWS_PUBLISHER_ID` (the ID in the
   dashboard's address, `devconsole/<publisher ID>/…`) and `CWS_ITEM_ID` (the
   extension's 32-letter ID), on the environment or the repository.
5. Check it: run the workflow by hand from the Actions tab with **submit**
   unticked. It signs in and uploads a draft without sending anything for
   review. Then delete the downloaded key file.

Requiring a reviewer on the `chrome-web-store` environment makes every
release wait for your approval in GitHub before it is uploaded.

