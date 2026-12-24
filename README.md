# cypher2cytoscape

Cypher query results onto a [Cytoscape.js](https://js.cytoscape.org) graph, in
one call, from Neo4j or from [Relate](https://github.com/relatedb/relate)
running in the browser.

**[Try the demo](https://bjoernoest.dk/cypher2cytoscape/demo/)**: a graph database running in your browser, no install.

<img src="docs/images/header.svg" alt="A Cypher query, the rows it returns, and the Cytoscape.js graph one call turns them into" width="860">

[![Demo: a Relate database queried in the page, expanded by double-click](demo/screenshot.jpg)](https://bjoernoest.dk/cypher2cytoscape/demo/)

```js
import cytoscape from "cytoscape";
import cypher from "cytoscape-cypher";
cytoscape.use(cypher);

const cy = cytoscape({ container });
const { records } = await driver.executeQuery("MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 100");
cy.loadCypher(records, { layout: { name: "cose" } });

// Double-click to pull in a node's neighbours: the query is built for you.
const run = (query, params) => driver.executeQuery(query, params);
cy.on("dbltap", "node", (e) => cy.expandCypher(e.target, run, { types: ["KNOWS"], limit: 50 }));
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
| [`relate-wasm-loader`](relate-wasm-loader) | you want the database itself in the page: boots Relate's WebAssembly build, OPFS persistence, one query queue | peers `@relate/relate-wasm`, optionally `cypher-to-elements` |

The first two run in the browser and in Node, with no Python, and come as ES
modules, CommonJS, and single files for a `<script>` tag. `relate-wasm-loader`
is ESM only: it loads a worker by URL and imports the engine dynamically, which
a `<script>` bundle cannot do.

```bash
npm install cytoscape cytoscape-cypher
```

```html
<script src="https://cdn.jsdelivr.net/npm/cytoscape"></script>
<script src="https://cdn.jsdelivr.net/npm/cytoscape-cypher"></script>   <!-- registers itself -->
```

> None of the packages are on npm yet. Until they are, install from a clone:
> `npm install ./cypher-to-elements ./cytoscape-cypher ./relate-wasm-loader`.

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

## Expanding a node

`cy.expandCypher(node, run, { types, labels, direction, limit })` writes the
neighbourhood query with those filters in it, runs it through your `run`
function, and merges the result. It works with Neo4j (`elementId`) and Relate
(numeric `id`). [Details](cytoscape-cypher#expanding-a-node).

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

## How big can a result be?

Measured with `npm run bench` (Node 22, headless, on a desktop Linux machine; yours will differ):

| rows | conversion | `loadCypher` | loading the same rows again |
| ---: | ---: | ---: | ---: |
| 1,000 | 0.07 s | 0.4 s | 0.06 s |
| 10,000 | 0.3 s | 2.6 s | 0.1 s |
| 100,000 | 1.3 s | 16 s | 1.1 s |

Almost all of `loadCypher`'s time is Cytoscape's own `cy.add`: adding 100,000
edges directly takes 11–15 s on the same machine. A few thousand rows per call
stays interactive. For more, aggregate or `LIMIT` in the query, or expand on
demand with `expandCypher`.

## Examples

- [`examples/js/minimal.html`](examples/js/minimal.html): the smallest working page, no database.
- [`examples/js/script-tag.html`](examples/js/script-tag.html): the same with two `<script>` tags and no modules.
- [`examples/js/relate-node.mjs`](examples/js/relate-node.mjs) and
  [`neo4j-node.mjs`](examples/js/neo4j-node.mjs): query from Node and write the
  elements as JSON (or `.cyjs` for Cytoscape desktop).

## The other direction: database to model

Training on the same graph rather than drawing it is
[neo4j-to-pyg](https://github.com/bjoernoest/neo4j-to-pyg): a YAML-described
subgraph to a versioned Parquet snapshot, and that snapshot into a PyG
`HeteroData`. It used to live here and has nothing to do with these packages
beyond the database they both start from.

## Development

```bash
npm install          # workspaces: the three packages and the demo
npm test             # converter, extension, loader, builds, demo against graph.rl
npm run typecheck    # the .d.ts files against types-check/usage.ts
npm run bench        # timings above
npm run build:demo   # rebuild demo/graph.rl from demo/graph.cypher
```

CI runs all of it on Node 18, 20 and 22, and opens demo/graph.rl in the real
WebAssembly engine through the loader.

### Releasing

Releases go out from [`.github/workflows/publish.yml`](.github/workflows/publish.yml)
with trusted publishing: GitHub proves the workflow's identity to npm over
OIDC, so there is no npm token anywhere in this repository. Bump, tag, push:

```bash
npm version patch -w cypher-to-elements
git push && git push --tags
```

The workflow runs the tests and the type check, then publishes any package
whose version is not on npm yet, `cypher-to-elements` first: `cytoscape-cypher`
depends on it, and the registry has to be able to resolve that dependency
before the dependent is installable. `relate-wasm-loader` only names it as an
optional peer, so its order does not matter. Run it from the Actions tab with
"Pack and check" to see what would be published without publishing it.

#### The first version of each package

Trusted publishing can only be configured on a package that already exists, so
each package's first version is published by hand, once:

```bash
npm login                      # browser, with 2FA
npm publish -w cypher-to-elements
npm publish -w cytoscape-cypher
npm publish -w relate-wasm-loader
```

Then, on npmjs.com, add the Trusted Publisher to each package with the fields
listed at the top of the workflow, and nothing needs a token again.

The three Neo4j integration tests run only when `NEO4J_URI`, `NEO4J_USER` and
`NEO4J_PASSWORD` are set, and are skipped otherwise. They only read.

## License

MIT. See [LICENSE](LICENSE).
