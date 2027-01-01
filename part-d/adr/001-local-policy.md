# ADR 001 · Use local history tables for both search and play

**Accepted in the implementation. Retrospective record.**

Two worlds may require opposite actions while looking identical to one guide. Optimizing each world independently gives a useful keeper bound but can produce an instruction that a guide cannot follow.

**Decision.** In a fixed mode, index an action by seat, observation prefix, own completed choices and received symbol. Assign each reachable key once across all worlds. Preserve coordinate order by world ID. Reject policies that fracture in any case. Keep a canonical witness per vector and use exact integer arithmetic for the lottery and dual bound.

**Cost and review.** Exhaustive search can grow quickly. The keeper can inspect more than a guide. Compare the disputed shared Iris key in [the vertex fixture](../../evidence/vertex.json) and the independent [checker](../../scripts/checker.cjs). A new observation rule requires reviewing both the history key and the checker's information classes, including the assumptions behind pruning.

Implementation: [logic](../../src/logic.ts), [theatre](../../src/theatre.ts), [lottery](../../src/lottery.ts).
