/**
 * A thin read-only handle over a Relate `.rl` bundle, shared by the page and
 * the tests. The engine module is passed in, so the page can load it from a CDN
 * and Node from node_modules.
 *
 * Relate reports engine errors inside the result envelope instead of throwing;
 * they are raised here so a Cypher typo fails loudly rather than returning
 * zero rows.
 */
export function openBundle(relate, bytes) {
  let db;
  try {
    db = relate.RelateDb.openBundle(bytes);
  } catch (err) {
    const text = String(err?.message ?? err);
    if (text.includes("republish the bundle")) {
      throw new Error(
        "This .rl file has a Parquet checkpoint, which the browser build cannot " +
        "read. Republish it with `relate clone --to-snapshot-format json in.rl out.rl`."
      );
    }
    throw err;
  }

  return {
    /** Run one read query; returns the rows. */
    query(cypher, params) {
      const out = JSON.parse(db.execute(cypher, params ? JSON.stringify(params) : null));
      if (out.error) throw new Error(out.error);
      return { rows: out.rows, ms: out.elapsed_ms };
    },
    close() {
      db.free?.();
    },
  };
}
