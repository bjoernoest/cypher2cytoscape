#!/usr/bin/env node
/**
 * Build the non-ESM forms of a package into <package>/dist:
 *
 *   <name>.cjs     CommonJS, for require()
 *   <name>.min.js  a single file for a plain <script> tag (dependencies inlined)
 *
 *   node tools/build.mjs cypher-to-elements|cytoscape-cypher
 *
 * The ES module source is what `import` uses and is shipped as is.
 */
import { build } from "esbuild";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const root = dirname(dirname(fileURLToPath(import.meta.url)));

const PACKAGES = {
  // For a <script> tag: window.cypherToElements is the function, with the
  // other exports (coerce, isNodeLike, ...) as its properties.
  "cypher-to-elements": {
    global: "cypherToElements",
    external: [],
  },
  // window.cytoscapeCypher is the register function; the module registers
  // itself when window.cytoscape is already loaded.
  "cytoscape-cypher": {
    global: "cytoscapeCypher",
    external: ["cypher-to-elements"],
  },
};

const name = process.argv[2];
const spec = PACKAGES[name];
if (!spec) {
  console.error(`usage: node tools/build.mjs ${Object.keys(PACKAGES).join("|")}`);
  process.exit(2);
}
const dir = join(root, name);
const entry = `./${name}.js`;
const banner = { js: `/* ${name} | MIT | https://github.com/bjoernoest/cypher2cytoscape */` };

// The default export is the main function; hang the named exports off it so
// `require("x")` and `window.x` are directly callable.
const wrapper = (target) =>
  `import main, * as all from ${JSON.stringify(entry)};\n` +
  `${target} = Object.assign(main, all);\n`;

await build({
  stdin: { contents: wrapper("module.exports"), resolveDir: dir, loader: "js" },
  outfile: join(dir, "dist", `${name}.cjs`),
  bundle: true,
  format: "cjs",
  platform: "neutral",
  external: spec.external,
  banner,
  logLevel: "warning",
});

await build({
  stdin: { contents: wrapper(`globalThis.${spec.global}`), resolveDir: dir, loader: "js" },
  outfile: join(dir, "dist", `${name}.min.js`),
  bundle: true,
  format: "iife",
  minify: true,
  target: "es2019",
  banner,
  // cypher-to-elements is resolved through the workspace and inlined.
  nodePaths: [join(root, "node_modules")],
  logLevel: "warning",
});

console.log(`${name}: dist/${name}.cjs, dist/${name}.min.js`);
