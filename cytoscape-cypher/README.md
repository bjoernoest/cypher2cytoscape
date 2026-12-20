# cytoscape-cypher

A [Cytoscape.js](https://js.cytoscape.org) extension: `cy.loadCypher(rows)` puts
Neo4j / Cypher results on the graph. Conversion is done by
[`cypher-to-elements`](../cypher-to-elements), so it works with `neo4j-driver`
records, Relate's WASM results, or any row-shaped data. No Python.

[Live demo](https://bjoernoest.dk/cypher2cytoscape/demo/): a Relate database queried in the browser and drawn with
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

Without a bundler, map the bare imports in an import map (see
[`demo/index.html`](../demo/index.html)). If Cytoscape is already a global when the
extension loads, it registers itself.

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
edge even though that endpoint was not in this query's rows. So expanding a
node is one call:

```js
cy.on("dbltap", "node", async (e) => {
  const { records } = await driver.executeQuery(
    "MATCH (n)-[r]-(m) WHERE elementId(n)=$id RETURN n, r, m LIMIT 50", { id: e.target.id() });
  cy.loadCypher(records, { layout: { name: "cose", fit: false } });
});
```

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
npm test      # 13 tests, headless Cytoscape, no database needed
```

Merging, neighbourhood expansion, all three dangling modes, stubs filled in by a
later call, `replace`, layout scope and option pass-through. The
[demo](../demo)'s tests run the same calls against a real Relate database.
