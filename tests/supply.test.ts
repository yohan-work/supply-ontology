import { describe, expect, it } from "vitest";
import { blocks } from "../src/actions/model.ts";
import { runImpact } from "../src/impact/engine.ts";
import { allocate } from "../src/impact/supply.ts";
import type { Change } from "../src/ontology/types.ts";
import { changes, impact, patch, rules, world } from "./helpers.ts";

const ID = "chg_supply_packaging_sim", base = changes.find((c) => c.id === ID)!;
type Rows = Record<string, string>[];
const withCut = (set: Partial<NonNullable<Change["supply"]>>, edit = {}) => runImpact(world(edit).graph, { ...base, supply: { ...base.supply!, ...set } }, rules);
const days = (r: ReturnType<typeof impact>) => Object.fromEntries(r.findings.map((f) => [f.affectedId, Number(/(\d+)일 늦어질/.exec(f.reason)?.[1] ?? NaN)]));
const code = (r: ReturnType<typeof impact>, id: string) => r.exclusions.find((x) => x.orderId === id)?.code;
const at = (on: string, qty: number) => ({ on, qty, on_hand: false });

describe("allocation", () => {
  it("R-SUP-FIFO: serves the earliest need first and never skips ahead", () => {
    const r = allocate([at("2027-01-01", 10), at("2027-01-05", 10)], [{ orderId: "late", needBy: "2027-01-03", qty: 2 }, { orderId: "early", needBy: "2027-01-02", qty: 9 }]);
    expect(Object.fromEntries(r)).toEqual({ early: "2027-01-02", late: "2027-01-05" });
  });
  it("returns null when the plan never covers the need, and treats the exact quantity as covered", () => {
    const d = (qty: number) => allocate([at("2027-01-01", 10)], [{ orderId: "a", needBy: "2027-01-02", qty }]).get("a"); expect(d(10)).toBe("2027-01-02"); expect(d(11)).toBeNull();
  });
});
describe("supply cut", () => {
  it("matches the delays worked out by hand", () => { expect(days(impact(ID))).toEqual({ "SO-0009": 20, "SO-0017": 11, "SO-0018": 5, "SO-0019": 19, "SO-0021": 1 }); });
  it("R-SUP-LAG: a notice reaches receipts only after the accelerator lead time", () => {
    expect(impact(ID).findings[0]!.reason).toContain("2027-01-14 입고분부터");
    // One day later the 14 January receipt is already on its way, so SO-0017 gets its modules.
    const r = withCut({ effective_from: "2026-11-06" }); expect(days(r)).not.toHaveProperty("SO-0017"); expect(days(r)).toHaveProperty("SO-0019");
  });
  it("R-SUP-LAG: a third-tier cut takes the lead time of both tiers above it", () => {
    const r = withCut({ item_no: "PT-033", vendor_code: "S14", effective_from: "2026-09-21" }); expect(r.findings[0]!.reason).toContain("2027-01-14 입고분부터"); expect(days(r)).toEqual(days(impact(ID)));
    expect(r.findings[0]!.path.slice(1, 4)).toEqual(["co_S14", "PT-033", "PT-032"]);
  });
  it("R-SUP-CUT: stock on hand is not cut and a smaller share cuts less", () => {
    const stock = { "erp/supply_plan": (r: Rows) => r.map((x) => ({ ...x, status: "ON_HAND" })) }; expect(withCut({}, stock).findings).toEqual([]);
    expect(withCut({}, { "erp/supply": patch("item_no", "PT-032", { share_pct: "1" }) }).findings.length).toBeLessThan(5);
    expect(withCut({ effective_to: "2026-11-05" }).findings).toEqual([]);
  });
  it("R-SUP-BUILD: shipping later gives the part time to arrive", () => {
    const on = (ship_date: string) => days(impact(ID, { "erp/orders": patch("order_no", "SO-0009", { ship_date }) }))["SO-0009"]; expect(on("2027-02-24")).toBe(1); expect(on("2027-02-25")).toBeUndefined();
  });
  it("R-SUP-GAP: no plan or no lead time is a gap, not a pass", () => {
    const plan = impact(ID, { "erp/supply_plan": (r: Rows) => r.filter((x) => x.item_no !== "PT-002") }), lead = impact(ID, { "erp/supply": patch("item_no", "PT-002", { lead_time_days: "" }) });
    for (const r of [plan, lead]) { const f = r.findings.find((x) => x.affectedId === "SO-0011")!; expect(f).toMatchObject({ kind: "DATA_GAP", rules: ["R-SUP-GAP"] }); expect(blocks(f)).toBe(false); }
    expect(days(plan)["SO-0017"]).toBe(11);
  });
  it("never invents a date when the reduced plan is too small", () => {
    const f = withCut({ cut_pct: 100 }).findings.find((x) => x.affectedId === "SO-0009")!; expect(f.kind).toBe("DELAY"); expect(f.reason).toContain("새 선적일을 정할 수 없음");
  });
  it("does not blame the cut for a delay that was already there", () => {
    const late = { "erp/supply_plan": (r: Rows) => r.map((x) => (x.item_no === "PT-001" && x.due_date! < "2027-01-12" ? { ...x, due_date: "2027-01-12" } : x)) }, r = impact(ID, late);
    expect(r.exclusions.find((x) => x.orderId === "SO-0010")?.reason).toContain("더 늦어지지는 않음"); expect(r.findings.some((f) => f.affectedId === "SO-0010")).toBe(false);
  });
  it("explains orders outside the cut, makes no amount and asks a person", () => {
    const r = impact(ID); expect(code(r, "PO-0001")).toBe("NOT_SALE"); expect(code(r, "SO-0023")).toBe("ALREADY_DELIVERED"); expect(code(r, "SO-0016")).toBe("NO_CUT_PART"); expect(code(r, "SO-0010")).toBe("SUPPLY_COVERED");
    for (const f of r.findings) { expect(f.estimateUsd).toBeNull(); expect(f.needsHuman.length).toBeGreaterThan(0); expect(blocks(f)).toBe(false); }
  });
});
