/** Supply allocation: which orders wait longer when a supplier, at any tier, delivers less. Pure and deterministic. */
import type { Graph } from "../ontology/graph.ts";
import type { OntNode, SupplyMeasure } from "../ontology/types.ts";
import type { RuleBook } from "../rules/rules.ts";

export const addDays = (iso: string, n: number) => new Date(Date.parse(iso + "T00:00:00Z") + n * 864e5).toISOString().slice(0, 10);
export const daysBetween = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / 864e5);
export interface Receipt { on: string; qty: number; on_hand: boolean }
export interface Demand { orderId: string; needBy: string; qty: number }

/** Day each demand is fully covered, serving the earliest need first. Null when the plan never covers it. */
export function allocate(receipts: Receipt[], demands: Demand[]): Map<string, string | null> {
  const inbound = [...receipts].sort((a, b) => (a.on < b.on ? -1 : a.on > b.on ? 1 : 0)), out = new Map<string, string | null>();
  let need = 0, have = 0, i = 0, day = "";
  for (const d of [...demands].sort((a, b) => (a.needBy < b.needBy ? -1 : a.needBy > b.needBy ? 1 : a.orderId < b.orderId ? -1 : 1))) {
    need += d.qty;
    while (have < need && i < inbound.length) { have += inbound[i]!.qty; day = inbound[i]!.on; i++; }
    out.set(d.orderId, have < need ? null : day > d.needBy ? day : d.needBy);
  }
  return out;
}

export type Outcome =
  | { kind: "OUT"; code: "NOT_SALE" | "ALREADY_DELIVERED" | "NO_CUT_PART" }
  | { kind: "GAP"; part: OntNode; missing: "PLAN" | "LEAD_TIME"; path: string[] }
  | { kind: "COVERED"; part: OntNode; need: number; needBy: string; at: string }
  | { kind: "DELAY"; part: OntNode; need: number; needBy: string; before: string; after: string | null; firstCut: string; path: string[] };

const supply = (g: Graph, id: string) => g.from(id, "SUPPLIED_BY");
const planOf = (g: Graph, id: string) => supply(g, id).flatMap((e) => (e.props.plan as Receipt[] | undefined) ?? []);
/** Slowest supplier's lead time, or null when none is on record. */
const leadOf = (g: Graph, id: string) => { const t = supply(g, id).map((e) => e.props.lead_time_days).filter((x): x is number => typeof x === "number" && x > 0); return t.length ? Math.max(...t) : null; };
const pathsTo = (g: Graph, from: string, to: string) => (from === to ? [[from]] : g.bomPaths(from, (n) => n.id === to));
const perUnit = (g: Graph, path: string[]) => path.slice(1).reduce((q, id, i) => q * Number(g.from(path[i]!, "CONTAINS").find((e) => e.to === id)!.props.qty), 1);

/** One outcome per order. The cut reaches a planned part only after the lead times of every tier in between. */
export function supplyImpact(g: Graph, m: SupplyMeasure, rules: RuleBook): Map<string, Outcome> {
  const out = new Map<string, Outcome>(), assembly = rules.num("R-SUP-BUILD", "assembly_days"), open: { o: OntNode; part: string; need: number; path: string[] }[] = [];
  const vendor = `co_${m.vendor_code}`, from = supply(g, m.item_no).find((e) => e.to === vendor);
  if (!from) throw new Error(`${m.id}: ${m.vendor_code} does not supply ${m.item_no}`);
  const cut = (m.cut_pct / 100) * (Number(from.props.share_pct) / 100), lags = new Map<string, number | null>();
  const lagOf = (part: string) => {
    if (!lags.has(part)) {
      const each = pathsTo(g, part, m.item_no).map((p) => p.slice(0, -1).map((id) => leadOf(g, id)).reduce<number | null>((a, x) => (a === null || x === null ? null : a + x), 0));
      lags.set(part, each.includes(null) ? null : Math.min(...(each as number[])));
    }
    return lags.get(part)!;
  };
  for (const o of g.ofType("Order")) {
    if (o.props.direction !== "SALE") { out.set(o.id, { kind: "OUT", code: "NOT_SALE" }); continue; }
    if (o.props.status === "DELIVERED") { out.set(o.id, { kind: "OUT", code: "ALREADY_DELIVERED" }); continue; }
    const paths = pathsTo(g, g.one(o.id, "OF_PRODUCT")!, m.item_no);
    if (!paths.length) { out.set(o.id, { kind: "OUT", code: "NO_CUT_PART" }); continue; }
    const needs = new Map<string, { need: number; path: string[] }>();
    for (const p of paths) {
      const full = [vendor, ...[...p].reverse(), o.id], at = p.findLastIndex((id) => planOf(g, id).length > 0);
      if (at < 0) { out.set(o.id, { kind: "GAP", part: g.get(m.item_no), missing: "PLAN", path: full }); break; }
      const part = p[at]!;
      if (lagOf(part) === null) { out.set(o.id, { kind: "GAP", part: g.get(part), missing: "LEAD_TIME", path: full }); break; }
      // Two routes below the same planned part need it once, so count each route down to that part only once.
      if (!needs.has(part)) needs.set(part, { need: Number(o.props.qty) * pathsTo(g, p[0]!, part).reduce((a, r) => a + perUnit(g, r), 0), path: full });
    }
    if (!out.has(o.id)) for (const [part, n] of needs) open.push({ o, part, ...n });
  }
  for (const part of new Set(open.map((x) => x.part))) {
    const lag = lagOf(part)!, start = addDays(m.effective_from, lag), end = m.effective_to && addDays(m.effective_to, lag), plan = planOf(g, part);
    const less = plan.map((r) => (r.on_hand || r.on < start || (end && r.on >= end) ? r : { ...r, qty: Math.floor(r.qty * (1 - cut) + 1e-9) }));
    const mine = open.filter((x) => x.part === part), demands = mine.map((x) => ({ orderId: x.o.id, needBy: addDays(String(x.o.props.ship_date), -assembly), qty: x.need }));
    const before = allocate(plan, demands), after = allocate(less, demands);
    mine.forEach((x, i) => {
      const a = before.get(x.o.id)!, b = after.get(x.o.id)!, d = demands[i]!, old = out.get(x.o.id);
      // The plan already falls short without the cut, so the cut cannot be blamed for a date.
      const next: Outcome = a === null ? { kind: "GAP", part: g.get(part), missing: "PLAN", path: x.path } : a === b ? { kind: "COVERED", part: g.get(part), need: d.qty, needBy: d.needBy, at: a } : { kind: "DELAY", part: g.get(part), need: d.qty, needBy: d.needBy, before: a, after: b, firstCut: start, path: x.path };
      if (!old || rank(next) > rank(old)) out.set(x.o.id, next);
    });
  }
  return out;
}
/** With several planned parts, an order waits for the worst one. */
const rank = (x: Outcome) => (x.kind === "DELAY" ? (x.after === null ? 1e6 : 10 + daysBetween(x.before, x.after)) : x.kind === "GAP" ? 1 : 0);
