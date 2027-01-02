import { describe, expect, it } from "vitest";
import { activeHold, allowed, blocker, CommandSchema, decide, freshDrafts, project, uncleared, type ActionEvent, type Command, type Ctx, type Role } from "../src/actions/model.ts";
import { workItem } from "../src/actions/store.ts";
import { vet } from "../src/agent/actions.ts";
import { notion, PROP } from "../src/connectors/notion.ts";
import { changes, impact, world } from "./helpers.ts";

const findings = changes.filter((c) => c.kind !== "WATCH").flatMap((c) => impact(c.id).findings);
const ctx = (over: Partial<Ctx> = {}): Ctx => ({ graph: world().graph, findings, reviews: [], ...over });
const params = { team: "수출통제", message: "지분 구조를 확인해 주세요." } as const;
/** Applies commands in order and returns the log, or the refusal. */
function play(c: Ctx, steps: [Role, Command][], log: ActionEvent[] = []) {
  let n = log.length;
  for (const [role, cmd] of steps) {
    const d = decide(c, log, CommandSchema.parse(cmd), role, `a${++n}`, "2027-01-02T00:00:00Z"); if (!d.ok) return { log, error: d.error };
    if (d.event) log = [...log, d.event];
    if (cmd.do === "APPROVE") log = [...log, { actionId: d.actionId, at: "2027-01-02T00:00:00Z", actor: "SYSTEM", kind: "DISPATCHED", connector: "t", ref: "1", url: null }];
  }
  return { log, error: null };
}
const hold = (targetId: string): [Role, Command] => ["ANALYST", { do: "PROPOSE", type: "HOLD_SHIPMENT", targetId, params }], ask = (targetId: string): [Role, Command] => ["ANALYST", { do: "PROPOSE", type: "REQUEST_CONFIRMATION", targetId, params }], release = (targetId: string): [Role, Command] => ["ANALYST", { do: "PROPOSE", type: "RELEASE_HOLD", targetId, params }];

describe("action policy", () => {
  it("holds a shipment for a licence or an ownership gap, never for a duty", () => {
    const c = ctx(), none = new Map();
    expect(allowed(c, none, "SO-0021")).toEqual(["HOLD_SHIPMENT", "REQUEST_CONFIRMATION"]);
    expect(allowed(c, none, "SO-0018")).toContain("HOLD_SHIPMENT");
    expect(allowed(c, none, "PO-0001")).toEqual(["REQUEST_CONFIRMATION"]);
    // Missing copper weight blocks the duty estimate, not the shipment.
    expect(allowed(c, none, "SO-0005")).toEqual(["REQUEST_CONFIRMATION"]);
    expect(blocker(c, none, "HOLD_SHIPMENT", "co_S01")).toContain("주문에만"); expect(blocker(c, none, "HOLD_SHIPMENT", "nope")).toContain("없는 객체");
  });
  it("keeps proposing and approving apart", () => {
    expect(play(ctx(), [["APPROVER", hold("SO-0021")[1]]]).error).toContain("담당자만");
    expect(play(ctx(), [hold("SO-0021"), ["ANALYST", { do: "APPROVE", actionId: "a1" }]]).error).toContain("승인자만");
    expect(play(ctx(), [hold("SO-0021"), ["APPROVER", { do: "REJECT", actionId: "a1" }]]).error).toContain("이유");
  });
  it("does nothing until approval, then holds at once", () => {
    const a = play(ctx(), [hold("SO-0021")]); expect(activeHold(project(a.log), "SO-0021")).toBeNull();
    const b = play(ctx(), [["APPROVER", { do: "APPROVE", actionId: "a1" }]], a.log); expect(activeHold(project(b.log), "SO-0021")?.id).toBe("a1");
    expect(play(ctx(), [hold("SO-0021")], b.log).error).toContain("이미 보류");
    // A failed hand-over must not lift the hold.
    const failed = project([...b.log.slice(0, 2), { actionId: "a1", at: "", actor: "SYSTEM", kind: "DISPATCH_FAILED", connector: "t", error: "x" }]);
    expect(failed.get("a1")?.status).toBe("FAILED"); expect(activeHold(failed, "SO-0021")?.id).toBe("a1");
  });
  it("releases only after every blocking finding is cleared", () => {
    const held = play(ctx(), [hold("SO-0021"), ["APPROVER", { do: "APPROVE", actionId: "a1" }]]).log;
    expect(play(ctx(), [release("SO-0021")], held).error).toContain("해소되지 않은");
    const asked = play(ctx(), [ask("SO-0021"), ["APPROVER", { do: "APPROVE", actionId: "a4" }]], held); expect(asked.error).toBeNull();
    for (const outcome of ["ISSUE_CONFIRMED", "NO_REPLY"] as const) expect(play(ctx(), [["ANALYST", { do: "COMPLETE", actionId: "a4", outcome }], release("SO-0021")], asked.log).error).toContain("해소되지 않은");
    const clear = play(ctx(), [["ANALYST", { do: "COMPLETE", actionId: "a4", outcome: "CLEARED" }]], asked.log).log; expect(uncleared(ctx(), project(clear), "SO-0021")).toEqual([]);
    const out = play(ctx(), [release("SO-0021")], clear), id = out.log.at(-1)!.actionId, free = play(ctx(), [["APPROVER", { do: "APPROVE", actionId: id }]], out.log); expect(free.error).toBeNull();
    expect(activeHold(project(free.log), "SO-0021")).toBeNull();
    // New facts void the clearance, even under the same finding id.
    const moved = ctx({ findings: findings.map((f) => (f.affectedId === "SO-0021" ? { ...f, reason: f.reason + " 지분 변경" } : f)) });
    expect(uncleared(moved, project(clear), "SO-0021")).toHaveLength(1); expect(play(moved, [release("SO-0021")], clear).error).toContain("해소되지 않은");
  });
  it("refuses approval when the facts changed after the proposal", () => {
    const log = play(ctx(), [hold("SO-0021")]).log, f = findings.find((x) => x.affectedId === "SO-0021")!;
    const c = ctx({ reviews: [{ findingId: f.id, decision: "REJECTED", reasonCode: "WRONG_OWNERSHIP", comment: "" }] });
    expect(play(c, [["APPROVER", { do: "APPROVE", actionId: "a1" }]], log).error).toContain("근거가 바뀌었어요");
    expect(play(c, [hold("SO-0021")]).error).toContain("막을 발견이 없어요");
  });
  it("ignores events that skip a step", () => {
    const log = play(ctx(), [hold("SO-0021")]).log;
    expect(project([...log, { actionId: "a1", at: "", actor: "SYSTEM", kind: "COMPLETED", outcome: "CLEARED", note: "" }]).get("a1")?.status).toBe("PROPOSED");
  });
});

describe("agent drafts", () => {
  it("does not store a second draft when only the basis of an open one changed", () => {
    const draft = (actionId: string, reason: string): ActionEvent => ({ actionId, at: "", actor: "AGENT", kind: "PROPOSED", type: "REQUEST_CONFIRMATION", targetId: "SO-0018", params, basis: [{ findingId: "f", reason }], cites: [] });
    const old = draft("g_old", "a"), next = draft("g_new", "b"); expect(freshDrafts([], [next])).toEqual([next]); expect(freshDrafts([old], [next])).toEqual([]);
    expect(freshDrafts([old, { actionId: "g_old", at: "", actor: "APPROVER", kind: "REJECTED", note: "" }], [old, next])).toEqual([next]);
  });
  const f = findings.find((x) => x.affectedId === "SO-0021")!, ok = { target_id: "SO-0021", action: "HOLD_SHIPMENT" as const, team: "물류" as const, message: "지분 확인이 끝날 때까지 멈춰 주세요.", cites: [`F:${f.id}`] };
  it.each([
    ["a duty-only order on hold", { ...ok, target_id: "PO-0001" }, "쓸 수 없는"], ["an unknown order", { ...ok, target_id: "SO-9999" }, "쓸 수 없는"], ["a release", { ...ok, action: "RELEASE_HOLD" as const }, "쓸 수 없는"],
    ["a legal verdict", { ...ok, message: "라이선스가 필요 없어요. 진행하세요." }, "법적 결론"], ["a made-up source", { ...ok, cites: ["F:f_0"] }, "조회하지 않은"], ["a made-up amount", { ...ok, message: "추정액 $999,999를 확인해 주세요." }, "근거에 없는 값"],
  ])("drops %s", (_, d, why) => { const r = vet(ctx(), [d], ""); expect(r.drafts).toEqual([]); expect(r.dropped[0]!.why).toContain(why); });
  it("only proposes, and repeats get the same id", () => {
    const a = vet(ctx(), [ok, ok], "1"), b = vet(ctx(), [ok], "2"); expect(a.drafts).toHaveLength(1); expect(a.dropped).toHaveLength(1);
    expect(a.drafts[0]).toMatchObject({ kind: "PROPOSED", actor: "AGENT", actionId: b.drafts[0]!.actionId });
  });
});

describe("notion connector", () => {
  const action = project(play(ctx(), [hold("SO-0021")]).log).get("a1")!;
  const fake = (found: unknown[], status = 200) => { const calls: { url: string; body: Record<string, unknown>; headers: Record<string, string> }[] = []; return { calls, send: (async (url: string, init: RequestInit) => { calls.push({ url, body: JSON.parse(String(init.body)), headers: init.headers as Record<string, string> }); return Response.json(status !== 200 ? { code: "unauthorized", message: "secret-token" } : url.endsWith("/query") ? { results: found } : { id: "p1", url: "https://www.notion.so/p1", properties: {} }, { status }); }) as unknown as typeof fetch }; };
  it("creates one page under the data source", async () => {
    const f = fake([]), r = await notion("t", "ds", f.send).create(workItem(action)); expect(r).toEqual({ ref: "p1", url: "https://www.notion.so/p1" });
    expect(f.calls.map((c) => c.url)).toEqual(["https://api.notion.com/v1/data_sources/ds/query", "https://api.notion.com/v1/pages"]);
    expect(f.calls[1]!.body).toMatchObject({ parent: { type: "data_source_id", data_source_id: "ds" }, properties: { [PROP.id]: { rich_text: [{ text: { content: "a1" } }] } } }); expect(f.calls[1]!.headers["notion-version"]).toBe("2026-12-01");
  });
  it("reuses the page when a retry finds it", async () => { const f = fake([{ id: "old", url: null, properties: {} }]); expect((await notion("t", "ds", f.send).create(workItem(action))).ref).toBe("old"); expect(f.calls).toHaveLength(1); });
  it("reads a result only when the work is done and has one", async () => {
    const page = (status: string, result: string | null) => [{ id: "p", url: null, properties: { [PROP.status]: { select: { name: status } }, [PROP.result]: { select: result ? { name: result } : null }, [PROP.note]: { rich_text: [{ plain_text: "주주명부 확인" }] } } }];
    const get = (p: unknown[]) => notion("t", "ds", fake(p).send).results([action]);
    expect(await get(page("완료", "문제 없음"))).toEqual([{ actionId: "a1", outcome: "CLEARED", note: "주주명부 확인" }]);
    expect(await get(page("완료", null))).toEqual([]); expect(await get(page("할 일", "문제 없음"))).toEqual([]); expect(await get([])).toEqual([]);
  });
  it("reports the error code without the response text", async () => { await expect(notion("t", "ds", fake([], 401).send).create(workItem(action))).rejects.toThrow(/^Notion 401 unauthorized$/); });
});
