# Code-scanning remediation, 2026-12-01

## Scope

The user requested remediation of every open alert on the repository's
GitHub code-scanning page. The initial API inventory contained 14 high-severity
alerts, all on `main` at `191eeeecfc1ba30abd51bc2259e276974e6d6d0c`.
Branch `codex/code-scanning-fixes` starts at that exact baseline, separately
from website PR #102 and extension PR #99. No merge or publication is authorized.

This is a new user-authorized remediation task after the website handoff.
Its completion-review cap is three rounds, separate from the completed
website task. Candidate revisions and round counts are in the ledger below;
the final review outcome and current CI evidence are also recorded in PR #103.

## Alert inventory and changes

| Alerts | Rule | Boundary and change |
|---|---|---|
| [1](https://github.com/ustpc/electric-mc/security/code-scanning/1) | `py/redos` | Queue totals require separators between ranges, eliminating ambiguous digit partitioning. A subprocess regression bounds processing of a long malformed range string. |
| [2](https://github.com/ustpc/electric-mc/security/code-scanning/2), [3](https://github.com/ustpc/electric-mc/security/code-scanning/3) | `js/xss-through-dom` | Navigation image restoration parses saved URLs and accepts only HTTP(S); active, empty and malformed URLs are discarded. Accepted URLs are normalized before assignment. |
| [4–13](https://github.com/ustpc/electric-mc/security/code-scanning) | `js/incomplete-hostname-regexp` | The scanner uses literal, visibly escaped hostname patterns. Runtime diagnosis showed dots were already escaped; regression cases preserve blocking of all 19 CDN providers and subdomains while distinguishing lookalike hosts. No rule or exception was removed. |
| [14](https://github.com/ustpc/electric-mc/security/code-scanning/14) | `js/incomplete-multi-character-sanitization` | DBLP records use inert XML parsing and plain text extraction rather than regex tag removal. Nested markup, XML entities, malformed input and external entities have synthetic regression cases. |

The extension manifest, permissions, CSP and remote-code policy are unchanged.
The local AE-profile tool reuses the existing jsdom dependency; no dependency
or lockfile change is needed. No real MC data is copied into fixtures or docs.
No alert is manually dismissed and no scanning rule is suppressed.

## Validation and status

Implementation validation and exact-revision GitHub results will be recorded
in the pull request. Local checks alone do not establish that GitHub's analysis
has stopped reporting an alert. A successful new-alert gate alone is also
insufficient: the candidate analyses must be checked for all baseline findings.
Default-branch alerts remain open until the fixes reach and are analyzed on main.

At candidate `0bf6104c4329c881a79d461e8271f380b929b014`, GitHub analyzed
PR merge revision `36f4c59a2a1c808a1283a45ab041003e7f94a838`. Analysis
`2291638287` reported **zero JavaScript/TypeScript findings** over 87 rules;
analysis `2291635948` reported **zero Python findings** over 43 rules. Both
reported no errors or warnings. These are the same rule counts as the baseline's
13 JavaScript/TypeScript findings and one Python finding. The separate CodeQL
security-results check also passed. This verifies the candidate, not main.

## Completion-review ledger

Baseline: `191eeeecfc1ba30abd51bc2259e276974e6d6d0c`.
Maximum three local review-and-fix rounds for this remediation task.
- Round 1: `8df5867b710405dc9794be3874511328fd791183`.
  The reviewer found a remaining script-target injection path in pager
  restoration and a regression when both arrow features claimed an image.
  Both findings were accepted. Restoration is now limited to image targets,
  and document arrows take ownership without saving the pager's generated SVG.
  New tests cover real loopback script execution, combined feature toggles
  and supported image inputs. A second candidate requires review.
- Round 2: `c317f162fbc04ab73c6cae2e509f521a3ba91ed6`.
  A fresh GPT-6.1 Sol High reviewer found no actionable findings in the
  complete task diff. The reviewer also confirmed the DBLP XML API's numeric
  entity format, distinct from the full dump. Source files remained unchanged.
  Two of three rounds are used. Ledger-only commit `1811cda` recorded this review.
- GitHub analysis of PR #103 at `1811cda` reported zero Python findings and
  ten JavaScript/TypeScript hostname warnings, confirming that alerts 1–3
  and 14 were absent. The runtime escaping rewrite still was not recognized
  by CodeQL. Host patterns are now regex literals with visibly escaped dots;
  regression coverage includes all 19 providers. This code change needs the
  third completion review after remote verification.
- Round 3 candidate: `0bf6104c4329c881a79d461e8271f380b929b014`.
  See PR #103 for the final fresh GPT-6.1 Sol High review outcome. This ledger
  update changes documentation only. No fourth round is permitted for this task.
