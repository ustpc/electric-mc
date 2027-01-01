# Rules for anyone working in this repository (people and AI agents)

## Real data never goes in this repository

This repository is public. Manuscript Central holds confidential peer-review
data, and none of it may ever be committed here, in any file, in any form:

- manuscript IDs or their numbers (even under a different prefix such as
  `TEST-` or `XYZJ-`), titles, abstracts or any text from a submission;
- names, email addresses or ORCIDs of authors, reviewers, editors or staff;
- decisions, scores, reviews, comments, dates or statuses of real manuscripts;
- emails, mbox files, page captures, HTML saved from Manuscript Central,
  extension logs or screenshots of real pages;
- anything copied from a real page into a doc, comment, commit message, test,
  fixture or example.

This applies to commit messages, PR descriptions and issue comments too.

**Use synthetic data only.** Test fixtures and examples use made-up journals
(`TEST-`, `XYZJ-`), manuscript numbers from 1000–1999 or 9000–9999, obviously
invented titles ("A Synthetic Paper About …"), placeholder names ("Editor,
Pat", "Reviewer, Robin") and `example.org` addresses. When you build a fixture
from a real page, rewrite every ID, title, name, email and date before saving
it, and keep the real capture outside the repository (`var/` is git-ignored).

**Before committing**, look at the diff for anything that came from a real
page or email. If in doubt, leave it out and ask.

**If real data is ever committed**, stop and tell Simson. Removing it means
rewriting history on every branch and asking GitHub Support to purge cached
pull-request views. Deleting the line in a new commit is not enough.

## Chrome Web Store policies are never broken

Electric MC is published in the Chrome Web Store, and every change must
comply with the [Chrome Web Store program
policies](https://developer.chrome.com/docs/webstore/program-policies) and the
[Manifest V3 requirements](https://developer.chrome.com/docs/webstore/program-policies/mv3-requirements/).
A violation puts the listing at risk of removal (it happened on 2026-11-18,
warning "Blue Argon", for a jsDelivr address inside Transformers.js). No
feature, deadline or convenience justifies a violation; if a change can't be
made within the policies, don't make it and say so.

**No remotely hosted code.** All JavaScript, WebAssembly and models the
extension runs ship inside the package. In particular:

- never load a script, module, worker or `.wasm` from the network: no
  `<script src="https://…">`, no `import("https://…")`, no `importScripts` of
  a URL, no CDN (jsDelivr, unpkg, esm.sh, cdnjs, Skypack, jspm …), no
  `eval` or `new Function` of fetched text;
- a library that defaults to a CDN or a model hub must be pointed at the
  bundled files in code *and* have the address removed from the build
  (`extension/scripts/local-runtime.ts` does this for Transformers.js and
  ONNX Runtime). Dead code still counts: the store's scanner flags the
  string;
- the manifest's CSP `script-src` stays `'self'` (plus `'wasm-unsafe-eval'`
  for the bundled WebAssembly);
- `extension/scripts/check-no-remote-code.mjs` runs after every build and zip
  and in CI, and fails on any remote-code address. Never weaken, skip or
  allowlist around it to get a build through; fix the code instead.

**Before any store submission** (a release tag, the release workflow, or an
upload by hand), build the store package and confirm the check passes on it.
Also check the other policies a change touches: the single-purpose rule,
permissions limited to what the features need (flag any new one), the privacy
fields and policy matching what the extension collects, and a listing that
describes what it does.

## Read the MC reverse-engineering notes first

Before writing code that reads, restyles or drives a Manuscript Central page,
read [doc/MC reverse engineering.md](doc/MC%20reverse%20engineering.md). It
records how MC's pages, hidden fields, pop-ups and features (such as
manuscript notes) work. When you learn something new about MC, add it there,
following that file's rules (MC's structure only, never real data).

## Privacy decisions

Every privacy-relevant design decision is recorded in
`doc/Privacy Policy.md`.

## ACM publication policies

[POLICY.md](POLICY.md) lists the ACM publication policies that apply to
Electric MC and what E-MC does under each. Check any feature that touches
submission data against it, say so in the pull request, and update it in the
same pull request when an answer changes.

## Secrets and the PIF Sheet script

Secrets live in 1Password, never in a file in this repository or in a plain
file in the home directory. The local `.envrc` (ignored by git) loads them
with `op read` through direnv.

The PIF Sheet's Apps Script (`tools/sheets/Code.gs`) is pushed with clasp,
using Simson's fork with `CLASP_CREDENTIALS` support (`~/gits/google-clasp`,
linked as the global `clasp`). The login is the 1Password item
`op://Private/clasp/credential`, loaded into `CLASP_CREDENTIALS` by `.envrc`;
create it with `clasp login --store env`. Never print the credential.

If `op read` fails because 1Password is locked, ask Simson to authenticate
1Password and then retry; don't work around it. Publishing a new deployment
of the script still needs Simson's go-ahead each time.

## Checks before every commit

Run `make install-hooks` once per checkout: the pre-commit and commit-msg
hooks run `tools/privacy/check-no-real-data.mjs` on what you commit. It
flags manuscript IDs outside the synthetic ranges, email addresses outside
example.org, capture files, and, on a computer with real data in `var/`,
anything named there. It recognizes the shared Opinions Co-Chair role as
an account label. Only a documented public service address marked
`public-mailbox` in `tools/privacy/allow.txt` is exempt from the local email
match. Ordinary allowlist entries still flag matches against private local
contacts and manuscript IDs. The scanner prints where, never what.

`make check-all` runs everything CI runs, plus the local-only tests on real
MC data (`extension/tests-real/`, skipped without `var/`):

- extension: `tsc` (strict), Oxlint with type-aware rules (`npm run lint`, `.oxlintrc.json`), Vitest with a coverage
  floor, `npm run test:real`, the real-data scan, and after a build the
  remote-code check and the permission guard (`extension/permissions.json`:
  a new permission fails the build until it is added there, after Simson
  has been told);
- notes server: `cargo fmt --check`, `cargo clippy -D warnings`, `cargo test`;
- Python tools: `ruff`, `pyright` (settings in `pyproject.toml`) and `pytest`.

Tests on real data compare counts and booleans only, so a failure can't
print a title, name or ID; keep it that way.
