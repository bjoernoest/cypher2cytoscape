/**
 * cypherToElements -- Cypher results to Cytoscape.js elements.
 *
 * Driver-agnostic by design: values are recognised by shape, not by class, so
 * the same function handles neo4j-driver records and Relate's WASM results
 * without importing either.
 *
 *   import { cypherToElements } from "./cypher-to-elements.js";
 *
 *   const { elements, stats } = cypherToElements(records);
 *   const cy = cytoscape({ container, elements });
 *
 * @module cypher-to-elements
 */

/** @typedef {{ data: Record<string, any>, classes?: string }} CyElement */

const DEFAULTS = {
  /** Extract a stable id. Return a string, or null to fall back. */
  nodeId: null,
  edgeId: null,
  /** Pick the display label. Default: name/title/id-ish property, else the id. */
  nodeLabel: null,
  edgeLabel: null,
  /** Put node labels / relationship type into `classes` for styling. */
  classes: true,
  /** true (all), false (none), or an array of property names. */
  properties: true,
  /**
   * Which nodes to keep: an array of labels (a node with any of them is kept)
   * or a predicate `(node) => boolean`. null keeps all. Edges to a node left
   * out this way are left out too, and are not counted as dangling.
   */
  nodeLabels: null,
  /** Which relationships to keep: an array of types, or `(rel) => boolean`. */
  edgeTypes: null,
  /** "drop" | "stub" | "error" -- edges whose endpoints are absent. */
  danglingEdges: "drop",
  /** Prefix applied to synthesised stub node ids. */
  stubPrefix: "stub:",
  /**
   * Prefix for relationship ids that are bare numbers. Engines that number
   * nodes and relationships separately (Relate, legacy Neo4j `identity`) would
   * otherwise give node 0 and relationship 0 the same id, which Cytoscape
   * rejects. String ids (Neo4j 5 elementId) and custom edgeId are left alone.
   */
  numericEdgePrefix: "rel:",
  /**
   * Properties whose name collides with a key Cytoscape or this converter
   * owns (`id`, `source`, `target`, `parent`, …) are kept under this prefix
   * instead of overwriting it. `id` is a common property name, and a node
   * carrying one used to silently replace its own element id, which left
   * every edge pointing at an id no node had. Set to "" or null to drop
   * colliding properties instead.
   */
  reservedPrefix: "prop_",
};

/**
 * Keys the element's own structure uses. `parent` is Cytoscape's compound
 * parent: a property of that name would move the node under a parent that
 * does not exist.
 */
const RESERVED_NODE_KEYS = new Set(["id", "parent", "label", "labels"]);
const RESERVED_EDGE_KEYS = new Set(["id", "source", "target", "label", "type"]);

const LABEL_CANDIDATES = ["name", "title", "label", "symbol", "id"];

// ---------------------------------------------------------------------------
// value coercion
// ---------------------------------------------------------------------------

/** neo4j-driver Integer: {low, high}. Narrow enough not to catch real data. */
const isIntegerLike = (v) =>
  v !== null &&
  typeof v === "object" &&
  typeof v.low === "number" &&
  typeof v.high === "number" &&
  Object.keys(v).length === 2;

/**
 * Turn a driver value into something Cytoscape and JSON can hold.
 * Large integers become strings rather than losing precision silently.
 */
export function coerce(value) {
  if (value === null || value === undefined) return null;
  if (isIntegerLike(value)) {
    const n = value.high * 2 ** 32 + (value.low >>> 0);
    return Number.isSafeInteger(n) ? n : String(n);
  }
  if (typeof value === "bigint") {
    return value >= BigInt(Number.MIN_SAFE_INTEGER) &&
      value <= BigInt(Number.MAX_SAFE_INTEGER)
      ? Number(value)
      : value.toString();
  }
  if (Array.isArray(value)) return value.map(coerce);
  if (value instanceof Date) return value.toISOString();
  if (typeof value === "object") {
    // Temporal / spatial types expose a meaningful toString(); anything else
    // plain is passed through field by field.
    if (typeof value.toString === "function" &&
        value.toString !== Object.prototype.toString) {
      return value.toString();
    }
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, coerce(v)])
    );
  }
  return value;
}

/** Stringify any identity the drivers use: elementId, identity, or a number. */
function idString(value) {
  if (value === null || value === undefined) return null;
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "bigint") {
    return String(value);
  }
  if (isIntegerLike(value)) return String(coerce(value));
  if (typeof value.toString === "function") return value.toString();
  return null;
}

// ---------------------------------------------------------------------------
// shape detection
// ---------------------------------------------------------------------------

const isObj = (v) => v !== null && typeof v === "object";

export function isNodeLike(v) {
  return (
    isObj(v) &&
    Array.isArray(v.labels) &&
    isObj(v.properties) &&
    (v.elementId !== undefined ||
      v.identity !== undefined ||
      v.id !== undefined)
  );
}

export function isRelationshipLike(v) {
  if (!isObj(v) || typeof v.type !== "string" || !isObj(v.properties)) {
    return false;
  }
  return (
    v.startNodeElementId !== undefined ||
    v.endNodeElementId !== undefined ||
    v.startElementId !== undefined ||
    v.endElementId !== undefined ||
    v.startId !== undefined ||
    v.endId !== undefined ||
    v.startNodeId !== undefined ||
    v.endNodeId !== undefined ||
    v.startNode !== undefined ||
    v.endNode !== undefined ||
    v.start_node !== undefined ||
    v.end_node !== undefined ||
    v.start !== undefined ||
    v.end !== undefined
  );
}

export function isPathLike(v) {
  if (!isObj(v)) return false;
  if (Array.isArray(v.segments)) return true;
  return isNodeLike(v.start) && Array.isArray(v.relationships);
}

// ---------------------------------------------------------------------------
// extraction
// ---------------------------------------------------------------------------

function nodeIdentity(node, opts) {
  const custom = opts.nodeId ? opts.nodeId(node) : null;
  if (custom !== null && custom !== undefined) return String(custom);
  return idString(node.elementId ?? node.identity ?? node.id);
}

function relEndpoints(rel) {
  return {
    source: idString(
      rel.startNodeElementId ?? rel.startElementId ?? rel.startNodeId ??
        rel.startId ?? rel.startNode ?? rel.start_node ?? rel.start
    ),
    target: idString(
      rel.endNodeElementId ?? rel.endElementId ?? rel.endNodeId ??
        rel.endId ?? rel.endNode ?? rel.end_node ?? rel.end
    ),
  };
}

function pickProperties(properties, opts) {
  if (opts.properties === false) return {};
  const entries = Object.entries(properties);
  const kept = Array.isArray(opts.properties)
    ? entries.filter(([k]) => opts.properties.includes(k))
    : entries;
  return Object.fromEntries(kept.map(([k, v]) => [k, coerce(v)]));
}

/**
 * Move properties that would overwrite a structural key out of the way.
 *
 * The element's identity wins: a relationship's endpoints are reported against
 * entity ids, so a property that replaced `id` would break every edge to that
 * node -- and quietly, because the edge still names a plausible id.
 */
function shieldReserved(props, reserved, opts, stats, elementId) {
  const prefix = opts.reservedPrefix ?? "";
  let out = null;
  for (const key of Object.keys(props)) {
    if (!reserved.has(key)) continue;
    if (out === null) out = { ...props };
    const value = out[key];
    delete out[key];
    const moved = prefix ? `${prefix}${key}` : null;
    if (moved !== null && !(moved in props)) {
      out[moved] = value;
      stats.renamed.push({ element: elementId, key, to: moved });
    } else {
      // No prefix, or the prefixed name is itself taken: the property goes,
      // rather than shadowing something else in turn.
      stats.renamed.push({ element: elementId, key, to: null });
    }
    stats.renamedProperties++;
  }
  return out ?? props;
}

function deriveLabel(properties, fallback) {
  for (const key of LABEL_CANDIDATES) {
    const v = properties[key];
    if (typeof v === "string" && v.length) return v;
    if (typeof v === "number") return String(v);
  }
  return fallback;
}

/** Cytoscape classes must be valid identifiers; spaces split them apart. */
function sanitizeClass(name) {
  return String(name).replace(/[^\w-]/g, "_");
}

// ---------------------------------------------------------------------------
// walk
// ---------------------------------------------------------------------------

/**
 * Collect every node and relationship reachable from a record value, however
 * deeply nested -- lists of paths, maps of lists, collect() output.
 */
function walk(value, sink, seen) {
  if (value === null || value === undefined) return;

  if (isNodeLike(value)) {
    sink.node(value);
    return;
  }
  if (isRelationshipLike(value)) {
    sink.rel(value);
    return;
  }
  if (isPathLike(value) && Array.isArray(value.segments)) {
    for (const seg of value.segments) {
      walk(seg.start, sink, seen);
      walk(seg.relationship, sink, seen);
      walk(seg.end, sink, seen);
    }
    return;
  }
  if (isPathLike(value)) {
    walk(value.start, sink, seen);
    for (const r of value.relationships) walk(r, sink, seen);
    if (value.end !== undefined) walk(value.end, sink, seen);
    return;
  }
  if (Array.isArray(value)) {
    for (const v of value) walk(v, sink, seen);
    return;
  }
  if (isObj(value)) {
    // Guard against cycles in driver objects before recursing into a map.
    if (seen.has(value)) return;
    seen.add(value);
    for (const v of Object.values(value)) walk(v, sink, seen);
  }
}

/** Normalise one row into an iterable of values, whatever the driver returns. */
function rowValues(row) {
  if (row === null || row === undefined) return [];
  // neo4j-driver Record
  if (typeof row.get === "function" && Array.isArray(row.keys)) {
    return row.keys.map((k) => row.get(k));
  }
  if (typeof row.toObject === "function") return Object.values(row.toObject());
  if (Array.isArray(row)) return row;
  if (isObj(row)) return Object.values(row);
  return [row];
}

/** Turn an allow-list or predicate into a predicate; null allows all. */
function allowFilter(spec, name, pick) {
  if (spec === null || spec === undefined) return () => true;
  if (typeof spec === "function") return (v) => Boolean(spec(v));
  if (Array.isArray(spec)) {
    const allowed = new Set(spec.map(String));
    return (v) => pick(v).some((x) => allowed.has(x));
  }
  throw new TypeError(`${name} must be an array, a function or null`);
}

// ---------------------------------------------------------------------------
// main
// ---------------------------------------------------------------------------

/**
 * @param {Iterable<any>} rows  driver records, or anything row-shaped
 * @param {Partial<typeof DEFAULTS>} [options]
 * @returns {{ elements: { nodes: CyElement[], edges: CyElement[] },
 *             stats: Record<string, any> }}
 */
export function cypherToElements(rows, options = {}) {
  const opts = { ...DEFAULTS, ...options };
  if (!["drop", "stub", "error"].includes(opts.danglingEdges)) {
    throw new TypeError(
      `danglingEdges must be "drop", "stub" or "error", got ${JSON.stringify(opts.danglingEdges)}`
    );
  }

  const keepNode = allowFilter(opts.nodeLabels, "nodeLabels", (n) => n.labels);
  const keepRel = allowFilter(opts.edgeTypes, "edgeTypes", (r) => [r.type]);
  const excluded = new Set();   // ids of nodes left out by nodeLabels

  const nodes = new Map();      // assigned id -> CyElement
  const aliases = new Map();    // native elementId/identity -> assigned id
  const rels = new Map();       // id -> { element, source, target }
  const stats = {
    rows: 0,
    nodes: 0,
    edges: 0,
    duplicateNodes: 0,
    duplicateEdges: 0,
    danglingEdges: 0,
    stubNodes: 0,
    skipped: { nodesWithoutId: 0, edgesWithoutId: 0, edgesWithoutEndpoints: 0 },
    renamedProperties: 0,
    renamed: [],
    filtered: { nodes: 0, edges: 0 },
  };
  const filteredEdges = new Set();

  const sink = {
    node(n) {
      const id = nodeIdentity(n, opts);
      if (id === null) {
        stats.skipped.nodesWithoutId++;
        return;
      }
      if (nodes.has(id)) {
        stats.duplicateNodes++;
        return;
      }
      if (excluded.has(id)) return;
      if (!keepNode(n)) {
        excluded.add(id);
        const native = idString(n.elementId ?? n.identity ?? n.id);
        if (native !== null) excluded.add(native);
        stats.filtered.nodes++;
        return;
      }
      const props = shieldReserved(
        pickProperties(n.properties, opts), RESERVED_NODE_KEYS, opts, stats, id
      );
      const label = opts.nodeLabel
        ? opts.nodeLabel(n)
        : deriveLabel(n.properties, id);
      const el = {
        data: { ...props, id, label, labels: n.labels.slice() },
      };
      if (opts.classes && n.labels.length) {
        el.classes = n.labels.map(sanitizeClass).join(" ");
      }
      nodes.set(id, el);

      // Relationships always report native identities. With a custom nodeId
      // the two differ, so remember the mapping or every edge looks dangling.
      const native = idString(n.elementId ?? n.identity ?? n.id);
      if (native !== null && native !== id) aliases.set(native, id);
    },

    rel(r) {
      const custom = opts.edgeId ? opts.edgeId(r) : null;
      let id;
      if (custom !== null && custom !== undefined) {
        id = String(custom);
      } else {
        const native = r.elementId ?? r.identity ?? r.id;
        id = idString(native);
        if (id !== null && typeof native !== "string") {
          id = `${opts.numericEdgePrefix ?? ""}${id}`;
        }
      }
      if (id === null) {
        stats.skipped.edgesWithoutId++;
        return;
      }
      if (rels.has(id)) {
        stats.duplicateEdges++;
        return;
      }
      if (filteredEdges.has(id)) return;
      if (!keepRel(r)) {
        filteredEdges.add(id);
        stats.filtered.edges++;
        return;
      }
      const { source, target } = relEndpoints(r);
      if (source === null || target === null) {
        stats.skipped.edgesWithoutEndpoints++;
        return;
      }
      const props = shieldReserved(
        pickProperties(r.properties, opts), RESERVED_EDGE_KEYS, opts, stats, id
      );
      const label = opts.edgeLabel ? opts.edgeLabel(r) : r.type;
      const el = {
        data: { ...props, id, source, target, label, type: r.type },
      };
      if (opts.classes) el.classes = sanitizeClass(r.type);
      rels.set(id, { element: el, source, target });
    },
  };

  const seen = new WeakSet();
  for (const row of rows) {
    stats.rows++;
    for (const value of rowValues(row)) walk(value, sink, seen);
  }

  // Resolve endpoints only once every row has been seen: a relationship may
  // arrive before the row that carries its end nodes.
  // Stubs made for an earlier edge are not real endpoints: a later edge to the
  // same missing node is dangling too, and is counted as such.
  const stubIds = new Set();
  const resolve = (id) =>
    nodes.has(id) && !stubIds.has(id) ? id : (aliases.has(id) ? aliases.get(id) : null);

  const edges = [];
  const dangling = [];
  for (const { element, source, target } of rels.values()) {
    // An edge to a node that nodeLabels left out goes with it: that is the
    // caller's choice, not a missing endpoint.
    if (excluded.has(source) || excluded.has(target)) {
      stats.filtered.edges++;
      continue;
    }
    const src = resolve(source);
    const tgt = resolve(target);
    const missing = [];
    if (src === null) missing.push(source);
    if (tgt === null) missing.push(target);
    if (!missing.length) {
      element.data.source = src;
      element.data.target = tgt;
      edges.push(element);
      continue;
    }
    stats.danglingEdges++;
    dangling.push({ id: element.data.id, missing });
    if (opts.danglingEdges === "stub") {
      for (const id of missing) {
        if (!nodes.has(id)) {
          nodes.set(id, {
            data: { id, label: `${opts.stubPrefix}${id}`, labels: [], stub: true },
            classes: "stub",
          });
          stubIds.add(id);
          stats.stubNodes++;
        }
      }
      // Keep whichever endpoint did resolve; stub stands in for the other.
      element.data.source = src ?? source;
      element.data.target = tgt ?? target;
      edges.push(element);
    }
    // "drop": the edge is simply not pushed.
  }

  if (opts.danglingEdges === "error" && dangling.length) {
    const sample = dangling.slice(0, 3)
      .map((d) => `${d.id} -> missing ${d.missing.join(", ")}`)
      .join("; ");
    throw new Error(
      `cypherToElements: ${dangling.length} relationship(s) reference nodes that ` +
      `were not returned (${sample}). Return both endpoints in the query, or ` +
      `set danglingEdges to "drop" or "stub".`
    );
  }

  stats.nodes = nodes.size;
  stats.edges = edges.length;
  stats.dangling = dangling;

  return { elements: { nodes: [...nodes.values()], edges }, stats };
}

export default cypherToElements;
