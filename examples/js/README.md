# JavaScript examples

| file | runs with | does |
| --- | --- | --- |
| `minimal.html` | a browser | inline rows → `cy.loadCypher` → a graph. No database. |
| `relate-node.mjs` | Node + `@relate/relate` | query a `.rl` file, print Cytoscape elements as JSON |
| `neo4j-node.mjs` | Node + `neo4j-driver` | the same against a Neo4j server |

```bash
npm install                                  # from the repository root
python3 -m http.server 8080                  # then open /examples/js/minimal.html

node examples/js/relate-node.mjs > elements.json
node examples/js/relate-node.mjs demo/graph.rl "MATCH p=(:City)-[:ON]->(:River) RETURN p"
node examples/js/relate-node.mjs --cyjs > graph.cyjs     # for Cytoscape desktop

NEO4J_PASSWORD=... node examples/js/neo4j-node.mjs "MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 200"
```

The two Node scripts differ only in the driver call. The converter takes both
results as they are.

For an interactive page backed by a real database, see [`demo/`](../../demo).
