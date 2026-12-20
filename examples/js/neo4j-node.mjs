#!/usr/bin/env node
/**
 * Query Neo4j from Node and write Cytoscape.js elements as JSON.
 *
 *   NEO4J_URI=neo4j://localhost:7687 NEO4J_USER=neo4j NEO4J_PASSWORD=... \
 *     node examples/js/neo4j-node.mjs "MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 200" > elements.json
 *
 * Same converter as the Relate example: only the driver call differs. In a
 * browser page, hand `records` to `cy.loadCypher(records)` instead.
 *
 * Needs `npm install neo4j-driver cypher-to-elements`.
 */
import neo4j from "neo4j-driver";
import { cypherToElements } from "cypher-to-elements";

const query = process.argv[2] ?? "MATCH (a)-[r]->(b) RETURN a, r, b LIMIT 200";
const { NEO4J_URI = "neo4j://localhost:7687", NEO4J_USER = "neo4j", NEO4J_PASSWORD } = process.env;
if (!NEO4J_PASSWORD) {
  console.error("Set NEO4J_PASSWORD (and NEO4J_URI / NEO4J_USER if not the defaults).");
  process.exit(2);
}

const driver = neo4j.driver(NEO4J_URI, neo4j.auth.basic(NEO4J_USER, NEO4J_PASSWORD));
try {
  const { records } = await driver.executeQuery(query, {}, { routing: neo4j.routing.READ });
  const { elements, stats } = cypherToElements(records, { danglingEdges: "stub" });
  process.stdout.write(JSON.stringify(elements, null, 1) + "\n");
  console.error(`${stats.rows} rows -> ${stats.nodes} nodes, ${stats.edges} edges`);
} finally {
  await driver.close();
}
