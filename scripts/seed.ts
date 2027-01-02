/** staged + simulated exports -> Postgres. Also screens every simulated company name against the real list. */
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { saveDrafts } from "../src/actions/store.ts";
import type { DraftRun } from "../src/agent/actions.ts";
import { buildOntology } from "../src/adapters/internal.ts";
import { bridge, buildPublic, publishable, type Staged } from "../src/adapters/public.ts";
import { sha256 } from "../src/ingest/http.ts";
import type { ListedRow } from "../src/ingest/public.ts";
import { migrate, pool, pruneReference, saveEdges, saveObjects, saveSources } from "../src/ontology/db.ts";
import { FILE, pack, unpack } from "../src/ontology/reference.ts";
import type { OntNode } from "../src/ontology/types.ts";
import { loadChanges, loadSources } from "../src/parse/knowledge.ts";
import { loadRules } from "../src/rules/rules.ts";
import { screen } from "../src/screening/match.ts";

const o = buildOntology(loadChanges()), staged = <T,>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T;
await migrate();
const files = ["hts", "csl", "ccl", "chart", "fr_docs"].map((f) => `data/staged/${f}.json`), missing = files.filter((f) => !existsSync(f));
let ref = unpack(), people: OntNode[] = [];
if (missing.length) console.log(`reference layer: ${FILE} (run \`pnpm ingest\` to rebuild it; missing ${missing.join(", ")})`);
else {
  const csl = staged<ListedRow[]>("data/staged/csl.json");
  checkNames(csl);
  const s: Staged = { hts: staged("data/staged/hts.json"), csl, ccl: staged("data/staged/ccl.json"), chart: staged("data/staged/chart.json"), fr: staged("data/staged/fr_docs.json"), groups: staged("fixtures/staged/country_groups.json") };
  const built = buildPublic(s);
  ref = { nodes: built.nodes, edges: [...built.edges, ...bridge(o.nodes, built)] };
  writeFileSync(FILE, pack(ref));
  // Other listed rows stay in this database for screening. They get no links and are not committed.
  people = csl.filter((r) => !publishable(r)).map((l) => ({ id: `csl_${l.id}`, type: "ListedParty", name: l.name, props: { list: l.list, aliases: l.aliases, source_list_url: l.url }, origin: "PUBLIC", systems: [] }));
  console.log("joins:", JSON.stringify(built.stats));
}
const own = new Set(o.nodes.map((n) => n.id)), extra = [...new Map([...people, ...ref.nodes].map((n) => [n.id, n])).values()].filter((n) => !own.has(n.id));
const objs = (await saveObjects(o.nodes)) + (await saveObjects(extra, "reference")), eds = (await saveEdges(o.edges)) + (await saveEdges(ref.edges, "reference"));
const pruned = await pruneReference(extra.map((n) => n.id), ref.edges.map((e) => e.id));
await saveSources(loadSources());
if (existsSync("fixtures/agent/actions.json")) await saveDrafts(staged<DraftRun>("fixtures/agent/actions.json").drafts);
await pool().query("ANALYZE objects, edges");
console.log(`core: ${o.nodes.length} objects, ${o.edges.length} edges; reference: ${extra.length} objects, ${ref.edges.length} edges (${objs} objects and ${eds} edges changed, ${pruned} removed)`);
console.log(`CRM to ERP: ${o.resolution.filter((r) => r.erp).length}/${o.resolution.length} accounts resolved`);
await pool().end();

function checkNames(csl: ListedRow[]) {
  const rules = loadRules(), hits: string[] = [], marker = "data/staged/name_check.ok", companies = o.nodes.filter((n) => n.type === "Company").map((n) => n.name);
  // The check is a pure function of these inputs, so a pass can be reused until one of them changes.
  const key = sha256([companies.join("|"), sha256(csl.map((l) => l.name).join("|")), sha256(readFileSync("src/screening/match.ts")), JSON.stringify([...rules.rules.values()])].join("#"));
  const known = existsSync(marker) && readFileSync(marker, "utf8") === key;
  if (!known) for (const c of companies) for (const l of csl) { const r = screen({ name: c }, { name: l.name }, rules); if (r.score >= 0.92) hits.push(`${c} ~ ${l.name} (${r.score.toFixed(2)})`); }
  if (hits.length) throw new Error(`Simulated names collide with the real screening list:\n${hits.join("\n")}`);
  writeFileSync(marker, key);
  console.log(`name collision check: 0 hits against ${csl.length} listed parties${known ? " (unchanged inputs, earlier pass reused)" : ""}`);
}
