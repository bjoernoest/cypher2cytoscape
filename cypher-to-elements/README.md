# cypher-to-elements

[![test](https://github.com/bjoernoest/cypher2cytoscape/actions/workflows/test.yml/badge.svg)](https://github.com/bjoernoest/cypher2cytoscape/actions/workflows/test.yml)

Cypher results → [Cytoscape.js](https://js.cytoscape.org) elements. No
dependencies, and no driver import: values are recognised by **shape**, so the
same function handles `neo4j-driver` records, Relate's WASM results, and
anything else that returns nodes and relationships.

```bash
npm install cypher-to-elements
```

Also as CommonJS (`require("cypher-to-elements")` is the function) and as one
file for a `<script>` tag, which defines `window.cypherToElements`:
`<script src="https://cdn.jsdelivr.net/npm/cypher-to-elements"></script>`.

```js
import cytoscape from "cytoscape";
import { cypherToElements } from "cypher-to-elements";

const { records } = await driver.executeQuery(
  "MATCH (g:Gene)-[r:ANNOTATED_TO]->(t:Term) RETURN g, r, t LIMIT 200"
);

const { elements, stats } = cypherToElements(records);

const cy = cytoscape({ container, elements, style: [
  { selector: "node",  style: { label: "data(label)" } },
  { selector: ".Gene", style: { "background-color": "#4878a8" } },
  { selector: ".Term", style: { "background-color": "#a85c48", shape: "round-rectangle" } },
  { selector: "edge",  style: { "curve-style": "bezier", label: "data(label)" } },
]});
```

Node labels become `classes`, so the stylesheet selects `.Gene` directly.
Relationship type does the same for edges.

## Why

There is no maintained adapter between the two, so everyone writes the same
hundred lines: deduplicate nodes seen across rows, expand paths, unwrap driver
integers, map labels to something the stylesheet can target, and — the one that
actually crashes things — avoid handing Cytoscape an edge whose endpoints are
not in the graph.

## What it handles

- **Deduplication** — the same node across many rows collapses to one element.
- **Paths**, in both driver shapes (`segments`, or `start`/`relationships`/`end`).
- **Nesting** — entities inside `collect()` output, lists of lists, maps.
- **Driver integers** — `{low, high}` unwrapped; values beyond 2^53 become
  strings rather than losing precision silently.
- **Parallel relationships and self-loops**, kept as distinct edges.
- **Row shapes** — driver `Record`, `toObject()`, plain objects, arrays.
- **Relate's shapes** — the WASM build's `{kind, id, ...}` entities with
  `start_node`/`end_node`, the Node client's `startElementId`/`endElementId`,
  flat-array paths, and the Query API's `{elementId, ...}`. All checked against
  the real engine.
- **Id collisions** — engines that number nodes and relationships separately
  (Relate, legacy Neo4j `identity`) would give node 0 and relationship 0 the
  same id. Numeric relationship ids are prefixed `rel:`; string ids are not.

## Choosing which nodes and edges to keep

```js
const { elements, stats } = cypherToElements(records, {
  nodeLabels: ["Person", "City"],   // a node with any of these labels is kept
  edgeTypes: ["LIVES_IN"],          // or a predicate: (rel) => rel.properties.weight > 0.5
});
stats.filtered;                     // { nodes, edges } left out
```

An edge to a node that `nodeLabels` left out goes with it, and is not counted
as dangling. This trims what is drawn; to fetch less from the database, also
filter in the query.

## Dangling edges

Cytoscape throws on an edge whose endpoints are absent, and that is the usual
reason this code crashes: `RETURN r` without both ends, or a `LIMIT` that cuts
the rows carrying them.

```js
cypherToElements(records, { danglingEdges: "drop" })   // default; counted in stats
cypherToElements(records, { danglingEdges: "stub" })   // synthesise a .stub node
cypherToElements(records, { danglingEdges: "error" })  // throw, naming the edges
```

Endpoints are resolved only after every row is read, so a relationship may
safely arrive before the row carrying its end nodes.

Always look at `stats` — dropping is quiet by design:

```js
{ rows: 200, nodes: 143, edges: 198, duplicateNodes: 257,
  duplicateEdges: 0, danglingEdges: 2, stubNodes: 0,
  dangling: [{ id: "5:db:91", missing: ["4:db:77"] }] }
```

## Options

| option | default | meaning |
| --- | --- | --- |
| `nodeId(node)` | `elementId` / `identity` / `id` | stable element id |
| `edgeId(rel)` | `elementId` / `identity` / `id` | stable edge id |
| `nodeLabel(node)` / `edgeLabel(rel)` | derived | display label |
| `classes` | `true` | labels and type into `classes` |
| `properties` | `true` | `true`, `false`, or an allow-list |
| `nodeLabels` | `null` (all) | labels to keep, or `(node) => boolean` |
| `edgeTypes` | `null` (all) | relationship types to keep, or `(rel) => boolean` |
| `danglingEdges` | `"drop"` | `"drop"` / `"stub"` / `"error"` |
| `stubPrefix` | `"stub:"` | label prefix for synthesised nodes |
| `numericEdgePrefix` | `"rel:"` | prefix for numeric relationship ids |
| `reservedPrefix` | `"prop_"` | where a property whose name is a structural key is kept; `""` drops it |

Display labels fall back through `name`, `title`, `label`, `symbol`, `id`, then
the element id.

### Properties named like structural keys

`id`, `source`, `target`, `parent`, `label`, `labels` and `type` are the
element's own keys. A graph property of the same name -- a business key called
`id` is the common one -- is kept under `reservedPrefix` rather than
overwriting it:

```js
// node 736 with properties { id: "p_abc123" }
const { elements, stats } = cypherToElements(rows);
elements.nodes[0].data.id;       // "736", the entity id the edges point at
elements.nodes[0].data.prop_id;  // "p_abc123"
stats.renamed;                   // [{ element: "736", key: "id", to: "prop_id" }]
```

The element id has to be the one relationships report their endpoints against.
Letting a property win leaves every edge to that node pointing at an id no node
has, which Cytoscape refuses.

### Custom ids

Key elements on your own identifiers rather than database ones, which are not
stable across a restore:

```js
cypherToElements(records, { nodeId: (n) => n.properties.ensembl_id })
```

Relationships still report *native* identities, so an alias map rewrites
`source`/`target` to the assigned ids. Without it every edge would look
dangling.

## TypeScript

Declarations ship with the package; no `@types` install needed.

```ts
import { cypherToElements, type ConversionResult } from "cypher-to-elements";
```

## Tests

```bash
npm test                 # unit + integration
npm run test:unit        # unit only, zero dependencies
```

**Unit (34)** — dedup, every path shape, nested `collect()`, all three dangling
modes and their counts, label and type filters, late-arriving endpoints, custom ids, parallel edges,
self-loops, node/relationship id collisions, integer coercion and precision,
class sanitisation, every row shape, each Relate shape, and a self-referencing
row.

**Integration, Cytoscape (6)** — a real headless Cytoscape instance accepts the
elements, keeps the data, exposes labels as selectable classes, loads dropped
and stubbed dangling edges, honours custom ids, and runs a layout.

**Builds (2)** — the `require()` and script-tag files, built from the source.

**Integration, Relate (4)** — the real Relate engine (WebAssembly, in Node):
relationships, variable-length paths and relationships-only results, converted
and loaded into Cytoscape. Both of these suites run in CI.

**Integration, Neo4j (3)** — a live read-only query against your own database.
Needs `neo4j-driver` plus `NEO4J_URI`, `NEO4J_USER` and `NEO4J_PASSWORD`;
skipped otherwise. It writes nothing.

```bash
NEO4J_URI=bolt://localhost:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=secret npm test
```

## License

MIT
