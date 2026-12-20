import init, * as relate from "@relate/relate-wasm";
import cytoscape from "cytoscape";
import cypher, { expandQuery } from "cytoscape-cypher";
import { openBundle } from "./relate-db.js";
import { EXAMPLES, LABELS, TYPES } from "./queries.js";

cytoscape.use(cypher);

const $ = (id) => document.getElementById(id);
const css = (name) => getComputedStyle(document.documentElement).getPropertyValue(name).trim();

const cy = cytoscape({
  container: $("cy"),
  style: [
    { selector: "node", style: {
      "label": "data(label)", "font-size": 11, "color": "#1d1d1b",
      "text-valign": "bottom", "text-margin-y": 4,
      "text-outline-color": "#f7f7f5", "text-outline-width": 2,
      "width": 18, "height": 18, "background-color": css("--stub"),
    } },
    { selector: "node.Country", style: { "background-color": css("--country"), "width": 26, "height": 26, "font-weight": 600 } },
    { selector: "node.City", style: { "background-color": css("--city"), "shape": "round-rectangle" } },
    { selector: "node.River", style: { "background-color": css("--river"), "shape": "diamond", "width": 22, "height": 22 } },
    { selector: "node.stub", style: {
      "background-color": "#fff", "border-width": 2, "border-style": "dashed",
      "border-color": css("--stub"), "color": css("--stub"),
    } },
    { selector: "node:selected", style: { "border-width": 3, "border-color": "#1d1d1b", "border-style": "solid" } },
    { selector: "edge", style: {
      "width": 1.5, "line-color": "#c9c8c2", "curve-style": "bezier",
      "target-arrow-shape": "triangle", "target-arrow-color": "#c9c8c2", "arrow-scale": 0.8,
      "label": "", "font-size": 8.5, "color": "#55554f",
      "text-rotation": "autorotate", "text-background-color": "#f7f7f5", "text-background-opacity": 1,
      "text-background-padding": 1,
    } },
    { selector: "edge.BORDERS", style: { "target-arrow-shape": "none", "line-color": "#9fb3e8" } },
    { selector: "edge.FLOWS_THROUGH", style: { "line-color": "#8cc9c5", "target-arrow-color": "#8cc9c5", "line-style": "dashed" } },
    { selector: "edge.focus", style: { "label": "data(label)", "line-color": "#1d1d1b", "target-arrow-color": "#1d1d1b", "z-index": 10 } },
  ],
});

const layoutOpts = () => ({
  name: "cose", animate: "end", animationDuration: 400, fit: true, padding: 40,
  randomize: false, nodeRepulsion: () => 9000, idealEdgeLength: () => 70,
});

let db = null;
let running = null;

// ---------------------------------------------------------------------------
// running queries
// ---------------------------------------------------------------------------

function danglingMode() {
  return document.querySelector("input[name=dangling]:checked").value;
}

// ---------------------------------------------------------------------------
// which labels and types to pull
// ---------------------------------------------------------------------------

const checked = (box) => [...$(box).querySelectorAll("input:checked")].map((i) => i.value);
const all = (box) => [...$(box).querySelectorAll("input")].map((i) => i.value);

/** For loadCypher: null when everything is ticked, so nothing is filtered. */
function chosen(box) {
  const on = checked(box);
  return on.length === all(box).length ? null : on;
}

/** Offer the labels and types the open database actually holds. */
function fillChoices() {
  for (const [box, query, key] of [["labels", LABELS, "l"], ["types", TYPES, "t"]]) {
    $(box).innerHTML = "";
    for (const row of db.query(query).rows) {
      const label = document.createElement("label");
      const input = Object.assign(document.createElement("input"),
        { type: "checkbox", value: row[key], checked: true });
      label.append(input, row[key]);
      $(box).append(label);
    }
  }
}

/** Query Relate, merge the rows into the graph, lay out, report. */
function load(query, params, { replace, around, filter = true } = {}) {
  let result;
  let rows;
  let ms;
  try {
    ({ rows, ms } = db.query(query, params));
    result = cy.loadCypher(rows, {
      replace,
      danglingEdges: danglingMode(),
      // Expansion filters in the query instead, so the expanded node itself
      // is never left out.
      nodeLabels: filter ? chosen("labels") : null,
      edgeTypes: filter ? chosen("types") : null,
    });
  } catch (err) {
    report({ error: err.message });
    return;
  }

  const { added, stats } = result;
  // New nodes start where the user is looking: at the expanded node, or the
  // centre of what is already there, so the layout grows the graph outward.
  const origin = around ?? (cy.nodes().not(added).nonempty()
    ? cy.nodes().not(added).boundingBox()
    : null);
  const centre = origin?.x1 !== undefined
    ? { x: (origin.x1 + origin.x2) / 2, y: (origin.y1 + origin.y2) / 2 }
    : origin ?? { x: 0, y: 0 };
  added.nodes().forEach((n, i) => {
    const a = (2 * Math.PI * i) / Math.max(added.nodes().length, 1);
    n.position({ x: centre.x + 60 * Math.cos(a), y: centre.y + 60 * Math.sin(a) });
  });

  if (added.nonempty() || result.upgraded.nonempty()) {
    // A double-click during the previous animation would otherwise run two
    // layouts over the same nodes at once.
    running?.stop();
    running = cy.layout(layoutOpts());
    running.run();
  }
  report({ stats, rows: rows.length, ms });
  $("clear").disabled = cy.elements().empty();
}

function report({ stats, rows, ms, error }) {
  const box = $("report");
  if (error) {
    box.innerHTML = `<div class="err"></div>`;
    box.firstChild.textContent = error;
    return;
  }
  const lines = [
    ["rows", `${rows}  (${ms.toFixed(1)} ms in Relate)`],
    ["added", `${stats.addedNodes} nodes, ${stats.addedEdges} edges`],
    ["already on screen", stats.alreadyPresent],
  ];
  const left = stats.filtered.nodes + stats.filtered.edges;
  if (left) lines.push(["left out by your choice", `${stats.filtered.nodes} nodes, ${stats.filtered.edges} edges`]);
  if (stats.resolvedInGraph) lines.push(["endpoints found on screen", stats.resolvedInGraph]);
  if (stats.upgradedStubs) lines.push(["stubs filled in", stats.upgradedStubs]);
  if (stats.stubNodes) lines.push(["stub nodes added", stats.stubNodes]);
  if (stats.danglingEdges) {
    const verb = danglingMode() === "drop" ? "dropped" : "kept with stubs";
    lines.push([`dangling, ${verb}`, `<span class="warn">${stats.danglingEdges}</span>`]);
  }
  box.innerHTML = `<dl>${lines.map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`).join("")}</dl>`;
}

function showDetails(el) {
  const box = $("details");
  cy.edges().removeClass("focus");
  if (el) (el.isNode() ? el.connectedEdges() : el).addClass("focus");
  if (!el) {
    box.innerHTML = "";
    return;
  }
  const { id, label, labels, stub, source, target, ...props } = el.data();
  const kind = el.isNode()
    ? (stub ? "stub (not returned yet)" : (labels ?? []).join(", "))
    : el.data("type");
  const rows = [["element id", id], ["kind", kind], ...Object.entries(props)
    .filter(([k]) => k !== "type")
    .map(([k, v]) => [k, typeof v === "object" ? JSON.stringify(v) : v])];
  box.innerHTML = `<label class="h">Selected</label><table></table>`;
  const table = box.querySelector("table");
  for (const [k, v] of rows) {
    const tr = table.insertRow();
    tr.insertCell().textContent = k;
    tr.insertCell().textContent = String(v);
  }
}

// ---------------------------------------------------------------------------
// wiring
// ---------------------------------------------------------------------------

function pickExample(i) {
  const ex = EXAMPLES[i];
  $("query").value = ex.query;
  $("example-note").textContent = ex.note;
}

for (const [i, ex] of EXAMPLES.entries()) {
  $("example").add(new Option(ex.title, String(i)));
}
$("example").addEventListener("change", (e) => pickExample(Number(e.target.value)));
pickExample(0);

$("run").addEventListener("click", () => load($("query").value, null, { replace: $("replace").checked }));
$("query").addEventListener("keydown", (e) => {
  if ((e.ctrlKey || e.metaKey) && e.key === "Enter") $("run").click();
});
$("clear").addEventListener("click", () => {
  cy.elements().remove();
  showDetails(null);
  $("clear").disabled = true;
});

cy.on("tap", "node, edge", (e) => showDetails(e.target));
cy.on("tap", (e) => { if (e.target === cy) showDetails(null); });

cy.on("dbltap", "node", (e) => {
  const node = e.target;
  // Relate's element ids here are its numeric node ids (stubs carry the same
  // id), which expandQuery recognises and matches with id(n).
  const { query, params } = expandQuery(node.id(), {
    labels: checked("labels"), types: checked("types"),
  });
  load(query, params, { replace: false, around: node.position(), filter: false });
  showDetails(node);
});

$("file").addEventListener("change", async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    const next = openBundle(relate, new Uint8Array(await file.arrayBuffer()));
    db?.close();
    db = next;
    fillChoices();
    cy.elements().remove();
    $("query").value = "MATCH (a)-[r]->(b)\nRETURN a, r, b\nLIMIT 100";
    $("example-note").textContent = `Opened ${file.name}.`;
    $("run").click();
  } catch (err) {
    report({ error: err.message });
  }
});

// ---------------------------------------------------------------------------
// boot
// ---------------------------------------------------------------------------

try {
  const [, bytes] = await Promise.all([
    init(),
    fetch("graph.rl").then((r) => {
      if (!r.ok) throw new Error(`graph.rl: HTTP ${r.status}`);
      return r.arrayBuffer();
    }),
  ]);
  db = openBundle(relate, new Uint8Array(bytes));
  fillChoices();
  $("status").remove();
  $("run").disabled = false;
  $("run").click();
} catch (err) {
  $("status").classList.add("err");
  $("status").textContent = `Could not start Relate: ${err.message}`;
}
