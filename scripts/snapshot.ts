/** Freezes the current state into fixtures/snapshot.json for the database-free demo. */
import { writeFileSync } from "node:fs";
import { loadState } from "../src/ui/load-state.ts";
import { pool } from "../src/ontology/db.ts";
const s = await loadState();
writeFileSync("fixtures/snapshot.json", JSON.stringify({ ...s, offline: true, reviews: [] }) + "\n");
console.log(`snapshot: ${s.nodes.length} nodes, ${s.findings.length} findings, ${s.qa.length} answers`);
await pool().end();
