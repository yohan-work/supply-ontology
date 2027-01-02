import { z } from "zod";
import { compare, EditSchema } from "../../../impact/scenario.ts";
import { Graph } from "../../../ontology/graph.ts";
import { loadRules } from "../../../rules/rules.ts";
import { loadState } from "../../../ui/load-state.ts";

const Body = z.object({ orderId: z.string().max(60), edit: EditSchema });
export async function POST(req: Request) {
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: b.error.issues[0]?.message ?? "요청 형식이 올바르지 않아요." }, { status: 400 });
  const s = await loadState(), g = new Graph(s.nodes, s.edges);
  try { return Response.json({ results: compare(g, b.data.orderId, b.data.edit, s.changes, loadRules()) }); }
  catch (e) { return Response.json({ error: e instanceof Error ? e.message : "계산하지 못했어요." }, { status: 400 }); }
}
