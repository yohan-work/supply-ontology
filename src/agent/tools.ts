import type { Graph } from "../ontology/graph.ts";
import type { Change, Finding, Exclusion, Source } from "../ontology/types.ts";
import type { RuleBook } from "../rules/rules.ts";
import { addDays } from "../impact/supply.ts";
import { locateQuote } from "../parse/quotes.ts";

export interface World { graph: Graph; changes: Change[]; findings: Finding[]; exclusions: Exclusion[]; sources: Source[]; rules: RuleBook; sourceText: (id: string) => string | null }
export const TOOL_DOC = `search_entities{query}: find objects by id or name
get_entity{id}: properties and direct links of an object
traverse{id}: for a company, its ownership chain upward; for an item, its bill of materials
get_change{change_id}: reviewed facts of one regulation change
get_findings{change_id?|id?}: impact findings of a change, or for one order or company
get_exclusions{change_id?|id?}: orders checked but not affected, with the reason
get_source{id, query}: excerpt of an official source around a phrase (English)
get_rule{id}: full text of a rule`;
export interface Call { tool: string; id?: string | null; query?: string | null; change_id?: string | null }

/** Read-only tools. Each returned record is registered under its citation id. */
export function runTool(w: World, c: Call, seen: Map<string, string>): unknown {
  const keep = <T>(key: string, v: T): T => { seen.set(key, (seen.get(key) ?? "") + " " + JSON.stringify(v)); return v; };
  const g = w.graph, id = c.id ?? "";
  // A finding or exclusion cites rule codes, so their text is part of what the tool returned.
  const withRules = (codes: string[]) => codes.map((code) => { const r = w.rules.get(code); keep(`R:${code}`, r); return { cite: `R:${code}`, statement: r.statement, author_type: r.author_type, confidence: r.confidence }; });
  const changeInfo = (cid: string) => { const x = w.changes.find((y) => y.id === cid)!; return { id: cid, title: x.title, effective_at: x.effective_at, measures: x.tariffs.map((t) => t.label) }; };
  const itemOf = (oid: string) => { const p = g.nodes.has(oid) ? g.one(oid, "OF_PRODUCT") : null, h = p && g.one(p, "CLASSIFIED_AS"); return p ? { item: g.get(p).name, hts: h ? g.get(h).name : null } : null; };
  // Who and where belong to the record: an answer about a finding names them, and a citation must carry them.
  const about = (oid: string) => {
    const n = g.nodes.get(oid); if (!n) return {};
    const at = (t: string) => { const x = g.one(oid, t); return x ? g.get(x).name : null; };
    return n.type === "Order" ? { order: { id: oid, buyer: at("BUYER"), seller: at("SELLER"), end_user: at("END_USER"), destination: at("SHIPS_TO"), ship_date: n.props.ship_date, qty: n.props.qty, status: n.props.status } } : { company: { id: oid, systems: n.systems, role: n.props.role, country: at("LOCATED_IN") } };
  };
  switch (c.tool) {
    case "search_entities": {
      const q = (c.query ?? "").toLowerCase();
      return [...g.nodes.values()].filter((n) => n.id.toLowerCase().includes(q) || n.name.toLowerCase().includes(q)).slice(0, 20).map((n) => ({ id: n.id, type: n.type, name: n.name }));
    }
    case "get_entity": {
      const n = g.nodes.get(id); if (!n) return { error: "not found" };
      return keep(`E:${id}`, { cite: `E:${id}`, type: n.type, name: n.name, props: n.props, systems: n.systems, links: [...g.from(id), ...g.to(id)].slice(0, 30).map((e) => ({ type: e.type, from: g.get(e.from).name, to: g.get(e.to).name, ...e.props })) });
    }
    case "traverse": {
      const n = g.nodes.get(id); if (!n) return { error: "not found" };
      const r = g.traverse(id, n.type === "Company" ? ["OWNED_BY", "LOCATED_IN"] : ["CONTAINS", "HAS_ECCN", "CLASSIFIED_AS"], "out", 4);
      return keep(`E:${id}`, { cite: `E:${id}`, edges: r.edges.map((e) => `${g.get(e.from).name} -${e.type}${e.props.pct ? ` ${e.props.pct}%` : ""}-> ${g.get(e.to).name}`) });
    }
    case "get_change": {
      const x = w.changes.find((y) => y.id === (c.change_id ?? id)); if (!x) return { error: "not found", ids: w.changes.map((y) => y.id) };
      // `effective_to` is exclusive in the data. Spell out the last day so nobody reads it as included.
      const lastDay = (m: { effective_to: string | null }) => m.effective_to && addDays(m.effective_to, -1);
      const full = { ...x, tariffs: x.tariffs.map(({ effective_to, ...t }) => ({ ...t, last_day: lastDay({ effective_to }) })), supply: x.supply && (({ effective_to, ...m }) => ({ ...m, item: g.get(m.item_no).name, supplier: g.get(`co_${m.vendor_code}`).name, last_day: lastDay({ effective_to }) }))(x.supply) };
      for (const sid of x.source_ids) keep(`S:${sid}`, full);
      keep(`E:${x.id}`, full);
      return { ...full, tariffs: full.tariffs.map((t) => ({ ...t, hs_prefixes: t.hs_prefixes.length > 12 ? `${t.hs_prefixes.length} codes` : t.hs_prefixes })), cite_as: x.source_ids.map((y) => `S:${y}`) };
    }
    case "get_findings": {
      const f = w.findings.filter((x) => (!c.change_id || x.changeId === c.change_id) && (!id || x.affectedId === id || x.id === id || x.path.includes(id)));
      const total = f.reduce((a, x) => a + (x.estimateUsd ?? 0), 0);
      return { total_estimate_usd: total, findings: f.map((x) => keep(`F:${x.id}`, { cite: `F:${x.id}`, change: changeInfo(x.changeId), target: x.title, ...about(x.affectedId), ...itemOf(x.affectedId), kind: x.kind, reason: x.reason, estimate_usd: x.estimateUsd, formula: x.formula, payer: x.payer, confidence: x.confidence, needs_human: x.needsHuman, rules: withRules(x.rules), path: x.path.map((p) => g.nodes.get(p)?.name ?? p), total_estimate_usd: total })) };
    }
    case "get_exclusions":
      return w.exclusions.filter((x) => (!c.change_id || x.changeId === c.change_id) && (!id || x.orderId === id)).map((x) => keep(`X:${x.changeId}:${x.orderId}`, { cite: `X:${x.changeId}:${x.orderId}`, change: changeInfo(x.changeId), ...about(x.orderId), ...itemOf(x.orderId), result: x.code, reason: x.reason, rules: withRules(x.rules) }));
    case "get_source": {
      const sid = id.replace(/^S:/, ""), s = w.sources.find((x) => x.id === sid); if (!s) return { error: "not found", ids: w.sources.map((x) => x.id) };
      const text = w.sourceText(sid) ?? "", at = c.query ? locateQuote(text, c.query) : null;
      const flat = text.replace(/\s+/g, " ");
      return keep(`S:${sid}`, { cite: `S:${sid}`, title: s.title, url: s.url, tier: s.tier, note: s.note, excerpt: at ? flat.slice(Math.max(0, at.start - 400), at.end + 600) : flat.slice(0, 900), phrase_found: !!at });
    }
    case "get_rule": {
      const code = id.replace(/^R:/, ""), r = w.rules.rules.get(code);
      return r ? keep(`R:${code}`, { cite: `R:${code}`, ...r }) : { error: "not found", codes: [...w.rules.rules.keys()] };
    }
    default: return { error: `unknown tool ${c.tool}` };
  }
}
