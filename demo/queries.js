/**
 * The queries the demo offers. Shared with the tests, which run each one
 * against graph.rl so the page cannot ship a broken example.
 */

/**
 * Neighbourhood of one node, by Relate's numeric id (the element id), pulling
 * only the chosen relationship types and neighbour labels. Filtering in the
 * query means the rest is never fetched.
 */
export const EXPAND =
  "MATCH (n)-[r]-(m) WHERE id(n) = $id AND type(r) IN $types " +
  "AND any(l IN labels(m) WHERE l IN $labels) RETURN n, r, m";

/** What the open database holds, to offer as choices. */
export const LABELS = "MATCH (n) UNWIND labels(n) AS l RETURN DISTINCT l ORDER BY l";
export const TYPES = "MATCH ()-[r]->() RETURN DISTINCT type(r) AS t ORDER BY t";

export const EXAMPLES = [
  {
    title: "Germany and its neighbours",
    note: "Double-click any node to pull in its neighbours.",
    query: "MATCH (c:Country {iso: 'DE'})-[r]-(m)\nRETURN c, r, m",
  },
  {
    title: "Along the Danube",
    note: "A path query: each row is a flat list of nodes and relationships.",
    query:
      "MATCH p = (:City)-[:ON]->(:River {name: 'Danube'})-[:FLOWS_THROUGH]->(:Country)\nRETURN p",
  },
  {
    title: "Capitals on rivers",
    note: "Paths again, across several rivers.",
    query: "MATCH p = (:Country)<-[:CAPITAL_OF]-(:City)-[:ON]->(:River)\nRETURN p",
  },
  {
    title: "Borders only (relationships without nodes)",
    note:
      "RETURN r gives edges whose endpoints were not returned. Dropped by default; " +
      "switch to “stub” to see placeholders, or load Germany first so they resolve.",
    query: "MATCH ()-[r:BORDERS]->()\nRETURN r",
  },
  {
    title: "Everything",
    note: "42 nodes, 75 relationships.",
    query: "MATCH (a)-[r]->(b)\nRETURN a, r, b",
  },
];
