# cytoscape-cypher

A [Cytoscape.js](https://js.cytoscape.org) extension: `cy.loadCypher(rows)` puts
Neo4j / Cypher results on the graph. Conversion is done by
[`cypher-to-elements`](../cypher-to-elements), so it works with `neo4j-driver`
records, Relate's WASM results, or any row-shaped data. No Python.

[Live demo](https://bjoernoest.github.io/cypher2cytoscape/demo/): a Relate database queried in the browser and drawn with
`cy.loadCypher`.

```bash
npm install cytoscape cytoscape-cypher
```

```js
import cytoscape from "cytoscape";
import cypher from "cytoscape-cypher";
cytoscape.use(cypher);

const cy = cytoscape({ container });
const { records } = await driver.executeQuery(
  "MATCH (g:Gene {symbol:$s})-[r]->(t) RETURN g, r, t", { s: "BRCA1" });

const { added, stats } = cy.loadCypher(records, { layout: { name: "cose" } });
```

### Without a bundler

Two script tags. Loaded after Cytoscape, the extension registers itself; the
converter is included.

```html
<script src="https://cdn.jsdelivr.net/npm/cytoscape"></script>
<script src="https://cdn.jsdelivr.net/npm/cytoscape-cypher"></script>
<script>
  const cy = cytoscape({ container: document.getElementById("cy") });
  cy.loadCypher(rows);
</script>
```

CommonJS works too: `cytoscape.use(require("cytoscape-cypher"))`.

## Choosing what to pull

Pass the node labels and relationship types you want; everything else in the
rows is left out. Edges to a left-out node go with it and are not reported as
dangling, so this is safe with `danglingEdges: "error"`.

```js
cy.loadCypher(records, {
  nodeLabels: ["Gene", "Term"],            // or (node) => boolean
  edgeTypes: ["ANNOTATED_TO"],             // or (rel) => boolean
});
```

`stats.filtered` says how many nodes and edges were left out. Filtering here
saves drawing, not transfer: to fetch less, filter in the Cypher as well (the
[demo](../demo) does both).

## It merges

Results are added to the graph, not swapped in. Ids already present are left
alone, and a relationship whose endpoint is **already on screen** is a valid
edge even though that endpoint was not in this query's rows.

## Expanding a node

`cy.expandCypher(node, run, options)` builds the neighbourhood query, runs it
with your driver and merges the result. `run(query, params)` is any function
that returns rows, a neo4j-driver result or a Relate result, or a promise of
one.

```js
// Neo4j
cy.on("dbltap", "node", (e) =>
  cy.expandCypher(e.target, (q, p) => driver.executeQuery(q, p), {
    types: ["INTERACTS", "ANNOTATED_TO"],   // follow only these
    labels: ["Gene"],                       // pull only these neighbours
    limit: 50,
    layout: { name: "cose", fit: false },
  }));

// Relate in the browser
const run = (q, p) => JSON.parse(db.execute(q, JSON.stringify(p)));
cy.on("dbltap", "node", (e) => cy.expandCypher(e.target, run));
```

The filters go into the query, so nothing else is fetched. Element ids made of
digits are matched with `id(n)` (Relate's numeric ids), anything else with
`elementId(n)`; set `idFunction` to override. To run the query yourself,
`expandQuery(id, options)` returns `{ query, params }`.

| option | default | meaning |
| --- | --- | --- |
| `types` | all | relationship types to follow |
| `labels` | all | neighbour labels to pull |
| `direction` | `"both"` | `"both"`, `"out"` or `"in"` |
| `limit` | `100` | maximum rows; `null` for none |
| `idFunction` | from the id | `"elementId"` or `"id"` |

Any `loadCypher` option (`layout`, `danglingEdges`, ...) passes through.

## Options

Everything `cypher-to-elements` takes (`nodeId`, `edgeId`, labels, `classes`,
`properties`), plus:

| option | default | meaning |
| --- | --- | --- |
| `replace` | `false` | remove all elements first |
| `layout` | `false` | a Cytoscape layout, run on the added elements only |
| `danglingEdges` | `"drop"` | for endpoints neither returned nor already in the graph: `"drop"`, `"stub"` (synthesise a `.stub` node) or `"error"` (throw, adding nothing) |

A stub node left by an earlier `"stub"` call is filled in when a later query
returns the real node: it keeps its position and edges, and takes the real data
and classes.

Returns `{ added, upgraded, stats }`: `added` is the Cytoscape collection that
was added, `upgraded` the stubs that were filled in; `stats` extends the
converter's with `addedNodes`, `addedEdges`, `upgradedStubs`, `alreadyPresent`
and `resolvedInGraph`. Dropping is quiet by design, so look at `stats.dangling`.

## Tests

```bash
npm test      # 18 tests, headless Cytoscape, no database needed
```

Merging, neighbourhood expansion, all three dangling modes, stubs filled in by a
later call, `replace`, layout scope, option pass-through, the query
`expandQuery` builds, and the `require()` and script-tag builds. The
[demo](../demo)'s tests run the same calls against a real Relate database.
