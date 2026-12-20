/**
 * Type declarations for cypher-to-elements.
 *
 * Values are recognised by shape rather than by class, so driver types are
 * intentionally loose: anything a Neo4j driver or Relate's WASM build returns
 * is acceptable as a row.
 */

/** Anything row-shaped: a driver Record, a plain object, or an array. */
export type Row = unknown;

export interface NodeData {
  id: string;
  label: string;
  labels: string[];
  [property: string]: unknown;
}

export interface EdgeData {
  id: string;
  source: string;
  target: string;
  label: string;
  type: string;
  [property: string]: unknown;
}

export interface CyElement<D> {
  data: D;
  /** Space-separated classes: node labels, or the relationship type. */
  classes?: string;
}

export interface DanglingEdge {
  /** Element id of the edge whose endpoints were not all returned. */
  id: string;
  /** The endpoint ids that could not be resolved. */
  missing: string[];
}

export interface ConversionStats {
  rows: number;
  nodes: number;
  edges: number;
  duplicateNodes: number;
  duplicateEdges: number;
  danglingEdges: number;
  stubNodes: number;
  skipped: {
    nodesWithoutId: number;
    edgesWithoutId: number;
    edgesWithoutEndpoints: number;
  };
  /** Left out by nodeLabels / edgeTypes (edges include those to a left-out node). */
  filtered: { nodes: number; edges: number };
  /** One entry per dangling edge, whatever the danglingEdges mode. */
  dangling: DanglingEdge[];
}

export interface ConversionOptions {
  /** Stable element id for a node. Return null to fall back to elementId. */
  nodeId?: ((node: any) => string | number | null | undefined) | null;
  /** Stable element id for an edge. */
  edgeId?: ((relationship: any) => string | number | null | undefined) | null;
  /** Display label for a node; defaults to name/title/label/symbol/id. */
  nodeLabel?: ((node: any) => string) | null;
  /** Display label for an edge; defaults to the relationship type. */
  edgeLabel?: ((relationship: any) => string) | null;
  /** Put node labels and relationship type into `classes`. Default true. */
  classes?: boolean;
  /** true for all properties, false for none, or an allow-list. */
  properties?: boolean | string[];
  /**
   * Keep only these nodes: labels (a node with any of them is kept) or a
   * predicate. Edges to a node left out are left out too, not counted dangling.
   */
  nodeLabels?: string[] | ((node: any) => boolean) | null;
  /** Keep only these relationships: types, or a predicate. */
  edgeTypes?: string[] | ((relationship: any) => boolean) | null;
  /**
   * What to do with an edge whose endpoints were not returned.
   * "drop" (default) omits it, "stub" synthesises a `.stub` node, "error"
   * throws naming the offending edges.
   */
  danglingEdges?: "drop" | "stub" | "error";
  /** Prefix for synthesised stub node labels. Default "stub:". */
  stubPrefix?: string;
  /**
   * Prefix for relationship ids that are bare numbers (Relate, legacy Neo4j
   * `identity`), so relationship 0 does not collide with node 0. Default
   * "rel:". String ids and custom `edgeId` results are not prefixed.
   */
  numericEdgePrefix?: string;
}

export interface ConversionResult {
  elements: {
    nodes: CyElement<NodeData>[];
    edges: CyElement<EdgeData>[];
  };
  stats: ConversionStats;
}

/** Convert Cypher result rows into Cytoscape.js elements. */
export function cypherToElements(
  rows: Iterable<Row>,
  options?: ConversionOptions
): ConversionResult;

/** Unwrap driver integers and temporal types into JSON-safe values. */
export function coerce(value: unknown): unknown;

export function isNodeLike(value: unknown): boolean;
export function isRelationshipLike(value: unknown): boolean;
export function isPathLike(value: unknown): boolean;

export default cypherToElements;
