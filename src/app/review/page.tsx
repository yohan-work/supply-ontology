"use client";
import { Button, Callout, HTMLSelect, Tag, TextArea } from "@blueprintjs/core";
import Link from "next/link";
import { useEffect, useMemo, useRef, useState } from "react";
import { REASON_CODES, type Review } from "../../ontology/types.ts";
import { Empty, KindTag, Obj, RuleChip, SourceLink, StatusTag, useApp } from "../../ui/shell.tsx";
import { ActionPanel } from "../../ui/action-panel.tsx";
import { REASONS, usd } from "../../ui/tokens.ts";

const RANK = { LICENSE: 0, SCREENING_HIT: 0, DATA_GAP: 2, COST: 1, DELAY: 1 };
export default function Queue() {
  const app = useApp(), [all, setAll] = useState(false), [cur, setCur] = useState<string | null>(null), [form, setForm] = useState<"EDITED" | "REJECTED" | null>(null);
  const [reason, setReason] = useState(""), [note, setNote] = useState(""), [err, setErr] = useState(""), sel = useRef<HTMLSelectElement>(null);
  const sorted = useMemo(() => [...app.findings].sort((a, b) => RANK[a.kind] - RANK[b.kind] || (b.estimateUsd ?? 0) - (a.estimateUsd ?? 0) || a.id.localeCompare(b.id)), [app.findings]);
  const list = sorted.filter((f) => all || app.statusOf(f.id) === "OPEN" || f.id === cur), f = list.find((x) => x.id === cur) ?? list[0];
  const open = sorted.filter((x) => app.statusOf(x.id) === "OPEN"), bulk = open.filter((x) => x.confidence >= 0.9 && !x.needsHuman.length);
  const move = (d: number) => { const i = list.findIndex((x) => x.id === f?.id); const n = list[Math.min(list.length - 1, Math.max(0, i + d))]; if (n) { setCur(n.id); setForm(null); setErr(""); } };
  const save = async (r: Review) => {
    const i = list.findIndex((x) => x.id === r.findingId), next = list[i + 1] ?? list[i - 1]; const e = await app.review(r);
    if (e) return setErr(e); setForm(null); setReason(""); setNote(""); setErr(""); setCur(next?.id ?? null);
  };
  const approve = () => f && void save({ findingId: f.id, decision: "APPROVED", reasonCode: null, comment: "" });
  const start = (d: "EDITED" | "REJECTED") => { setForm(d); setReason(""); setNote(""); };
  useEffect(() => { if (form) sel.current?.focus(); }, [form]);
  // Re-subscribes after each render so the keys always act on the finding now on screen.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") return setForm(null);
      if (e.metaKey || e.ctrlKey || e.altKey || e.repeat || (e.target as HTMLElement).closest("input, textarea, select, [role=dialog]")) return;
      const run = { a: () => { if (!form) approve(); }, e: () => start("EDITED"), r: () => start("REJECTED"), j: () => move(1), k: () => move(-1) }[e.key.toLowerCase()];
      if (run) { e.preventDefault(); run(); }
    };
    addEventListener("keydown", onKey); return () => removeEventListener("keydown", onKey);
  });
  return <div className="queue"><section className="qlist"><div className="qhead"><h1>검토 큐</h1><span>{open.length}건 남음</span><Button size="small" variant="minimal" active={all} text="처리한 항목도 보기" onClick={() => setAll(!all)} />{bulk.length > 0 && <Button size="small" text={`신뢰도 0.9 이상 ${bulk.length}건 승인`} onClick={async () => { for (const x of bulk) await app.review({ findingId: x.id, decision: "APPROVED", reasonCode: null, comment: "" }); }} />}</div>
    {list.map((x) => <button type="button" key={x.id} className={`path ${x.id === f?.id ? "on" : ""}`} onClick={() => { setCur(x.id); setForm(null); }}><span><KindTag f={x} /><StatusTag id={x.id} /></span><b>{x.title}</b>{x.estimateUsd !== null && <em>추정 {usd(x.estimateUsd)}</em>}<p>{app.changes.find((c) => c.id === x.changeId)?.title}</p></button>)}</section>
    <section className="qbody">{!f ? <Empty title="모두 검토했어요" text={`발견 ${app.findings.length}건을 처리했어요. 평가 화면에서 사유별 분포를 볼 수 있어요.`} /> : <>
      <div className="tags"><KindTag f={f} /><StatusTag id={f.id} /></div><h1>{f.title}</h1><p className="lead">{f.reason}</p>
      {f.formula && <p>계산식 {f.formula} = <b>추정 {usd(f.estimateUsd!)}</b>, {f.payer}</p>}
      {f.needsHuman.length > 0 && <Callout intent="warning" compact title="직접 확인해 주세요">{f.needsHuman.join(", ")}</Callout>}
      {app.graph.nodes.get(f.affectedId)?.type === "Order" && <p><Link href={`/simulate?order=${f.affectedId}`}>이 주문의 조건을 바꿔 보기</Link></p>}
      <h2>영향 경로</h2><div className="trail">{f.path.map((p, i) => <span key={p}>{i > 0 && " → "}<Obj id={p} /></span>)}</div>
      <h2>쓰인 규칙</h2><ul className="rules">{f.rules.map((r) => <li key={r}><RuleChip code={r} /> {app.rules.find((x) => x.code === r)?.statement}</li>)}</ul>
      <h2>출처</h2><ul>{f.sources.map((s) => <li key={s}><SourceLink id={s} /></li>)}</ul>
      <div className="actions"><Button intent="success" icon="tick" text="승인" endIcon={<kbd>A</kbd>} onClick={approve} /><Button icon="edit" text="수정 필요" endIcon={<kbd>E</kbd>} onClick={() => start("EDITED")} /><Button intent="danger" variant="outlined" icon="cross" text="반려" endIcon={<kbd>R</kbd>} onClick={() => start("REJECTED")} /><span className="muted">이동 <kbd>J</kbd> <kbd>K</kbd></span></div>
      {form && <form className="reason" onSubmit={(e) => { e.preventDefault(); if (reason) void save({ findingId: f.id, decision: form, reasonCode: reason as Review["reasonCode"], comment: note }); }}><Tag minimal>{form === "EDITED" ? "수정 필요" : "반려"}</Tag><HTMLSelect ref={sel} value={reason} onChange={(e) => setReason(e.target.value)} aria-label="사유"><option value="">사유를 고르세요</option>{REASON_CODES.map((r) => <option key={r} value={r}>{REASONS[r]!.label}</option>)}</HTMLSelect><TextArea value={note} maxLength={2000} onChange={(e) => setNote(e.target.value)} placeholder="바로잡을 내용 (선택)" aria-label="메모" /><Button type="submit" intent="primary" text="저장" disabled={!reason} /></form>}
      {err && <Callout intent="danger" compact>{err}</Callout>}
      <ActionPanel key={f.affectedId} targetId={f.affectedId} /></>}</section></div>;
}
