import { describe, expect, it } from "vitest";
import { ultimateParent } from "../src/impact/engine.ts";
import { impact, patch, rules, world } from "./helpers.ts";

const find = (r: ReturnType<typeof impact>, id: string) => r.findings.find((f) => f.affectedId === id);
const out = (r: ReturnType<typeof impact>, id: string) => r.exclusions.find((x) => x.orderId === id)?.code;
const REFINED = "chg_copper_refined_2027", COPPER = "chg_copper_articles_2026_04", CHIP = "chg_ai_chip_2026_11", LIST = "chg_listing_sim";

describe("tariff rules", () => {
  it("R-TAR-ENTRY: uses the entry date, including the first covered day", () => {
    const on = (ship: string) => impact(REFINED, { "erp/orders": patch("order_no", "PO-0001", { ship_date: ship, transit_days: "10" }) });
    expect(out(on("2026-12-21"), "PO-0001")).toBe("ENTRY_BEFORE_EFFECTIVE");
    expect(find(on("2026-12-22"), "PO-0001")?.estimateUsd).toBe(59400);
  });
  it("R-TAR-ENTRY: switches to 30% on 2028-01-01", () => {
    const on = (ship: string) => find(impact(REFINED, { "erp/orders": patch("order_no", "PO-0004", { ship_date: ship, transit_days: "1" }) }), "PO-0004")?.estimateUsd;
    expect(on("2027-12-30")).toBe(31800); expect(on("2027-12-31")).toBe(63600);
  });
  it("R-TAR-ARTICLE: a covered part three levels down does not tax the server", () => {
    const r = impact(COPPER); expect(find(r, "SO-0006")).toBeUndefined(); expect(out(r, "SO-0006")).toBe("COMPONENT_ONLY");
  });
  it("R-HS-8: an unlisted code is excluded", () => {
    expect(out(impact(REFINED, { "plm/items": patch("item_no", "RM-CATH", { hts10: "8504.40.95.80" }) }), "PO-0001")).toBe("CODE_NOT_LISTED");
  });
  it("R-TAR-METAL15: 15.0% is covered and just below is not", () => {
    const w = (kg: string) => impact(COPPER, { "plm/items": patch("item_no", "HB-CBL2", { weight_kg: "10", copper_kg: kg }) });
    expect(find(w("1.5"), "SO-0004")?.kind).toBe("COST"); expect(out(w("1.49"), "SO-0004")).toBe("BELOW_METAL_THRESHOLD");
  });
  it("R-TAR-GAP: a missing copper mass never becomes an amount", () => {
    expect(find(impact(COPPER), "SO-0005")).toMatchObject({ kind: "DATA_GAP", estimateUsd: null });
  });
  it("R-TAR-FULLVAL, R-VAL-DECL, R-TAR-ONCE: one rate on the full value", () => {
    const f = impact(COPPER).findings.filter((x) => x.affectedId === "SO-0001"); expect(f).toHaveLength(1); expect(f[0]!.estimateUsd).toBe(1200 * 310 * 0.5);
  });
  it("R-TAR-PAYER: DDP is ours and FOB is the customer's", () => {
    const r = impact(COPPER); expect(find(r, "SO-0001")?.payer).toBe("우리 부담"); expect(find(r, "SO-0003")?.payer).toBe("고객 부담");
  });
});

describe("chip controls", () => {
  it("R-OWN-01: finds a parent through three companies and another destination", () => {
    const f = find(impact(CHIP), "SO-0021"); expect(f?.kind).toBe("LICENSE"); expect(f?.path).toEqual(expect.arrayContaining(["co_C05", "co_NL-RB-3001", "co_CN-QX-3002", "cty_CN"]));
  });
  it("R-OWN-01: 51% climbs, 50% and 49% do not", () => {
    const p = (pct: string) => find(impact(CHIP, { "crm/ownership": (r: Record<string, string>[]) => r.map((x) => (x.child_ref === "DE-DD-1006" && x.parent_ref === "CN-QX-3002" ? { ...x, pct } : x.child_ref === "DE-DD-1006" ? { ...x, pct: String(100 - Number(pct)) } : x)) }), "SO-0014")?.kind;
    expect(p("51")).toBe("LICENSE"); expect(p("50")).toBeUndefined(); expect(p("49")).toBeUndefined();
  });
  it("R-OWN-GAP: unknown ownership is a gap, not a pass", () => { expect(find(impact(CHIP), "SO-0018")?.kind).toBe("DATA_GAP"); });
  it("R-OWN-GAP: circular ownership ends as a gap", () => {
    const g = world({ "crm/ownership": (r) => [...r, { child_ref: "CN-QX-3002", parent_name: "x", parent_ref: "DE-RR-1005", parent_country: "DE", pct: "60", status: "KNOWN" }] }).graph;
    expect(ultimateParent(g, "co_C05", rules).gap).toBe("co_CN-QX-3002");
  });
  it("R-OWN-GAP: ownership nobody collected is a gap, not a pass", () => {
    const drop = (r: Record<string, string>[]) => r.filter((x) => x.child_ref !== "NL-PN-1009"), blank = patch("child_ref", "NL-PN-1009", { status: "" });
    for (const edit of [drop, blank]) expect(find(impact(CHIP, { "crm/ownership": edit }), "SO-0018")?.kind).toBe("DATA_GAP");
  });
  it("R-OWN-01: uses the stake held on the ship date", () => {
    const held = (set: Record<string, string>) => find(impact(CHIP, { "crm/ownership": patch("child_ref", "NL-RB-3001", set) }), "SO-0021")?.kind;
    expect(held({ valid_from: "2027-02-03" })).toBe("LICENSE"); expect(held({ valid_to: "2027-02-04" })).toBe("LICENSE");
    // The old owner left and no new one is on record, so the parent is unknown rather than clear.
    expect(held({ valid_to: "2027-02-03" })).toBe("DATA_GAP"); expect(held({ valid_from: "2027-02-04" })).toBe("DATA_GAP");
  });
  it("R-DEST-USHQ: a US parent lifts the Singapore destination rule", () => { const r = impact(CHIP); expect(out(r, "SO-0011")).toBe("US_PARENT"); expect(find(r, "SO-0010")?.kind).toBe("LICENSE"); });
  it("R-ECCN-INCORP: a server without a controlled chip is excluded", () => { expect(out(impact(CHIP), "SO-0016")).toBe("NO_CONTROLLED_CHIP"); });
  it("R-EAR-SCOPE: every license finding goes to a person", () => { for (const f of impact(CHIP).findings) expect(f.needsHuman.length).toBeGreaterThan(0); });
  it("states the review policy for the actual destination", () => { const r = impact(CHIP); expect(find(r, "SO-0015")?.reason).toContain("승인 추정"); expect(find(r, "SO-0012")?.reason).toContain("거부 추정"); });
});

describe("list changes", () => {
  it("R-OWN-50: 30% and 25% add up", () => { expect(find(impact(LIST), "co_S07")?.reason).toContain("55%"); });
  it("R-OWN-50: exactly 50% counts and 49% does not", () => {
    const p = (pct: string) => !!find(impact(LIST, { "crm/ownership": patch("parent_ref", "CN-JT-2001", { pct }) }), "co_S07"); expect(p("20")).toBe(true); expect(p("19")).toBe(false);
  });
  it("R-OWN-50: a stake that ended before the listing does not count, a later one does", () => {
    const hit = (set: Record<string, string>) => !!find(impact(LIST, { "crm/ownership": patch("parent_ref", "CN-JT-2001", set) }), "co_S07");
    expect(hit({ valid_to: "2027-01-01" })).toBe(false); expect(hit({ valid_to: "2027-01-02" })).toBe(true); expect(hit({ valid_from: "2027-03-01" })).toBe(true);
  });
  it("R-OWN-GAP: says when the 50% test could not be done", () => {
    const r = impact(LIST); for (const id of ["PO-0001", "SO-0018"]) expect(out(r, id)).toBe("OWNERSHIP_UNKNOWN");
    expect(r.exclusions.find((x) => x.orderId === "SO-0018")?.reason).toContain("Poldervaart"); expect(out(r, "SO-0001")).toBe("NO_LISTED_PARTY");
  });
  it("lists open orders with a listed supplier", () => { const r = impact(LIST); expect(find(r, "PO-0003")).toBeDefined(); expect(find(r, "PO-0005")).toBeUndefined(); });
});

it("is deterministic and explains every order", () => {
  for (const id of [REFINED, COPPER, CHIP, LIST, "chg_supply_packaging_sim"]) {
    const a = impact(id); expect(a).toEqual(impact(id));
    const seen = new Set([...a.findings.map((f) => f.affectedId), ...a.exclusions.map((x) => x.orderId)]);
    for (const o of world().graph.ofType("Order")) expect(seen).toContain(o.id);
    for (const f of a.findings) { expect(f.path.length).toBeGreaterThan(1); expect(f.rules.length).toBeGreaterThan(0); expect(f.sources.length).toBeGreaterThan(0); }
  }
});
