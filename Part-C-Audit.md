# Part C · Distributed Theatre

This is a timed implementation handoff. Complete means exercised with evidence. Partial means code or configuration is present but some required behavior or verification remains outstanding. No load figures or recovery outcomes have been inferred.

| Requirement | Status | Implementation and evidence |
|---|---|---|
| 1. Nest, authorization and API | Partial | src/main.ts, dive.ts, auth.ts, /docs and /docs-json, ops/Lucid.postman_collection.json. Existing role tests in tests/curtain.test.cjs. Action payload checks added. Swagger DTO field detail and Postman execution still need review. |
| 2. Transactional journal | Partial | src/store.ts, migration.ts, ops/schema.sql and upgrade.sql. Prior two-server race in evidence/performance/access.json. New receipt, constraints and migrations require integration confirmation. |
| 3. Independent concurrent histories | Partial | scripts/histories.cjs captures two opening attempts, competing seats, cancelled response body, retry, stale beat and last-pair race. scripts/linear.cjs independently models rehearsal responses, real-time order and prefix rejection. No completed checker verdict claimed. |
| 4. Archive | Partial | src/archive.ts, ops/upgrade.sql, scripts/appeal.cjs. Keeper-only corrections and provenance with full rescoring. API supports parent references and separate search. No dedicated correction UI or verified historical replay yet. |
| 5. Outbox and consumers | Partial | src/store.ts, worker.ts, mail.ts, ops/incident.sh. Two workers, descending sequence processing, pending claims, quarantine, crash hooks and reconciliation. Contiguous bulletin reads implemented. Full gap classification and fault evidence outstanding. |
| 6. Optimization | Partial | src/archive.ts, scripts/fence.cjs. Two active leases and 32 outstanding jobs, pinned first-beat partitions, checkpoint witnesses and compare-and-set fencing. Lease rejection demonstration pending. |
| 7. Deployment and sessions | Partial | compose.yaml, Dockerfile, ops/nginx.conf, src/auth.ts, main.ts, store.ts, web/feed.js. Prior SSE evidence in evidence/performance/reordered.json. Renew, revocation and cache added. Cross-replica validation of new session/cache behavior pending. |
| 8. Observability | Partial | src/trace.ts, metrics.ts, worker.ts, ops/board.json, alerts.yml, prometheus.yml. OpenTelemetry spans log IDs and durations, without choices. Live dashboard, correlation and alert verification pending. |
| 9. Load | Partial | scripts/workload.cjs. Seed 301, 100 warmups, 30 client slots, 300 choices, 100 retries, 100 history reads, 20 jobs, 20 deliberate conflicts and 940 live reads. P95 uses the specified successful nearest rank. No measured latency, error rate or recovery target claimed. |
| 10. Release | Partial | .github/workflows/release.yml and ops/release.sh, scripts/gate.cjs. Registry digest, SBOM, scan and staging/examination gates configured. Configure required reviewers in GitHub and separate release runners. Registry publication, rejected candidate and rollback remain unverified. |
| 11. Plans and recovery | Partial | ops/performance.sql and recover.sh prepare 10,000 synthetic decisions, isolated index comparison and restore to a new DB. Actual plans, empty-cache replay and resource trade-off measurements missing. |
| 12. Evidence | Partial | Existing 66 tests, Part-B-Audit.md, evidence/performance, README and Git history. Local Node tests passed before the timed cutoff. New distributed scenarios have no claimed measurements. |

## Engineering record and decisions

1. A per-dive PostgreSQL advisory transaction lock precedes the dive row lock. It serializes an absent row too. The transaction then checks the actor-scoped key and writes state, original projected receipt, journal and dispatch. Unique indexes guard seat per beat and version. Hash collisions may serialize unrelated dives. SQL.js uses a process-local queue only.
2. Archive sequence and valid beat are separate. A revision-scoped correction history is append-only. The latest covering sequence wins. Original records remain available. A projection key includes dive, decision, sequence and type. Sending is at least once. Durable unique inserts precede acknowledgement.
3. Cache keys include revision, dive, role, live or cut version, authoritative version and original sequence zero. Corrected reads bypass Redis. Reads still consult PostgreSQL for freshness. Version changes supersede older entries and TTL is 20 seconds. Guide stream cursors use private progress. Subscribe after snapshot progress and fetch a fresh authorized view on a higher cursor. Short access tokens last ten minutes and renewal lasts four hours. PostgreSQL stores shared session revocation.

Last-pair prediction before execution: either publication sees version seven and succeeds after both submissions, or it conflicts and requires a new keeper request. A guide may inspect both choices only after publication.

Board: Implemented — service, archive, worker and harness changes. In review — remote pipeline. Outstanding — distributed measurements, promotion approval, rollback and backup evidence. AI assistance included implementation, scripts, diagnostics and documentation. Reader feedback is preserved in Part-B.pdf. No independent manual approval or release is represented.
