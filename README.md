# cypher2cytoscape

Cypher query results onto a [Cytoscape.js](https://js.cytoscape.org) graph, in
one call, from Neo4j or from [Relate](https://github.com/relatedb/relate)
running in the browser.

**[Try the demo](https://bjoernoest.dk/cypher2cytoscape/demo/)**: a graph database running in your browser, no install.

[![Demo: a Relate database queried in the page, expanded by double-click](demo/screenshot.jpg)](https://bjoernoest.dk/cypher2cytoscape/demo/)

```js
import cytoscape from "cytoscape";
import cypher from "cytoscape-cypher";
cytoscape.use(cypher);

const cy = cytoscape({ container });
const { records } = await driver.executeQuery("MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 100");
cy.loadCypher(records, { layout: { name: "cose" } });
```

Writing this glue by hand tends to break in the same places. Cytoscape throws
on an edge whose endpoint was not returned, so a `LIMIT` or a `RETURN r` takes
the page down. The same node arrives once per row. Each driver spells ids and
endpoints differently, and numeric node and relationship ids collide. These
packages handle all of that, and report what they dropped instead of hiding it.

## Which package

| package | use it when | dependencies |
| --- | --- | --- |
| [`cytoscape-cypher`](cytoscape-cypher) | you have a Cytoscape graph on a page: `cy.loadCypher(rows)` adds results and merges them with what is already there | `cypher-to-elements`; peer `cytoscape` |
| [`cypher-to-elements`](cypher-to-elements) | you only need the conversion: rows in, `{ nodes, edges }` out, in Node, a worker, or a build step | none |

Both run in the browser and in Node, with no Python.

```bash
npm install cytoscape cytoscape-cypher
```

> Neither package is on npm yet. Until it is, install from a clone:
> `npm install ./cypher-to-elements ./cytoscape-cypher`.

## Demo

[Open it here](https://bjoernoest.dk/cypher2cytoscape/demo/), or see [`demo/`](demo). It is a Relate database running in the page as WebAssembly: pick
an example or write Cypher, double-click to expand, and switch between
dropping and stubbing edges whose endpoints were not returned. Nothing runs on
a server.

To run it locally:

```bash
python3 -m http.server 8080    # from this folder, then open http://localhost:8080/demo/
```

Every push to `main` that touches the demo or the two packages redeploys it
([`.github/workflows/pages.yml`](.github/workflows/pages.yml)).

## Choosing what to pull

Name the node labels and relationship types you want; the rest of the rows is
left out, and edges to a left-out node go with it instead of being reported as
dangling.

```js
cy.loadCypher(records, {
  nodeLabels: ["Gene", "Term"],          // or (node) => boolean
  edgeTypes: ["ANNOTATED_TO"],           // or (rel) => boolean
});
```

That trims what is drawn. To fetch less, filter in the Cypher too, e.g.
`WHERE type(r) IN $types AND any(l IN labels(m) WHERE l IN $labels)`. The demo
does both, with checkboxes built from the labels and types in the database.

## What it accepts

Values are recognised by shape, so no driver is imported.

| source | nodes | relationships | paths |
| --- | --- | --- | --- |
| `neo4j-driver` 5 | `elementId` | `startNodeElementId` / `endNodeElementId` | `segments` |
| `neo4j-driver` 4 | `identity` (Integer) | `start` / `end` | `segments` |
| Relate, WebAssembly | `id` | `start_node` / `end_node` | flat array |
| Relate, Node client | `elementId` | `startElementId` / `endElementId` | flat array |
| Query API / plain JSON | `elementId` or `id` | any of the above | `start` / `relationships` / `end`, or any of the above |

Entities nested in maps and `collect()` lists are found too. The Relate shapes
are tested against the real engine.

## Examples

- [`examples/js/minimal.html`](examples/js/minimal.html): the smallest working page, no database.
- [`examples/js/relate-node.mjs`](examples/js/relate-node.mjs) and
  [`neo4j-node.mjs`](examples/js/neo4j-node.mjs): query from Node and write the
  elements as JSON (or `.cyjs` for Cytoscape desktop).

## Also here: Neo4j to PyTorch Geometric

[`scripts/`](scripts) holds two Python tools for the other direction, from the
database to a model. `neo4j_export.py` writes a YAML-described subgraph to a
Parquet snapshot, and `pyg_load.py` turns that snapshot into a PyG
`HeteroData`. [`examples/cafa5/`](examples/cafa5) is a worked protein-function
example. The JavaScript packages do not depend on them.

## Development

```bash
npm install          # workspaces: both packages and the demo
npm test             # 74 tests: converter, extension, demo against graph.rl
npm run build:demo   # rebuild demo/graph.rl from demo/graph.cypher
python examples/cafa5/test_neo4j_load.py
```

### Releasing

`cypher-to-elements` first, since `cytoscape-cypher` depends on it. Each
package runs its tests before publishing.

```bash
npm login
npm publish -w cypher-to-elements
npm publish -w cytoscape-cypher
```

The three Neo4j integration tests run only when `NEO4J_URI`, `NEO4J_USER` and
`NEO4J_PASSWORD` are set, and are skipped otherwise. They only read.

## License

MIT. See [LICENSE](LICENSE).
