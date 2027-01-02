/** Action layer: what people may do about a finding. Pure and browser-safe, so both modes share one set of rules. */
import { z } from "zod";
import type { Graph } from "../ontology/graph.ts";
import type { Finding, Review } from "../ontology/types.ts";

export const ACTION_TYPES = ["HOLD_SHIPMENT", "REQUEST_CONFIRMATION", "RELEASE_HOLD"] as const;
export type ActionType = (typeof ACTION_TYPES)[number];
export const TEAMS = ["수출통제", "영업", "구매", "관세", "물류"] as const;
export const OUTCOMES = ["CLEARED", "ISSUE_CONFIRMED", "NO_REPLY"] as const;
export const ROLES = ["ANALYST", "APPROVER"] as const;
export type Role = (typeof ROLES)[number];
export type Actor = Role | "AGENT" | "SYSTEM";
/** Findings that stop a shipment until someone clears them. A duty, a late part, or data missing only for those, does not. */
export const blocks = (f: Finding) => f.kind === "LICENSE" || f.kind === "SCREENING_HIT" || (f.kind === "DATA_GAP" && !f.rules.includes("R-TAR-GAP") && !f.rules.includes("R-SUP-GAP"));

export const ParamsSchema = z.object({ team: z.enum(TEAMS), message: z.string().trim().min(5, "내용을 5자 이상 적어 주세요.").max(1000) });
export type Params = z.infer<typeof ParamsSchema>;
/** The reason is copied so that a later change of facts invalidates old decisions. */
export interface Basis { findingId: string; reason: string }

const id = z.string().min(1).max(120), note = z.string().trim().max(1000).default("");
export const CommandSchema = z.discriminatedUnion("do", [
  z.object({ do: z.literal("PROPOSE"), type: z.enum(ACTION_TYPES), targetId: id, params: ParamsSchema }),
  z.object({ do: z.literal("APPROVE"), actionId: id, note }),
  z.object({ do: z.literal("REJECT"), actionId: id, note }),
  z.object({ do: z.literal("CANCEL"), actionId: id, note }),
  z.object({ do: z.literal("RETRY"), actionId: id, note }),
  z.object({ do: z.literal("COMPLETE"), actionId: id, outcome: z.enum(OUTCOMES), note }),
]);
export type Command = z.input<typeof CommandSchema>;

export type EventBody =
  | { kind: "PROPOSED"; type: ActionType; targetId: string; params: Params; basis: Basis[]; cites: string[] }
  | { kind: "APPROVED" | "REJECTED" | "CANCELLED"; note: string }
  | { kind: "DISPATCHED"; connector: string; ref: string; url: string | null }
  | { kind: "DISPATCH_FAILED"; connector: string; error: string }
  | { kind: "COMPLETED"; outcome: (typeof OUTCOMES)[number]; note: string };
export type ActionEvent = { actionId: string; at: string; actor: Actor } & EventBody;

export type Status = "PROPOSED" | "APPROVED" | "FAILED" | "DISPATCHED" | "DONE" | "REJECTED" | "CANCELLED";
export interface ActionRecord {
  id: string; type: ActionType; targetId: string; params: Params; basis: Basis[]; cites: string[]; status: Status; proposedBy: Actor;
  outcome: (typeof OUTCOMES)[number] | null; connector: string | null; ref: string | null; url: string | null; error: string | null;
  /** Position of the approval in the log. Holds and releases take effect in this order. */
  approvedAt: number | null; history: ActionEvent[];
}

const NEXT: Record<Exclude<EventBody["kind"], "PROPOSED">, { from: Status[]; to: Status }> = {
  APPROVED: { from: ["PROPOSED"], to: "APPROVED" }, REJECTED: { from: ["PROPOSED"], to: "REJECTED" }, CANCELLED: { from: ["PROPOSED"], to: "CANCELLED" },
  DISPATCHED: { from: ["APPROVED", "FAILED"], to: "DISPATCHED" }, DISPATCH_FAILED: { from: ["APPROVED", "FAILED"], to: "FAILED" }, COMPLETED: { from: ["DISPATCHED"], to: "DONE" },
};
/** Replays the log. Current state is never stored, so it cannot disagree with the history. */
export function project(events: ActionEvent[]): Map<string, ActionRecord> {
  const m = new Map<string, ActionRecord>();
  events.forEach((e, i) => {
    if (e.kind === "PROPOSED") {
      if (!m.has(e.actionId)) m.set(e.actionId, { id: e.actionId, type: e.type, targetId: e.targetId, params: e.params, basis: e.basis, cites: e.cites, status: "PROPOSED", proposedBy: e.actor, outcome: null, connector: null, ref: null, url: null, error: null, approvedAt: null, history: [e] });
      return;
    }
    const a = m.get(e.actionId); if (!a || !NEXT[e.kind].from.includes(a.status)) return;
    a.status = NEXT[e.kind].to; a.history.push(e);
    if (e.kind === "APPROVED") a.approvedAt = i;
    if (e.kind === "DISPATCHED") { a.connector = e.connector; a.ref = e.ref; a.url = e.url; a.error = null; }
    if (e.kind === "DISPATCH_FAILED") { a.connector = e.connector; a.error = e.error; }
    if (e.kind === "COMPLETED") a.outcome = e.outcome;
  });
  return m;
}

export interface Ctx { graph: Graph; findings: Finding[]; reviews: Review[] }
const OPEN: Status[] = ["PROPOSED", "APPROVED", "FAILED", "DISPATCHED"];
const rejected = (c: Ctx, f: Finding) => c.reviews.some((r) => r.findingId === f.id && r.decision === "REJECTED");
/** Findings on an object that a reviewer has not thrown out. */
export const liveFindings = (c: Ctx, targetId: string) => c.findings.filter((f) => f.affectedId === targetId && !rejected(c, f));

/** An approved hold counts at once, even when the outside system has not answered. Stopping late is the worse error. */
export function activeHold(actions: Map<string, ActionRecord>, orderId: string): ActionRecord | null {
  const last = [...actions.values()].filter((a) => a.targetId === orderId && a.approvedAt !== null && a.type !== "REQUEST_CONFIRMATION").sort((a, b) => b.approvedAt! - a.approvedAt!)[0];
  return last?.type === "HOLD_SHIPMENT" ? last : null;
}
/** Blocking findings that no completed confirmation has cleared for the facts as they stand now. */
export function uncleared(c: Ctx, actions: Map<string, ActionRecord>, orderId: string): Finding[] {
  const done = [...actions.values()].filter((a) => a.type === "REQUEST_CONFIRMATION" && a.targetId === orderId && a.status === "DONE");
  return liveFindings(c, orderId).filter(blocks).filter((f) => {
    const last = done.filter((a) => a.basis.some((b) => b.findingId === f.id && b.reason === f.reason)).at(-1);
    return last?.outcome !== "CLEARED";
  });
}

/** Returns why an action is not allowed on a target, or null. Runs at proposal and again at approval. */
export function blocker(c: Ctx, actions: Map<string, ActionRecord>, type: ActionType, targetId: string, self?: string): string | null {
  const n = c.graph.nodes.get(targetId); if (!n) return "없는 객체예요.";
  if ([...actions.values()].some((a) => a.id !== self && a.type === type && a.targetId === targetId && (type === "REQUEST_CONFIRMATION" ? OPEN.includes(a.status) : a.status === "PROPOSED"))) return "같은 조치가 이미 진행 중이에요.";
  const live = liveFindings(c, targetId);
  if (type === "REQUEST_CONFIRMATION") return live.length ? null : "확인할 발견이 없어요.";
  if (n.type !== "Order") return "주문에만 쓸 수 있는 조치예요.";
  const held = activeHold(actions, targetId);
  if (type === "HOLD_SHIPMENT") {
    if (n.props.status === "DELIVERED") return "이미 인도한 주문이에요.";
    if (held) return "이미 보류 중인 주문이에요.";
    return live.some(blocks) ? null : "출하를 막을 발견이 없어요. 비용 영향만으로는 보류하지 않아요.";
  }
  if (!held) return "보류 중인 주문이 아니에요.";
  const left = uncleared(c, actions, targetId);
  return left.length ? `아직 해소되지 않은 발견이 ${left.length}건 있어요. 확인 요청을 '문제 없음'으로 끝내거나 발견을 반려해야 해요.` : null;
}
export const allowed = (c: Ctx, actions: Map<string, ActionRecord>, targetId: string) => ACTION_TYPES.filter((t) => !blocker(c, actions, t, targetId));
export const basisFor = (c: Ctx, type: ActionType, targetId: string): Basis[] => liveFindings(c, targetId).filter((f) => type === "REQUEST_CONFIRMATION" || blocks(f)).map((f) => ({ findingId: f.id, reason: f.reason }));

/** Agent drafts worth storing. A new basis gives a new id, so an open action of the same kind is matched by target too. */
export function freshDrafts(events: ActionEvent[], drafts: ActionEvent[]): ActionEvent[] {
  const have = project(events), open = new Set([...have.values()].filter((a) => OPEN.includes(a.status)).map((a) => `${a.targetId}|${a.type}`));
  return drafts.filter((d) => d.kind === "PROPOSED" && !have.has(d.actionId) && !open.has(`${d.targetId}|${d.type}`));
}

const WHO: Record<Command["do"], Role> = { PROPOSE: "ANALYST", CANCEL: "ANALYST", COMPLETE: "ANALYST", RETRY: "ANALYST", APPROVE: "APPROVER", REJECT: "APPROVER" };
export type Decision = { ok: true; event: ActionEvent | null; actionId: string } | { ok: false; error: string };
/** Turns a person's command into an event, or refuses it. The agent never reaches this function: it can only draft. */
export function decide(c: Ctx, events: ActionEvent[], cmd: z.output<typeof CommandSchema>, role: Role, newId: string, at: string): Decision {
  const no = (error: string): Decision => ({ ok: false, error }), actions = project(events);
  if (WHO[cmd.do] !== role) return no(role === "ANALYST" ? "승인자만 할 수 있어요." : "담당자만 할 수 있어요.");
  if (cmd.do === "PROPOSE") {
    const why = blocker(c, actions, cmd.type, cmd.targetId); if (why) return no(why);
    return { ok: true, actionId: newId, event: { actionId: newId, at, actor: role, kind: "PROPOSED", type: cmd.type, targetId: cmd.targetId, params: cmd.params, basis: basisFor(c, cmd.type, cmd.targetId), cites: [] } };
  }
  const a = actions.get(cmd.actionId); if (!a) return no("없는 조치예요.");
  const ok = (body: EventBody): Decision => ({ ok: true, actionId: a.id, event: { actionId: a.id, at, actor: role, ...body } });
  if (cmd.do === "RETRY") return ["APPROVED", "FAILED"].includes(a.status) ? { ok: true, actionId: a.id, event: null } : no("다시 보낼 수 있는 상태가 아니에요.");
  if (cmd.do === "COMPLETE") return a.status === "DISPATCHED" ? ok({ kind: "COMPLETED", outcome: cmd.outcome, note: cmd.note }) : no("진행 중인 조치만 끝낼 수 있어요.");
  if (a.status !== "PROPOSED") return no("이미 처리한 조치예요.");
  if (cmd.do === "APPROVE") {
    const stale = staleBasis(c, a); if (stale) return no(stale);
    const why = blocker(c, actions, a.type, a.targetId, a.id); if (why) return no(why);
  } else if (cmd.do === "REJECT" && !cmd.note) return no("반려 이유를 적어 주세요.");
  return ok({ kind: ({ APPROVE: "APPROVED", REJECT: "REJECTED", CANCEL: "CANCELLED" } as const)[cmd.do], note: cmd.note });
}
/** A proposal stands on the facts it was written for. */
export function staleBasis(c: Ctx, a: ActionRecord): string | null {
  if (a.type === "RELEASE_HOLD") return null;
  const now = new Map(liveFindings(c, a.targetId).map((f) => [f.id, f.reason]));
  return a.basis.every((b) => now.get(b.findingId) === b.reason) ? null : "제안한 뒤에 근거가 바뀌었어요. 취소하고 다시 제안해 주세요.";
}
