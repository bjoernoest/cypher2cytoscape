/**
 * The built forms: require() and a plain <script> tag after Cytoscape.
 */
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import vm from "node:vm";

const require = createRequire(import.meta.url);
const rows = [{
  a: { elementId: "a", labels: ["X"], properties: {} },
  r: { elementId: "r", type: "R", properties: {}, startNodeElementId: "a", endNodeElementId: "b" },
  b: { elementId: "b", labels: ["X"], properties: {} },
}];

test("require(): cytoscape.use(require('cytoscape-cypher'))", () => {
  const cytoscape = require("cytoscape");
  const ext = require("../dist/cytoscape-cypher.cjs");
  assert.equal(typeof ext, "function");
  assert.equal(typeof ext.expandQuery, "function");
  cytoscape.use(ext);
  const cy = cytoscape({ headless: true });
  cy.loadCypher(rows);
  assert.equal(cy.elements().length, 3);
});

test("script tag after Cytoscape: registers itself, converter inlined", () => {
  const window = {};
  window.globalThis = window;
  // Cytoscape's own browser build, as a <script> tag would load it.
  vm.runInNewContext(readFileSync(require.resolve("cytoscape/dist/cytoscape.min.js"), "utf8"), window);
  assert.equal(typeof window.cytoscape, "function");
  vm.runInNewContext(readFileSync(new URL("../dist/cytoscape-cypher.min.js", import.meta.url), "utf8"), window);
  assert.equal(typeof window.cytoscapeCypher, "function");
  // Objects must come from the page's own realm: Cytoscape checks
  // obj.constructor === Object, which an object made outside the vm fails.
  window.rowsJson = JSON.stringify(rows);
  const edges = vm.runInNewContext(
    "const cy = cytoscape({ headless: true }); cy.loadCypher(JSON.parse(rowsJson)); cy.edges().length",
    window);
  assert.equal(edges, 1);
});
