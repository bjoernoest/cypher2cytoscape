#!/usr/bin/env node
/**
 * How long conversion and loading take as results grow.
 *
 *   node bench/bench.mjs            # 1k, 10k, 100k rows
 *   node bench/bench.mjs 250000
 *
 * Rows look like `MATCH (a)-[r]->(b) RETURN a, r, b` over a random graph with
 * one node per 5 rows, so nodes repeat across rows as they do in practice.
 * Cytoscape runs headless: this measures the data work, not drawing.
 */
import cytoscape from "cytoscape";
import cypher from "cytoscape-cypher";
import { cypherToElements } from "cypher-to-elements";

cytoscape.use(cypher);

function rows(n, seed = 1) {
  let x = seed;
  const rand = () => ((x = (x * 1103515245 + 12345) % 2 ** 31) / 2 ** 31);
  const nodes = Math.max(2, Math.floor(n / 5));
  const node = (i) => ({ elementId: `4:db:${i}`, labels: ["Gene"], properties: { name: `g${i}`, score: i % 97 } });
  const out = [];
  for (let i = 0; i < n; i++) {
    const a = Math.floor(rand() * nodes);
    const b = Math.floor(rand() * nodes);
    out.push({
      a: node(a), b: node(b),
      r: { elementId: `5:db:${i}`, type: "INTERACTS", properties: { weight: rand() },
           startNodeElementId: `4:db:${a}`, endNodeElementId: `4:db:${b}` },
    });
  }
  return out;
}

const time = (fn) => {
  const t = performance.now();
  const value = fn();
  return [performance.now() - t, value];
};

const sizes = process.argv.slice(2).map(Number);
const ms = (v) => `${v.toFixed(0).padStart(6)} ms`;
console.log("rows      nodes    edges   convert   loadCypher  load again (merge)");
for (const n of sizes.length ? sizes : [1_000, 10_000, 100_000]) {
  const data = rows(n);
  const [tConvert, { stats }] = time(() => cypherToElements(data));
  const cy = cytoscape({ headless: true, styleEnabled: false });
  const [tLoad] = time(() => cy.loadCypher(data));
  const [tAgain] = time(() => cy.loadCypher(data));
  console.log(`${String(n).padEnd(9)} ${String(stats.nodes).padEnd(8)} ${String(stats.edges).padEnd(7)} ${ms(tConvert)} ${ms(tLoad)}  ${ms(tAgain)}`);
}
