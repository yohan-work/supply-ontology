import { loadGraph, pool } from "../ontology/db.ts";
import { loadChanges, loadSources, readSourceText } from "../parse/knowledge.ts";
import { loadRules } from "../rules/rules.ts";
import type { World } from "./tools.ts";

export async function loadWorld(): Promise<World> {
  const [graph, f, x] = await Promise.all([loadGraph(), pool().query("SELECT doc FROM findings ORDER BY id"), pool().query("SELECT doc FROM exclusions ORDER BY change_id, order_id")]);
  return { graph, changes: loadChanges(), sources: loadSources(), rules: loadRules(), findings: f.rows.map((r) => r.doc), exclusions: x.rows.map((r) => r.doc), sourceText: (id) => { try { return readSourceText(id); } catch { return null; } } };
}
export async function logRun(kind: string, input: string, steps: unknown, output: unknown, tokens: number, latencyMs: number, warnings: number) {
  await pool().query("INSERT INTO agent_runs(kind,input,steps,output,tokens,latency_ms,guard_warnings) VALUES($1,$2,$3,$4,$5,$6,$7)", [kind, input, JSON.stringify(steps), JSON.stringify(output), tokens, latencyMs, warnings]);
}
