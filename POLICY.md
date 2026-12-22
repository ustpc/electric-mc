# ACM publication policies and Electric MC

This document lists the ACM publication policies that bear on Electric MC ("E-MC"), the Chrome extension for ScholarOne Manuscripts (formerly Manuscript Central, "MC"). For each policy, it explains what E-MC does or does not do. Editors who use E-MC remain bound by every ACM policy. E-MC must never make a policy easier to break.

Sources were read on 2026-12-19 from [ACM Publications Policies and Procedures](https://www.acm.org/publications/policies). ACM's text is authoritative; this page paraphrases it. When ACM changes a policy, update this page. Where E-MC's own data handling is described in detail, this page points to [doc/Privacy Policy.md](doc/Privacy%20Policy.md) and [doc/Permission Model.md](doc/Permission%20Model.md).

Rules for anyone changing E-MC:

- A feature that touches submission data must be checked against this page before it is built. The check goes in the pull request.
- If a feature would change an answer below, this page changes in the same pull request.
- Real MC data never goes in this repository ([AGENTS.md](AGENTS.md)).

## Summary

| ACM policy | Applies to E-MC? | In one line |
| --- | --- | --- |
| [Peer Review Policy](https://www.acm.org/publications/policies/peer-review) and its [FAQ](https://www.acm.org/publications/policies/peer-review-faq) | Yes, most of all | Submissions, author identities and reviewer identities are confidential; no upload to LLMs or third parties without a confidentiality promise; submission content is used only to evaluate it. |
| [Conflict of Interest Policy](https://www.acm.org/publications/policies/conflict-of-interest) | Yes | Conflicted editors take no part in review or decisions. E-MC must not route conflicted work to them or expose it more widely. |
| [Position descriptions for volunteer editors](https://www.acm.org/publications/policies/position-descriptions) | Yes | The editorial management system (MC) must hold the complete, accurate record. E-MC is not that record. |
| [Policy on Plagiarism, Misrepresentation, and Falsification](https://www.acm.org/publications/policies/plagiarism) | Partly | E-MC shows MC's iThenticate Originality Report links. It makes no plagiarism judgment. |
| [Confidentiality Policy](https://www.acm.org/publications/policies/confidentiality) (investigations) | Partly | Investigation details are need-to-know. They don't belong in E-MC notes or the PIF Sheet. |
| [Policy on Authorship](https://www.acm.org/publications/policies/new-acm-policy-on-authorship) (generative AI) | Indirectly | It governs authors. E-MC writes nothing that is published. |
| Penalties for Publication Violations and the [claims process](https://acm.org/publications/policies/claims-process) | Indirectly | Breaking a policy through E-MC is still the editor's violation. |
| Prior Publication and Simultaneous Submissions; Coercion and Abuse; Research Involving Human Participants; Publication Rights and Licensing; Digital Library usage; and the other policies in ACM's list | No | E-MC plays no part in what they govern. |

## Peer Review Policy and FAQ

What the policy says, in short:

1. **Submissions are confidential.** A submission, and the fact that an author submitted it, may be disclosed only to people with a bona fide need to know. The FAQ says the entirety of an article under review is confidential.
2. **Reviewer identities are confidential** before, during and after review, except to people with a bona fide need to know.
3. **No uploads to third-party systems, including LLMs, that do not promise confidentiality.** This covers confidential submissions, technical approaches and information about authors. Reviewers may use AI only to polish the wording of their own review, after removing anything that identifies the submission, the authors or the reviewer. The FAQ says reviewers may not upload confidential ACM submissions into any generative AI or LLM system.
4. **Submission content is used only** to evaluate the submission, advise the author and decide on publication.
5. **New peer review models** with different tools or confidentiality rules need the ACM Publications Board's approval first, with an opt-out for authors and reviewers.

What E-MC does and does not do:

- **It sees only what MC already shows you.** E-MC runs in your browser on MC pages you can already open with your own MC login. It adds no access: MC's permissions still decide what each editor can see.
- **It keeps what it reads in your browser.** Seen, the manuscript database, word counts, logs and notes stay in that browser's storage. Nothing is synced or sent unless you set up one of the two opt-in destinations below. Chrome syncs only settings.
- **It never sends submission data to an AI service.** Titles, abstracts, authors, reviewers and manuscript text are never sent to Gemini, Claude, ChatGPT or any other server-side model ([Privacy Policy section 8](doc/Privacy%20Policy.md)). Suggested AEs runs a model bundled inside the extension, on your computer. The PIF Sheet's AI columns (Summary, Topics, Suggested section) stay empty until the use of AI on submissions is approved under this policy.
- **The PIF Sheet is a disclosure, so it needs a need-to-know list.** The Publication In-Flight Sheet (test builds, developer mode, off until you set it up) copies titles, authors, abstracts, editors, statuses and decisions into a Google Sheet. Google Workspace is a third-party system, so the Sheet belongs in ACM's organization-managed Google Workspace, never a personal Google account. And:
  - Keep the Sheet in a shared-drive folder whose access is granted only through a Google Group that the Editor-in-Chief approves. Never share it by link, with "anyone at ACM" or with the public. ACM has magazine staff, editors and Associate Editors with different needs to know, and an organization-wide audience is not a need-to-know list.
  - Set it up only with the EIC's knowledge and agreement.
  - The Apps Script web app runs as the editor who calls it, so only people with edit access to the Sheet (through that Google Group) can write, and Google's version history shows who changed what. It returns only counts and the Sheet's address, never Sheet contents. See [PIF Sheet decisions](#pif-sheet-decisions) for the options considered.
- **Reviewer identities.** E-MC reads reviewer names on pages where MC shows them to you. The PIF Sheet carries only the number of reviewers, never their names. E-MC notes are free text written by editors. Don't name reviewers in a note that other editors can read unless they have a need to know.
- **Shared notes** go to a notes server only if you set one up in Settings. The title is never sent; the server keeps keyed hashes ([Privacy Policy section 5.1](doc/Privacy%20Policy.md)). Who may read which notes is in [doc/Permission Model.md](doc/Permission%20Model.md).
- **Logs and captures** in developer mode can contain page text. They stay on the computer and are treated as confidential. They are never committed, and never pasted into an AI tool.
- **Use only for evaluation.** E-MC's data serves the editorial work on each manuscript: tracking, assigning, reviewing and deciding. Using it for anything else, such as research on submissions, would need the same approvals as any other use of confidential submissions.
- **Not a new peer review model.** E-MC changes how MC looks and adds bookkeeping. It doesn't change who reviews, what reviewers see or how decisions are made. A feature that did would need the Publications Board first.

## Conflict of Interest Policy

What it says: an editor or Associate Editor with a conflict (for example a recent collaborator, student, supervisor, colleague or rival) must not take part in the review of, or decisions on, that work. They recuse, and the case goes to an alternate.

What E-MC does and does not do:

- E-MC does not detect conflicts and does not replace the editors' own checks. **Suggested AEs** ranks AEs by topic and load; the person assigning must still check conflicts before assigning.
- Team assignment lists (who handles which manuscript) are for the EIC and co-chairs only, never served to AEs ([doc/Permission Model.md](doc/Permission%20Model.md)). A shared PIF Sheet lists every manuscript with its handling AE, so giving AEs read access would show them manuscripts they may be conflicted on. Decide its readers with the EIC.

## Position descriptions for volunteer editors

What they say: the Editor-in-Chief and Associate Editors must make sure the editorial management system holds a complete and accurate record of each manuscript's status. The EIC assigns manuscripts to AEs and makes sure conflict procedures are followed.

What E-MC does and does not do:

- **MC stays the record.** E-MC never changes a manuscript's status, decision, reviewers or assignment on its own. Its automatic helpers, listed in the user guide under "Know which actions are automatic", act only through MC's own controls and can be switched off.
- E-MC notes are separate from MC's Notes and never appear in MC. Anything that must be in the official record goes into MC.
- The PIF Sheet is a working copy for coordination. When it and MC disagree, MC is right.

## Policy on Plagiarism, Misrepresentation, and Falsification

E-MC shows links to MC's iThenticate Originality Report where MC offers them. It computes no similarity scores and makes no judgment. Suspected plagiarism goes to the EIC through ACM's process.

## Confidentiality Policy (investigations)

This policy covers ACM's investigations of claimed violations: claimants' identities and the details of an investigation are need-to-know. E-MC has no part in investigations. Don't record investigation details in E-MC notes or the PIF Sheet.

## Policy on Authorship

This policy governs authors, including the rule that generative AI cannot be an author and that its use must be disclosed. E-MC writes nothing that ACM publishes. Its optional writing help (on-device only) drafts editors' own messages, such as invitations, which the editor reviews and sends.

## Penalties and the claims process

ACM can penalize policy violations. A violation committed with E-MC's help is still the editor's own. If you believe E-MC has exposed confidential material, stop using the feature, tell the EIC and [report an issue](https://github.com/ustpc/electric-mc/issues) without including any submission data.

## Policies that don't apply

E-MC plays no part in these, so they need no measures in E-MC:

- Prior Publication and Simultaneous Submissions
- Policy on Coercion and Abuse in the ACM Publications Process
- Research Involving Human Participants and Subjects
- Publication Rights and Licensing, Open Access APC waivers, Readership, Inappropriate Content
- Withdrawal, Correction, Retraction and Removal; Author Name Changes
- Digital Artifacts; Digital Library usage; Conference, ICPS and Chapters publication policies
- Software Copyright Notice

## PIF Sheet decisions

These are the choices made for the Publication In-Flight (PIF) Sheet, the options considered and why. Each was decided by Simson Garfinkel, Opinion Co-Chair.

| Question | Options considered | Decision | Why |
| --- | --- | --- | --- |
| How rows reach the Sheet | An Apps Script web app bound to the Sheet; an E-MC server (AWS Lambda) writing with the Sheets API; the extension calling the Sheets API directly | **Apps Script web app** (2026-12-11) | No server of ours holds submission data, no Google Cloud project or OAuth client is needed, and E-MC never holds Google credentials. |
| Whose identity the script runs under | **Execute as: Me** plus a shared token: one owner writes for everyone, editors need no edit access, but Google records every change as the owner's, and a leaked token lets anyone write. **Execute as: User accessing the web app**: each editor writes as themselves and must be able to edit the Sheet; each approves the script once; signing in to several Google accounts in one Chrome profile can confuse Google. | **User accessing the web app** (2026-12-19). The token stays available as an optional extra lock. | Access to write follows the same Google Group as access to read, removing someone from the group stops their writes at once, and Google's version history attributes every change to a person. |
| Who can open the Sheet | Anyone with the link; everyone in the ACM organization; named people; a Google Group on a shared-drive folder | **A Google Group the EIC approves, on a shared-drive folder** (2026-12-19) | ACM has magazine staff, editors and Associate Editors with different needs to know (Peer Review Policy, Conflict of Interest Policy). "Anyone at ACM" is not a need-to-know list. Groups make adding and removing people a single, auditable step. |
| Which way data flows | Browser → Sheet only; also Sheet → browser | **One-way, browser → Sheet** (2026-12-19). Sheet → browser may be designed after 1.0, off by default and for the EIC and co-chairs only. | Pulling every editor's rows into each browser would show AEs manuscripts and assignments they can't see in MC (Permission Model). |
| Telling editors' changes apart | Nothing; Google's version history; a text color per browser | **Both:** version history (from running as the user) **and** a text color each editor picks (2026-12-19) | Colors show who wrote a cell at a glance; history is the authoritative record. |
| Two editors, one manuscript | Last write wins; newest record wins | **One row per journal and manuscript ID; a row older than the Sheet's (Record modified) only fills empty cells** (2026-12-19) | Never duplicate a row, and never let a browser with older information overwrite newer. |
| How a Sheet gets its script | Each editor pastes Code.gs; a template Sheet we control that people copy | **A template we control, with pasting documented as the alternative** (2026-12-19). For now the CACM Sheet is set up directly. | Fewer manual steps and one known-good script. |
| AI-derived columns (Summary, Topics, Suggested section) | Fill them with an LLM; leave them empty | **Empty until the use of AI on submissions is approved** | Peer Review Policy: no uploads to LLMs without a confidentiality promise. |

## Related rules outside ACM

- **Chrome Web Store policies:** never broken; see [AGENTS.md](AGENTS.md).
- **ScholarOne Manuscripts** is owned by Silverchair since 2024, previously Clarivate. E-MC is not affiliated with either and uses only what MC shows the logged-in user.
- **Electric MC's own privacy policy:** [doc/Privacy Policy.md](doc/Privacy%20Policy.md).

## Change log

| Date | Change |
| --- | --- |
| 2026-12-19 | Added PIF Sheet decisions (options and choices); the web app now runs as the user accessing it (0.9.10). |
| 2026-12-19 | First version (Simson asked for it with 0.9.8): ACM policies listed and checked against E-MC; PIF Sheet access through an EIC-approved Google Group, never "anyone at ACM". |
