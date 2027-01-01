// Run in an isolated DB with workers stopped and a single queued analysis.
require("reflect-metadata");
const { db, init, cache } = require("../dist/store"),
  { claim, advance } = require("../dist/archive"),
  assert = require("node:assert/strict");
(async () => {
  await init();
  try {
    const former = await claim("former");
    assert(former);
    await db.query(
      "update analysis set lease=now()-interval '1 second' where id=$1",
      [former.id],
    );
    const current = await claim("replacement");
    assert.equal(current.id, former.id);
    assert(current.fence > former.fence);
    const stale = await advance(former),
      accepted = await advance(current);
    assert(!stale && accepted);
    console.log(
      JSON.stringify({
        id: current.id,
        former: former.fence,
        replacement: current.fence,
        stale,
        accepted,
      }),
    );
  } finally {
    await db.destroy();
    if (cache?.isOpen) cache.destroy();
  }
})();
