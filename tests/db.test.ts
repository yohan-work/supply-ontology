import { afterAll, describe, expect, it } from "vitest";
import { pool, saveEdges, saveObjects, traverseSql } from "../src/ontology/db.ts";
import { world } from "./helpers.ts";

const up = await pool().query("SELECT 1 FROM objects LIMIT 1").then((r) => r.rowCount === 1, () => false);
if (!up && process.env.CI) throw new Error("CI needs a seeded database");
describe.skipIf(!up)("postgres", () => {
  const o = world();
  afterAll(() => pool().end());
  it.each([["HB-GPU8", ["CONTAINS"], "out", 4, undefined], ["RM-BILL", ["CONTAINS"], "in", 4, undefined], ["co_C05", ["OWNED_BY"], "out", 4, undefined], ["co_CN-QX-3002", ["OWNED_BY"], "in", 3, undefined], ["tm_refined_15", ["TARGETS"], "out", 1, "2026-12-31"], ["tm_refined_15", ["TARGETS"], "out", 1, "2027-06-01"]] as const)("recursive SQL equals the in-memory walk from %s (%#)", async (id, types, dir, depth, asOf) => {
    const sort = (x: { id: string; depth: number }[]) => [...x].sort((a, b) => a.id.localeCompare(b.id));
    expect(sort(await traverseSql(id, [...types], dir, depth, asOf))).toEqual(sort(o.graph.traverse(id, [...types], dir, depth, asOf).nodes));
  });
  it("writes nothing when the input is unchanged", async () => { expect(await saveObjects(o.nodes)).toBe(0); expect(await saveEdges(o.edges)).toBe(0); });
});
