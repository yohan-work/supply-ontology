import { readFileSync } from "node:fs";
import { z } from "zod";
import { check, FILES, LIMITS, type FileKey } from "../../../import/check.ts";
import { Graph } from "../../../ontology/graph.ts";
import { unpack } from "../../../ontology/reference.ts";
import { loadChanges } from "../../../parse/knowledge.ts";
import { loadRules } from "../../../rules/rules.ts";

const keys = Object.keys(FILES) as FileKey[];
const Body = z.object(Object.fromEntries(keys.map((k) => [k, z.string().max(LIMITS.bytes).optional()])) as Record<FileKey, z.ZodOptional<z.ZodString>>);
let ref: Graph | null = null;
/** The committed public file, so results are the same with and without a database. */
function reference() {
  if (ref) return ref;
  const u = unpack(), ids = new Set(u.nodes.map((n) => n.id));
  return (ref = new Graph(u.nodes, u.edges.filter((e) => ids.has(e.from) && ids.has(e.to))));
}
/** GET returns the simulated example files. */
export function GET() { return Response.json(Object.fromEntries(keys.map((k) => [k, readFileSync(/* turbopackIgnore: true */ `seed/${k}.csv`, "utf8")]))); }
/** POST checks CSV text in memory. Nothing is stored, logged or sent elsewhere. */
export async function POST(req: Request) {
  if (Number(req.headers.get("content-length") ?? 0) > LIMITS.bytes * 6) return Response.json({ error: "파일이 너무 커요." }, { status: 413 });
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "파일 하나는 1MB까지 볼 수 있어요." }, { status: 400 });
  try { return Response.json(check(b.data, loadChanges(), loadRules(), reference())); }
  catch { return Response.json({ error: "파일을 처리하지 못했어요. 열 이름과 값을 확인해 주세요." }, { status: 500 }); }
}
