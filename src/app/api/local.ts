/** Writes and paid calls are for this machine only. There is no login, so the role in a request is a demo setting, not proof. */
export function notLocal(req: Request): Response | null {
  const mine = (h: string) => ["localhost", "127.0.0.1"].includes(h), origin = req.headers.get("origin");
  let ok = mine(new URL(req.url).hostname);
  try { if (origin && !mine(new URL(origin).hostname)) ok = false; } catch { ok = false; }
  return ok ? null : Response.json({ error: "로컬에서만 쓸 수 있어요." }, { status: 403 });
}
