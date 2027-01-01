import { z } from "zod";
import { isOffline } from "../../../ui/load-state.ts";

export async function POST(req: Request) {
  if (isOffline()) return Response.json({ error: "오프라인 모드에서는 녹화된 질문만 볼 수 있어요." }, { status: 409 });
  // The CLI login is personal, so only this machine may trigger it.
  const host = new URL(req.url).hostname, origin = req.headers.get("origin");
  if (!["localhost", "127.0.0.1"].includes(host) || (origin && !["localhost", "127.0.0.1"].includes(new URL(origin).hostname))) return Response.json({ error: "로컬에서만 쓸 수 있어요." }, { status: 403 });
  const b = z.object({ question: z.string().trim().min(2).max(500) }).safeParse(await req.json().catch(() => null));
  if (!b.success) return Response.json({ error: "질문을 2자 이상 500자 이하로 적어 주세요." }, { status: 400 });
  const { loadWorld, logRun } = await import("../../../agent/world.ts");
  const { answerQuestion } = await import("../../../agent/agent.ts");
  try {
    const a = await answerQuestion(await loadWorld(), b.data.question);
    await logRun("qa", a.question, a.steps, a, a.tokens, a.latencyMs, a.removed.length);
    return Response.json(a);
  } catch (e) { console.error(e); return Response.json({ error: "답변을 만들지 못했어요. Claude Code 로그인 상태를 확인하고 다시 시도해 주세요." }, { status: 502 }); }
}
