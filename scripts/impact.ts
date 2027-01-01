import { loadGraph, pool, saveImpact } from "../src/ontology/db.ts";
import { loadChanges } from "../src/parse/knowledge.ts";
import { loadRules } from "../src/rules/rules.ts";
import { runImpact } from "../src/impact/engine.ts";

const only = process.argv[2], g = await loadGraph(), rules = loadRules();
for (const c of loadChanges().filter((x) => (!only || x.id === only) && x.kind !== "WATCH")) {
  const t = performance.now(), r = runImpact(g, c, rules);
  await saveImpact(c.id, r.findings, r.exclusions);
  console.log(`\n${c.id}: ${r.findings.length} findings, ${r.exclusions.length} excluded, ${(performance.now() - t).toFixed(0)}ms`);
  for (const f of r.findings) console.log(`  ${f.kind.padEnd(13)} ${f.affectedId.padEnd(14)} ${f.estimateUsd ?? "-"}  ${f.reason}`);
}
await pool().end();
