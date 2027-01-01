import { describe, expect, it } from "vitest";
import { bridge, buildPublic, isoOf, publishable, type Staged } from "../src/adapters/public.ts";
import { addressCountries, citedDocs, linkedTo, parseCcl, parseChart, parseHts, type FrDoc, type ListedRow } from "../src/ingest/public.ts";
import { memoryReference, unpack } from "../src/ontology/reference.ts";
import { buildTree } from "../src/ui/ontology-tree.ts";
import { world } from "./helpers.ts";

const party = (x: Partial<ListedRow>): ListedRow => ({ id: "1", list: "Specially Designated Nationals (SDN) - Treasury Department", kind: "Entity", name: "ALPHA", aliases: [], address: "", listedAt: "", endsAt: "", programs: [], notice: "", remarks: "", requirement: "", policy: "", url: "", ...x });
const doc = (x: Partial<FrDoc>): FrDoc => ({ number: "a", title: "", citation: "85 FR 100", volume: 85, start: 100, end: 110, date: "2020-01-02", effective: null, type: "Rule", url: "", cfr: [], ...x });
const build = (x: Partial<Staged>) => buildPublic({ hts: [], csl: [], ccl: [], chart: [], fr: [], groups: {}, ...x });

describe("parsers", () => {
  it("nests HTS rows by indent and skips label rows", () => {
    const r = (htsno: string, indent: string, description: string) => ({ htsno, indent, description, general: "" });
    const rows = parseHts([r("7403", "0", "Refined copper"), r("", "1", "Alloys:"), r("7403.21", "2", "Brass"), r("7404", "0", "Waste")]);
    expect(rows.map((x) => [x.code, x.parent, x.path])).toEqual([["7403", null, ""], ["7403.21", "7403", "Refined copper > Alloys"], ["7404", null, ""]]);
  });
  it("rejects a changed source layout", () => { expect(() => parseCcl("<X/>")).toThrow(/layout/); expect(() => parseChart("<X/>")).toThrow(/layout/); });
  it("reads only the closing ISO code of an address", () => { expect(addressCountries("Montreal, CA; AUBURN, CA, 95603, US; YE; Kabul")).toEqual(["CA", "US", "YE"]); });
  it("keeps parentheses inside linked names", () => { expect(linkedTo("(Linked To: GUARD CORPS (IRGC)-QODS FORCE; Linked To: HIZBALLAH)")).toEqual(["GUARD CORPS (IRGC)-QODS FORCE", "HIZBALLAH"]); });
  it("finds the document that contains the cited page, and drops an ambiguous page", () => {
    const docs = new Map([[85, [doc({}), doc({ number: "b", start: 110, end: 120, date: "2020-02-02" })]]]), at = (n: string, d = "") => citedDocs(n, docs, d).map((x) => x.number);
    expect(at("85 FR 105")).toEqual(["a"]); expect(at("85 FR 110")).toEqual([]); expect(at("85 FR 110", "2020-02-02")).toEqual(["b"]); expect(at("86 FR 105")).toEqual([]);
  });
});
describe("joins", () => {
  it("links stated names only on one exact match", () => {
    const links = (csl: ListedRow[]) => build({ csl }).edges.filter((e) => e.type === "LINKED_TO").length, a = party({ id: "1", remarks: "(Linked To: BETA)" });
    expect(links([a, party({ id: "2", name: "Beta" })])).toBe(1); expect(links([a, party({ id: "2", name: "BETA CO" })])).toBe(0); expect(links([a, party({ id: "2", name: "BETA" }), party({ id: "3", name: "BETA" })])).toBe(0);
  });
  it("leaves out people", () => { expect(publishable(party({ kind: "Individual" }))).toBe(false); expect(publishable(party({ kind: "", list: "Denied Persons List (DPL) - Bureau of Industry and Security" }))).toBe(false); });
  it("stops when a country cannot be identified", () => { expect(() => build({ chart: [{ country: "Atlantis", columns: [], note: "" }] })).toThrow(/Atlantis/); expect(isoOf("Korea, South")).toBe("KR"); });
});
describe("committed reference layer", () => {
  const ref = unpack(), o = world(), m = memoryReference({ nodes: o.nodes, edges: o.edges }, ref), g = m.graph;
  const targets = (id: string, type: string) => g.from(id, type).map((e) => e.to);
  it("has no dangling links and no people", () => {
    expect(ref.edges.filter((e) => !g.nodes.has(e.from) || !g.nodes.has(e.to))).toEqual([]);
    expect(ref.nodes.filter((n) => n.type === "ListedParty" && (n.props.kind === "Individual" || /Denied Persons|ITAR/.test(String(n.props.list))))).toEqual([]);
  });
  it("matches values read from the official text", () => {
    // 15 CFR 738 Supp. 1, row "Korea, South"; 15 CFR 774 Supp. 1, ECCN 2B350.
    expect(g.to("cty_KR", "REQUIRES_LICENSE_TO").map((e) => e.from).sort()).toEqual(["rsn_CB1", "rsn_MT1", "rsn_NS1", "rsn_RS1"]);
    expect(targets("eccn_2B350", "CONTROLLED_FOR").sort()).toEqual(["rsn_AT1", "rsn_CB2"]);
    expect(targets("hs_7403.11.00.00", "PART_OF")).toEqual(["hs_7403"]); expect(targets("hs_7403", "PART_OF")).toEqual(["hs_ch74"]);
  });
  it("connects the business graph to public facts", () => { expect(bridge(o.nodes, { ...ref, stats: {} }).map((e) => e.to).sort()).toEqual(["eccn_3A090", "fr_2026-23529"]); });
  it("caps one neighbourhood but reports the full count", async () => {
    const n = (await m.around("cty_RU"))!, k = "in:LOCATED_IN", sent = n.edges.filter((e) => e.type === "LOCATED_IN").length; expect(sent).toBeLessThan(n.totals[k]!);
    const view = memoryReference({ nodes: n.nodes, edges: n.edges }, { nodes: [], edges: [] }).graph, tree = buildTree(view, "cty_RU", new Set(["cty_RU"]), "", { ids: new Set(["cty_RU"]), totals: new Map([["cty_RU", n.totals]]) });
    expect(tree.find((i) => i.link?.type === "LOCATED_IN")?.count).toBe(n.totals[k]);
  });
});
