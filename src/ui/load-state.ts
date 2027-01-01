import { existsSync, readFileSync } from "node:fs";
import type { AppState } from "./state.ts";

const json = <T,>(f: string, fallback: T): T => (existsSync(f) ? (JSON.parse(readFileSync(f, "utf8")) as T) : fallback);
export const isOffline = () => process.env.DEMO_OFFLINE === "1" || process.env.VERCEL === "1";

export async function loadState(): Promise<AppState> {
  if (isOffline()) return { ...json<AppState>("fixtures/snapshot.json", null as never), offline: true };
  const { loadWorld } = await import("../agent/world.ts");
  const { listReviews, pool } = await import("../ontology/db.ts");
  const { buildOntology } = await import("../adapters/internal.ts");
  const w = await loadWorld();
  const c = (await pool().query(`SELECT (SELECT count(*) FROM objects)::int objects,(SELECT count(*) FROM edges)::int edges,
    (SELECT count(*) FROM objects WHERE type='HSCode')::int hts,(SELECT count(*) FROM objects WHERE id LIKE 'csl_%')::int csl`)).rows[0];
  const live = new Set(w.findings.map((f) => f.id));
  return {
    offline: false, generatedAt: new Date().toISOString(), nodes: [...w.graph.nodes.values()], edges: w.graph.edges, sources: w.sources,
    rules: [...w.rules.rules.values()], changes: w.changes, findings: w.findings, exclusions: w.exclusions,
    reviews: (await listReviews()).filter((r) => live.has(r.findingId)),
    summaries: json("fixtures/agent/summaries.json", []), qa: json("fixtures/agent/qa.json", []), evalReport: json("eval/reports/latest.json", null),
    candidates: json("fixtures/staged/fr_candidates.json", []), resolution: buildOntology(w.changes).resolution, counts: c,
  };
}
