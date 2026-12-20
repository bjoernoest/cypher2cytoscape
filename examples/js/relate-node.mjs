#!/usr/bin/env node
/**
 * Query a Relate database from Node and write Cytoscape.js elements as JSON.
 *
 *   node examples/js/relate-node.mjs                      # the demo's graph.rl
 *   node examples/js/relate-node.mjs my.rl "MATCH (a)-[r]->(b) RETURN a, r, b" > elements.json
 *
 * The JSON loads straight into `cytoscape({ elements })`, or into Cytoscape
 * desktop via File > Import > Network from File (as .cyjs, wrapped in
 * {"elements": ...}: pass --cyjs).
 *
 * Needs `npm install @relate/relate cypher-to-elements`.
 */
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";
import { cypherToElements } from "cypher-to-elements";

const require = createRequire(import.meta.url);
const { Database } = require("@relate/relate");

const args = process.argv.slice(2);
const cyjs = args.includes("--cyjs");
const [path = fileURLToPath(new URL("../../demo/graph.rl", import.meta.url)),
       query = "MATCH (a)-[r]->(b) RETURN a, r, b"] = args.filter((a) => a !== "--cyjs");

const db = Database.open(path, { readOnly: true });
const conn = db.connect();
try {
  const { rows } = conn.query(query);
  const { elements, stats } = cypherToElements(rows, { danglingEdges: "stub" });
  process.stdout.write(JSON.stringify(cyjs ? { elements } : elements, null, 1) + "\n");
  console.error(
    `${stats.rows} rows -> ${stats.nodes} nodes, ${stats.edges} edges` +
    (stats.danglingEdges ? ` (${stats.danglingEdges} dangling, stubbed)` : "")
  );
} finally {
  conn.close();
  db.close();
}
