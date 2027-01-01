import { expect, it } from "vitest";
import { schemaOf } from "../src/ontology/reference.ts";
import { buildTree, GROUP_LIMIT, initialOpen } from "../src/ui/ontology-tree.ts";
import { world } from "./helpers.ts";

const g = world().graph, DAY = "2027-01-01";
it("opens the ownership chain from an order to the top parent", () => {
  const ids = buildTree(g, "SO-0021", initialOpen(g, "SO-0021", DAY), DAY).map((i) => i.id);
  expect(ids).toEqual(expect.arrayContaining(["co_C05", "co_NL-RB-3001", "co_CN-QX-3002"]));
});
it("places every item once without overlap, for every object", () => {
  for (const id of g.nodes.keys()) {
    const t = buildTree(g, id, initialOpen(g, id, DAY), DAY);
    expect(new Set(t.map((i) => i.key)).size, id).toBe(t.length);
    expect(new Set(t.map((i) => `${i.x},${i.y}`)).size, id).toBe(t.length);
  }
});
it("never returns to an ancestor", () => {
  for (const i of buildTree(g, "SO-0021", initialOpen(g, "SO-0021", DAY), DAY)) { const seen = i.key.split("/").filter((p) => g.nodes.has(p)); expect(new Set(seen).size).toBe(seen.length); }
});
it("pages long groups", () => {
  const k = "cty_US/in:SHIPS_TO", kids = (open: string[]) => buildTree(g, "cty_US", new Set(["cty_US", k, ...open]), DAY).filter((i) => i.parent === k);
  expect(kids([]).filter((i) => i.kind === "object")).toHaveLength(GROUP_LIMIT); expect(kids([]).at(-1)?.kind).toBe("rest");
  expect(kids([`${k}#all`]).every((i) => i.kind === "object")).toBe(true);
});
it("follows the as-of date", () => {
  const has = (d: string) => buildTree(g, "hs_7403.11.00.00", new Set(["hs_7403.11.00.00"]), d).some((i) => i.link?.type === "TARGETS");
  expect(has("2026-12-31")).toBe(false); expect(has("2027-01-01")).toBe(true);
});
it("summarises every object and link", () => {
  const s = schemaOf(g); expect(Object.values(s.counts).reduce((a, b) => a + b, 0)).toBe(g.nodes.size); expect(s.links.reduce((a, l) => a + l.count, 0)).toBe(g.edges.length);
});
