# Python: Neo4j → Parquet → PyTorch Geometric

Two scripts for getting a graph out of Neo4j and into a model. They have
nothing to do with the JavaScript packages except the starting point: the
same database you would draw with `cytoscape-cypher`, you can train on here.

| script | does |
| --- | --- |
| `neo4j_export.py` | reads labels, relationship types and properties named in a YAML file, and writes a versioned Parquet snapshot |
| `pyg_load.py` | turns that snapshot into a PyG `HeteroData`, and maps row indices back to database keys |

```bash
pip install neo4j pyyaml numpy pyarrow        # export
pip install torch torch_geometric             # load
```

## Export

```bash
export NEO4J_PASSWORD=...
python scripts/neo4j_export.py --config schema.yaml --uri bolt://localhost:7687
python scripts/neo4j_export.py --config schema.yaml --print-queries   # see the Cypher, run nothing
```

The schema is the only place the graph is described; the script hardcodes no
labels.

```yaml
snapshot:
  name: people_2026_12        # output folder name
  out_dir: ./export
nodes:
  Person:
    key: email                # unique property; required
    properties: [name, joined]
    features:                 # numeric vectors stored as .npy
      - { name: embedding, dim: 128 }
  City:
    key: name
edges:
  - { type: LIVES_IN, src: Person, dst: City }
  - { type: KNOWS, src: Person, dst: Person, undirected: true, properties: [since] }
```

Output, under `<out_dir>/<name>/`:

```
manifest.json                 counts, provenance, the config verbatim
nodes/<Label>.parquet         one row per node, in index order
nodes/<Label>.map.parquet     key -> index
nodes/<Label>.<feature>.npy   float32 [num_nodes, dim]
edges/<TYPE>__<Src>__<Dst>.parquet
```

Indices follow ascending key order, so re-exporting an unchanged database gives
the same mapping. The export refuses duplicate keys unless `--no-key-check`.

## Load

```python
from pyg_load import load_hetero, keys_for

data = load_hetero("export/people_2026_12", mmap=True)   # features stay on disk
emails = keys_for("export/people_2026_12", "Person")      # index -> key
```

`keys_for` is how a prediction on row 512 becomes a statement about a real
node again.

## Worked example

[`examples/cafa5/`](../examples/cafa5) loads a protein–GO-term graph into Neo4j
and writes the matching export schema. Its test runs without a database:

```bash
python examples/cafa5/test_neo4j_load.py
```
