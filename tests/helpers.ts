import { buildOntology, readSeed } from "../src/adapters/internal.ts";
import { Graph } from "../src/ontology/graph.ts";
import { loadChanges } from "../src/parse/knowledge.ts";
import { loadRules } from "../src/rules/rules.ts";
import { runImpact } from "../src/impact/engine.ts";

export const changes = loadChanges(), rules = loadRules();
type Rows = Record<string, string>[];
/** Builds the ontology after editing seed rows, so each edge case starts from realistic data. */
export function world(edit: Record<string, (rows: Rows) => Rows> = {}) {
  const o = buildOntology(changes, (f) => (edit[f] ? edit[f](readSeed(f)) : readSeed(f)));
  return { ...o, graph: new Graph(o.nodes, o.edges) };
}
export const impact = (id: string, edit = {}) => runImpact(world(edit).graph, changes.find((c) => c.id === id)!, rules);
export const patch = (key: string, value: string, set: Record<string, string>) => (rows: Rows) => rows.map((r) => (r[key] === value ? { ...r, ...set } : r));
