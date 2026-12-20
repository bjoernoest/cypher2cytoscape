# cypher2cytoscape

Get a Neo4j graph onto a screen and into a model, without writing glue each time.

| path | what it does |
| --- | --- |
| `cypher-to-elements/` | JS package: Neo4j / Cypher results → Cytoscape.js elements (no dependencies) |
| `cytoscape-cypher/` | Cytoscape.js extension: `cy.loadCypher(rows)`, merging into the graph |
| `scripts/neo4j_export.py` | Neo4j → Parquet snapshot, driven by a YAML schema |
| `scripts/pyg_load.py` | Parquet snapshot → PyTorch Geometric |
| `examples/cafa5/` | worked example: a protein–GO graph loaded into Neo4j, with the matching export schema |

The example uses protein-function data, but nothing in the tools is specific to it.

```bash
cd cypher-to-elements && node --test test/converter.test.js
python examples/cafa5/test_neo4j_load.py
```
