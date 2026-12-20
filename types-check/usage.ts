// Compiled with `tsc --noEmit` in CI: the hand-written .d.ts files must
// describe the API as it is used. Nothing here runs.
import cytoscape from "cytoscape";
import cypher, { loadCypher, expandQuery, expandCypher } from "cytoscape-cypher";
import cypherToElements, { cypherToElements as named, coerce, type ConversionOptions } from "cypher-to-elements";

cytoscape.use(cypher);
const cy = cytoscape({ headless: true });

const options: ConversionOptions = {
  nodeLabels: ["Person"],
  edgeTypes: (rel) => rel.type !== "X",
  danglingEdges: "stub",
  numericEdgePrefix: "e",
  properties: ["name"],
};
const { elements, stats } = cypherToElements([], options);
const firstId: string | undefined = elements.nodes[0]?.data.id;
const filtered: number = stats.filtered.nodes + stats.filtered.edges;
const dangling: string[] = stats.dangling.flatMap((d) => d.missing);
named([]);
coerce({ low: 1, high: 0 });

const result = cy.loadCypher([], { replace: true, layout: { name: "cose" }, nodeLabels: ["A"] });
const n: number = result.stats.addedNodes + result.stats.upgradedStubs + result.stats.filtered.edges;
result.added.nodes();
result.upgraded.length;
loadCypher(cy, [], { danglingEdges: "error" });

const { query, params } = expandQuery("4:x:1", { types: ["KNOWS"], direction: "out", limit: null });
const q: string = query;
const p: Record<string, unknown> = params;

async function expand() {
  const r1 = await cy.expandCypher(cy.nodes()[0], async (text, args) => ({ records: [] }), { labels: ["A"], layout: false });
  const r2 = await expandCypher(cy, "12", () => [], { idFunction: "id" });
  return r1.stats.addedEdges + r2.stats.addedNodes;
}

// @ts-expect-error: not a dangling mode
cypherToElements([], { danglingEdges: "ignore" });
// @ts-expect-error: not a direction
expandQuery(1, { direction: "up" });

export { firstId, filtered, dangling, n, q, p, expand };
