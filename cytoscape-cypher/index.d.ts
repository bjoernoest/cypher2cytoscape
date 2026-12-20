import type { Core, CollectionReturnValue, LayoutOptions, NodeSingular } from "cytoscape";
import type { ConversionOptions, ConversionStats } from "cypher-to-elements";

export interface LoadCypherOptions extends Omit<ConversionOptions, "danglingEdges"> {
  /** "drop" (default), "stub" or "error" -- applied to endpoints neither returned nor already in the graph. */
  danglingEdges?: "drop" | "stub" | "error";
  /** Remove every existing element first. Default false: results are merged. */
  replace?: boolean;
  /** Run this layout on the added elements. Default false. */
  layout?: LayoutOptions | false;
}

export interface LoadCypherResult {
  added: CollectionReturnValue;
  /** Stub nodes from earlier calls that this call's rows filled in, in place. */
  upgraded: CollectionReturnValue;
  stats: ConversionStats & {
    resolvedInGraph: number;
    addedNodes: number;
    addedEdges: number;
    upgradedStubs: number;
    alreadyPresent: number;
  };
}

export function loadCypher(cy: Core, rows: Iterable<unknown>, options?: LoadCypherOptions): LoadCypherResult;

export interface ExpandQueryOptions {
  /** "elementId" (Neo4j 5, Relate) or "id" (numeric ids). Default: "id" when the id is all digits. */
  idFunction?: "elementId" | "id";
  /** Relationship types to follow. Default: all. */
  types?: string[] | null;
  /** Neighbour labels to pull. Default: all. */
  labels?: string[] | null;
  /** Default "both". */
  direction?: "both" | "out" | "in";
  /** Maximum rows. Default 100; null for no limit. */
  limit?: number | null;
}

export function expandQuery(
  id: string | number,
  options?: ExpandQueryOptions
): { query: string; params: Record<string, unknown> };

/** Runs a query and returns rows, a neo4j-driver result, a Relate result, or a promise of one. */
export type CypherRunner = (query: string, params: Record<string, unknown>) => unknown;

export type ExpandCypherOptions = ExpandQueryOptions & LoadCypherOptions;

export function expandCypher(
  cy: Core,
  node: string | NodeSingular,
  run: CypherRunner,
  options?: ExpandCypherOptions
): Promise<LoadCypherResult>;
export default function register(cytoscape: unknown): void;

declare module "cytoscape" {
  interface Core {
    loadCypher(rows: Iterable<unknown>, options?: LoadCypherOptions): LoadCypherResult;
    expandCypher(node: string | NodeSingular, run: CypherRunner, options?: ExpandCypherOptions): Promise<LoadCypherResult>;
  }
}
