/** Server side of the action log: append under a lock, then hand approved work to the connector. */
import type pg from "pg";
import { z } from "zod";
import { notion } from "../connectors/notion.ts";
import { builtin, type Connector, type WorkItem } from "../connectors/types.ts";
import { loadGraph, listReviews, pool } from "../ontology/db.ts";
import { ACTION_LABEL } from "./labels.ts";
import { decide, project, type ActionEvent, type ActionRecord, type CommandSchema, type Ctx, type Role } from "./model.ts";

export function connector(): Connector {
  const t = process.env.NOTION_TOKEN, d = process.env.NOTION_DATA_SOURCE_ID;
  return t && d ? notion(t, d) : builtin;
}
export async function listEvents(db: pg.Pool | pg.PoolClient = pool()): Promise<ActionEvent[]> {
  return (await db.query("SELECT doc FROM action_events ORDER BY seq")).rows.map((r) => r.doc as ActionEvent);
}
/** Serialises writers, so two approvals cannot both pass the same check. */
export async function append<T>(fn: (events: ActionEvent[]) => { events: ActionEvent[]; value: T }): Promise<T> {
  const c = await pool().connect();
  try {
    await c.query("BEGIN"); await c.query("SELECT pg_advisory_xact_lock(7412)");
    const r = fn(await listEvents(c));
    for (const e of r.events) await c.query("INSERT INTO action_events(action_id,kind,doc) VALUES($1,$2,$3)", [e.actionId, e.kind, e]);
    await c.query("COMMIT"); return r.value;
  } catch (err) { await c.query("ROLLBACK"); throw err; } finally { c.release(); }
}
async function context(): Promise<Ctx> {
  const [graph, f, reviews] = await Promise.all([loadGraph(), pool().query("SELECT doc FROM findings ORDER BY id"), listReviews()]);
  return { graph, findings: f.rows.map((r) => r.doc), reviews };
}
export async function run(cmd: z.output<typeof CommandSchema>, role: Role, via: Connector = connector()): Promise<{ error: string | null }> {
  const ctx = await context(), now = new Date().toISOString();
  const d = await append((events) => { const value = decide(ctx, events, cmd, role, `a_${crypto.randomUUID()}`, now); return { events: value.ok && value.event ? [value.event] : [], value }; });
  if (!d.ok) return { error: d.error };
  if (cmd.do === "APPROVE" || cmd.do === "RETRY") await dispatch(d.actionId, via);
  return { error: null };
}
export function workItem(a: ActionRecord): WorkItem {
  return { actionId: a.id, title: `[${ACTION_LABEL[a.type].label}] ${a.targetId}`, team: a.params.team, type: ACTION_LABEL[a.type].label, target: a.targetId, body: [a.params.message, ...a.basis.map((b) => `근거: ${b.reason}`), "회사와 주문은 가상 데이터예요. 법률·관세·수출통제 자문이 아니에요."].join("\n") };
}
/** The approval is already saved. A failure here is recorded and can be retried. */
async function dispatch(actionId: string, via: Connector) {
  const a = project(await listEvents()).get(actionId)!, base = { actionId, at: new Date().toISOString(), actor: "SYSTEM" as const };
  let e: ActionEvent;
  try { e = { ...base, kind: "DISPATCHED", connector: via.name, ...(await via.create(workItem(a))) }; }
  catch (err) { console.error(err); e = { ...base, kind: "DISPATCH_FAILED", connector: via.name, error: err instanceof Error ? err.message.slice(0, 200) : "unknown" }; }
  await append((events) => ({ events: ["APPROVED", "FAILED"].includes(project(events).get(actionId)!.status) ? [e] : [], value: null }));
}
/** Pulls finished work back into the ontology. */
export async function sync(via: Connector = connector()): Promise<number> {
  const open = [...project(await listEvents()).values()].filter((a) => a.status === "DISPATCHED" && a.connector === via.name);
  const done = await via.results(open), at = new Date().toISOString();
  return append((events) => {
    const now = project(events), fresh = done.filter((r) => now.get(r.actionId)?.status === "DISPATCHED");
    return { events: fresh.map((r): ActionEvent => ({ actionId: r.actionId, at, actor: "SYSTEM", kind: "COMPLETED", outcome: r.outcome, note: r.note })), value: fresh.length };
  });
}
/** Stores agent drafts as proposals. Drafts that no longer pass, or repeat an open action, are skipped. */
export async function saveDrafts(drafts: ActionEvent[]): Promise<number> {
  return append((events) => { const have = project(events), fresh = drafts.filter((d) => !have.has(d.actionId)); return { events: fresh, value: fresh.length }; });
}
