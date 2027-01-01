# ADR 002 · Seal a seat independently of the journal cursor

**Accepted in the implementation. Retrospective record.**

Two guides can act on the same opening. Requiring a current keeper version on every choice would make the second guide stale and reveal progress by the other seat.

**Decision.** Authenticate the actor, validate the beat, and serialize writes within a dive using a PostgreSQL transaction advisory lock followed by a row lock. A unique seat/beat index supplements the domain check. Store the state, decision snapshot, original response receipt and outbox row in one transaction. Resolve the pair on the second acceptance. Return the previously committed receipt on an identical retry.

**Cost and review.** Writes on the same dive wait. Advisory hash collisions can also briefly delay unrelated dives. A guide's cursor tracks completed pairs and their own seal. A new request key is never a substitute for checking a missing acknowledgement. See [the database audit](../../evidence/distributed/postgres.json) for blocked locks, rollback and post-restart replay, and [the privacy fixture](../../evidence/performance/access.json) for a concurrent duplicate.

Implementation: [store](../../src/store.ts), [domain](../../src/dive.ts), [constraints](../../ops/upgrade.sql).
