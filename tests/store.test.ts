import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { changes, rules, world } from "./helpers.ts";

// A schema of its own, so the test never touches real actions in the demo database.
const schema = `tg_test_${process.pid}`;
process.env.DATABASE_URL = `${process.env.DATABASE_URL ?? "postgres://tradegraph:tradegraph@127.0.0.1:5433/tradegraph"}?options=-c%20search_path%3D${schema}`;
const db = await import("../src/ontology/db.ts"), store = await import("../src/actions/store.ts"), { runImpact } = await import("../src/impact/engine.ts"), { project } = await import("../src/actions/model.ts");
const up = await db.pool().query("SELECT 1").then(() => true, () => false);
if (!up && process.env.CI) throw new Error("CI needs a database");
describe.skipIf(!up)("action store", () => {
  beforeAll(async () => {
    await db.pool().query(`CREATE SCHEMA ${schema}`); await db.migrate();
    const o = world(); await db.saveObjects(o.nodes); await db.saveEdges(o.edges);
    const c = changes.find((x) => x.id === "chg_ai_chip_2026_11")!, r = runImpact(o.graph, c, rules); await db.saveImpact(c.id, r.findings, r.exclusions);
  });
  afterAll(async () => { await db.pool().query(`DROP SCHEMA IF EXISTS ${schema} CASCADE`); await db.pool().end(); });
  const params = { team: "물류", message: "확인이 끝날 때까지 멈춰 주세요." } as const, propose = { do: "PROPOSE", type: "HOLD_SHIPMENT", targetId: "SO-0021", params } as const;
  it("lets only one of two simultaneous proposals and approvals through, and recovers a failed hand-over", async () => {
    const two = await Promise.all([store.run(propose, "ANALYST"), store.run(propose, "ANALYST")]); expect(two.filter((r) => r.error === null)).toHaveLength(1);
    const id = (await store.listEvents())[0]!.actionId, create = vi.fn().mockRejectedValueOnce(new Error("down")).mockResolvedValue({ ref: "1", url: null }), via = { name: "test", create, results: async () => [{ actionId: id, outcome: "CLEARED" as const, note: "" }] };
    vi.spyOn(console, "error").mockImplementation(() => {});
    const approve = { do: "APPROVE", actionId: id, note: "" } as const, ok = await Promise.all([store.run(approve, "APPROVER", via), store.run(approve, "APPROVER", via)]); expect(ok.filter((r) => r.error === null)).toHaveLength(1); expect(create).toHaveBeenCalledTimes(1);
    const now = async () => project(await store.listEvents()).get(id)!; expect((await now()).status).toBe("FAILED");
    await store.run({ do: "RETRY", actionId: id, note: "" }, "ANALYST", via); expect((await now()).status).toBe("DISPATCHED");
    expect(await store.sync(via)).toBe(1); expect(await store.sync(via)).toBe(0); expect(await now()).toMatchObject({ status: "DONE", outcome: "CLEARED" });
  });
});
