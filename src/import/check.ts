/** Checks a user's own export against the reviewed changes and the public reference data. Stateless: nothing is stored or sent out. */
import { z } from "zod";
import { buildOntology } from "../adapters/internal.ts";
import { parseCsv } from "../ontology/csv.ts";
import { Graph } from "../ontology/graph.ts";
import type { Change, Exclusion, Finding, OntNode } from "../ontology/types.ts";
import type { RuleBook } from "../rules/rules.ts";
import { runImpact } from "../impact/engine.ts";
import { jaro, normalize, screen } from "../screening/match.ts";

const s = z.string().trim(), req = s.min(1, "값이 필요해요"), opt = s.default("");
const num = req.refine((v) => Number.isFinite(Number(v)) && Number(v) >= 0, "0 이상의 숫자여야 해요"), numOpt = opt.refine((v) => v === "" || (Number.isFinite(Number(v)) && Number(v) >= 0), "0 이상의 숫자여야 해요");
const day = req.regex(/^\d{4}-\d{2}-\d{2}$/, "YYYY-MM-DD 형식이어야 해요").refine((v) => { const t = Date.parse(v + "T00:00:00Z"); return !Number.isNaN(t) && new Date(t).toISOString().slice(0, 10) === v; }, "없는 날짜예요"), dayOpt = z.union([z.literal(""), day]).default(""), iso = req.regex(/^[A-Z]{2}$/, "두 글자 국가 코드여야 해요");
/** Column contract of each file. The same files the simulated ERP, PLM and CRM export. */
export const FILES = {
  "erp/partners": { file: "partners.csv", key: "code", required: true, row: z.object({ code: req, name: req, role: z.enum(["SELF", "CUSTOMER", "SUPPLIER"], "SELF, CUSTOMER, SUPPLIER 중 하나여야 해요"), country: iso, registration_no: opt, address: opt }) },
  "plm/items": { file: "items.csv", key: "item_no", required: true, row: z.object({ item_no: req, name: req, kind: z.enum(["PRODUCT", "PART", "MATERIAL"], "PRODUCT, PART, MATERIAL 중 하나여야 해요"), category: opt, hts10: opt, eccn: opt, weight_kg: numOpt, copper_kg: numOpt, unit_cost_usd: numOpt }) },
  "erp/orders": { file: "orders.csv", key: "order_no", required: true, row: z.object({ order_no: req, direction: z.enum(["SALE", "PURCHASE"], "SALE 또는 PURCHASE여야 해요"), buyer: req, seller: req, end_user: req, item_no: req, qty: num, unit_price_usd: num, incoterm: opt, ship_to: iso, ship_date: day, transit_days: num, status: opt }) },
  "plm/bom": { file: "bom.csv", key: null, required: false, row: z.object({ parent: req, child: req, qty: num }) },
  "crm/ownership": { file: "ownership.csv", key: null, required: false, row: z.object({ child_ref: req, parent_name: opt, parent_ref: opt, parent_country: opt, pct: numOpt, status: opt, valid_from: dayOpt, valid_to: dayOpt }) },
} as const;
export type FileKey = keyof typeof FILES;
export const LIMITS = { bytes: 1_000_000, orders: 1000, partners: 200, items: 2000, other: 5000 };
export interface Issue { file: string; row: number | null; field: string; message: string }
export interface ListHit { partner: string; partnerName: string; listedId: string; listedName: string; matched: string; list: string; score: number; band: "HIGH" | "REVIEW"; url: string | null }
export interface ChartHit { orderId: string; item: string; eccn: string; destination: string; reasons: { column: string; label: string; scope: string }[]; special: string[] }
export interface Report { orders: number; partners: number; items: number; findings: Finding[]; exclusions: Exclusion[]; names: Record<string, string>; lists: ListHit[]; chart: ChartHit[]; issues: Issue[]; listSize: number }
export type Checked = { ok: true; report: Report } | { ok: false; issues: Issue[] };

export function check(files: Partial<Record<FileKey, string>>, changes: Change[], rules: RuleBook, ref: Graph): Checked {
  const issues: Issue[] = [], rows = {} as Record<FileKey, Record<string, string>[]>;
  const bad = (k: FileKey, row: number | null, field: string, message: string) => issues.push({ file: FILES[k].file, row, field, message });
  for (const k of Object.keys(FILES) as FileKey[]) {
    const spec = FILES[k], text = files[k]; rows[k] = [];
    if (!text?.trim()) { if (spec.required) bad(k, null, "", "필요한 파일이에요."); continue; }
    let raw: Record<string, string>[];
    try { raw = parseCsv(text); } catch (e) { bad(k, null, "", e instanceof Error ? e.message : "CSV를 읽지 못했어요."); continue; }
    const max = k === "erp/orders" ? LIMITS.orders : k === "erp/partners" ? LIMITS.partners : k === "plm/items" ? LIMITS.items : LIMITS.other;
    if (raw.length > max) { bad(k, null, "", `한 번에 ${max.toLocaleString()}행까지 볼 수 있어요.`); continue; }
    const missing = Object.entries(spec.row.shape).filter(([c, t]) => !(raw[0] && c in raw[0]) && !(t as z.ZodType).safeParse(undefined).success).map(([c]) => c);
    if (!raw.length) { if (spec.required) bad(k, null, "", "데이터 행이 없어요."); continue; }
    if (missing.length) { bad(k, 1, missing.join(", "), "열이 없어요."); continue; }
    const seen = new Set<string>();
    raw.forEach((r, i) => {
      const p = spec.row.safeParse(r);
      if (!p.success) { for (const x of p.error.issues) bad(k, i + 2, String(x.path[0] ?? ""), x.message); return; }
      const v = p.data as Record<string, string>, id = spec.key ? v[spec.key]! : null;
      if (id) { if (seen.has(id)) return bad(k, i + 2, spec.key!, `${id}: 같은 값이 두 번 나와요.`); seen.add(id); }
      rows[k].push(v);
    });
  }
  const partners = new Set(rows["erp/partners"].map((r) => r.code!)), items = new Set(rows["plm/items"].map((r) => r.item_no!)), country = (c: string) => ref.nodes.get(`cty_${c}`);
  // Without a registration number the partner code is the key that ownership rows can point to.
  for (const p of rows["erp/partners"]) p.registration_no ||= p.code!;
  const refs = new Set(rows["erp/partners"].map((r) => r.registration_no!)); if (refs.size < rows["erp/partners"].length) bad("erp/partners", null, "registration_no", "같은 등록번호가 두 번 나와요.");
  if (!issues.length) {
    const line = (k: FileKey, r: Record<string, string>) => rows[k].indexOf(r) + 2;
    for (const r of rows["erp/partners"]) if (!country(r.country!)) bad("erp/partners", line("erp/partners", r), "country", `${r.country}: 없는 국가 코드예요.`);
    for (const r of rows["plm/items"]) if (r.hts10 && !ref.nodes.has(`hs_${r.hts10}`)) bad("plm/items", line("plm/items", r), "hts10", `${r.hts10}: 현행 HTS에 없는 코드예요. 8471.50.01.50처럼 점을 넣어 주세요.`);
    for (const r of rows["erp/orders"]) {
      for (const f of ["buyer", "seller", "end_user"]) if (!partners.has(r[f]!)) bad("erp/orders", line("erp/orders", r), f, `${r[f]}: partners.csv에 없어요.`);
      if (!items.has(r.item_no!)) bad("erp/orders", line("erp/orders", r), "item_no", `${r.item_no}: items.csv에 없어요.`);
      if (!country(r.ship_to!)) bad("erp/orders", line("erp/orders", r), "ship_to", `${r.ship_to}: 없는 국가 코드예요.`);
    }
    for (const r of rows["plm/bom"]) for (const f of ["parent", "child"]) if (!items.has(r[f]!)) bad("plm/bom", line("plm/bom", r), f, `${r[f]}: items.csv에 없어요.`);
    for (const r of rows["crm/ownership"]) { if (r.parent_ref) { refs.add(r.parent_ref); if (!r.parent_name && !partners.has(r.parent_ref)) bad("crm/ownership", line("crm/ownership", r), "parent_name", "값이 필요해요"); if (!r.pct) bad("crm/ownership", line("crm/ownership", r), "pct", "값이 필요해요"); if (!country(r.parent_country!)) bad("crm/ownership", line("crm/ownership", r), "parent_country", `${r.parent_country}: 없는 국가 코드예요.`); } }
    for (const r of rows["crm/ownership"]) if (!refs.has(r.child_ref!)) bad("crm/ownership", line("crm/ownership", r), "child_ref", `${r.child_ref}: 등록번호나 거래처 코드에 없어요.`);
  }
  if (issues.length) return { ok: false, issues: issues.slice(0, 200) };

  const used = new Set([...rows["erp/partners"].map((r) => r.country!), ...rows["erp/orders"].map((r) => r.ship_to!), ...rows["crm/ownership"].map((r) => r.parent_country!).filter(Boolean)]);
  const codes = new Set(rows["plm/items"].map((r) => r.hts10!).filter(Boolean));
  const real = changes.filter((c) => c.origin === "PUBLIC" && c.kind !== "WATCH");
  const o = buildOntology(real, (f) => rows[f as FileKey] ?? [], {
    countries: [...used].map((c) => { const n = country(c)!; return { iso2: c, name: n.name, groups: (n.props.groups as string[] | undefined) ?? [] }; }),
    hts: [...codes].map((c) => { const n = ref.get(`hs_${c}`); return { code: c, description: String(n.props.description ?? ""), general: String(n.props.general ?? "") }; }), origin: "USER",
  });
  const g = new Graph(o.nodes, o.edges), run = real.map((c) => runImpact(g, c, rules)), warn: Issue[] = [];
  // No chart row and no group means the destination is not listed on its own, not that it is unrestricted.
  for (const c of used) if (!ref.to(`cty_${c}`, "REQUIRES_LICENSE_TO").length && !((country(c)!.props.groups as string[] | undefined)?.length) && c !== "US") warn.push({ file: "국가", row: null, field: c, message: `${country(c)!.name}: EAR 국가표와 국가그룹에서 허가 요건을 찾지 못했어요. 직접 확인해 주세요.` });
  return { ok: true, report: {
    orders: rows["erp/orders"].length, partners: partners.size, items: items.size, findings: run.flatMap((r) => r.findings), exclusions: run.flatMap((r) => r.exclusions),
    names: Object.fromEntries([...o.nodes].map((n) => [n.id, n.name])), lists: screenAll(o.nodes.filter((n) => n.type === "Company" && n.props.role !== "SELF"), ref, rules), chart: chart(g, ref), issues: warn, listSize: ref.ofType("ListedParty").length,
  } };
}

interface Index { names: { l: OntNode; name: string; places: string[] }[]; may: (name: string) => number[] }
const indexes = new WeakMap<Graph, Index>();
/** Depends only on the public list, so it is built once per reference graph. */
function index(ref: Graph): Index {
  let x = indexes.get(ref);
  if (!x) { const names = ref.ofType("ListedParty").flatMap((l) => { const places = ref.from(l.id, "LOCATED_IN").map((e) => e.to.slice(4)); return [l.name, ...((l.props.aliases as string[] | undefined) ?? [])].map((name) => ({ l, name, places })); }); indexes.set(ref, (x = { names, may: prefilter(names.map((n) => n.name)) })); }
  return x;
}
/** Compares each company with every listed name and alias. An alias counts as much as the main name. */
export function screenAll(companies: OntNode[], ref: Graph, rules: RuleBook): ListHit[] {
  const out: ListHit[] = [], { names, may } = index(ref);
  for (const c of companies) {
    const hits = new Map<string, ListHit>(), mine = String(c.props.country ?? "");
    for (const i of may(c.name)) {
      const { l, name, places } = names[i]!, r = screen({ name: c.name, country: mine }, { name, country: places.includes(mine) ? mine : places[0] }, rules);
      if (r.band !== "NONE" && r.score > (hits.get(l.id)?.score ?? 0)) hits.set(l.id, { partner: c.id, partnerName: c.name, listedId: l.id, listedName: l.name, matched: name, list: String(l.props.list ?? ""), url: (l.props.source_list_url as string | undefined) ?? null, score: r.score, band: r.band });
    }
    out.push(...[...hits.values()].sort((a, b) => b.score - a.score || (a.listedId < b.listedId ? -1 : 1)).slice(0, 5));
  }
  return out;
}
/** Letters present in a word, one bit each. Two letters may share a bit, which only loosens the bound below. */
const mask = (w: string) => { let m = 0; for (let i = 0; i < w.length; i++) m |= 1 << (w.charCodeAt(i) & 31); return m; };
const bits = (x: number) => { let n = 0; for (; x; x &= x - 1) n++; return n; };
/** Highest Jaro-Winkler score two words could reach, from their lengths and the letters only one of them has. */
function bound(a: string, am: number, b: string, bm: number) {
  const m = Math.min(a.length - bits(am & ~bm), b.length - bits(bm & ~am)); if (m <= 0) return 0;
  const j = (m / a.length + m / b.length + 1) / 3; return j + 0.4 * (1 - j);
}
/**
 * Skips only names whose score must be zero. `screen` needs either one similar word (Jaro-Winkler 0.88)
 * or a whole string above 0.94, and `bound` rules most pairs out without comparing them.
 */
export function prefilter(names: string[]) {
  const words = new Map<string, number[]>(), flat = names.map((n, i) => { const v = normalize(n); for (const w of new Set(v.split(" "))) (words.get(w) ?? words.set(w, []).get(w)!).push(i); const f = v.replace(/ /g, ""); return { f, m: mask(f) }; });
  const vocabulary = [...words].map(([w, ids]) => ({ w, m: mask(w), ids }));
  return (name: string): number[] => {
    const v = normalize(name), mine = v.split(" ").map((w) => ({ w, m: mask(w) })), whole = v.replace(/ /g, ""), wm = mask(whole), out = new Set<number>();
    for (const x of vocabulary) if (mine.some((y) => bound(y.w, y.m, x.w, x.m) >= 0.88 && jaro(y.w, x.w) >= 0.88)) for (const i of x.ids) out.add(i);
    flat.forEach(({ f, m }, i) => { if (!out.has(i) && bound(f, m, whole, wm) > 0.94 && jaro(whole, f) > 0.94) out.add(i); });
    return [...out].sort((a, b) => a - b);
  };
}
/** Commerce Country Chart lookup: reasons for control of the item that are marked for the destination. */
function chart(g: Graph, ref: Graph): ChartHit[] {
  const out: ChartHit[] = [];
  for (const o of g.ofType("Order").filter((x) => x.props.direction === "SALE")) {
    const item = g.one(o.id, "OF_PRODUCT")!, dest = g.one(o.id, "SHIPS_TO")!;
    const parts = new Set([item, ...g.traverse(item, ["CONTAINS"], "out", 10).nodes.map((n) => n.id)]);
    for (const p of parts) {
      const e = g.one(p, "HAS_ECCN"); if (!e) continue;
      const code = g.get(e).name, base = `eccn_${code.split(".")[0]}`; if (!ref.nodes.has(base)) continue;
      const reasons = ref.from(base, "CONTROLLED_FOR").filter((c) => ref.from(c.to, "REQUIRES_LICENSE_TO").some((x) => x.to === dest)).map((c) => ({ column: ref.get(c.to).name, label: String(ref.get(c.to).props.reason ?? ""), scope: String(c.props.scope ?? "") }));
      // Some controls name their own destinations, so the chart alone cannot answer for them.
      const special = (ref.get(base).props.special_controls as string[] | undefined) ?? [];
      if (reasons.length || special.length) out.push({ orderId: o.id, item: g.get(p).name, eccn: code, destination: g.get(dest).name, reasons, special });
    }
  }
  return out;
}
