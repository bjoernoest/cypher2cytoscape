/**
 * The demo's queries, run the way the page runs them: graph.rl opened by the
 * Relate WASM engine, rows merged by cy.loadCypher into a headless Cytoscape.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import * as relate from "@relate/relate-wasm";
import cytoscape from "cytoscape";
import cypher from "cytoscape-cypher";
import { openBundle } from "../relate-db.js";
import { EXAMPLES, EXPAND } from "../queries.js";

const require = createRequire(import.meta.url);
relate.initSync({ module: readFileSync(require.resolve("@relate/relate-wasm/relate_bg.wasm")) });
cytoscape.use(cypher);

const bundle = readFileSync(new URL("../graph.rl", import.meta.url));
const db = openBundle(relate, new Uint8Array(bundle));
const fresh = () => cytoscape({ headless: true });

test("graph.rl opens in the browser build and holds the seed", () => {
  const { rows } = db.query("MATCH (n) WITH count(n) AS n MATCH ()-[r]->() RETURN n, count(r) AS r");
  assert.deepEqual(rows[0], { n: 42, r: 75 });
});

for (const ex of EXAMPLES) {
  test(`example loads: ${ex.title}`, () => {
    const cy = fresh();
    const { stats } = cy.loadCypher(db.query(ex.query).rows);
    if (ex.query.includes("RETURN r")) {
      assert.equal(cy.edges().length, 0, "relationships alone are dropped by default");
      assert.ok(stats.danglingEdges > 0);
    } else {
      assert.ok(cy.nodes().length > 0 && cy.edges().length > 0);
      assert.equal(stats.danglingEdges, 0);
    }
  });
}

test("the first example draws Germany and its nine neighbours", () => {
  const cy = fresh();
  cy.loadCypher(db.query(EXAMPLES[0].query).rows);
  assert.equal(cy.nodes(".Country").length, 10);
});

test("double-click expansion merges into what is on screen", () => {
  const cy = fresh();
  cy.loadCypher(db.query(EXAMPLES[0].query).rows);
  const before = cy.elements().length;
  const austria = cy.nodes().filter((n) => n.data("iso") === "AT");
  const { stats } = cy.loadCypher(db.query(EXPAND, { id: Number(austria.id()) }).rows);
  assert.ok(stats.alreadyPresent > 0);
  assert.ok(cy.elements().length > before);
  assert.ok(cy.nodes().some((n) => n.data("name") === "Hungary"));
});

test("borders-only resolves against countries already on screen", () => {
  const cy = fresh();
  cy.loadCypher(db.query("MATCH (c:Country) RETURN c").rows);
  const borders = EXAMPLES.find((e) => e.query.includes("RETURN r")).query;
  const { stats } = cy.loadCypher(db.query(borders).rows);
  assert.equal(stats.danglingEdges, 0);
  assert.equal(cy.edges().length, 30);
});

test("a stubbed endpoint is filled in by a later expansion", () => {
  const cy = fresh();
  const borders = EXAMPLES.find((e) => e.query.includes("RETURN r")).query;
  const first = cy.loadCypher(db.query(borders).rows, { danglingEdges: "stub" });
  assert.equal(first.stats.danglingEdges, 30);
  assert.equal(cy.nodes(".stub").length, 16);
  const stub = cy.nodes(".stub")[0];
  cy.loadCypher(db.query(EXPAND, { id: Number(stub.id()) }).rows);
  assert.equal(cy.getElementById(stub.id()).hasClass("Country"), true);
});

test("engine errors are raised, not returned as empty rows", () => {
  assert.throws(() => db.query("MATCH (n RETURN n"));
});
