import { ReviewSchema } from "../../../ontology/types.ts";
import { pool, saveReview } from "../../../ontology/db.ts";
import { isOffline } from "../../../ui/load-state.ts";

export async function POST(req: Request) {
  if (isOffline()) return Response.json({ error: "offline" }, { status: 409 });
  const r = ReviewSchema.safeParse(await req.json().catch(() => null));
  if (!r.success) return Response.json({ error: r.error.issues[0]?.message }, { status: 400 });
  const known = await pool().query("SELECT 1 FROM findings WHERE id=$1", [r.data.findingId]);
  if (!known.rowCount) return Response.json({ error: "unknown finding" }, { status: 404 });
  await saveReview(r.data);
  return Response.json({ ok: true });
}
