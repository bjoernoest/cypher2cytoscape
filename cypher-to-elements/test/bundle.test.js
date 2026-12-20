/**
 * The built forms: require() and a plain <script> tag. Built by `npm test`
 * (pretest) from the ES module source.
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

test("require() gives a callable with the named exports on it", () => {
  const c2e = require("../dist/cypher-to-elements.cjs");
  assert.equal(typeof c2e, "function");
  assert.equal(c2e(rows).elements.edges.length, 1);
  assert.equal(c2e.cypherToElements(rows).stats.nodes, 2);
  assert.equal(typeof c2e.coerce, "function");
});

test("the script-tag file defines window.cypherToElements", () => {
  const window = {};
  window.globalThis = window;
  vm.runInNewContext(readFileSync(new URL("../dist/cypher-to-elements.min.js", import.meta.url), "utf8"), window);
  assert.equal(typeof window.cypherToElements, "function");
  assert.equal(window.cypherToElements(rows).elements.nodes.length, 2);
});
