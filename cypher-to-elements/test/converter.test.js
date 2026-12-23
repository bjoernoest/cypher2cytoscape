import test from "node:test";
import assert from "node:assert/strict";
import {
  cypherToElements, coerce, isNodeLike, isRelationshipLike, isPathLike,
} from "../cypher-to-elements.js";

// --- fixtures ------------------------------------------------------------
// neo4j-driver shape: Integer identities, start/end as Integers.
const int = (n) => ({ low: n, high: 0 });

const n4jNode = (id, labels, properties) => ({
  identity: int(id), labels, properties, elementId: `4:db:${id}`,
});
const n4jRel = (id, type, start, end, properties = {}) => ({
  identity: int(id), type, start: int(start), end: int(end), properties,
  elementId: `5:db:${id}`,
  startNodeElementId: `4:db:${start}`, endNodeElementId: `4:db:${end}`,
});
// neo4j-driver Record
const record = (obj) => ({
  keys: Object.keys(obj),
  get: (k) => obj[k],
  toObject: () => obj,
});
// Relate / plain shape: string ids, no Integer wrappers.
const plainNode = (id, labels, properties) => ({
  elementId: id, labels, properties,
});
const plainRel = (id, type, start, end, properties = {}) => ({
  elementId: id, type, properties,
  startNodeElementId: start, endNodeElementId: end,
});

const gene = n4jNode(1, ["Gene"], { symbol: "BRCA1", ensembl_id: "ENSG001" });
const term = n4jNode(2, ["Term", "BiologicalProcess"], { go_id: "GO:0006281", name: "DNA repair" });
const ann = n4jRel(10, "ANNOTATED_TO", 1, 2, { evidence: "IDA" });

// --- shape detection -----------------------------------------------------

test("recognises driver and plain shapes alike", () => {
  assert.ok(isNodeLike(gene));
  assert.ok(isNodeLike(plainNode("g1", ["Gene"], {})));
  assert.ok(isRelationshipLike(ann));
  assert.ok(isRelationshipLike(plainRel("r1", "X", "a", "b")));
  assert.ok(isPathLike({ segments: [] }));
  assert.ok(isPathLike({ start: gene, relationships: [ann], end: term }));
});

test("does not mistake ordinary data for graph entities", () => {
  assert.ok(!isNodeLike({ labels: ["a"] }));                 // no properties
  assert.ok(!isNodeLike({ properties: {}, labels: "Gene" })); // labels not array
  assert.ok(!isRelationshipLike({ type: "x", properties: {} })); // no endpoints
  assert.ok(!isNodeLike("Gene"));
  assert.ok(!isNodeLike(null));
});

// --- core conversion -----------------------------------------------------

test("converts nodes and a relationship", () => {
  const { elements, stats } = cypherToElements([record({ g: gene, t: term, r: ann })]);
  assert.equal(elements.nodes.length, 2);
  assert.equal(elements.edges.length, 1);
  const edge = elements.edges[0];
  assert.equal(edge.data.source, "4:db:1");
  assert.equal(edge.data.target, "4:db:2");
  assert.equal(edge.data.type, "ANNOTATED_TO");
  assert.equal(edge.data.evidence, "IDA");
  assert.equal(stats.danglingEdges, 0);
});

test("deduplicates nodes repeated across rows", () => {
  const rows = [
    record({ a: gene, b: term }),
    record({ a: gene, b: term }),
    record({ a: gene }),
  ];
  const { elements, stats } = cypherToElements(rows);
  assert.equal(elements.nodes.length, 2);
  assert.equal(stats.duplicateNodes, 3);
  assert.equal(stats.rows, 3);
});

test("labels become classes, sanitised", () => {
  const odd = n4jNode(3, ["Gene Product", "GO:Term"], { name: "x" });
  const { elements } = cypherToElements([record({ n: odd })]);
  assert.equal(elements.nodes[0].classes, "Gene_Product GO_Term");
});

test("derives a display label, falling back to the id", () => {
  const { elements } = cypherToElements([record({ g: gene, t: term })]);
  const byId = Object.fromEntries(elements.nodes.map((n) => [n.data.id, n.data.label]));
  assert.equal(byId["4:db:1"], "BRCA1");          // from `symbol`
  assert.equal(byId["4:db:2"], "DNA repair");     // from `name`
  const bare = n4jNode(9, ["Thing"], {});
  const { elements: e2 } = cypherToElements([record({ n: bare })]);
  assert.equal(e2.nodes[0].data.label, "4:db:9");
});

// --- dangling edges ------------------------------------------------------

test("drops dangling edges by default and reports them", () => {
  const { elements, stats } = cypherToElements([record({ r: ann, g: gene })]);
  assert.equal(elements.edges.length, 0);
  assert.equal(stats.danglingEdges, 1);
  assert.deepEqual(stats.dangling[0].missing, ["4:db:2"]);
});

test("stub mode synthesises the missing endpoint", () => {
  const { elements, stats } = cypherToElements(
    [record({ r: ann, g: gene })], { danglingEdges: "stub" }
  );
  assert.equal(elements.edges.length, 1);
  assert.equal(stats.stubNodes, 1);
  const stub = elements.nodes.find((n) => n.data.stub);
  assert.equal(stub.data.id, "4:db:2");
  assert.equal(stub.classes, "stub");
  assert.equal(elements.edges[0].data.source, "4:db:1");
  assert.equal(elements.edges[0].data.target, "4:db:2");
});

test("error mode names the offending relationships", () => {
  assert.throws(
    () => cypherToElements([record({ r: ann })], { danglingEdges: "error" }),
    /reference nodes that were not returned/
  );
});

test("rejects an unknown danglingEdges mode", () => {
  assert.throws(() => cypherToElements([], { danglingEdges: "ignore" }), TypeError);
});

test("an endpoint arriving in a later row is not dangling", () => {
  const { elements, stats } = cypherToElements([
    record({ r: ann, g: gene }),
    record({ t: term }),
  ]);
  assert.equal(elements.edges.length, 1);
  assert.equal(stats.danglingEdges, 0);
});

// --- paths ---------------------------------------------------------------

test("expands a path given as segments", () => {
  const path = { segments: [{ start: gene, relationship: ann, end: term }] };
  const { elements } = cypherToElements([record({ p: path })]);
  assert.equal(elements.nodes.length, 2);
  assert.equal(elements.edges.length, 1);
});

test("expands a path given as start/relationships/end", () => {
  const path = { start: gene, relationships: [ann], end: term };
  const { elements } = cypherToElements([record({ p: path })]);
  assert.equal(elements.nodes.length, 2);
  assert.equal(elements.edges.length, 1);
});

test("finds entities nested in collect() output", () => {
  const row = record({ bundle: { genes: [gene, term], links: [[ann]] } });
  const { elements } = cypherToElements([row]);
  assert.equal(elements.nodes.length, 2);
  assert.equal(elements.edges.length, 1);
});

// --- ids -----------------------------------------------------------------

test("custom nodeId still resolves relationship endpoints", () => {
  const { elements, stats } = cypherToElements(
    [record({ g: gene, t: term, r: ann })],
    { nodeId: (n) => n.properties.ensembl_id ?? n.properties.go_id }
  );
  assert.equal(stats.danglingEdges, 0);
  const ids = elements.nodes.map((n) => n.data.id).sort();
  assert.deepEqual(ids, ["ENSG001", "GO:0006281"]);
  assert.equal(elements.edges[0].data.source, "ENSG001");
  assert.equal(elements.edges[0].data.target, "GO:0006281");
});

test("parallel relationships are kept, self-loops too", () => {
  const second = n4jRel(11, "ANNOTATED_TO", 1, 2, { evidence: "IEA" });
  const loop = n4jRel(12, "INTERACTS_WITH", 1, 1, {});
  const { elements } = cypherToElements([record({ g: gene, t: term, a: ann, b: second, c: loop })]);
  assert.equal(elements.edges.length, 3);
  assert.equal(new Set(elements.edges.map((e) => e.data.id)).size, 3);
});

test("a repeated relationship is counted once", () => {
  const { elements, stats } = cypherToElements([
    record({ g: gene, t: term, r: ann }),
    record({ g: gene, t: term, r: ann }),
  ]);
  assert.equal(elements.edges.length, 1);
  assert.equal(stats.duplicateEdges, 1);
});

// --- properties ----------------------------------------------------------

test("properties can be filtered or dropped", () => {
  const only = cypherToElements([record({ g: gene })], { properties: ["symbol"] });
  assert.equal(only.elements.nodes[0].data.symbol, "BRCA1");
  assert.equal(only.elements.nodes[0].data.ensembl_id, undefined);

  const none = cypherToElements([record({ g: gene })], { properties: false });
  assert.equal(none.elements.nodes[0].data.symbol, undefined);
  assert.equal(none.elements.nodes[0].data.id, "4:db:1");   // id always kept
});

test("coerce unwraps driver integers and protects precision", () => {
  assert.equal(coerce(int(42)), 42);
  assert.equal(coerce({ low: 0, high: 2097152 }), "9007199254740992"); // > 2^53
  assert.equal(coerce(123n), 123);
  assert.equal(coerce(2n ** 70n), "1180591620717411303424");
  assert.deepEqual(coerce([int(1), int(2)]), [1, 2]);
  assert.equal(coerce(null), null);
  assert.equal(coerce("plain"), "plain");
});

test("integer-valued properties are unwrapped in element data", () => {
  const n = n4jNode(4, ["Gene"], { name: "x", degree: int(17) });
  const { elements } = cypherToElements([record({ n })]);
  assert.equal(elements.nodes[0].data.degree, 17);
});

// --- row shapes ----------------------------------------------------------

test("accepts records, plain objects and arrays as rows", () => {
  for (const row of [record({ g: gene }), { g: gene }, [gene]]) {
    const { elements } = cypherToElements([row]);
    assert.equal(elements.nodes.length, 1, JSON.stringify(row).slice(0, 40));
  }
});

test("handles Relate-style string ids with no Integer wrappers", () => {
  const rows = [{
    a: plainNode("g1", ["Gene"], { symbol: "TP53" }),
    b: plainNode("t1", ["Term"], { name: "apoptosis" }),
    r: plainRel("r1", "ANNOTATED_TO", "g1", "t1", { evidence: "IMP" }),
  }];
  const { elements, stats } = cypherToElements(rows);
  assert.equal(stats.danglingEdges, 0);
  assert.equal(elements.edges[0].data.source, "g1");
  assert.equal(elements.nodes[0].data.label, "TP53");
});

test("empty input yields empty elements", () => {
  const { elements, stats } = cypherToElements([]);
  assert.deepEqual(elements, { nodes: [], edges: [] });
  assert.equal(stats.rows, 0);
});

test("survives a self-referencing row object", () => {
  const row = { g: gene };
  row.self = row;
  assert.equal(cypherToElements([row]).elements.nodes.length, 1);
});

// --- Relate's own wire shapes -------------------------------------------

test("handles Relate CLI-style {id, kind} entities", () => {
  const rows = [{
    a: { id: 0, kind: "node", labels: ["Person"], properties: { name: "Alice" } },
    b: { id: 1, kind: "node", labels: ["Person"], properties: { name: "Bob" } },
    r: { id: 7, kind: "relationship", type: "KNOWS",
         startNodeId: 0, endNodeId: 1, properties: { since: 2020 } },
  }];
  const { elements, stats } = cypherToElements(rows);
  assert.equal(stats.danglingEdges, 0);
  assert.equal(elements.nodes.length, 2);
  assert.equal(elements.edges[0].data.source, "0");
  assert.equal(elements.edges[0].data.target, "1");
  assert.equal(elements.edges[0].data.since, 2020);
  assert.equal(elements.edges[0].data.id, "rel:7");
});

test("stub mode counts every edge to a missing node, not just the first", () => {
  const r = (id, a, b) => ({ id, type: "X", startNodeId: a, endNodeId: b, properties: {} });
  const { elements, stats } = cypherToElements(
    [{ r: r(1, 10, 11) }, { r: r(2, 10, 12) }, { r: r(3, 11, 12) }],
    { danglingEdges: "stub" });
  assert.equal(stats.danglingEdges, 3);
  assert.equal(stats.stubNodes, 3);
  assert.equal(elements.edges.length, 3);
});

test("handles Relate WASM entities: start_node/end_node, flat-array paths", () => {
  const ada = { kind: "node", id: 0, labels: ["Person"], properties: { name: "Ada" } };
  const bob = { kind: "node", id: 1, labels: ["Person"], properties: { name: "Bob" } };
  const knows = { kind: "relationship", id: 0, type: "KNOWS",
                  start_node: 0, end_node: 1, properties: { since: 2020 } };
  for (const rows of [[{ a: ada, r: knows, b: bob }], [{ p: [ada, knows, bob] }]]) {
    const { elements, stats } = cypherToElements(rows);
    assert.equal(stats.danglingEdges, 0);
    assert.equal(elements.edges.length, 1);
    const e = elements.edges[0].data;
    assert.deepEqual([e.id, e.source, e.target], ["rel:0", "0", "1"]);
  }
});

test("handles the Relate Node client: startElementId/endElementId", () => {
  const a = { kind: "node", elementId: "4:rl-id:n16", id: 16, labels: ["City"], properties: { name: "Berlin" } };
  const b = { kind: "node", elementId: "4:rl-id:n0", id: 0, labels: ["Country"], properties: { name: "Germany" } };
  const r = { kind: "relationship", elementId: "5:rl-id:r0", id: 0, type: "CAPITAL_OF",
              startElementId: "4:rl-id:n16", endElementId: "4:rl-id:n0",
              startId: 16, endId: 0, properties: {} };
  const { elements, stats } = cypherToElements([{ a, r, b }]);
  assert.equal(stats.danglingEdges, 0);
  const e = elements.edges[0].data;
  assert.deepEqual([e.id, e.source, e.target], ["5:rl-id:r0", "4:rl-id:n16", "4:rl-id:n0"]);
});

test("numeric relationship ids never collide with node ids", () => {
  const n = (id) => ({ id, labels: ["N"], properties: {} });
  const r = { id: 0, type: "SELF", startNodeId: 0, endNodeId: 0, properties: {} };
  const { elements } = cypherToElements([{ a: n(0), r }]);
  const ids = [...elements.nodes, ...elements.edges].map((x) => x.data.id);
  assert.equal(new Set(ids).size, ids.length);
  // Custom prefix, and string ids untouched.
  assert.equal(
    cypherToElements([{ a: n(0), r }], { numericEdgePrefix: "e" }).elements.edges[0].data.id,
    "e0");
});

test("handles Query-API elementId entities", () => {
  const rows = [{
    a: { elementId: "4:rl-id:n0", labels: ["City"], properties: { name: "Oslo" } },
    b: { elementId: "4:rl-id:n1", labels: ["City"], properties: { name: "Bergen" } },
    r: { elementId: "5:rl-id:r0", type: "ROAD_TO", properties: {},
         startNodeElementId: "4:rl-id:n0", endNodeElementId: "4:rl-id:n1" },
  }];
  const { elements, stats } = cypherToElements(rows);
  assert.equal(stats.danglingEdges, 0);
  assert.equal(elements.edges[0].data.source, "4:rl-id:n0");
});

// --- choosing which nodes and edges to keep --------------------------------

{
  const n = (id, label) => ({ id, labels: [label], properties: { name: `${label}${id}` } });
  const r = (id, type, a, b) => ({ id, type, startNodeId: a, endNodeId: b, properties: {} });
  const rows = [
    { a: n(1, "Country"), r: r(10, "BORDERS", 1, 2), b: n(2, "Country") },
    { a: n(3, "City"), r: r(11, "CAPITAL_OF", 3, 1), b: n(1, "Country") },
    { a: n(4, "River"), r: r(12, "FLOWS_THROUGH", 4, 2), b: n(2, "Country") },
  ];

  test("nodeLabels keeps only those labels, and their edges go quietly", () => {
    const { elements, stats } = cypherToElements(rows, { nodeLabels: ["Country"], danglingEdges: "error" });
    assert.deepEqual(elements.nodes.map((x) => x.data.id).sort(), ["1", "2"]);
    assert.deepEqual(elements.edges.map((x) => x.data.type), ["BORDERS"]);
    assert.deepEqual(stats.filtered, { nodes: 2, edges: 2 });
    assert.equal(stats.danglingEdges, 0);
  });

  test("edgeTypes keeps only those relationship types", () => {
    const { elements, stats } = cypherToElements(rows, { edgeTypes: ["CAPITAL_OF", "BORDERS"] });
    assert.deepEqual(elements.edges.map((x) => x.data.type).sort(), ["BORDERS", "CAPITAL_OF"]);
    assert.equal(elements.nodes.length, 4, "nodes are kept; only the edge is left out");
    assert.equal(stats.filtered.edges, 1);
  });

  test("filters accept predicates", () => {
    const { elements } = cypherToElements(rows, {
      nodeLabels: (node) => node.properties.name !== "Country2",
      edgeTypes: (rel) => rel.type !== "CAPITAL_OF",
    });
    assert.equal(elements.nodes.some((x) => x.data.id === "2"), false);
    assert.equal(elements.edges.length, 0);
  });

  test("a bad filter is refused", () => {
    assert.throws(() => cypherToElements(rows, { nodeLabels: "Country" }), /nodeLabels/);
  });
}

// --- properties named like structural keys --------------------------------

{
  // A business key called "id" is ordinary -- gnninspect's Prediction nodes
  // carry one -- and it used to replace the element id, which left every
  // relationship pointing at an id no node had. Cytoscape throws on that.
  const relateRows = [{
    p: { kind: "node", id: 736, labels: ["Prediction"],
         properties: { id: "p_abc123", score: 0.97 } },
    r: { kind: "relationship", id: 1002, type: "PREDICTS", start_node: 736,
         end_node: 0, properties: {} },
    s: { kind: "node", id: 0, labels: ["Paper"], properties: { paper_id: "paper_1" } },
  }];

  test("an id property does not become the element id", () => {
    const { elements } = cypherToElements(relateRows);
    const prediction = elements.nodes.find((n) => n.data.labels.includes("Prediction"));
    assert.equal(prediction.data.id, "736");
    assert.equal(prediction.data.prop_id, "p_abc123", "the property is kept, moved");
  });

  test("the edge still resolves to both endpoints", () => {
    const { elements, stats } = cypherToElements(relateRows);
    const ids = new Set(elements.nodes.map((n) => n.data.id));
    assert.equal(elements.edges.length, 1);
    for (const edge of elements.edges) {
      assert.ok(ids.has(edge.data.source), `source ${edge.data.source} has no node`);
      assert.ok(ids.has(edge.data.target), `target ${edge.data.target} has no node`);
    }
    assert.equal(stats.danglingEdges, 0);
  });

  test("the move is reported, not silent", () => {
    const { stats } = cypherToElements(relateRows);
    assert.equal(stats.renamedProperties, 1);
    assert.deepEqual(stats.renamed, [{ element: "736", key: "id", to: "prop_id" }]);
  });

  test("the same holds for a neo4j-driver row", () => {
    const { elements } = cypherToElements([{
      p: { elementId: "4:abc:736", labels: ["Prediction"],
           properties: { id: "p_abc123" } },
      r: { elementId: "5:abc:1002", type: "PREDICTS",
           startNodeElementId: "4:abc:736", endNodeElementId: "4:abc:0",
           properties: {} },
      s: { elementId: "4:abc:0", labels: ["Paper"], properties: {} },
    }]);
    const ids = new Set(elements.nodes.map((n) => n.data.id));
    assert.ok(ids.has("4:abc:736"));
    assert.equal(elements.edges.length, 1);
    assert.ok(ids.has(elements.edges[0].data.source));
  });

  test("a relationship property cannot rewire the edge", () => {
    const { elements, stats } = cypherToElements([{
      a: { kind: "node", id: 1, labels: ["A"], properties: {} },
      r: { kind: "relationship", id: 9, type: "R", start_node: 1, end_node: 2,
           properties: { source: "evil", target: "evil", type: "LIES" } },
      b: { kind: "node", id: 2, labels: ["B"], properties: {} },
    }]);
    const edge = elements.edges[0];
    assert.equal(edge.data.source, "1");
    assert.equal(edge.data.target, "2");
    assert.equal(edge.data.type, "R");
    assert.equal(edge.data.prop_source, "evil");
    assert.equal(stats.renamedProperties, 3);
  });

  test("a parent property cannot reparent the node", () => {
    const { elements } = cypherToElements([
      { n: { kind: "node", id: 1, labels: ["A"], properties: { parent: "nope" } } },
    ]);
    assert.equal(elements.nodes[0].data.parent, undefined);
    assert.equal(elements.nodes[0].data.prop_parent, "nope");
  });

  test("reservedPrefix empty drops the property instead", () => {
    const { elements, stats } = cypherToElements(relateRows, { reservedPrefix: "" });
    const prediction = elements.nodes.find((n) => n.data.labels.includes("Prediction"));
    assert.equal(prediction.data.id, "736");
    assert.equal("prop_id" in prediction.data, false);
    assert.deepEqual(stats.renamed, [{ element: "736", key: "id", to: null }]);
  });

  test("a taken prefixed name is not overwritten either", () => {
    const { elements, stats } = cypherToElements([
      { n: { kind: "node", id: 5, labels: ["A"],
             properties: { id: "business", prop_id: "already here" } } },
    ]);
    assert.equal(elements.nodes[0].data.id, "5");
    assert.equal(elements.nodes[0].data.prop_id, "already here");
    assert.deepEqual(stats.renamed, [{ element: "5", key: "id", to: null }]);
  });

  test("rows without such a property report nothing", () => {
    const { stats } = cypherToElements([
      { n: { kind: "node", id: 1, labels: ["A"], properties: { name: "fine" } } },
    ]);
    assert.equal(stats.renamedProperties, 0);
    assert.deepEqual(stats.renamed, []);
  });
}
