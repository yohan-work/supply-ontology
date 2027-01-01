/** staged + simulated exports -> Postgres. Also screens every simulated company name against the real list. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { sha256 } from "../src/ingest/http.ts";
import { buildOntology } from "../src/adapters/internal.ts";
import { migrate, pool, saveEdges, saveObjects, saveSources } from "../src/ontology/db.ts";
import type { OntNode } from "../src/ontology/types.ts";
import { loadChanges, loadSources } from "../src/parse/knowledge.ts";
import { loadRules } from "../src/rules/rules.ts";
import { screen } from "../src/screening/match.ts";

const changes = loadChanges(), o = buildOntology(changes);
await migrate();
const bulk: OntNode[] = [];
if (existsSync("data/staged/hts.json")) {
  const have = new Set(o.nodes.map((n) => n.id));
  for (const h of JSON.parse(readFileSync("data/staged/hts.json", "utf8"))) if (!have.has(`hs_${h.code}`)) bulk.push({ id: `hs_${h.code}`, type: "HSCode", name: h.code, props: { description: h.description, general: h.general, jurisdiction: "US" }, origin: "PUBLIC", systems: [] });
}
if (existsSync("data/staged/csl.json")) {
  const csl = JSON.parse(readFileSync("data/staged/csl.json", "utf8")) as { id: string; list: string; name: string; aliases: string[]; address: string; url: string }[];
  const rules = loadRules(), hits: string[] = [], marker = "data/staged/name_check.ok";
  const companies = o.nodes.filter((n) => n.type === "Company").map((n) => n.name);
  // The check is a pure function of these inputs, so a pass can be reused until one of them changes.
  const key = sha256([companies.join("|"), sha256(readFileSync("data/staged/csl.json")), sha256(readFileSync("src/screening/match.ts")), JSON.stringify([...rules.rules.values()])].join("#"));
  const known = existsSync(marker) && readFileSync(marker, "utf8") === key;
  if (!known) for (const c of o.nodes.filter((n) => n.type === "Company")) for (const l of csl) {
    const r = screen({ name: c.name }, { name: l.name }, rules);
    if (r.score >= 0.92) hits.push(`${c.name} ~ ${l.name} (${r.score.toFixed(2)})`);
  }
  if (hits.length) throw new Error(`Simulated names collide with the real screening list:\n${hits.join("\n")}`);
  writeFileSync(marker, key);
  console.log(`name collision check: 0 hits against ${csl.length} listed parties${known ? " (unchanged inputs, earlier pass reused)" : ""}`);
  for (const l of csl) bulk.push({ id: `csl_${l.id}`, type: "ListedParty", name: l.name, props: { list: l.list, aliases: l.aliases, address: l.address, source_list_url: l.url }, origin: "PUBLIC", systems: [] });
} else console.log("name collision check skipped: run `pnpm ingest csl` first");
const uniq = [...new Map(bulk.map((b) => [b.id, b])).values()];
const objs = await saveObjects([...o.nodes, ...uniq]), eds = await saveEdges(o.edges);
await saveSources(loadSources());
console.log(`objects: ${o.nodes.length + uniq.length} (${objs} changed), edges: ${o.edges.length} (${eds} changed)`);
console.log(`CRM to ERP: ${o.resolution.filter((r) => r.erp).length}/${o.resolution.length} accounts resolved`);
await pool().end();
