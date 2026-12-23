# Changelog

`cypher-to-elements` and `cytoscape-cypher` are versioned together until 1.0.
`relate-wasm-loader` moved here later and keeps its own version.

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
- A property named `id`, `source`, `target`, `parent`, `label`, `labels` or `type` no
  longer overwrites the element key of the same name. It is kept under
  `reservedPrefix` (default `prop_`) and counted in `stats.renamed`. Before this, a
  node with an `id` property took its own element id from that property while
  relationships still pointed at the entity id, so every edge to it referenced a node
  that did not exist and Cytoscape threw -- the failure these packages exist to
  prevent, and `stats.danglingEdges` reported none of it.

### relate-wasm-loader (0.0.1)

- Moved in from the gnninspect repository, where it was an MIT package inside an
  AGPL application and shared a release with a Python tool it has nothing to do
  with. It belongs beside the other two: same subject, same licence, same CI, and
  `cypher-to-elements` is a sibling here rather than an uninstalled peer, so the
  `toElements` path is tested against the real converter.
- Boots Relate's WebAssembly build in a page: worker hosting for OPFS, a
  serialised query queue, and errors raised out of the result envelope.
- Early: the unit tests use a fake engine, and CI opens a real store in the real
  engine under Node. A browser, a worker and OPFS are still untested.

### cytoscape-cypher

- `cy.loadCypher(rows, options)`: merges into the graph, so neighbourhood expansion is one call.
- An endpoint already on screen makes an edge valid even if the query did not return it.
- Stubs from an earlier call are filled in place when a later query returns the real node
  (`upgraded`, `stats.upgradedStubs`).
- `replace`, and `layout` run over the added elements only.
- `cy.expandCypher(node, run, options)` and `expandQuery(id, options)`: the neighbourhood query
  with type, label, direction and limit filters, for Neo4j (`elementId`) and Relate (`id`).

### Both packages

- Shipped as ES modules, CommonJS (`dist/*.cjs`) and single script-tag files (`dist/*.min.js`,
  the `unpkg`/`jsdelivr` entry). The script-tag extension registers itself after Cytoscape.

### Repository

- `demo/`: a Relate database queried in the browser, with expansion, label/type choices and the
  dangling-edge modes.
- Demo published with GitHub Pages at https://bjoernoest.github.io/cypher2cytoscape/demo/.
- `examples/js/`: a minimal page, and Node scripts for Relate and Neo4j.
- The Python exporter that used to live in `scripts/` moved to
  [neo4j-to-pyg](https://github.com/bjoernoest/neo4j-to-pyg), with the CAFA5
  example, before either was published. This repository is JavaScript only.
  (`pyproject.toml`, `neo4j-export` command) and tested end to end.
- CI: Node 18/20/22, a type check of the `.d.ts` files, and the Python tests.
- `bench/`: timings for conversion and loading up to 250,000 rows.
