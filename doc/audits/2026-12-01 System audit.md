# Electric MC system audit, 2026-12-01

## Scope and evidence

Whole-project source and documentation review of `ustpc/electric-mc`, baseline
`191eeeecfc1ba30abd51bc2259e276974e6d6d0c` on `main` (extension 0.0.113).
The clean checkout started at `a99cb6b` and was fast-forwarded before changes.
PR [#99](https://github.com/ustpc/electric-mc/pull/99) was open at
`4fe394a14080b8a4cbfa4e23d08bf91ef338de98`; its 0.0.114–0.0.118 changes
were examined separately and were not merged or copied into this work.

The review covers the extension's manifest/build, page parsers, content-script
feature orchestration, background storage, side panel, team/menu windows,
notes client, PDF counting, local model matching, Rust notes protocol and
DynamoDB adapter, deployment scripts, Python queue/download/print tools,
privacy checks, test design, CI/release workflows, READMEs, feature list,
privacy/permission policies and architecture/planning documents. Review depth
was greatest at trust boundaries, confidential-data handling, state changes
and documentation claims; it is not proof that every possible runtime path
is correct.

No live MC accounts, manuscripts or notes-server endpoints were used for
behavioral testing. The local privacy gate compared repository text with
private reference data without printing matched values. Existing application
tests were examined, not rerun for this source review. Application code was
not changed. Website checks described
below apply only to the new website and its build tooling.

GitHub reported successful **CI** and **CodeQL** push runs for the exact baseline:
[CI](https://github.com/ustpc/electric-mc/actions/runs/46232612403),
[CodeQL](https://github.com/ustpc/electric-mc/actions/runs/46232612385).
Those are existing workflow results, not a new test run or live acceptance test.

## Overall assessment

Most everyday features described in README and FEATURES have corresponding
implementations: login hints, layout changes, revision highlighting,
manuscript navigation, earlier-version observations, decision guards, local
notes, team editing, AE menu grouping, To EIC tracking, PDF counting and
on-device matching. The split into pure helpers, feature modules and a phased
click bus is substantially clearer than the wiring described in the November
audit. Storage updates for manuscript observations and notes use the
background queue, with a separate logging queue to avoid the old deadlock.

The documentation does **not** fully match behavior. In particular, proposed
backend guarantees can be mistaken for implemented protections, several
defaults were stale, and the privacy policy understated local retention.
The optional notes server is a prototype, not a suitable trust boundary for
confidential peer-review notes. Local-only use has a much smaller exposure,
but its decision automation and note-saving paths still need fixes.

## Findings requiring application changes

### F1 — P1: claimed email grants notes-server ownership

`backend/notes/src/lib.rs:300` accepts the registration email from the signed
payload without verifying ownership of that email. Signing proves possession
of the newly supplied key, not the identity named in its payload. Privileged
operations at lines 258 and 272 then compare that claimed email with the
configured owner list; moderation uses the same trust model.

A caller who registers a new key naming an owner or moderator can acquire
those privileges, including listing registrations, banning legitimate keys
and deleting other authors' notes. A moderator can also add an arbitrary
title hash and bypass the ordinary title check. Ordinary registered users
with the ID and title can read notes without any assignment check.

The backend README and privacy section 5.1 already admit self-asserted
identities and unrestricted assignment visibility. The architecture banner
and Permission Model's verified-identity requirements are stronger than the
implementation. Resolve the identity-to-key binding and server-side assignment
authorization before using this server for confidential work; a frontend role
check or title hash is not a replacement.

### F2 — P1: Stop does not cancel an already scheduled rejection submission

`extension/lib/onebutton.ts:443` schedules the co-chair Submit 600 ms later
with an unconditional callback. The Stop handler at line 385 clears the
stored run and hides its banner, but cannot cancel that callback. Switching
off the feature/site during that window also does not gate the callback.

Failure scenario: the co-chair form is filled, the editor presses Stop before
the delay ends, and Submit still reaches MC. Recheck the current run, page,
settings and manuscript immediately before submitting and cancel pending
timers on Stop/off. This is distinct from 0.0.96's slow-page load fix.

### F3 — P2: automatic advance treats a returned form as successful submission

`extension/lib/advance.ts:276` arms advance on the Submit click. On the next
load, lines 228–251 follow the next arrow if the same manuscript still has
its navigator. There is no test that MC accepted the recommendation.

If MC returns that form with a required-field error and the navigator still
present, E-MC opens the next paper before the editor can correct it. The
one-button state machine and To EIC recorder separately recognize a returned
form, but ordinary auto-advance does not. Keep the editor on a rejected form
and clear the pending advance. This is a source-derived scenario, not a live
MC reproduction.

### F4 — P2: pending notes can use the next manuscript's context

`extension/entrypoints/sidepanel/main.tsx:576` keeps pending note data as only
`{m, text}`. The manuscript-change effect at line 604 calls the newly rendered
`flush`, which reads the current identity and the newly rendered `share`
closure's title/server. The pagehide cleanup instead retains the first
render's `flush` and `share` closure.

If navigation changes the manuscript before the save delay fires, the old
manuscript's pending text can be uploaded with the new manuscript's title
hash; an account change can similarly select a different author. A moderator
can silently authorize that wrong hash. Initial-render closures can also fail
to share a pending note when Notes was first mounted without a title. Capture
the manuscript, title, author and server together with the pending edit, and
flush that captured context on navigation/unmount. Add component-level tests
for rapid navigation and account/server changes, not just pure merge tests.

### F5 — P2: notes registration cache is not tied to the server

`extension/lib/notesClient.ts:114` treats a matching author label as proof the
key is registered. Its IndexedDB record has no server identity, and `call`
does not re-register on an unknown-key response. Changing Notes server to a
fresh server leaves subsequent operations failing with "register first"
until the label or keys change. Scope registration by server and recover
from an unknown-key response without deleting the user's local notes.

### F6 — P2: opening an older revision overwrites the current summary

`extension/lib/model.ts:46` copies title, status and reviewer count from every
observation, while line 47 preserves the highest revision as `latestId`.
Opening a rejected original after an active revision therefore leaves a
record with the revision's ID and the original's rejected status. The Team
window's finished-status filter (`extension/lib/matrix.ts:43`) can then hide
the active assignment. Keep current-version summary fields tied to the
version they describe while retaining older-version history separately.

### F7 — P2: the selected journal does not filter Team assignments

`extension/entrypoints/matrix/main.tsx:96` passes the entire Seen store to
`assignmentsByPerson`; `extension/lib/matrix.ts:59` filters by AE name and
status, not journal. The journal selector switches workload counts but the
manuscript list remains across all journals. If the same editor handles two
journals in one browser, one journal's count can be displayed beside a mixed
assignment list. Filter by a stable journal key or explicitly present an
across-journal view with counts using the same scope. PR #99 changes how a
clicked manuscript chooses a tab; it does not resolve this list scope.

### F8 — P2: custom manuscript IDs are not scrubbed from string log entries

`extension/lib/log.ts:130` uses only `DEFAULT_ID_PATTERN` when scrubbing
strings, although page parsing and search accept a custom `idPattern`.
For example, a synthetic custom-format ID such as `TEST-9001` can appear in
the "search did not find exactly that manuscript" string event and remain in
the redacted export. Parsed IDs are hashed correctly; the free-text event
path is the gap. Redact identifiers structurally at the producer or carry the
recognized identifiers/pattern into export. Do not promise that a redacted
export is universally safe without inspecting it.

### F9 — P2: interrupted printing can print the same document again

`tools/mc-watch/mc_store.py:329` records an accepted print job, then line 332
moves the PDF and line 333 marks it printed. A crash after the move leaves a
downloaded row whose source file is absent. `reconcile`, at lines 199–204,
resets that row and clears `lp_job`; the next queue pass can download and
submit it again. A crash after CUPS accepts the job but before `print_sent`
commits is another uncertainty window.

The README's "never prints a job twice" guarantee is stronger than this
implementation. Preserve accepted jobs during reconciliation, recover files
from the deterministic filed destination, and document the ambiguous CUPS
handoff rather than claim exactly-once printing. Test both crash boundaries.

### F10 — P2: account-creation links lose their accessible names

`extension/lib/login.ts:112–115` replaces Create an Account link contents with
an image whose alt text is empty, without assigning an accessible name to the
link. Visually it says New Account, but a screen reader can encounter an
unnamed link. Preserve an accessible name while addressing the password-manager
heuristic. The Person form also has adjacent labels without `for`/`id`
associations and a custom modal without focus isolation; its accessibility
needs a focused follow-up.

## Documentation corrections and remaining caveats

This website change corrects the extension README's stale version and the
automatic-login, single-search-result and keepalive defaults. It corrects the
AE menu's default behavior, identifies the architecture's encrypted/approved
backend as proposed, and clarifies current versus planned privacy sections.
The policy now acknowledges parsed field excerpts, confidential full logs,
the two-hour run lifetime and copies outside Clear all data.

Other caveats that should remain visible:

- Local records belong to the Chrome profile, not the current MC login.
  Roles accumulate and observed manuscript data remains after logout or an
  account change. Shared-browser users must not assume MC logout clears it.
- "Off for this site" uses the hostname, not a journal path. MC journals on
  one hostname share the switch. The new guide says so.
- Team assignments and Seen are observations, not a complete or continuously
  refreshed journal database. To EIC clearance also depends on revisits.
- PDF word counting always skips the first page by default and uses heuristics
  for line numbers, references and duplicate copies. It is an estimate.
- The page-change warning blocks starting one-button reject only for its
  declared probes. It does not disable every automation, as the broad FEATURES
  wording can suggest. Conditional probes are deliberately excluded.
- The AE profile builder still describes an old external roster exporter.
  The Team window now saves a team-format file, while that builder calls
  `parseRoster`. A direct team-file input/conversion path should be added or
  the current prerequisite documented before presenting setup as seamless.
- The Python tools use dictionary-based structured data rather than the
  Pydantic models requested in the current working instructions. That is a
  maintenance-convention gap, separate from the runtime defects above.

## Build, privacy and deployment review

The extension's manifest scopes hosts to MC and separates test-only native
messaging/header rewriting. The model and WASM paths are local; the Vite
patcher fails if its expected upstream code changes. Remote-code and
permission checks run after builds/zips and in CI. No new extension permission
or change to those controls is included here.

The current store-release workflow performs its own tests/typecheck/package
build, but does not wait for the full CI/CodeQL result. PR #99 proposes that
gate; keep that change with its existing PR rather than add another release
mechanism here. Its successful workflow result is not proof a particular
extension version is currently delivered by the store.

Rust API tests use `MemStore`; there is no DynamoDB Local target exercising
the actual adapter's consistency, conditional-update or pagination behavior.
Browser tests cover extension loading and a synthetic page, not the complete
decision workflow. Side-panel note lifecycle behavior lacks comparable
component coverage. The test suite has substantive pure-function tests, but
those gaps explain why green CI can coexist with the findings above.

Privacy checks scan tracked/staged text and optional local known secrets,
not an arbitrary proof of anonymity. They skip binary contents and allow
some historic synthetic examples outside today's ranges. No new exception,
real-data fixture or captured page was introduced by this task.

## Website delivered by this change

Zola source in `website/` provides an overview, brief guide, release history,
privacy page and 404 page. `make site-data` derives `data/releases.toml` from
the canonical extension changelog, requiring its newest version to match
`package.json`; it also derives the privacy page and copies the existing icon.
There is no second manually maintained release history. All 103 baseline
entries, through 0.0.113, render. Source versions are explicitly distinguished
from Chrome Web Store availability. The site contains no client scripts,
third-party fonts, tracking or real MC data.

`make site-check` builds the production project path, checks Markdown links,
and checks rendered links/fragments/assets, one main/heading, current-page
navigation and release coverage. Browser inspection covered home, guide,
release notes and privacy at desktop and narrow widths; the narrow pages had
no horizontal page overflow after repair. The keyboard skip link focused the
main heading. No screen-reader conformance claim is made.

The Website workflow builds on relevant PRs and main pushes, verifies the
pinned Zola archive checksum, checks the artifact and privacy scan, and deploys
only from main with the official Pages artifact actions. It creates no
generated-content branch and does not duplicate extension publication.

The local whole-repository privacy scan initially reported 83 matches. A
value-free classification established that 82 were public role/section labels
and one was an already allowlisted public service address, also present in
local reference data. These are false positives, not evidence of a manuscript
data leak. Removing a role label from the policy's illustrative account-name
example clears this task's staged-file gate. The unchanged baseline files
still trigger 82 local matches; the scanner and its allowlist were not changed.
CI checks text shapes without this computer's private reference data.

At the initial prerequisite check, the Pages API returned 404 and no
`github-pages` environment existed. Repository Actions were inspected
separately. Publishing still requires the website change on main and Pages
configured for GitHub Actions; no merge, Pages-setting change or production
publication is part of this review. The expected project URL is
`https://ustpc.github.io/electric-mc/`.

## Completion-review ledger

The required fresh GPT-6.1 Sol High review covers this task's website and
documentation candidate, independently of the existing application findings.
Baseline: `191eeeecfc1ba30abd51bc2259e276974e6d6d0c`. Round cap: three for
this task. Candidate revisions and results are recorded below as they finish.

- Round 1: `ad1155fcba0ddc5d48b0837485fcaa2ed62689f1`.
  The reviewer found an incorrect MIT label on the website's license link.
  The link label was corrected to GPLv3, matching the repository's `LICENSE`.
  A follow-up policy paragraph identifies GitHub Pages' security IP logging.
- Round 2: `c6086890f38d8a3a355dadd7aeb0e4d6b14510af`.
  A fresh GPT-6.1 Sol High reviewer found no additional introduced defects.
  The reviewer checked the full task diff and relevant owning sources;
  live MC, CI and deployment verification were outside that review.
  Ledger-only commit `06fb5a2` recorded this result.
- GitHub's separate CodeQL security-results check then found a double-unescape
  defect in the website artifact checker's chained HTML-entity replacements.
  The checker now decodes in one pass and checks nested-entity regressions.
  This requires round 3; the round cap is unchanged.
- Round 3: `4a6390c3da065ad02ed4eabe578df1bf800c6dbc`.
  A fresh GPT-6.1 Sol High reviewer found no introduced defects and verified
  the decoder's correction against the reported behavior. `make site-check`
  passed. Remote CodeQL, CI and deployment were outside that review.
  Three rounds are now used; no fourth round is permitted for this task.
