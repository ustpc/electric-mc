# Ideas for MC manuscript notes

MC lets Admin and Editor roles attach titled notes to a manuscript (how they
work: [MC reverse engineering.md](../MC%20reverse%20engineering.md), section 2).
Notes are per-manuscript, stored on MC's server, signed with the writer's
name and time, carried over to resubmissions, and readable by E-MC on any MC
page that is already open, with no extra requests. These are ideas only
(2026-12-05); nothing is built.

## Ideas

1. **A history that follows the paper.** Desk-reject reasons, "needs a
   citation to X", earlier AE assignments. When the paper comes back as a
   resubmission, the next editor sees them automatically.
2. **Briefing the AE.** "Why I sent this to you" or "watch for Y" at
   assignment time. Only works if AEs can see notes (untested).
3. **Hand-offs.** Reasoning that should outlive one person: a co-chair
   stepping down, work shared with staff or the EIC.
4. **Actions taken outside MC.** "AE asked by email on date, waiting for a
   reply", follow-up dates, or why a flag was set (flags carry no text).
5. **Checks already done.** Word count at submission, similarity results,
   prior submissions by the same author. Staff already record checks this
   way.
6. **E-MC notes without our own server.** A "Save as MC note" button for
   E-MC's per-manuscript notes (issue #28), letting MC handle storage and
   access control.

## Cautions

- Notes are plain text, readable by ScholarOne and journal staff, and travel
  with a manuscript transferred to another journal.
- The audit trail records the full text of every added note and probably
  keeps it after the note is deleted (unverified).
- Not a place for candid comments about authors or editors.
- E-MC must never save notes in the background; only on a user's click.

## First step

Check whether a CACM AE account can see the Notes section and the
audit-trail note events.
