# Auto-printing new MC submissions

Status: analysis from 2026-10-31. Not built; open questions at the end.

Question (Simson, 2026-10-31): what's involved in a local program that watches
Manuscript Central and automatically prints every new submission? Can it be
Python? Can we do it?

Short answer: yes, and the safest version never talks to MC at all.

## The constraint that shapes everything

ScholarOne is a stateful, one-window-per-session app. The hidden-frame
earlier-version lookup (removed in 0.0.35) proved that requests the user
didn't make can log Simson out. So any design that crawls MC on its own,
whether headless, in a hidden frame, or by fetch from the extension, is
session-unsafe—it must have its own login session.

The design below either makes no MC requests or only reacts
to requests Simson made himself.

## Options

### 1. Email-driven (recommended if the PDF is in the email)

Every new submission or revision produces "Manuscript ID ... is now ready for
Associate Editor Assignment" to the co-chair. Email ingestion notes that some
MC messages carry a `PDF_Proof.PDF` attachment.

A small Python program on the Mac (launchd job, every few minutes):

- reads Gmail over IMAP (app password in the macOS Keychain) or the Gmail API,
  searching for that subject line;
- saves the attached proof PDF to `~/gits/electric-mc/var/print/` (git-ignored);
- prints with `lp` (duplex, chosen printer), and records the manuscript ID and
  revision in a local state file so nothing prints twice.

Pros: fully automatic, zero MC traffic, no extension change, no new extension
permission, works when Chrome is closed. Pros for privacy: stays on the Mac;
it does not go through the SES/Lambda pipeline, which by policy stores
extracted fields only and never bodies or attachments.

Risks: it only works if those emails actually carry the PDF. Must check the
samples in `var/mbox` on the Mac first. Needs a Gmail credential on the Mac.

### 2. Extension-driven, reacting to what Simson opens

Two levels:

- **Safe:** when Simson opens or downloads a submission PDF from MC himself,
  the extension notices the finished download (it already has the
  `downloads` permission), and if that manuscript hasn't been printed yet,
  hands the file path to a native-messaging Python helper that runs `lp`.
  No extra MC requests. But it is "print on first open", not "print on
  arrival".
- **Unsafe, not recommended:** when the AE-assignment queue page loads, the
  extension fetches each new PDF itself. That is an MC request Simson didn't
  make, the same class of thing that logged him out.

Permissions: needs `nativeMessaging`, which today exists in test builds only.
Shipping this in the store build means adding that permission to the store
manifest (new permission, re-review). Keeping it test-build-only avoids that.

### 3. Playwright or Selenium driving MC

Not recommended. It needs Simson's password and the OTP/2FA flow, a second
logged-in session will very likely bump his browser session, it is the most
fragile against MC page changes, and automated scraping is the most likely to
breach ScholarOne's terms of use.

## Recommendation

Build option 1 if the "ready for AE Assignment" emails carry the proof PDF.
If they don't, build the safe half of option 2 as a test-build feature, and
accept "prints the first time I open it". Skip option 3.

Either way it is Python (the printing helper is Python in both), keeps the
PDFs on the Mac in git-ignored `var/`, sends nothing to any LLM, and commits
no real MC data (tests use synthetic emails and PDFs).

Effort: option 1 is roughly a day including the launchd job and tests.
Option 2 (safe) is a bit less, since the native-messaging helper and installer
already exist (`extension/tools/log-host/`).

## Open questions for Simson

1. May I read the `var/mbox` samples on the Mac to check whether new-submission
   emails carry the PDF? (Read only, nothing copied out.)
2. Originals only, or revisions too?
3. Which printer, and duplex?
