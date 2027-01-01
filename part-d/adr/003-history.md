# ADR 003 · Preserve the original dive and version later interpretations

**Accepted in the implementation. Retrospective record.**

Editing the original tile in place would prevent the audience from reproducing an earlier ruling. A correction can also change the miss state beyond its edited interval.

**Decision.** Keep the original journal, draw and revision. Append corrections with a half-open beat interval and atlas sequence. For each beat apply the latest covering correction up to the requested sequence, then replay from beat one. Use a separate job for a new optimum. Distinguish derived effects by dive, decision version, interpretation and kind.

**Cost and review.** Additional interpretations require more storage and computation. Duplicates are expected in delivery. Read contiguous versions for the requested interpretation. The [PostgreSQL audit](../../evidence/distributed/postgres.json) records 8 outbox rows per sequence for 0, 1 and 2 and a rejected deletion. This count alone cannot establish consumer completion. The original scoring code must remain available if the examiner changes the rules.

Implementation: [archive](../../src/archive.ts), [worker](../../src/worker.ts), [upgrade](../../ops/upgrade.sql).
