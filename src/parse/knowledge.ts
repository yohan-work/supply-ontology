import { readFileSync } from "node:fs";
import { parse } from "yaml";
import { ChangeSchema, type Change, type Source } from "../ontology/types.ts";
import { locateQuote } from "./quotes.ts";

export const readSourceText = (id: string) => readFileSync(`fixtures/sources/${id}.txt`, "utf8");
export function loadSources(): Source[] {
  return [
    ...(JSON.parse(readFileSync("fixtures/staged/sources.json", "utf8")) as Source[]),
    { id: "src_seed", title: "한빛서버텍 내부 데이터 (ERP·PLM·CRM 가상 추출본)", url: "", tier: 1, kind: "INTERNAL", retrievedAt: "2027-01-01", contentHash: "", file: null, note: "SIMULATED" },
  ];
}
/** Loads reviewed changes and refuses any quote or tariff code that is not in the source text. */
export function loadChanges(): Change[] {
  const raw = parse(readFileSync("knowledge/changes.yaml", "utf8")) as Record<string, unknown>[];
  return raw.map((c) => {
    for (const t of (c.tariffs ?? []) as Record<string, unknown>[]) {
      const from = t.hs_prefixes_from as { source: string; start: string; end: string } | undefined;
      if (!from) continue;
      const text = readSourceText(from.source);
      const i = text.indexOf(from.start), j = text.indexOf(from.end, i);
      if (i < 0 || j < 0) throw new Error(`${String(t.id)}: code list anchors not found`);
      t.hs_prefixes = [...new Set(text.slice(i, j).match(/\b\d{4}\.\d{2}\.\d{2,4}\b/g) ?? [])];
      delete t.hs_prefixes_from;
    }
    const change = ChangeSchema.parse(c);
    for (const m of [...change.tariffs, ...change.controls])
      if (!locateQuote(readSourceText(m.source_id), m.quote)) throw new Error(`${m.id}: quote is not in ${m.source_id}`);
    const body = change.source_ids.filter((s) => /annex/.test(s)).map(readSourceText).join(" ");
    for (const t of change.tariffs) for (const h of t.hs_prefixes) if (!body.includes(h)) throw new Error(`${t.id}: ${h} is not in the annex`);
    return change;
  });
}
