# Individual engineering record

This board is reconstructed from the repository and saved observations. It does not assert earlier planning dates, human approvals or time spent.

| ID and outcome | Acceptance check | Dependency | Review and status |
|---|---|---|---|
| A1 · Residents can check the bound | Replay support and enumerate omitted safe vectors. Reject an altered certificate. | Validated atlas and local histories | [Tidal checks](../evidence/tidal/overview.json) · verified on supplied data |
| B1 · A guide can act privately | A partner seal leaves the guide view unchanged. Equal histories match, a changed cue differs. | Per-seat projections and authenticated profiles | [Paired captures](../evidence/performance/paired-browser.json) · verified on selected executions |
| B2 · A returning guide can recover | Reuse the original key, recover one acceptance and preserve a frozen view. | IndexedDB, receipts and replay cursor | [Recovery](../evidence/performance/recovery.json), [acknowledgement](../evidence/performance/acknowledgement.json) · verified |
| C1 · A duplicate cannot resolve a second pair | Simultaneous openings serialize. Duplicate finish gives one pair. Rollback leaves no partial decision. | PostgreSQL migration, two replicas | [17 checks](../evidence/distributed/postgres.json) · verified in the local audit |
| C2 · A release must preserve seat boundaries | Image passes authenticated pairing, projections and required scan before publication. | C1, workers, GitHub Actions | Business gate passed. Scan step failed. Release blocked |
| D1 · Reviewer can challenge a number | Save a prediction before the run, identify first difference and show a witness. | Examiner case | Awaiting live case |
| D2 · Reader can use the requested interface and rule | Fresh branch, focused checks before and after, old published view unchanged. | Examiner specification and pinned old record | Awaiting live specification |
| D3 · Guides recover after an interruption | Record two explanations, distinguish them, reconcile records and show three final views. | Examiner interruption | Awaiting live incident |

**Definition of done.** Link the requirement to the source revision, expected behavior, focused check, observed result and saved evidence. Review privacy and historical compatibility. A release also requires all checks, an immutable digest and environment approval. Record unresolved failures explicitly.

## Release trace for C2

The [private Actions run](https://github.com/Susheer-hehe/lucid-fswd-final/actions/runs/53127784190) used revision `074131ed1b70f7dda2379cd05b092c5edb3d5e8f`. The runner exported image manifest `sha256:1c670fc85fa09ad6bff31e5011433b8c8d50b9ce99bf0ab5e03ada5d699ae930`. Docker Compose started on Ubuntu and the gate recorded dive `gate-1798800617813` at version 3. The Trivy step failed. No registry publication, promotion or approved release is claimed. This is a blocked release trace. A successful release trace remains open. See [job steps](evidence/github-run.json) and [selected runner output](evidence/runner.txt). This run predates the later local PostgreSQL audit.

## Self-review and significant AI assistance

These are AI-assisted engineering checks. The student must supply any personal review or live decision actually made.

| Claim examined | Assistance and review | Recorded technical decision |
|---|---|---|
| Reordering world coordinates is harmless | AI inspected the starter score-vector deduplication. Independent enumeration checks the supplied cases in [Part A tests](../tests/part-a.test.cjs). | Preserve world identity and canonical table ordering. |
| A reversed array proves browser recovery | AI identified that selecting the maximum in a test bypassed the browser. The replacement exercise disabled fallback polling and delivered real stream records in reverse. [Three clients](../evidence/performance/reordered.json) each reached version 8. | Keep the browser-level replay check. |
| A question mark explains a lost message | The reader said the original marker could mean delay, loss or no send. After the revised wording the reader understood that a bit was chosen but unknown. [Part B report](../Part-B.pdf). | Keep explicit lost-message text and separate no-message wording. |
| The database should have only eight effects | AI wrote and reran the PostgreSQL harness. The initial count included extra correction sequences. The corrected check requires eight rows in each interpretation. | Preserve the distinction between an original decision and a later interpretation. |
| A working business rehearsal authorizes release | AI reviewed the actual job steps and gate record. The scan step failed. | Keep promotion blocked and inspect scan evidence before retrying. |

**Live review to append.** Reviewer, actual change, risk, before/after evidence, AI suggestion accepted or rejected with reasons, residual uncertainty and examiner ruling belong in the completed appeal bundle.
