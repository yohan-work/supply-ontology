import type { Graph } from "../ontology/graph.ts";
import type { Finding } from "../ontology/types.ts";

/** Hides steps the page already shows elsewhere: the change itself, countries and our own sub-assemblies between part and product. */
export function visiblePath(g: Graph, path: string[]): string[] {
  const first = path.find((id) => g.get(id).type === "Part");
  return path.filter((id) => { const t = g.get(id).type; return t !== "RegulationChange" && t !== "Country" && (t !== "Part" || id === first || g.get(id).props.category !== "ASSEMBLY"); });
}
const BASE: Record<string, number> = { RegulationChange: 0, TariffMeasure: 1, ControlMeasure: 1, ListedParty: 1, HSCode: 2, ECCN: 2, Part: 3, Product: 5, Order: 6, Company: 7, Country: 9 };
export interface Placed { id: string; x: number; y: number; findings: Finding[] }
export interface PathEdge { id: string; from: string; to: string; findings: Finding[] }

/** Fixed left-to-right columns by layer. Rows follow the average row of the previous column to limit crossings. */
export function layoutPaths(g: Graph, findings: Finding[]): { nodes: Placed[]; edges: PathEdge[] } {
  const col = new Map<string, number>(), by = new Map<string, Finding[]>(), edges = new Map<string, PathEdge>();
  for (const f of findings) {
    let prev = -1;
    const path = visiblePath(g, f.path);
    path.forEach((id, i) => {
      const t = g.get(id).type, listing = t === "Company" && (f.kind === "SCREENING_HIT" || f.path.indexOf(id) === 1);
      prev = Math.max(prev + 1, listing ? 3 : BASE[t]!);
      col.set(id, Math.max(col.get(id) ?? 0, prev));
      (by.get(id) ?? by.set(id, []).get(id)!).push(f);
      const p = path[i - 1];
      if (p) { const k = `${p}>${id}`; (edges.get(k) ?? edges.set(k, { id: k, from: p, to: id, findings: [] }).get(k)!).findings.push(f); }
    });
  }
  const used = [...new Set(col.values())].sort((a, b) => a - b), row = new Map<string, number>(), nodes: Placed[] = [];
  const cols = used.map((c) => [...col].filter(([, v]) => v === c).map(([id]) => id));
  const tallest = Math.max(1, ...cols.map((c) => c.length));
  let x = 0;
  cols.forEach((ids, i) => {
    // Ownership links carry a percentage label, so they need a wider gap.
    const owned = ids.some((id) => [...edges.values()].some((e) => e.to === id && g.from(e.from, "OWNED_BY").some((o) => o.to === id)));
    if (i) x += owned ? 262 : 204;
    const weight = (id: string) => { const ps = [...edges.values()].filter((e) => e.to === id && row.has(e.from)).map((e) => row.get(e.from)!); return ps.length ? ps.reduce((a, b) => a + b, 0) / ps.length : 0; };
    ids.sort((a, b) => weight(a) - weight(b) || a.localeCompare(b));
    const step = Math.min(3, tallest / ids.length), pad = (tallest - step * ids.length) / 2;
    ids.forEach((id, j) => { const y = pad + step * (j + 0.5); row.set(id, y); nodes.push({ id, x, y: y * 92, findings: by.get(id)! }); });
  });
  return { nodes, edges: [...edges.values()] };
}
