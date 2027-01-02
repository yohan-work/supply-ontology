import { z } from "zod";
import { CommandSchema, ROLES } from "../../../actions/model.ts";
import { isOffline } from "../../../ui/load-state.ts";
import { notLocal } from "../local.ts";

const Body = z.union([z.object({ sync: z.literal(true) }), z.object({ role: z.enum(ROLES), command: CommandSchema })]);
/** POST {role, command} applies one command. POST {sync:true} reads finished work back from the connector. */
export async function POST(req: Request) {
  if (isOffline()) return Response.json({ error: "offline" }, { status: 409 });
  const no = notLocal(req); if (no) return no;
  const b = Body.safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: b.error.issues[0]?.message ?? "요청 형식이 올바르지 않아요." }, { status: 400 });
  const { listEvents, run, sync } = await import("../../../actions/store.ts");
  try {
    if ("sync" in b.data) { const synced = await sync(); return Response.json({ synced, events: await listEvents() }); }
    const r = await run(b.data.command, b.data.role);
    return Response.json({ error: r.error, events: await listEvents() }, { status: r.error ? 409 : 200 });
  } catch (e) { console.error(e); return Response.json({ error: "처리하지 못했어요. 잠시 뒤 다시 시도해 주세요." }, { status: 502 }); }
}
