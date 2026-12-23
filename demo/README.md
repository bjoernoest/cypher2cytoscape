# Demo: a Relate database in the browser

**Live: [bjoernoest.github.io/cypher2cytoscape/demo/](https://bjoernoest.github.io/cypher2cytoscape/demo/)**

![The demo after expanding Austria and the Danube](screenshot.jpg)

[Relate](https://github.com/relatedb/relate) is an embedded graph database with
a Cypher front end, and it compiles to WebAssembly. This page fetches
`graph.rl`, opens it in the page, runs your Cypher against it, and hands the
rows to `cy.loadCypher`. There is no server and no driver.

```bash
python3 -m http.server 8080      # from the repository root
# open http://localhost:8080/demo/
```

Opening `index.html` as a file will not work: browsers refuse module imports
and `fetch` from `file://`.

What it shows:

- **Merging.** Double-click a node to add its neighbours. Ids already on screen
  are kept, and an edge to a node already on screen is valid even though the
  query did not return that node.
- **Dangling edges.** "Borders only" returns relationships without their
  nodes. Pick `drop`, `stub` (dashed placeholders) or `error`. Expanding a stub
  fills it in where it stands.
- **Choosing what to pull.** Checkboxes list the labels and relationship
  types the open database holds. Unticked ones are left out of every run
  (`nodeLabels`, `edgeTypes`) and are not fetched at all on expansion, where
  the query filters them.
- **The report.** Every run shows what `loadCypher` returned: added, already
  present, resolved on screen, stubbed, dropped.
- **Your own data.** "Open your own database" loads any `.rl` file into the page.
  The file stays on your machine.

## Files

| file | |
| --- | --- |
| `graph.cypher` | the data: 16 countries, their capitals, borders, 10 rivers |
| `graph.rl` | the Relate database built from it (48 KB) |
| `build-graph.mjs` | `npm run build -w demo`: rebuilds `graph.rl` |
| `app.js`, `index.html` | the page |
| `relate-db.js`, `queries.js` | shared with the tests |
| `test/demo.test.js` | runs every example query against `graph.rl` in Node |

## Using your own data

The browser build of Relate reads `.rl` files with a JSON checkpoint only. The
native default is Parquet, which the page refuses with a message saying so.

- From Cypher: put your `CREATE` statement in a file and run
  `node build-graph.mjs mine.cypher mine.rl`. The script sets
  `RELATE_SNAPSHOT_FORMAT=json` for you.
- From an existing store: `relate clone --to-snapshot-format json in.rl out.rl`.

Relate's element ids are its numeric node ids, which is what the
double-click query uses (`WHERE id(n) = $id`). Against Neo4j, use
`elementId(n) = $id` instead.

## Dependencies

The page loads `@relate/relate-wasm` (about 17 MB of WebAssembly, cached after
the first visit) and Cytoscape.js from jsDelivr, and the two packages in this
repository by relative path. To self-host, point the import map in
`index.html` at your own copies.
