/**
 * cytoscape-cypher -- a Cytoscape.js extension.
 *
 *   import cytoscape from "cytoscape";
 *   import cypherExt from "cytoscape-cypher";
 *   cytoscape.use(cypherExt);
 *
 *   const { added, stats } = cy.loadCypher(records, { layout: { name: "cose" } });
 *
 * Results are merged, not replaced: nodes and edges already in the graph are
 * left alone, and a relationship whose endpoint is already on screen is a
 * valid edge, so expanding a node's neighbourhood works the way you expect.
 * The conversion itself is cypher-to-elements.
 */
import { cypherToElements } from "cypher-to-elements";

const MODES = ["drop", "stub", "error"];

/**
 * @param {import("cytoscape").Core} cy
 * @param {Iterable<any>} rows
 * @param {object} [options]  every cypher-to-elements option, plus:
 *   replace  remove everything first (default false)
 *   layout   a Cytoscape layout options object, run on the added elements
 *            (pass `false`, the default, to skip)
 */
export function loadCypher(cy, rows, options = {}) {
  const { replace = false, layout = false, danglingEdges = "drop", ...convertOpts } = options;
  if (!MODES.includes(danglingEdges)) {
    throw new TypeError(`danglingEdges must be "drop", "stub" or "error", got ${JSON.stringify(danglingEdges)}`);
  }

  if (replace) cy.elements().remove();

  // Always convert in "stub" mode: an endpoint missing from *these* rows may
  // already be in the graph. The user's mode is applied to what is left.
  const { elements, stats } = cypherToElements(rows, { ...convertOpts, danglingEdges: "stub" });

  const have = (id) => cy.getElementById(id).nonempty();
  const stubs = new Map(elements.nodes.filter((n) => n.data.stub).map((n) => [n.data.id, n]));
  const resolved = new Set([...stubs.keys()].filter(have));
  const unresolved = new Set([...stubs.keys()].filter((id) => !resolved.has(id)));

  const touchesMissing = (e) => unresolved.has(e.data.source) || unresolved.has(e.data.target);
  const dangling = stats.dangling.filter((d) => d.missing.some((id) => unresolved.has(id)));

  if (danglingEdges === "error" && dangling.length) {
    const sample = dangling.slice(0, 3).map((d) => `${d.id} -> missing ${d.missing.join(", ")}`).join("; ");
    throw new Error(
      `loadCypher: ${dangling.length} relationship(s) reference nodes that are neither returned nor in the graph (${sample}).`
    );
  }

  const keepNode = (n) => (n.data.stub ? danglingEdges === "stub" && unresolved.has(n.data.id) : true);
  const keepEdge = (e) => danglingEdges === "stub" || !touchesMissing(e);

  const nodes = elements.nodes.filter(keepNode);
  const edges = elements.edges.filter(keepEdge);

  // Merge: never re-add an id the graph already has (Cytoscape throws on it).
  const newNodes = nodes.filter((n) => !have(n.data.id));
  const newEdges = edges.filter((e) => !have(e.data.id));

  let added = cy.collection();
  cy.batch(() => {
    added = cy.add([...newNodes, ...newEdges]);
  });

  if (layout && added.nonempty()) added.layout(layout).run();

  return {
    added,
    stats: {
      ...stats,
      danglingEdges: dangling.length,
      stubNodes: danglingEdges === "stub" ? unresolved.size : 0,
      dangling,
      resolvedInGraph: resolved.size,
      addedNodes: added.nodes().length,
      addedEdges: added.edges().length,
      alreadyPresent: nodes.length - newNodes.length + edges.length - newEdges.length,
    },
  };
}

/** The Cytoscape registration function: `cytoscape.use(register)`. */
export default function register(cytoscape) {
  if (!cytoscape) return;
  cytoscape("core", "loadCypher", function (rows, options) {
    return loadCypher(this, rows, options);
  });
}

// Plain <script> use: auto-register when cytoscape is a global.
if (typeof globalThis !== "undefined" && typeof globalThis.cytoscape === "function") {
  register(globalThis.cytoscape);
}
