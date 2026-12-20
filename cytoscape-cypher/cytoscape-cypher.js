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
  // A stub left by an earlier call is the exception: now that the real node
  // has arrived, it takes the real data in place, keeping position and edges.
  const isStubInGraph = (n) => !n.data.stub && cy.getElementById(n.data.id).data("stub") === true;
  const upgrades = nodes.filter(isStubInGraph);
  const newNodes = nodes.filter((n) => !have(n.data.id));
  const newEdges = edges.filter((e) => !have(e.data.id));

  let added = cy.collection();
  let upgraded = cy.collection();
  cy.batch(() => {
    for (const n of upgrades) {
      const el = cy.getElementById(n.data.id);
      el.removeData("stub");
      el.data(n.data);
      el.classes(n.classes ?? "");
      upgraded = upgraded.union(el);
    }
    added = cy.add([...newNodes, ...newEdges]);
  });

  if (layout && added.nonempty()) added.layout(layout).run();

  return {
    added,
    upgraded,
    stats: {
      ...stats,
      danglingEdges: dangling.length,
      stubNodes: danglingEdges === "stub" ? unresolved.size : 0,
      dangling,
      resolvedInGraph: resolved.size,
      addedNodes: added.nodes().length,
      addedEdges: added.edges().length,
      upgradedStubs: upgraded.length,
      alreadyPresent:
        nodes.length - newNodes.length - upgrades.length + edges.length - newEdges.length,
    },
  };
}

// ---------------------------------------------------------------------------
// expansion
// ---------------------------------------------------------------------------

const DIRECTIONS = { both: ["-", "-"], out: ["-", "->"], in: ["<-", "-"] };

/**
 * Cypher for "this node and its neighbours", with the filters in the query so
 * nothing unwanted is fetched. Values are parameters; LIMIT and numeric ids are
 * written in as checked integers, because neo4j-driver sends JS numbers as
 * floats and Neo4j refuses a float LIMIT.
 *
 * @param {string|number} id   the node's element id
 * @param {object} [options]
 *   idFunction  "elementId" (Neo4j 5, Relate) or "id" (Relate's numeric ids,
 *               legacy Neo4j). Default: "id" when the id is all digits.
 *   types       relationship types to follow (default: all)
 *   labels      neighbour labels to pull (default: all)
 *   direction   "both" (default), "out" or "in"
 *   limit       maximum rows (default 100; null for none)
 * @returns {{ query: string, params: Record<string, any> }}
 */
export function expandQuery(id, options = {}) {
  const {
    idFunction = /^\d+$/.test(String(id)) ? "id" : "elementId",
    types = null,
    labels = null,
    direction = "both",
    limit = 100,
  } = options;

  const arrows = DIRECTIONS[direction];
  if (!arrows) throw new TypeError(`direction must be "both", "out" or "in", got ${JSON.stringify(direction)}`);
  if (limit !== null && !(Number.isInteger(limit) && limit > 0)) {
    throw new TypeError(`limit must be a positive integer or null, got ${JSON.stringify(limit)}`);
  }

  const params = {};
  const where = [];
  if (idFunction === "id") {
    const n = Number(id);
    if (!Number.isSafeInteger(n)) throw new TypeError(`idFunction "id" needs an integer id, got ${JSON.stringify(id)}`);
    where.push(`id(n) = ${n}`);
  } else if (idFunction === "elementId") {
    where.push("elementId(n) = $id");
    params.id = String(id);
  } else {
    throw new TypeError(`idFunction must be "elementId" or "id", got ${JSON.stringify(idFunction)}`);
  }
  if (types) {
    where.push("type(r) IN $types");
    params.types = [...types];
  }
  if (labels) {
    where.push("any(l IN labels(m) WHERE l IN $labels)");
    params.labels = [...labels];
  }

  const query =
    `MATCH (n)${arrows[0]}[r]${arrows[1]}(m) WHERE ${where.join(" AND ")} ` +
    `RETURN n, r, m${limit === null ? "" : ` LIMIT ${limit}`}`;
  return { query, params };
}

/** Whatever a driver call returned, as rows. */
function asRows(result) {
  if (Array.isArray(result)) return result;
  if (result && Array.isArray(result.records)) return result.records;   // neo4j-driver
  if (result && Array.isArray(result.rows)) return result.rows;         // Relate
  throw new TypeError("expandCypher: run() must return rows, { records } or { rows }");
}

/**
 * Pull a node's neighbours into the graph: build the query, run it with your
 * driver, merge the result.
 *
 * @param {import("cytoscape").Core} cy
 * @param {string|import("cytoscape").NodeSingular} node
 * @param {(query: string, params: object) => any} run  returns rows, a
 *        neo4j-driver result ({ records }), a Relate result ({ rows }), or a
 *        promise of any of them
 * @param {object} [options]  expandQuery's options, plus loadCypher's
 */
export async function expandCypher(cy, node, run, options = {}) {
  const { idFunction, types, labels, direction, limit, ...loadOptions } = options;
  const id = typeof node === "object" && node !== null && typeof node.id === "function"
    ? node.id()
    : node;
  const { query, params } = expandQuery(id, { idFunction, types, labels, direction, limit });
  const rows = asRows(await run(query, params));
  return loadCypher(cy, rows, loadOptions);
}

/** The Cytoscape registration function: `cytoscape.use(register)`. */
export default function register(cytoscape) {
  if (!cytoscape) return;
  cytoscape("core", "loadCypher", function (rows, options) {
    return loadCypher(this, rows, options);
  });
  cytoscape("core", "expandCypher", function (node, run, options) {
    return expandCypher(this, node, run, options);
  });
}

// Plain <script> use: auto-register when cytoscape is a global.
if (typeof globalThis !== "undefined" && typeof globalThis.cytoscape === "function") {
  register(globalThis.cytoscape);
}
