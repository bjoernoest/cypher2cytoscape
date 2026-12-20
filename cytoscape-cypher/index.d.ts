import type { Core, CollectionReturnValue, LayoutOptions } from "cytoscape";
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
export default function register(cytoscape: unknown): void;

declare module "cytoscape" {
  interface Core {
    loadCypher(rows: Iterable<unknown>, options?: LoadCypherOptions): LoadCypherResult;
  }
}
