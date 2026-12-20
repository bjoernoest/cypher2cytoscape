# Changelog

Both packages are versioned together until 1.0.

## 0.1.0 (unreleased)

First release of `cypher-to-elements` and `cytoscape-cypher`.

### cypher-to-elements

- Cypher rows to Cytoscape.js `{ nodes, edges }`, recognised by shape: no driver import.
- Deduplication, path expansion (every driver's path shape), entities nested in maps and lists.
- `nodeLabels` / `edgeTypes`: keep only the chosen labels and relationship types (arrays or
  predicates); edges to a left-out node go with it, and `stats.filtered` counts what was left out.
- Dangling edges: `"drop"` (default), `"stub"` or `"error"`, with every one reported in `stats.dangling`.
- Driver integers unwrapped; values beyond 2^53 become strings instead of losing precision.
- Relate support, checked against the real engine: the WebAssembly build's
  `start_node`/`end_node`, the Node client's `startElementId`/`endElementId`, and flat-array paths.
- `numericEdgePrefix` (default `"rel:"`): numeric relationship ids no longer collide with node ids.
- In stub mode, every edge to a missing node counts as dangling, not only the first.

### cytoscape-cypher

- `cy.loadCypher(rows, options)`: merges into the graph, so neighbourhood expansion is one call.
- An endpoint already on screen makes an edge valid even if the query did not return it.
- Stubs from an earlier call are filled in place when a later query returns the real node
  (`upgraded`, `stats.upgradedStubs`).
- `replace`, and `layout` run over the added elements only.

### Repository

- `demo/`: a Relate database queried in the browser, with expansion, label/type choices and the
  dangling-edge modes.
- Demo published with GitHub Pages at https://bjoernoest.dk/cypher2cytoscape/demo/.
- `examples/js/`: a minimal page, and Node scripts for Relate and Neo4j.
- `scripts/`: Neo4j to Parquet to PyTorch Geometric, with its own README.
