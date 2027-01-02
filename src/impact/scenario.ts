/** What-if: edits one order on a copy of the graph and runs the same engine again. Nothing is saved. */
import { z } from "zod";
import { Graph } from "../ontology/graph.ts";
import type { Change, Exclusion, Finding, OntEdge } from "../ontology/types.ts";
import type { RuleBook } from "../rules/rules.ts";
import { runImpact } from "./engine.ts";

const date = z.string().regex(/^\d{4}-\d{2}-\d{2}$/).refine((d) => { const t = Date.parse(d + "T00:00:00Z"); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === d; }, "없는 날짜예요.");
export const EditSchema = z.object({ ship_date: date, ship_to: z.string().regex(/^[A-Z]{2}$/), end_user: z.string().max(60), seller: z.string().max(60), item: z.string().max(60), qty: z.number().int().positive().max(1_000_000) }).partial();
export type Edit = z.infer<typeof EditSchema>;
export interface Verdict { finding: Finding | null; exclusion: Exclusion | null }
export interface Compare { changeId: string; before: Verdict; after: Verdict; changed: boolean }

const LINKS = { end_user: ["END_USER", "Company"], seller: ["SELLER", "Company"], item: ["OF_PRODUCT", null], ship_to: ["SHIPS_TO", "Country"] } as const;
export function applyEdit(g: Graph, orderId: string, edit: Edit): Graph {
  const o = g.nodes.get(orderId); if (o?.type !== "Order") throw new Error("없는 주문이에요.");
  const moved = new Map<string, string>();
  for (const k of ["end_user", "seller", "item", "ship_to"] as const) {
    const v = edit[k]; if (v === undefined) continue;
    const to = k === "ship_to" ? `cty_${v}` : v, n = g.nodes.get(to), want = LINKS[k][1];
    if (!n || (want ? n.type !== want : !["Product", "Part"].includes(n.type))) throw new Error(`${v}: 고를 수 없는 값이에요.`);
    moved.set(LINKS[k][0], to);
  }
  const props = { ...o.props, ...(edit.ship_date && { ship_date: edit.ship_date }), ...(edit.ship_to && { ship_to: edit.ship_to }), ...(edit.qty && { qty: edit.qty }) };
  const edges: OntEdge[] = g.edges.map((e) => (e.from === orderId && moved.has(e.type) ? { ...e, to: moved.get(e.type)!, id: `${e.type}:${orderId}:${moved.get(e.type)}` } : e));
  return new Graph([...g.nodes.values()].map((n) => (n.id === orderId ? { ...o, props } : n)), edges);
}
export function compare(g: Graph, orderId: string, edit: Edit, changes: Change[], rules: RuleBook): Compare[] {
  const next = applyEdit(g, orderId, edit);
  const of = (x: Graph, c: Change): Verdict => { const r = runImpact(x, c, rules); return { finding: r.findings.find((f) => f.affectedId === orderId) ?? null, exclusion: r.exclusions.find((e) => e.orderId === orderId) ?? null }; };
  const key = (v: Verdict) => JSON.stringify([v.finding?.kind, v.finding?.measureId, v.finding?.estimateUsd, v.finding?.reason, v.exclusion?.code]);
  return changes.filter((c) => c.kind !== "WATCH").map((c) => { const before = of(g, c), after = of(next, c); return { changeId: c.id, before, after, changed: key(before) !== key(after) }; });
}
