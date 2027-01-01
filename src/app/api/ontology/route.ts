import { z } from "zod";
import { NodeSchema } from "../../../ontology/types.ts";
import { memoryReference, sqlReference, unpack, type Reference } from "../../../ontology/reference.ts";
import { isOffline, loadState } from "../../../ui/load-state.ts";

let offline: Promise<Reference> | null = null;
const reference = () => (isOffline() ? (offline ??= loadState().then((s) => memoryReference(s, unpack())).catch((e) => { offline = null; throw e; })) : Promise.resolve(sqlReference));
const Query = z.object({ id: z.string().max(200).optional(), q: z.string().max(100).default(""), types: z.string().max(400).default("") });

/** GET ?id= returns one object with its links. GET ?types=A,B&q= returns matching objects. */
export async function GET(req: Request) {
  const p = Query.safeParse(Object.fromEntries(new URL(req.url).searchParams));
  if (!p.success) return Response.json({ error: "요청 형식이 올바르지 않아요." }, { status: 400 });
  try {
    const r = await reference();
    if (p.data.id) { const n = await r.around(p.data.id); return n ? Response.json(n) : Response.json({ error: "없는 객체예요." }, { status: 404 }); }
    const types = p.data.types.split(",").filter((t) => NodeSchema.shape.type.safeParse(t).success);
    return Response.json({ nodes: types.length ? await r.find(p.data.q, types) : [] });
  } catch (e) { console.error(e); return Response.json({ error: "데이터를 불러오지 못했어요. 잠시 뒤 다시 시도해 주세요." }, { status: 500 }); }
}
