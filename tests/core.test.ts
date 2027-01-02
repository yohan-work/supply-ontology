import { readFileSync, readdirSync } from "node:fs";
import { describe, expect, it } from "vitest";
import type { AgentAnswer, ImpactSummary } from "../src/agent/agent.ts";
import { citationGuard } from "../src/agent/guard.ts";
import { runTool, type World } from "../src/agent/tools.ts";
import { activeAt } from "../src/ontology/graph.ts";
import { parseCsv } from "../src/ontology/csv.ts";
import { ReviewSchema } from "../src/ontology/types.ts";
import { loadSources, readSourceText } from "../src/parse/knowledge.ts";
import { locateQuote } from "../src/parse/quotes.ts";
import { normalize, screen } from "../src/screening/match.ts";
import { layoutPaths } from "../src/ui/layout-graph.ts";
import { changes, impact, rules, world } from "./helpers.ts";

describe("knowledge", () => {
  it("covers exactly the seven refined copper codes", () => { expect(changes[0]!.tariffs[0]!.hs_prefixes).toHaveLength(7); });
  it("reads the annex lists", () => {
    const [a, b] = changes[1]!.tariffs; expect(a!.hs_prefixes).toContain("7407.10.50"); expect(a!.hs_prefixes).not.toContain("7403.11.00"); expect(b!.hs_prefixes).toEqual(["8544.42.10", "8544.42.20", "8544.42.90", "8544.49.10"]);
  });
  it("keeps the unverified law out of impact", () => { const w = changes.find((c) => c.kind === "WATCH")!; expect(w.effective_at).toBeNull(); expect(w.gaps.length).toBeGreaterThan(0); });
  it("every rule is named by a test", () => { const t = readdirSync("tests").map((f) => readFileSync(`tests/${f}`, "utf8")).join(); for (const c of rules.rules.keys()) expect(t, c).toContain(c); });
  it("every rule and change points to a known source", () => { const ids = new Set(loadSources().map((s) => s.id)); for (const s of [...rules.rules.values()].flatMap((r) => r.source_ids).concat(changes.flatMap((c) => c.source_ids))) expect(ids, s).toContain(s); });
});
describe("ontology", () => {
  const { graph, resolution, nodes } = world();
  it("walks a multi-level BOM", () => { expect(graph.traverse("HB-GPU8", ["CONTAINS"], "out", 4).nodes).toContainEqual({ id: "PT-001", depth: 2 }); });
  it("respects depth", () => { expect(graph.traverse("HB-GPU8", ["CONTAINS"], "out", 1).nodes.some((n) => n.id === "PT-001")).toBe(false); });
  it("applies as-of dates with an exclusive end", () => {
    const at = (d: string) => graph.from("tm_refined_15", "TARGETS", d).length; expect(at("2026-12-31")).toBe(0); expect(at("2027-01-01")).toBe(2); expect(at("2028-01-01")).toBe(0);
    expect(activeAt({ validFrom: null, validTo: "2027-01-01" }, "2027-01-01")).toBe(false);
  });
  it("resolves CRM accounts without registration numbers", () => { expect(resolution.every((r) => r.erp)).toBe(true); expect(resolution.filter((r) => r.method === "NAME_COUNTRY")).toHaveLength(5); });
  it("marks business data as simulated", () => { for (const n of nodes) if (["Part", "Product", "Company", "Order"].includes(n.type)) expect(n.origin).toBe("SIMULATED"); });
});
describe("text utilities", () => {
  it("parses quoted CSV", () => { expect(parseCsv('a,b\n"x, ""y""",2\n')).toEqual([{ a: 'x, "y"', b: "2" }]); expect(() => parseCsv("a,b\n1\n")).toThrow(/expected 2/); });
  it("finds only verbatim quotes", () => { expect(locateQuote("rate  is\n15 percent", "is 15 percent")).toEqual({ start: 5, end: 18 }); expect(locateQuote("rate is 15 percent", "rate is 50 percent")).toBeNull(); });
  it("normalizes legal suffixes", () => { expect(normalize("Dalgrev Marine B.V.")).toBe("dalgrev marine"); });
  it("R-SCR-COMMON: shared generic words do not match", () => { expect(screen({ name: "Silver Oak Technology" }, { name: "Blue Harbor Technology" }, rules).band).toBe("NONE"); });
  it("R-SCR-ADDR: same name in another country needs a person", () => { expect(screen({ name: "Aster Lumina", country: "KR" }, { name: "Aster Lumina", country: "RU" }, rules).band).toBe("REVIEW"); });
  it("requires a reason to reject", () => { const r = { findingId: "f", reasonCode: null, comment: "" }; expect(ReviewSchema.safeParse({ ...r, decision: "REJECTED" }).success).toBe(false); expect(ReviewSchema.safeParse({ ...r, decision: "APPROVED" }).success).toBe(true); });
});
describe("citation guard", () => {
  const seen = new Map([["F:1", '{"estimate_usd":59400}']]);
  it("drops uncited, unknown and invented content", () => {
    const g = citationGuard([{ text: "맞음 $59,400", cites: ["F:1"] }, { text: "인용 없음", cites: [] }, { text: "모르는 근거", cites: ["F:2"] }, { text: "틀린 금액 $9,400", cites: ["F:1"] }], seen);
    expect(g.kept).toHaveLength(1); expect(g.removed).toHaveLength(3);
  });
  const facts = new Map([["F:a", '{"reason":"정련동 15% 대상. 추정 통관일 2027-01-05.","estimate_usd":59400}'], ["F:b", '{"estimate_usd":186000}'], ["S:c", '{"rate":0.25,"quote":"at least 15 percent","pct":80}']]);
  const keeps = (text: string, ...cites: string[]) => citationGuard([{ text, cites }], facts).kept.length === 1;
  it("drops a wrong percentage, date or amount", () => {
    for (const t of ["세율은 99%예요.", "세율은 5%예요.", "세율은 1.5%예요.", "통관일은 2030-12-31이에요.", "통관일은 2027년 1월 6일이에요.", "1월 6일에 통관해요.", "추정액은 9400 USD예요."]) expect(keeps(t, "F:a"), t).toBe(false);
  });
  it("accepts the same value in another notation", () => {
    for (const t of ["세율은 15%예요.", "통관일은 2027년 1월 5일이에요.", "1월 5일에 통관해요.", "추정액은 $59,400이에요.", "추정액은 59400달러예요."]) expect(keeps(t, "F:a"), t).toBe(true);
    for (const t of ["세율은 25%예요.", "동 무게 15% 이상이에요.", "지분은 80%예요."]) expect(keeps(t, "S:c"), t).toBe(true);
  });
  it("looks only at the records the sentence cites", () => { expect(keeps("추정액은 $186,000이에요.", "F:a")).toBe(false); expect(keeps("추정액은 $186,000이에요.", "F:a", "F:b")).toBe(true); });
});
describe("agent tools", () => {
  const r = impact("chg_ai_chip_2026_11"), w: World = { graph: world().graph, changes, findings: r.findings, exclusions: r.exclusions, sources: loadSources(), rules, sourceText: () => "abc" };
  it("registers what it returns as evidence", () => { const seen = new Map<string, string>(); runTool(w, { tool: "get_findings", id: "SO-0012" }, seen); expect([...seen.keys()].some((k) => k.startsWith("F:"))).toBe(true); expect(seen.has("R:R-OWN-01")).toBe(true); });
  it("a finding carries who and where, and an end date is given as the last day", () => {
    const seen = new Map<string, string>(); runTool(w, { tool: "get_findings", id: "SO-0012" }, seen); expect([...seen].find(([k]) => k.startsWith("F:"))![1]).toMatch(/"destination":"독일"/);
    const c = JSON.stringify(runTool(w, { tool: "get_change", change_id: "chg_supply_packaging_sim" }, seen)); expect(c).toContain('"last_day":"2027-01-31"'); expect(c).not.toContain("effective_to");
  });
  it("recorded answers and summaries pass the guard as it is now", () => {
    const all = changes.filter((c) => c.kind !== "WATCH").map((c) => impact(c.id)), full: World = { ...w, findings: all.flatMap((x) => x.findings), exclusions: all.flatMap((x) => x.exclusions), sourceText: (id) => { try { return readSourceText(id); } catch { return null; } } };
    const read = <T,>(f: string) => JSON.parse(readFileSync(`fixtures/agent/${f}.json`, "utf8")) as T;
    for (const q of read<AgentAnswer[]>("qa")) { const seen = new Map<string, string>(); for (const c of q.steps.flatMap((s) => s.calls)) runTool(full, c, seen); expect(citationGuard(q.sentences, seen).removed, q.question).toEqual([]); }
    for (const s of read<ImpactSummary[]>("summaries")) { const seen = new Map<string, string>(); for (const tool of ["get_change", "get_findings", "get_exclusions"]) runTool(full, { tool, change_id: s.changeId }, seen); expect(citationGuard([...s.whatChanged, ...s.impact, ...s.nextChecks], seen).removed, s.changeId).toEqual([]); }
  });
  it("has no tool that writes", () => { expect(runTool(w, { tool: "approve", id: "x" }, new Map())).toHaveProperty("error"); });
});
it("lays out paths left to right", () => {
  const g = world().graph, p = layoutPaths(g, impact("chg_ai_chip_2026_11").findings), x = new Map(p.nodes.map((n) => [n.id, n.x]));
  for (const e of p.edges) expect(x.get(e.to)!).toBeGreaterThan(x.get(e.from)!);
  expect(new Set(p.nodes.map((n) => `${n.x},${n.y}`)).size).toBe(p.nodes.length);
});
