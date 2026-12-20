import test from "node:test";
import assert from "node:assert/strict";
import cytoscape from "cytoscape";
import register from "../cytoscape-cypher.js";

cytoscape.use(register);

const node = (id, labels, properties = {}) => ({ elementId: id, labels, properties });
const rel = (id, type, start, end) => ({ elementId: id, type, properties: {}, startNodeElementId: start, endNodeElementId: end });
const mk = () => cytoscape({ headless: true });

const FULL = [{ a: node("n1", ["Gene"], { symbol: "G1" }), r: rel("r1", "ANNOTATED_TO", "n1", "n2"), b: node("n2", ["Term"], { name: "T" }) }];
const HALF = [{ r: rel("r2", "ANNOTATED_TO", "n1", "n3"), b: node("n3", ["Term"], { name: "U" }) }]; // n1 not returned

test("registers cy.loadCypher and adds elements with classes", () => {
  const cy = mk();
  const { added, stats } = cy.loadCypher(FULL);
  assert.equal(added.length, 3);
  assert.equal(cy.nodes(".Gene").length, 1);
  assert.equal(cy.edges(".ANNOTATED_TO").length, 1);
  assert.equal(stats.addedNodes, 2);
  assert.equal(stats.addedEdges, 1);
});

test("merges: loading the same rows twice adds nothing and does not throw", () => {
  const cy = mk();
  cy.loadCypher(FULL);
  const { added, stats } = cy.loadCypher(FULL);
  assert.equal(added.length, 0);
  assert.equal(cy.elements().length, 3);
  assert.equal(stats.alreadyPresent, 3);
});

test("an endpoint already in the graph makes the edge valid (neighbourhood expansion)", () => {
  const cy = mk();
  cy.loadCypher(FULL);
  const { stats } = cy.loadCypher(HALF);
  assert.equal(cy.edges().length, 2);
  assert.equal(cy.getElementById("r2").source().id(), "n1");
  assert.equal(stats.danglingEdges, 0);
  assert.equal(stats.resolvedInGraph, 1);
});

test("an endpoint that is nowhere: dropped by default and reported", () => {
  const cy = mk();
  const { stats } = cy.loadCypher(HALF);
  assert.equal(cy.edges().length, 0);
  assert.equal(cy.nodes().length, 1);
  assert.equal(stats.danglingEdges, 1);
  assert.deepEqual(stats.dangling[0].missing, ["n1"]);
});

test("stub mode synthesises the missing endpoint", () => {
  const cy = mk();
  const { stats } = cy.loadCypher(HALF, { danglingEdges: "stub" });
  assert.equal(cy.edges().length, 1);
  assert.equal(cy.nodes(".stub").length, 1);
  assert.equal(stats.stubNodes, 1);
});

test("stub mode adds no stub when the endpoint is already in the graph", () => {
  const cy = mk();
  cy.loadCypher(FULL);
  cy.loadCypher(HALF, { danglingEdges: "stub" });
  assert.equal(cy.nodes(".stub").length, 0);
  assert.equal(cy.edges().length, 2);
});

test("a stub becomes the real node when a later query returns it", () => {
  const cy = mk();
  cy.loadCypher(HALF, { danglingEdges: "stub" });
  cy.getElementById("n1").position({ x: 42, y: 7 });
  const { upgraded, stats } = cy.loadCypher(FULL);
  const n1 = cy.getElementById("n1");
  assert.equal(stats.upgradedStubs, 1);
  assert.equal(upgraded.length, 1);
  assert.equal(n1.data("stub"), undefined);
  assert.equal(n1.data("symbol"), "G1");
  assert.ok(n1.hasClass("Gene") && !n1.hasClass("stub"));
  assert.deepEqual(n1.position(), { x: 42, y: 7 });
  assert.equal(cy.edges().length, 2);
});

test("error mode throws only for what is truly missing", () => {
  const cy = mk();
  assert.throws(() => cy.loadCypher(HALF, { danglingEdges: "error" }), /neither returned nor in the graph/);
  assert.equal(cy.elements().length, 0, "nothing added on error");
  cy.loadCypher(FULL);
  assert.doesNotThrow(() => cy.loadCypher(HALF, { danglingEdges: "error" }));
});

test("replace clears first", () => {
  const cy = mk();
  cy.loadCypher(FULL);
  cy.loadCypher(HALF, { replace: true });
  assert.equal(cy.getElementById("n1").empty(), true);
});

test("runs a layout on the added elements only", () => {
  const cy = mk();
  cy.loadCypher(FULL);
  const before = cy.getElementById("n1").position();
  cy.loadCypher(HALF, { layout: { name: "grid" } });
  assert.deepEqual(cy.getElementById("n1").position(), before);
  assert.ok(cy.getElementById("n3").position());
});

test("converter options pass through", () => {
  const cy = mk();
  cy.loadCypher(FULL, { nodeId: (n) => n.properties.symbol ?? n.properties.name });
  assert.equal(cy.getElementById("G1").nonempty(), true);
  assert.equal(cy.getElementById("r1").source().id(), "G1");
});

test("rejects a bad danglingEdges value", () => {
  assert.throws(() => mk().loadCypher(FULL, { danglingEdges: "nope" }), TypeError);
});

test("nodeLabels and edgeTypes choose what is pulled onto the graph", () => {
  const cy = mk();
  const { stats } = cy.loadCypher(FULL, { nodeLabels: ["Gene"], danglingEdges: "error" });
  assert.equal(cy.nodes().length, 1);
  assert.equal(cy.edges().length, 0);
  assert.deepEqual(stats.filtered, { nodes: 1, edges: 1 });
  cy.loadCypher(FULL, { edgeTypes: ["SOMETHING_ELSE"] });
  assert.equal(cy.nodes().length, 2);
  assert.equal(cy.edges().length, 0);
});

// --- expansion -------------------------------------------------------------

import { expandQuery } from "../cytoscape-cypher.js";

test("expandQuery: elementId by default, filters as parameters", () => {
  const { query, params } = expandQuery("4:abc:7", { types: ["KNOWS"], labels: ["Person"] });
  assert.equal(query,
    "MATCH (n)-[r]-(m) WHERE elementId(n) = $id AND type(r) IN $types " +
    "AND any(l IN labels(m) WHERE l IN $labels) RETURN n, r, m LIMIT 100");
  assert.deepEqual(params, { id: "4:abc:7", types: ["KNOWS"], labels: ["Person"] });
});

test("expandQuery: numeric ids and LIMIT are written in as checked integers", () => {
  const { query, params } = expandQuery("12", { direction: "out", limit: 5 });
  assert.equal(query, "MATCH (n)-[r]->(m) WHERE id(n) = 12 RETURN n, r, m LIMIT 5");
  assert.deepEqual(params, {});
  assert.equal(expandQuery(3, { limit: null }).query.includes("LIMIT"), false);
  assert.throws(() => expandQuery("x; DROP", { idFunction: "id" }), /integer id/);
  assert.throws(() => expandQuery(1, { limit: 2.5 }), /limit/);
  assert.throws(() => expandQuery(1, { direction: "up" }), /direction/);
});

test("cy.expandCypher runs the query and merges the result", async () => {
  const cy = mk();
  cy.loadCypher(FULL);
  let seen;
  const run = async (query, params) => {
    seen = { query, params };
    return { records: [{ n: node("n1", ["Gene"]), r: rel("r9", "INTERACTS", "n1", "n9"), m: node("n9", ["Gene"]) }] };
  };
  const { stats } = await cy.expandCypher(cy.getElementById("n1"), run, { types: ["INTERACTS"] });
  assert.equal(seen.params.id, "n1");
  assert.deepEqual(seen.params.types, ["INTERACTS"]);
  assert.equal(stats.addedNodes, 1);
  assert.equal(cy.getElementById("r9").target().id(), "n9");
  await assert.rejects(cy.expandCypher("n1", () => 42), /run\(\) must return/);
});
