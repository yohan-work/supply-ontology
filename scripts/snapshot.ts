/** Freezes the current state into fixtures/snapshot.json for the database-free demo. */
import { writeFileSync } from "node:fs";
import { builtin } from "../src/connectors/types.ts";
import { pool } from "../src/ontology/db.ts";
import { memoryReference, schemaOf, unpack } from "../src/ontology/reference.ts";
import { loadState } from "../src/ui/load-state.ts";
const s = await loadState();
// Offline counts describe the committed file, which leaves out listed people.
const schema = schemaOf(memoryReference(s, unpack()).graph);
writeFileSync("fixtures/snapshot.json", JSON.stringify({ ...s, schema, offline: true, reviews: [], connector: builtin.name, actionEvents: s.actionEvents.filter((e) => e.kind === "PROPOSED" && e.actor === "AGENT") }) + "\n");
console.log(`snapshot: ${s.nodes.length} nodes, ${s.findings.length} findings, ${s.qa.length} answers, ${Object.values(schema.counts).reduce((a, b) => a + b, 0)} objects with the reference layer`);
await pool().end();
