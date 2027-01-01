/** Runs the Sonnet extractor on the gold documents and records the result for offline evaluation. */
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { pooled } from "../src/agent/claude-cli.ts";
import { extractChange } from "../src/parse/extract.ts";
import { readSourceText } from "../src/parse/knowledge.ts";

const gold = parse(readFileSync("eval/gold/parse.yaml", "utf8")) as { id: string; source?: string; text?: string }[];
const out = await pooled(gold, 5, async (g) => ({ id: g.id, source: g.source ?? null, ...(await extractChange(g.text ?? readSourceText(g.source!))) }));
writeFileSync("fixtures/agent/parse.json", JSON.stringify(out, null, 1) + "\n");
for (const o of out) console.log(o.id, o.source ?? "simulated", `quotes ${o.quotes}, dropped ${o.dropped.length}`, `${o.latencyMs}ms`, o.dropped.join(" "));
