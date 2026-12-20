#!/usr/bin/env node
/**
 * Build graph.rl, the Relate database the demo page opens, from graph.cypher.
 *
 *   npm run build -w demo
 *
 * Uses Relate's native Node client. The browser (WASM) build only reads
 * bundles with a JSON checkpoint, so RELATE_SNAPSHOT_FORMAT=json is set before
 * the engine loads; the native default (Parquet) would be refused on the page.
 *
 * The same recipe works for your own data: replace graph.cypher, or open your
 * existing store and clone it with `relate clone --to-snapshot-format json`.
 */
process.env.RELATE_SNAPSHOT_FORMAT = "json";

import { readFileSync, rmSync, statSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { Database } = require("@relate/relate");

const here = dirname(fileURLToPath(import.meta.url));
const source = join(here, process.argv[2] ?? "graph.cypher");
const out = join(here, process.argv[3] ?? "graph.rl");

rmSync(out, { force: true });
const db = Database.open(out);
const conn = db.connect();

// The seed is one CREATE statement; strip // comments and run it.
const script = readFileSync(source, "utf8").replace(/^\s*\/\/.*$/gm, "");
const stats = conn.query(script).stats;

const counts = conn.query(
  "MATCH (n) WITH count(n) AS nodes MATCH ()-[r]->() RETURN nodes, count(r) AS rels"
).single();

conn.close();
db.checkpoint();
db.close();

console.log(
  `${out}: ${counts.nodes} nodes, ${counts.rels} relationships ` +
  `(${stats.nodes_created} / ${stats.relationships_created} created), ` +
  `${statSync(out).size} bytes`
);
