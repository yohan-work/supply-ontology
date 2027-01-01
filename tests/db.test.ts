import { afterAll, describe, expect, it } from "vitest";
import { pool, saveEdges, saveObjects, traverseSql } from "../src/ontology/db.ts";
import { loadGraph } from "../src/ontology/db.ts";
import { memoryReference, sqlReference, sqlSchema, schemaOf, unpack } from "../src/ontology/reference.ts";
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
  it("keeps the reference layer out of the impact graph", async () => { const g = await loadGraph(); expect([...g.nodes.keys()].sort()).toEqual(o.nodes.map((n) => n.id).sort()); expect(g.edges).toHaveLength(o.edges.length); });
  it("answers the same from SQL and from the offline file", async () => {
    const m = memoryReference({ nodes: o.nodes, edges: o.edges }, unpack()), shape = (n: Awaited<ReturnType<typeof m.around>>) => n && { totals: n.totals, edges: n.edges.map((e) => e.id).sort(), nodes: n.nodes.map((x) => x.id).sort() };
    for (const id of ["cty_RU", "eccn_3A001", "rsn_NS2", "hs_7403", "SO-0021", "nope"]) expect(shape(await sqlReference.around(id)), id).toEqual(shape(await m.around(id)));
    const ids = async (r: typeof sqlReference) => (await r.find("7403.1", ["HSCode", "Part"])).map((n) => n.id).sort(); expect(await ids(sqlReference)).toEqual(await ids(m));
    expect((await sqlSchema()).links.reduce((a, l) => a + l.count, 0)).toBe(schemaOf(m.graph).links.reduce((a, l) => a + l.count, 0));
  });
  it("writes nothing when the input is unchanged", async () => { expect(await saveObjects(o.nodes)).toBe(0); expect(await saveEdges(o.edges)).toBe(0); });
});
