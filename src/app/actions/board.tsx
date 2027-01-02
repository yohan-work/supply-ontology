"use client";
import { Button, Callout, HTMLSelect, InputGroup, SegmentedControl } from "@blueprintjs/core";
import { useState } from "react";
import { ACTION_LABEL, ACTOR_LABEL, EVENT_LABEL, OUTCOME_LABEL } from "../../actions/labels.ts";
import { activeHold, blocker, OUTCOMES, staleBasis, uncleared, type ActionEvent, type Status } from "../../actions/model.ts";
import { ActionStatus, ActionTag, HoldTag } from "../../ui/action-panel.tsx";
import { Cite, Empty, Obj, useApp } from "../../ui/shell.tsx";

const TABS: Record<string, { label: string; of: Status[] }> = { wait: { label: "승인 대기", of: ["PROPOSED"] }, run: { label: "진행 중", of: ["APPROVED", "FAILED", "DISPATCHED"] }, end: { label: "끝남", of: ["DONE", "REJECTED", "CANCELLED"] } };
const tabOf = (s?: Status) => Object.keys(TABS).find((k) => s && TABS[k]!.of.includes(s)) ?? "wait";
/** Fixed zone, so the server and the browser print the same text. */
const when = (iso: string) => new Date(iso).toLocaleString("ko-KR", { timeZone: "Asia/Seoul", month: "numeric", day: "numeric", hour: "2-digit", minute: "2-digit", hour12: false });
function detail(e: ActionEvent) {
  if (e.kind === "DISPATCHED") return <>{e.connector} {e.url ? <a href={e.url} target="_blank" rel="noreferrer">열기</a> : e.ref}</>;
  if (e.kind === "DISPATCH_FAILED") return `${e.connector}: ${e.error}`;
  if (e.kind === "COMPLETED") return `${OUTCOME_LABEL[e.outcome]}${e.note ? ` · ${e.note}` : ""}`;
  return e.kind === "PROPOSED" ? `${e.params.team} 팀` : e.note;
}
export function Board({ initial }: { initial: string | null }) {
  const app = useApp(), all = [...app.actions.values()], [tab, setTab] = useState(() => tabOf(initial ? app.actions.get(initial)?.status : undefined)), [cur, setCur] = useState(initial);
  const [note, setNote] = useState(""), [outcome, setOutcome] = useState(""), [msg, setMsg] = useState<{ text: string; bad: boolean } | null>(null), [busy, setBusy] = useState(false);
  const list = all.filter((a) => TABS[tab]!.of.includes(a.status)), a = list.find((x) => x.id === cur) ?? list[0];
  const held = new Set(all.filter((x) => activeHold(app.actions, x.targetId)).map((x) => x.targetId)).size;
  const go = async (fn: () => Promise<string | null>, done: string) => { setBusy(true); const e = await fn(); setBusy(false); setMsg({ text: e ?? done, bad: !!e }); if (!e) { setNote(""); setOutcome(""); } };
  const why = a?.status === "PROPOSED" ? (staleBasis(app, a) ?? blocker(app, app.actions, a.type, a.targetId, a.id)) : null, left = a && activeHold(app.actions, a.targetId) ? uncleared(app, app.actions, a.targetId) : [];
  return <div className="queue"><section className="qlist"><div className="qhead"><h1>조치</h1><span>출하 보류 {held}건</span>
    <SegmentedControl size="small" value={tab} onValueChange={(v) => { setTab(v); setCur(null); setMsg(null); }} options={Object.entries(TABS).map(([value, t]) => ({ value, label: `${t.label} ${all.filter((x) => t.of.includes(x.status)).length}` }))} />
    {app.connector === "Notion" && <Button size="small" icon="refresh" text="Notion 결과 가져오기" disabled={busy} onClick={async () => { setBusy(true); setMsg({ text: await app.sync(), bad: false }); setBusy(false); }} />}</div>
    {list.map((x) => <button type="button" key={x.id} className={`path ${x.id === a?.id ? "on" : ""}`} onClick={() => { setCur(x.id); setMsg(null); setNote(""); setOutcome(""); }}><span><ActionTag a={x} /><ActionStatus a={x} /></span><b>{app.graph.nodes.get(x.targetId)?.name ?? x.targetId}</b><p>{ACTOR_LABEL[x.proposedBy]} · {x.params.team}</p></button>)}</section>
    <section className="qbody">{msg && <Callout compact intent={msg.bad ? "danger" : "success"} role="status">{msg.text}</Callout>}{!a ? <Empty title="이 상태의 조치가 없어요" text="검토 큐에서 발견을 확인하고 조치를 제안할 수 있어요." /> : <>
      <div className="tags"><ActionTag a={a} /><ActionStatus a={a} /><HoldTag orderId={a.targetId} /></div><h1><Obj id={a.targetId} /> {ACTION_LABEL[a.type].label}</h1><p className="lead">{ACTION_LABEL[a.type].about}</p>
      <h2>{a.proposedBy === "AGENT" ? "AI가 쓴 초안" : "요청 내용"}</h2><p className={`msg ${a.proposedBy === "AGENT" ? "ai-draft" : ""}`}>{a.params.message}</p><p className="muted">담당 {a.params.team} {a.cites.map((c) => <Cite key={c} id={c} />)}</p>
      <h2>근거</h2><ul>{a.basis.map((b) => <li key={b.findingId}>{b.reason}</li>)}</ul>
      {left.length > 0 && <><h2>보류를 풀려면</h2><ul>{left.map((f) => <li key={f.id}>{f.reason} <span className="muted">확인 요청을 &lsquo;문제 없음&rsquo;으로 끝내거나 검토 큐에서 반려해야 해요.</span></li>)}</ul></>}
      {a.status === "PROPOSED" && (app.role === "APPROVER" ? <>{why && <Callout intent="warning" compact>{why}</Callout>}<div className="actions"><Button intent="success" icon="tick" text="승인하고 실행" disabled={busy || !!why} onClick={() => void go(() => app.act({ do: "APPROVE", actionId: a.id, note }), `${a.targetId} ${ACTION_LABEL[a.type].label} 조치를 승인했어요.`)} /><InputGroup value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="메모 (반려할 때는 필수)" aria-label="메모" /><Button intent="danger" variant="outlined" icon="cross" text="반려" disabled={busy || !note.trim()} onClick={() => void go(() => app.act({ do: "REJECT", actionId: a.id, note }), "반려했어요.")} /></div></>
        : <div className="actions"><Button icon="cross" text="제안 취소" disabled={busy} onClick={() => void go(() => app.act({ do: "CANCEL", actionId: a.id }), "제안을 취소했어요.")} /><span className="muted">승인하려면 위쪽에서 역할을 승인자로 바꿔 주세요.</span></div>)}
      {["FAILED", "APPROVED"].includes(a.status) && <Callout intent="danger" compact title="바깥 시스템에 전달하지 못했어요">{a.error ?? "전송 결과가 기록되지 않았어요."} {app.role === "ANALYST" && <Button size="small" icon="repeat" text="다시 보내기" disabled={busy} onClick={() => void go(() => app.act({ do: "RETRY", actionId: a.id }), "다시 보냈어요. 상태를 확인해 주세요.")} />}</Callout>}
      {a.status === "DISPATCHED" && (app.role === "ANALYST" ? <div className="actions"><HTMLSelect value={outcome} onChange={(e) => setOutcome(e.target.value)} aria-label="결과"><option value="">결과를 고르세요</option>{OUTCOMES.map((o) => <option key={o} value={o}>{OUTCOME_LABEL[o]}</option>)}</HTMLSelect><InputGroup value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder="확인한 서류나 사실" aria-label="메모" /><Button intent="primary" text="결과 기록" disabled={busy || !outcome} onClick={() => void go(() => app.act({ do: "COMPLETE", actionId: a.id, outcome: outcome as (typeof OUTCOMES)[number], note }), "결과를 기록했어요.")} /></div> : <p className="muted">담당자가 결과를 기록하면 끝나요.</p>)}
      <h2>이력</h2><ol className="history">{a.history.map((e, i) => <li key={i}><span className="muted">{when(e.at)}</span><b>{EVENT_LABEL[e.kind]}</b><span>{ACTOR_LABEL[e.actor]}</span><span>{detail(e)}</span></li>)}</ol></>}</section></div>;
}
