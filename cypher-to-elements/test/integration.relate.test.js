/**
 * Against the real Relate engine (WebAssembly build, run in Node).
 *
 * The unit tests use hand-written Relate shapes; this checks them against what
 * the engine actually returns, which is how the start_node/end_node spelling
 * and the node-0 / relationship-0 id collision were found.
 *
 * Skipped if @relate/relate-wasm is not installed: `npm i -D @relate/relate-wasm`.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { cypherToElements } from "../cypher-to-elements.js";

let relate = null;
try {
  relate = await import("@relate/relate-wasm");
  const require = createRequire(import.meta.url);
  const wasm = readFileSync(require.resolve("@relate/relate-wasm/relate_bg.wasm"));
  relate.initSync({ module: wasm });
} catch {
  relate = null;
}
const skip = relate ? false : "@relate/relate-wasm is not installed";

let cytoscape = null;
try {
  ({ default: cytoscape } = await import("cytoscape"));
} catch { /* the Cytoscape check below is skipped */ }

function openDb() {
  const db = new relate.RelateDb();
  db.execute(
    "CREATE (a:Person {name:'Ada'})-[:KNOWS {since: 2020}]->(b:Person {name:'Bob'})" +
    "-[:LIVES_IN]->(c:City {name:'Oslo'}), (a)-[:LIVES_IN]->(c)",
    null
  );
  return {
    rows(query) {
      const out = JSON.parse(db.execute(query, null));
      if (out.error) throw new Error(out.error);
      return out.rows;
    },
  };
}

test("node-and-relationship rows convert with every edge kept", { skip }, () => {
  const db = openDb();
  const { elements, stats } = cypherToElements(db.rows("MATCH (a)-[r]->(b) RETURN a, r, b"));
  assert.equal(elements.nodes.length, 3);
  assert.equal(elements.edges.length, 3);
  assert.equal(stats.danglingEdges, 0);
  const knows = elements.edges.find((e) => e.data.type === "KNOWS");
  assert.equal(knows.data.since, 2020);
  assert.equal(knows.data.id.startsWith("rel:"), true);
});

test("variable-length paths (flat arrays) expand", { skip }, () => {
  const db = openDb();
  const { elements } = cypherToElements(db.rows("MATCH p=(:Person {name:'Ada'})-[*]->(:City) RETURN p"));
  assert.equal(elements.nodes.length, 3);
  assert.equal(elements.edges.length, 3);
});

test("relationships alone are reported dangling, not lost silently", { skip }, () => {
  const db = openDb();
  const { stats } = cypherToElements(db.rows("MATCH ()-[r]->() RETURN r"));
  assert.equal(stats.danglingEdges, 3);
});

test("Cytoscape accepts what Relate returns", { skip: skip || (!cytoscape && "cytoscape is not installed") }, () => {
  const db = openDb();
  const { elements } = cypherToElements(db.rows("MATCH (a)-[r]->(b) RETURN a, r, b"));
  const cy = cytoscape({ headless: true, elements });
  assert.equal(cy.nodes().length, 3);
  assert.equal(cy.edges().length, 3);
});
