"use client";
import { Button, Callout, HTMLSelect, Tag, TextArea } from "@blueprintjs/core";
import Link from "next/link";
import { useState } from "react";
import { ACTION_LABEL, ACTOR_LABEL, STATUS_LABEL } from "../actions/labels.ts";
import { activeHold, allowed, liveFindings, TEAMS, type ActionRecord, type ActionType } from "../actions/model.ts";
import { useApp } from "./shell.tsx";

export const ActionTag = ({ a }: { a: ActionRecord }) => <Tag minimal icon={ACTION_LABEL[a.type].icon}>{ACTION_LABEL[a.type].label}</Tag>;
export const ActionStatus = ({ a }: { a: ActionRecord }) => <Tag minimal intent={STATUS_LABEL[a.status].intent}>{STATUS_LABEL[a.status].label}</Tag>;
export function HoldTag({ orderId }: { orderId: string }) { const { actions } = useApp(); return activeHold(actions, orderId) ? <Tag intent="warning" icon="pause">출하 보류 중</Tag> : null; }

/** What has been done about one order or company, and what may be done next. */
export function ActionPanel({ targetId }: { targetId: string }) {
  const app = useApp(), [type, setType] = useState<ActionType | null>(null), [team, setTeam] = useState<(typeof TEAMS)[number]>("수출통제"), [message, setMessage] = useState(""), [err, setErr] = useState("");
  const mine = [...app.actions.values()].filter((a) => a.targetId === targetId).reverse(), can = allowed(app, app.actions, targetId), live = liveFindings(app, targetId);
  const start = (t: ActionType) => { setType(t); setTeam(ACTION_LABEL[t].team); setErr(""); setMessage(t === "RELEASE_HOLD" ? "모든 발견이 해소되어 출하를 다시 진행해 주세요." : live.map((f) => f.reason).join("\n").slice(0, 1000)); };
  return <section className="panel" aria-label="조치"><h2>조치</h2>
    <div className="tags"><HoldTag orderId={targetId} />{app.role === "ANALYST" ? can.map((t) => <Button key={t} size="small" icon={ACTION_LABEL[t].icon} active={type === t} text={`${ACTION_LABEL[t].label} 제안`} onClick={() => start(t)} />) : <span className="muted">제안은 담당자가 해요. 승인자는 조치 화면에서 결정해요.</span>}</div>
    {type && app.role === "ANALYST" && <form className="propose" onSubmit={async (e) => { e.preventDefault(); const x = await app.act({ do: "PROPOSE", type, targetId, params: { team, message } }); if (x) setErr(x); else { setType(null); setErr(""); } }}>
      <p className="muted">{ACTION_LABEL[type].about} 승인자가 승인해야 실행돼요.</p>
      <div><span>담당 팀</span><HTMLSelect value={team} onChange={(e) => setTeam(e.target.value as typeof team)} aria-label="담당 팀" options={[...TEAMS]} /></div>
      <TextArea value={message} maxLength={1000} rows={4} onChange={(e) => setMessage(e.target.value)} aria-label="조치 내용" />
      <div><Button type="submit" intent="primary" text="제안" disabled={message.trim().length < 5} /><Button variant="minimal" text="닫기" onClick={() => setType(null)} /></div></form>}
    {err && <Callout intent="danger" compact role="alert">{err}</Callout>}
    {mine.length ? <ul className="alist">{mine.map((a) => <li key={a.id}><div className="tags"><ActionTag a={a} /><ActionStatus a={a} /><span className="muted">{ACTOR_LABEL[a.proposedBy]} · {a.params.team}</span><Link href={`/actions?id=${a.id}`}>자세히</Link></div><p>{a.params.message}</p></li>)}</ul> : <p className="muted">아직 조치가 없어요.</p>}
  </section>;
}
