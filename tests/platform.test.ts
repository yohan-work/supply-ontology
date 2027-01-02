import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { isoOf } from "../src/adapters/public.ts";
import { compare, EditSchema } from "../src/impact/scenario.ts";
import { check, FILES, prefilter, type FileKey } from "../src/import/check.ts";
import { Graph } from "../src/ontology/graph.ts";
import { unpack } from "../src/ontology/reference.ts";
import { screen } from "../src/screening/match.ts";
import { changes, rules, world } from "./helpers.ts";

const u = unpack(), ids = new Set(u.nodes.map((n) => n.id)), ref = new Graph(u.nodes, u.edges.filter((e) => ids.has(e.from) && ids.has(e.to)));
describe("what-if", () => {
  const g = world().graph, of = (order: string, edit: object, id: string) => compare(g, order, EditSchema.parse(edit), changes, rules).find((c) => c.changeId === id)!;
  it("moves a shipment back into the 2027 rate", () => {
    const r = of("PO-0004", { ship_date: "2027-11-01" }, "chg_copper_refined_2027");
    expect(r.before.finding?.estimateUsd).toBe(63_600); expect(r.after.finding?.estimateUsd).toBe(31_800); expect(r.changed).toBe(true);
  });
  it("follows a new end user to another parent company", () => {
    const r = of("SO-0021", { end_user: "co_C08" }, "chg_ai_chip_2026_11"); expect(r.before.finding?.kind).toBe("LICENSE"); expect(r.after.finding).toBeNull(); expect(r.after.exclusion?.code).toBe("NO_TRIGGER");
    expect(g.one("SO-0021", "END_USER")).toBe("co_C05");
  });
  it("reports no change for the same values and refuses impossible ones", () => {
    expect(compare(g, "SO-0021", { ship_to: "JP" }, changes, rules).every((c) => !c.changed)).toBe(true);
    for (const e of [{ ship_to: "ZZ" }, { end_user: "PT-001" }, { item: "co_C01" }]) expect(() => compare(g, "SO-0021", e, changes, rules)).toThrow("고를 수 없는");
    expect(() => compare(g, "co_C01", {}, changes, rules)).toThrow("없는 주문"); expect(EditSchema.safeParse({ ship_date: "2027-02-30" }).success).toBe(false); expect(EditSchema.safeParse({ qty: 0 }).success).toBe(false);
  });
});
describe("public reference data", () => {
  it("uses current country codes, not withdrawn ones with the same name", () => {
    expect(["Germany", "Vietnam", "Yemen", "Serbia", "Zimbabwe"].map(isoOf)).toEqual(["DE", "VN", "YE", "RS", "ZW"]);
    for (const c of ["DD", "VD", "YD", "AN", "RH"]) expect(ref.nodes.has(`cty_${c}`), c).toBe(false);
    for (const c of ["DE", "VN", "YE", "RS", "ZW"]) expect(ref.to(`cty_${c}`, "REQUIRES_LICENSE_TO").length, c).toBeGreaterThan(0);
    expect(ref.get("cty_VN").props.groups).toContain("D:1");
  });
});
describe("own data check", () => {
  const files = () => Object.fromEntries((Object.keys(FILES) as FileKey[]).map((k) => [k, readFileSync(`seed/${k}.csv`, "utf8")])) as Record<FileKey, string>;
  const run = (over: Partial<Record<FileKey, string>> = {}) => check({ ...files(), ...over }, changes, rules, ref);
  const report = (r: ReturnType<typeof run>) => { if (!r.ok) throw new Error(JSON.stringify(r.issues)); return r.report; };
  const small = { "erp/partners": "code,name,role,country\nME,가상회사,SELF,KR\nX1,Huawei Technologies Co. Ltd,CUSTOMER,CN\nX2,Xinnuo Electronic Technology,SUPPLIER,CN\nX3,Zzyzx Qwfp Industries,CUSTOMER,DE", "plm/items": "item_no,name,kind,hts10,eccn\nI1,가상 부품,PART,,3A001.a", "erp/orders": "order_no,direction,buyer,seller,end_user,item_no,qty,unit_price_usd,ship_to,ship_date,transit_days\nO1,SALE,X3,ME,X3,I1,1,10,DE,2027-02-01,5", "plm/bom": "", "crm/ownership": "" };
  it("gives the same findings as the demo for the same rows", () => {
    const r = report(run()), real = changes.filter((c) => c.origin === "PUBLIC" && c.kind !== "WATCH"); expect(r.findings).toHaveLength(14); expect(r.exclusions.length + r.findings.length).toBe(real.length * 30);
  });
  it("matches real listed names, including one known only by its alias, and reads the country chart", () => {
    const r = report(check(small, changes, rules, ref)), hit = (p: string) => r.lists.filter((l) => l.partner === p);
    expect(hit("co_X1")[0]).toMatchObject({ band: "HIGH", score: 1 }); expect(hit("co_X2")[0]).toMatchObject({ band: "HIGH", matched: "Xinnuo Electronic Technology" }); expect(hit("co_X3")).toEqual([]);
    expect(r.lists.every((l) => l.url?.startsWith("https://"))).toBe(true); expect(r.chart[0]).toMatchObject({ orderId: "O1", eccn: "3A001.a", destination: "독일" }); expect(r.chart[0]!.reasons.map((x) => x.column)).toContain("NS 1");
  });
  it("points at the row and column of each mistake", () => {
    const bad = run({ "erp/orders": files()["erp/orders"].replace("SO-0001,SALE,C01", "SO-0001,SALE,C99").replace("2026-12-22", "2026-13-22") }); expect(bad.ok).toBe(false);
    if (!bad.ok) expect(bad.issues[0]).toMatchObject({ file: "orders.csv", row: 3, field: "ship_date" });
    const e = (o: object) => { const r = check({ ...small, ...o }, changes, rules, ref); return r.ok ? [] : r.issues.map((i) => `${i.file}:${i.row}:${i.field}`); };
    expect(e({ "erp/orders": small["erp/orders"].replace("SALE,X3", "SALE,X9") })).toEqual(["orders.csv:2:buyer"]); expect(e({ "plm/items": small["plm/items"].replace("PART,,", "PART,9999.99,") })).toEqual(["items.csv:2:hts10"]);
    expect(e({ "erp/partners": undefined })).toContain("partners.csv:null:"); expect(e({ "erp/partners": small["erp/partners"].replace("code,name", "id,name") })).toEqual(["partners.csv:1:code"]); expect(e({ "erp/partners": small["erp/partners"].replace("X2,", "X1,") })[0]).toBe("partners.csv:4:code");
    expect(e({ "crm/ownership": "child_ref,parent_name,parent_ref,parent_country,pct,status\nX3,,,,,GAP\nX7,,,,,GAP" })).toEqual(["ownership.csv:3:child_ref"]);
  });
  it("treats a missing ownership file as unknown owners and checks its dates", () => {
    expect(report(run({ "crm/ownership": "" })).findings.find((f) => f.affectedId === "SO-0017")?.kind).toBe("DATA_GAP");
    const bad = run({ "crm/ownership": "child_ref,parent_name,parent_ref,parent_country,pct,status,valid_to\nDE-RR-1005,,NL-NEW,NL,80,KNOWN,2027-13-01" }); expect(bad.ok).toBe(false); if (!bad.ok) expect(bad.issues[0]).toMatchObject({ file: "ownership.csv", row: 2, field: "valid_to" });
  });
  it("warns about destinations the chart does not cover", () => { expect(report(check({ ...small, "erp/orders": small["erp/orders"].replace(",DE,", ",HK,") }, changes, rules, ref)).issues.map((i) => i.field)).toEqual(["HK"]); });
  it("skips no name that the full comparison would report", () => {
    const names = ref.ofType("ListedParty").flatMap((l) => [l.name, ...((l.props.aliases as string[] | undefined) ?? [])]), may = prefilter(names);
    for (const c of ["Huawei Technologies Co. Ltd", "HuaweiTech nologies", "Silverbrook Accelerator Corp."]) { const ok = new Set(may(c)); expect(names.filter((n, i) => !ok.has(i) && screen({ name: c }, { name: n }, rules).band !== "NONE")).toEqual([]); }
  });
});
