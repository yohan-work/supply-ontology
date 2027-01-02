/** Adapters for the customer's systems. Replace `read` with an API client to go from CSV export to live ERP/PLM/CRM. */
import { readFileSync } from "node:fs";
import { parseCsv } from "../ontology/csv.ts";
import type { Change, OntEdge, OntNode } from "../ontology/types.ts";
import { jaro, normalize } from "../screening/match.ts";

export const readSeed = (f: string) => parseCsv(readFileSync(`seed/${f}.csv`, "utf8"));
type Read = typeof readSeed;
const COUNTRY: Record<string, [string, string]> = {
  US: ["미국", "United States"], KR: ["한국", "Korea, South"], SG: ["싱가포르", "Singapore"], DE: ["독일", "Germany"], VN: ["베트남", "Vietnam"],
  JP: ["일본", "Japan"], NL: ["네덜란드", "Netherlands"], MY: ["말레이시아", "Malaysia"], CN: ["중국", "China (PRC)"], CL: ["칠레", "Chile"], TW: ["대만", "Taiwan"], RU: ["러시아", "Russia"],
};
const n = (v: string) => (v === "" ? null : Number(v));
export interface ResolveLog { crm: string; erp: string | null; method: "REG_NO" | "NAME_COUNTRY" | "UNMATCHED"; score: number }

/** Replaces the small demo lists when the rows come from a user's own files. */
export interface Lookup { countries: { iso2: string; name: string; groups: string[] }[]; hts: { code: string; description: string; general: string }[]; origin: "USER" }

export function buildOntology(changes: Change[], read: Read = readSeed, lookup?: Lookup) {
  const nodes = new Map<string, OntNode>(), edges = new Map<string, OntEdge>();
  const put = (x: Omit<OntNode, "origin" | "systems"> & Partial<OntNode>) => { nodes.set(x.id, { origin: lookup?.origin ?? "SIMULATED", systems: [], ...x }); return x.id; };
  const link = (type: string, from: string, to: string, props: Record<string, unknown> = {}, extra: Partial<OntEdge> = {}) => {
    const id = `${type}:${from}:${to}`;
    edges.set(id, { id, type, from, to, props, sourceId: "src_seed", validFrom: null, validTo: null, ...extra });
  };
  const groups = lookup ? {} : (JSON.parse(readFileSync("fixtures/staged/country_groups.json", "utf8")) as Record<string, string[]>);
  for (const c of lookup?.countries ?? []) put({ id: `cty_${c.iso2}`, type: "Country", name: c.name, props: { iso2: c.iso2, groups: c.groups }, origin: "PUBLIC" });
  if (!lookup) for (const [iso2, [ko, en]] of Object.entries(COUNTRY)) put({ id: `cty_${iso2}`, type: "Country", name: ko, props: { iso2, groups: groups[en] ?? [] }, origin: "PUBLIC" });
  const hts = lookup?.hts ?? JSON.parse(readFileSync("fixtures/staged/hts_subset.json", "utf8")) as { code: string; description: string; general: string }[];
  for (const h of hts) put({ id: `hs_${h.code}`, type: "HSCode", name: h.code, props: { description: h.description, general: h.general, jurisdiction: "US" }, origin: "PUBLIC" });

  // PLM: items and bill of materials
  for (const i of read("plm/items")) {
    const id = put({ id: i.item_no!, type: i.kind === "PRODUCT" ? "Product" : "Part", name: i.name!, systems: [`PLM:${i.item_no}`], props: { category: i.category, weight_kg: n(i.weight_kg!), copper_kg: n(i.copper_kg!), unit_cost_usd: n(i.unit_cost_usd!) } });
    if (i.hts10) link("CLASSIFIED_AS", id, `hs_${i.hts10}`, { jurisdiction: "US", classified_by: "SIMULATED" });
    if (i.eccn) { put({ id: `eccn_${i.eccn}`, type: "ECCN", name: i.eccn, props: {}, origin: "PUBLIC" }); link("HAS_ECCN", id, `eccn_${i.eccn}`); }
  }
  for (const b of read("plm/bom")) link("CONTAINS", b.parent!, b.child!, { qty: Number(b.qty) });

  // ERP: partners, supply, orders
  const byReg = new Map<string, string>();
  for (const p of read("erp/partners")) {
    const id = put({ id: `co_${p.code}`, type: "Company", name: p.name!, systems: [`ERP:${p.code}`], props: { role: p.role, country: p.country, registration_no: p.registration_no, address: p.address, ownership_status: "NOT_COLLECTED" } });
    byReg.set(p.registration_no!, id); link("LOCATED_IN", id, `cty_${p.country}`);
  }
  const plan = read("erp/supply_plan");
  for (const x of read("erp/supply")) {
    const due = plan.filter((r) => r.item_no === x.item_no && r.vendor_code === x.vendor_code).map((r) => ({ on: r.due_date!, qty: Number(r.qty), on_hand: r.status === "ON_HAND" }));
    link("SUPPLIED_BY", x.item_no!, `co_${x.vendor_code}`, { share_pct: Number(x.share_pct), lead_time_days: Number(x.lead_time_days), ...(due.length && { plan: due }) });
  }
  for (const o of read("erp/orders")) {
    const id = put({ id: o.order_no!, type: "Order", name: o.order_no!, systems: [`ERP:${o.order_no}`], props: { direction: o.direction, qty: Number(o.qty), unit_price_usd: Number(o.unit_price_usd), incoterm: o.incoterm, ship_to: o.ship_to, ship_date: o.ship_date, transit_days: Number(o.transit_days), status: o.status } });
    link("OF_PRODUCT", id, o.item_no!); link("BUYER", id, `co_${o.buyer}`); link("SELLER", id, `co_${o.seller}`); link("END_USER", id, `co_${o.end_user}`); link("SHIPS_TO", id, `cty_${o.ship_to}`);
  }

  // CRM: accounts resolve onto ERP partners, then ownership is added
  const log: ResolveLog[] = [];
  const customers = [...nodes.values()].filter((c) => c.type === "Company" && c.props.role === "CUSTOMER");
  for (const a of read("crm/accounts")) {
    let hit = a.registration_no ? byReg.get(a.registration_no) : undefined, score = 1;
    const method = hit ? "REG_NO" : "NAME_COUNTRY";
    if (!hit) {
      const best = customers.filter((c) => c.props.country === a.billing_country).map((c) => ({ c, v: jaro(normalize(c.name), normalize(a.account_name!)) })).sort((x, y) => y.v - x.v)[0];
      if (best && best.v >= 0.9) { hit = best.c.id; score = best.v; }
    }
    log.push({ crm: `${a.account_id} ${a.account_name}`, erp: hit ?? null, method: hit ? method : "UNMATCHED", score: hit ? score : 0 });
    if (hit) { const c = nodes.get(hit)!; c.systems.push(`CRM:${a.account_id}`); c.props.tier = a.tier; c.props.account_owner = a.account_owner; }
  }
  const own = read("crm/ownership");
  for (const o of own) if (o.parent_ref && !byReg.has(o.parent_ref)) {
    const id = put({ id: `co_${o.parent_ref}`, type: "Company", name: o.parent_name!, systems: [`CRM:${o.parent_ref}`], props: { role: "PARENT", country: o.parent_country, registration_no: o.parent_ref, address: "", ownership_status: "NOT_COLLECTED" } });
    byReg.set(o.parent_ref, id); link("LOCATED_IN", id, `cty_${o.parent_country}`);
  }
  for (const o of own) {
    const child = byReg.get(o.child_ref!);
    if (!child) throw new Error(`Ownership row refers to unknown company ${o.child_ref}`);
    nodes.get(child)!.props.ownership_status = o.status;
    if (!o.parent_ref) continue;
    // Dates are optional. Two periods with the same owner stay separate edges.
    const to = byReg.get(o.parent_ref)!, validFrom = o.valid_from || null, validTo = o.valid_to || null;
    link("OWNED_BY", child, to, { pct: Number(o.pct) }, { validFrom, validTo, ...(validFrom && { id: `OWNED_BY:${child}:${to}:${validFrom}` }) });
  }

  // Regulation layer
  for (const c of changes) {
    put({ id: c.id, type: "RegulationChange", name: c.title, origin: c.origin, props: { kind: c.kind, effective_at: c.effective_at } });
    for (const t of c.tariffs) {
      put({ id: t.id, type: "TariffMeasure", name: t.label, origin: "PUBLIC", props: { heading: t.heading, rate: t.rate, codes: t.hs_prefixes.length } });
      link("CREATES", c.id, t.id, {}, { sourceId: t.source_id });
      for (const h of hts) if (t.hs_prefixes.some((p) => h.code.replace(/\./g, "").startsWith(p.replace(/\./g, ""))) && h.code.length === 13) link("TARGETS", t.id, `hs_${h.code}`, {}, { sourceId: t.source_id, validFrom: t.effective_from, validTo: t.effective_to });
    }
    for (const m of c.controls) {
      put({ id: m.id, type: "ControlMeasure", name: m.label, origin: "PUBLIC", props: { policy: m.policy } });
      link("CREATES", c.id, m.id, {}, { sourceId: m.source_id });
      for (const e of [...nodes.values()].filter((x) => x.type === "ECCN" && m.eccn_prefixes.some((p) => x.name.startsWith(p)))) link("TARGETS", m.id, e.id, {}, { sourceId: m.source_id, validFrom: m.effective_from });
    }
    if (c.supply) link("CUTS_SUPPLY", c.id, c.supply.item_no, { cut_pct: c.supply.cut_pct }, { validFrom: c.supply.effective_from, validTo: c.supply.effective_to });
    for (const l of c.listed) { put({ id: l.id, type: "ListedParty", name: l.name, origin: l.origin, props: { list: l.list_name, country: l.country } }); link("CREATES", c.id, l.id); }
  }
  for (const e of edges.values()) if (!nodes.has(e.from) || !nodes.has(e.to)) throw new Error(`Dangling edge ${e.id}`);
  return { nodes: [...nodes.values()], edges: [...edges.values()], resolution: log };
}
