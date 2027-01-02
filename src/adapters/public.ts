/** Turns the staged official datasets into reference objects and links. Joins are exact: an ambiguous or missing match creates no link. */
import { addressCountries, citedDocs, linkedTo, type EccnEntry, type FrDoc, type HtsRow, type ListedRow } from "../ingest/public.ts";
import type { OntEdge, OntNode } from "../ontology/types.ts";

export interface Staged { hts: HtsRow[]; csl: ListedRow[]; ccl: EccnEntry[]; chart: { country: string; columns: string[]; note: string }[]; fr: FrDoc[]; groups: Record<string, string[]> }
export interface PublicGraph { nodes: OntNode[]; edges: OntEdge[]; stats: Record<string, number> }

const COLUMN: Record<string, string> = { CB: "생화학 무기", NP: "핵 비확산", NS: "국가안보", MT: "미사일 기술", RS: "지역 안정", FC: "총기 협약", CC: "범죄 통제", AT: "대테러" };
/** EAR spellings that differ from the ISO English name. */
const ALIAS: Record<string, string> = {
  "Antigua and Barbuda": "AG", "Bahamas, The": "BS", "Bosnia and Herzegovina": "BA", Burma: "MM", "Cape Verde": "CV", "China (PRC)": "CN", "Congo (Democratic Republic of the)": "CD", "Congo (Democratic Republic of)": "CD", "Congo (Republic of the)": "CG", "Cote d'Ivoire": "CI", "Czech Republic": "CZ",
  "Gambia, The": "GM", "Korea, North": "KP", "Korea, South": "KR", Macau: "MO", "Micronesia (Federated State of)": "FM", "St. Kitts and Nevis": "KN", "St. Lucia": "LC", "St. Vincent and the Grenadines": "VC", "Sao Tome and Principe": "ST",
  Seycheles: "SC", Seychelles: "SC", "Sint Maarten (the Dutch two-fifths of the island of Saint Martin)": "SX", "South Sudan, Republic of": "SS", "Trinidad and Tobago": "TT", "T\u00fcrkiye": "TR", Turkey: "TR",
};
const en = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" }), ko = new Intl.DisplayNames(["ko"], { type: "region", fallback: "none" });
/** Withdrawn codes share a name with their successor: DD is also "Germany". Keep only the current code. */
const current = (c: string) => new Intl.Locale(`und-${c}`).region ?? c;
const ISO = new Map<string, string>();
for (let a = 65; a < 91; a++) for (let b = 65; b < 91; b++) { const c = String.fromCharCode(a, b), n = en.of(c); if (n && !ISO.has(n)) ISO.set(n, current(c)); }
export const isoOf = (name: string): string | null => { const n = name.replace(/\u2019/g, "'").trim(); return ALIAS[n] ?? ISO.get(n) ?? null; };

const LISTS_OF_ORGS = /^(Entity List|Unverified List|Military End User)/;
/** Named people are public in the source, but this repository has no reason to republish them. */
export const publishable = (r: ListedRow) => ["Entity", "Vessel", "Aircraft"].includes(r.kind) || (r.kind === "" && LISTS_OF_ORGS.test(r.list));
const norm = (s: string) => s.toUpperCase().replace(/\s+/g, " ").replace(/\.$/, "").trim();

export function buildPublic(s: Staged): PublicGraph {
  const nodes = new Map<string, OntNode>(), edges = new Map<string, OntEdge>(), stats: Record<string, number> = {};
  const count = (k: string, by = 1) => { stats[k] = (stats[k] ?? 0) + by; };
  const put = (id: string, type: OntNode["type"], name: string, props: Record<string, unknown>) => { if (!nodes.has(id)) nodes.set(id, { id, type, name, props: Object.fromEntries(Object.entries(props).filter(([, v]) => v !== "" && !(Array.isArray(v) && !v.length))), origin: "PUBLIC", systems: [] }); return id; };
  const link = (type: string, from: string, to: string, sourceId: string, props: Record<string, unknown> = {}, validFrom: string | null = null, validTo: string | null = null) => {
    if (!nodes.has(from) || !nodes.has(to) || from === to) return;
    const id = `pub:${type}:${from}:${to}`; if (!edges.has(id)) edges.set(id, { id, type, from, to, props, sourceId, validFrom, validTo });
  };
  const country = (iso: string) => { const n = ko.of(iso); return n ? put(`cty_${iso}`, "Country", n, { iso2: iso, name_en: en.of(iso) ?? "" }) : null; };

  // Countries: chart row, groups and the columns that require a licence.
  const groups = new Map(Object.entries(s.groups).map(([n, g]) => [isoOf(n), g])), unmapped: string[] = [];
  const columns = new Set([...s.chart.flatMap((c) => c.columns), ...s.ccl.flatMap((e) => e.columns.map((c) => c.column))]);
  for (const c of [...columns].sort()) put(`rsn_${c.replace(" ", "")}`, "ControlReason", c, { reason: COLUMN[c.slice(0, 2)] ?? "", chart_column: c });
  for (const c of s.chart) {
    const iso = isoOf(c.country); if (!iso) { unmapped.push(c.country); continue; }
    const id = put(`cty_${iso}`, "Country", ko.of(iso)!, { iso2: iso, name_en: c.country, groups: groups.get(iso) ?? [], chart_note: c.note });
    for (const x of c.columns) link("REQUIRES_LICENSE_TO", `rsn_${x.replace(" ", "")}`, id, "src_chart");
  }
  for (const n of Object.keys(s.groups)) if (!isoOf(n)) unmapped.push(n);
  if (unmapped.length) throw new Error(`Countries without an ISO code: ${unmapped.join(", ")}`);

  for (const e of s.ccl) {
    const id = put(`eccn_${e.code}`, "ECCN", e.code, { description: e.title, reasons: e.reasons, special_controls: e.special });
    const scopes = new Map<string, string[]>(); for (const c of e.columns) scopes.set(c.column, [...(scopes.get(c.column) ?? []), c.scope]);
    for (const [c, scope] of scopes) link("CONTROLLED_FOR", id, `rsn_${c.replace(" ", "")}`, "src_ccl", { scope: scope.join(" / ") });
  }

  for (const c of new Set(s.hts.map((h) => h.code.slice(0, 2)))) put(`hs_ch${c}`, "HSCode", `${c}류`, { level: "chapter", jurisdiction: "US" });
  for (const h of s.hts) put(`hs_${h.code}`, "HSCode", h.code, { description: h.description, path: h.path, general: h.general, jurisdiction: "US" });
  for (const h of s.hts) link("PART_OF", `hs_${h.code}`, h.parent ? `hs_${h.parent}` : `hs_ch${h.code.slice(0, 2)}`, "src_hts");

  const docs = new Map<number, FrDoc[]>();
  for (const d of s.fr) {
    const id = put(`fr_${d.number}`, "LegalDocument", d.citation || d.number, { title: d.title, kind: d.type, published_at: d.date, effective_at: d.effective ?? "", url: d.url });
    docs.set(d.volume, [...(docs.get(d.volume) ?? []), d]);
    for (const c of d.cfr) link("AMENDS", id, put(`cfr_${c.replace(/ CFR /, "-")}`, "CfrPart", c, { url: `https://www.ecfr.gov/current/title-${c.split(" ")[0]}/part-${c.split(" ")[2]}` }), "src_fr_docs", {}, d.effective ?? d.date);
  }

  const rows = s.csl.filter(publishable), names = new Map<string, Set<string>>(), name = (n: string, id: string) => { const k = norm(n); names.set(k, (names.get(k) ?? new Set()).add(id)); };
  count("people_or_untyped_left_out", s.csl.length - rows.length);
  // One party can be on several lists under the same id.
  const lists = new Map<string, Set<string>>(); for (const r of rows) lists.set(r.id, (lists.get(r.id) ?? new Set()).add(r.list));
  for (const r of rows) {
    const id = put(`csl_${r.id}`, "ListedParty", r.name, { list: [...lists.get(r.id)!].join(" / "), kind: r.kind, aliases: r.aliases, address: r.address, license_requirement: r.requirement, license_policy: r.policy, federal_register_notice: r.notice, source_list_url: r.url });
    if (r.list.includes("(SDN)")) { name(r.name, id); for (const a of r.aliases) name(a, id); }
  }
  for (const r of rows) {
    const id = `csl_${r.id}`, short = /\(([A-Z-]+)(?: List)?\)/.exec(r.list)?.[1] ?? r.list, from = r.listedAt || null, to = r.endsAt || null;
    link("LISTED_ON", id, put(`list_${short}`, "ScreeningList", r.list.split(" - ")[0]!, { authority: r.list.split(" - ")[1] ?? "", kind: "목록" }), "src_csl", {}, from, to);
    for (const p of r.programs) link("LISTED_ON", id, put(`prog_${p}`, "ScreeningList", p, { authority: "Treasury Department", kind: "제재 프로그램" }), "src_csl", {}, from, to);
    for (const iso of addressCountries(r.address)) { const c = country(iso); if (c) link("LOCATED_IN", id, c, "src_csl"); else count("address_country_unknown"); }
    for (const t of linkedTo(r.remarks)) {
      const hit = names.get(norm(t)); count("linked_to_total");
      if (hit?.size === 1) { link("LINKED_TO", id, [...hit][0]!, "src_csl", { stated_as: t }); count("linked_to_matched"); }
    }
    if (r.list.startsWith("Entity List") && /\d+ ?F\.? ?R/.test(r.notice)) {
      const found = citedDocs(r.notice, docs, r.listedAt); count("el_with_notice"); if (found.length) count("el_notice_matched");
      for (const d of found) link("CITED_IN", id, `fr_${d.number}`, "src_csl", {}, d.effective ?? d.date);
    }
  }
  return { nodes: [...nodes.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), edges: [...edges.values()].sort((a, b) => (a.id < b.id ? -1 : 1)), stats };
}

/** Links from the simulated business graph and reviewed changes to the reference layer. */
export function bridge(core: OntNode[], ref: PublicGraph): OntEdge[] {
  const have = new Set(ref.nodes.map((n) => n.id)), out: OntEdge[] = [];
  const add = (type: string, from: string, to: string, sourceId: string) => { if (have.has(to)) out.push({ id: `pub:${type}:${from}:${to}`, type, from, to, props: {}, sourceId, validFrom: null, validTo: null }); };
  for (const n of core) if (n.type === "ECCN" && n.name.includes(".")) add("PART_OF", n.id, `eccn_${n.name.split(".")[0]}`, "src_ccl");
  add("PUBLISHED_IN", "chg_ai_chip_2026_11", "fr_2026-23529", "src_bis_ifr");
  return out;
}
