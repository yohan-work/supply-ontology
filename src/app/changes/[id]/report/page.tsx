"use client";
import { Button, Callout, HTMLTable, InputGroup, Spinner, Tag, Tooltip } from "@blueprintjs/core";
import { useParams } from "next/navigation";
import { useState } from "react";
import type { AgentAnswer } from "../../../../agent/agent.ts";
import type { Sentence } from "../../../../agent/guard.ts";
import { Cite, KindTag, Obj, RuleChip, StatusTag, SourceLink, useApp } from "../../../../ui/shell.tsx";
import { usd } from "../../../../ui/tokens.ts";

const Lines = ({ s, ev }: { s: Sentence[]; ev?: Record<string, string> }) => <>{s.map((x, i) => <p key={i} className="ai">{x.text} {x.cites.slice(0, 4).map((c) => <Cite key={c} id={c} evidence={ev?.[c]} />)}{x.cites.length > 4 && <span className="muted"> 외 {x.cites.length - 4}건</span>}</p>)}</>;
/** Neutralises spreadsheet formulas in exported cells. */
const cell = (v: unknown) => { const t = String(v ?? ""); return `"${(/^[=+\-@\t\r]/.test(t) && typeof v !== "number" ? "'" + t : t).replace(/"/g, '""')}"`; };
export default function Report() {
  const { id } = useParams<{ id: string }>(), app = useApp(), c = app.changes.find((x) => x.id === id)!;
  const fs = app.findings.filter((f) => f.changeId === id), ex = app.exclusions.filter((x) => x.changeId === id), sum = app.summaries.find((s) => s.changeId === id);
  const total = fs.reduce((a, f) => a + (f.estimateUsd ?? 0), 0), ours = fs.filter((f) => f.payer === "우리 부담").reduce((a, f) => a + f.estimateUsd!, 0);
  const near = ex.filter((x) => !["NOT_US_IMPORT", "NOT_EXPORT", "NO_LISTED_PARTY", "NO_CONTROLLED_CHIP", "OWNERSHIP_UNKNOWN", "NOT_SALE", "ALREADY_DELIVERED", "NO_CUT_PART"].includes(x.code)), unknown = ex.filter((x) => x.code === "OWNERSHIP_UNKNOWN");
  const done = fs.filter((f) => app.statusOf(f.id) !== "OPEN").length, fixed = fs.filter((f) => ["EDITED", "REJECTED"].includes(app.statusOf(f.id))).length;
  const csv = () => {
    const rows = [["order_or_company", "kind", "estimate_usd", "payer", "confidence", "status", "reason", "rules"], ...fs.map((f) => [f.title, f.kind, f.estimateUsd, f.payer, f.confidence, app.statusOf(f.id), f.reason, f.rules.join(" ")])];
    const a = document.createElement("a"); a.href = URL.createObjectURL(new Blob(["\uFEFF" + rows.map((r) => r.map(cell).join(",")).join("\r\n")], { type: "text/csv" })); a.download = `${id}.csv`; a.click(); URL.revokeObjectURL(a.href);
  };
  return <div className="page report">
    <Callout intent="warning" icon="info-sign">검토용 초안이에요. 회사·제품·주문은 가상 데이터이고, 규정은 확인일 기준 공개 원문을 요약한 거예요. 법률·관세·수출통제 자문이 아니에요.</Callout>
    <div className="head"><h1>{sum?.headline ?? c.title}</h1>{c.kind !== "WATCH" && <span className="noprint"><Button size="small" icon="export" text="CSV" onClick={csv} /><Button size="small" icon="print" text="PDF로 저장" onClick={() => print()} /></span>}</div>
    {c.kind !== "WATCH" && <dl className="facts"><div><dt>영향</dt><dd>{fs.length}건</dd></div>{total > 0 && <><div><dt>추정 관세 합계</dt><dd>{usd(total)}</dd></div><div><dt>그중 우리 부담</dt><dd>{usd(ours)}</dd></div></>}<div><dt>확인 후 제외</dt><dd>{ex.length}건{unknown.length > 0 && `, 그중 지분 미확인 ${unknown.length}`}</dd></div><div><dt>검토 완료</dt><dd>{done}/{fs.length}{done > 0 && `, 사람이 고친 항목 ${fixed}`}</dd></div></dl>}
    <div className="cols"><section>
      {sum && <><Tag minimal icon="automatic-updates">Sonnet 5.6이 쓴 초안</Tag><h2>무엇이 바뀌었나</h2><Lines s={sum.whatChanged} /><h2>우리에게 미치는 영향</h2><Lines s={sum.impact} /><h2>사람이 확인할 것</h2><Lines s={sum.nextChecks} /></>}
      {c.gaps.length > 0 && <Callout title="아직 확인하지 못한 사실" icon="help"><ul>{c.gaps.map((g) => <li key={g}>{g}</li>)}</ul></Callout>}
      <h2>출처</h2><ul>{c.source_ids.map((s) => <li key={s}><SourceLink id={s} /></li>)}</ul>
    </section><Ask key={id} changeId={id} /></div>
    {fs.length > 0 && <><h2>영향 {fs.length}건</h2><HTMLTable compact striped className="wide"><thead><tr><th>대상</th><th>유형</th><th className="n">추정 금액</th><th>부담</th><th>판단 이유</th><th>규칙</th><th className="n">신뢰도</th><th>상태</th></tr></thead><tbody>{fs.map((f) => <tr key={f.id}><td className="nowrap"><Obj id={f.affectedId} /></td><td><KindTag f={f} /></td><td className="n nowrap">{f.estimateUsd === null ? "-" : <Tooltip content={f.formula ?? ""}>{usd(f.estimateUsd)}</Tooltip>}</td><td className="nowrap">{f.payer ?? "-"}</td><td>{f.reason}{f.needsHuman.length > 0 && <div className="muted">담당자 확인: {f.needsHuman.join(", ")}</div>}</td><td className="chips">{f.rules.map((r) => <RuleChip key={r} code={r} />)}</td><td className="n">{f.confidence.toFixed(2)}</td><td><StatusTag id={f.id} /></td></tr>)}</tbody></HTMLTable></>}
    {unknown.length > 0 && <><h2>지분을 확인하지 못한 주문 {unknown.length}건</h2><p className="muted">이름은 등재 대상과 일치하지 않지만, 지분 정보가 없어 안전하다고 볼 수 없어요. 거래처의 지분 자료를 받아 확인해 주세요.</p><HTMLTable compact striped className="wide"><thead><tr><th>주문</th><th>확인하지 못한 것</th><th>규칙</th></tr></thead><tbody>{unknown.map((x) => <tr key={x.orderId}><td className="nowrap"><Obj id={x.orderId} /></td><td>{x.reason}</td><td className="chips">{x.rules.map((r) => <RuleChip key={r} code={r} />)}</td></tr>)}</tbody></HTMLTable></>}
    {ex.length > unknown.length && <><h2>확인했지만 대상이 아닌 주문</h2><p className="muted">전체 {ex.length - unknown.length}건 중 헷갈리기 쉬운 {near.length}건이에요. 나머지는 미국 수입이 아니거나 통제 품목이 없는 것처럼 범위 밖이에요.</p>{near.length > 0 && <HTMLTable compact striped className="wide"><thead><tr><th>주문</th><th>제외 이유</th><th>규칙</th></tr></thead><tbody>{near.map((x) => <tr key={x.orderId}><td className="nowrap"><Obj id={x.orderId} /></td><td>{x.reason}</td><td className="chips">{x.rules.map((r) => <RuleChip key={r} code={r} />)}</td></tr>)}</tbody></HTMLTable>}</>}
  </div>;
}
const SUGGEST: Record<string, string[]> = { chg_copper_refined_2027: ["q01", "q04", "q05", "q08"], chg_copper_articles_2026_04: ["q02", "q03", "q06", "q14"], chg_ai_chip_2026_11: ["q11", "q12", "q13", "q18"], chg_listing_sim: ["q16", "q17"], chg_ecma_watch: ["q15"], chg_supply_packaging_sim: ["q21", "q22"] };
function Ask({ changeId }: { changeId: string }) {
  const app = useApp(), [q, setQ] = useState(""), [busy, setBusy] = useState(false), [a, setA] = useState<AgentAnswer | null>(null), [err, setErr] = useState("");
  const picks = (SUGGEST[changeId] ?? []).map((i) => app.qa.find((x) => x.id === i)).filter((x) => !!x);
  const ask = async () => {
    if (q.trim().length < 2 || busy) return; setBusy(true); setErr(""); setA(null);
    try { const r = await fetch("/api/ask", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ question: q }) }); const d = await r.json(); if (r.ok) setA(d); else setErr(d.error); } catch { setErr("서버에 연결하지 못했어요. 다시 시도해 주세요."); } finally { setBusy(false); }
  };
  return <section className="ask noprint"><h2>질문하기</h2><div className="picks">{picks.map((p) => <Button key={p.id} size="small" alignText="left" active={a?.question === p.question} text={p.question} onClick={() => { setErr(""); setA(p); }} />)}</div>
    {app.offline ? <p className="muted">오프라인 모드예요. 위 질문의 녹화된 답변을 볼 수 있어요.</p> : <form onSubmit={(e) => { e.preventDefault(); void ask(); }}><InputGroup value={q} maxLength={500} onChange={(e) => setQ(e.target.value)} placeholder="주문번호나 규정을 넣어 물어보세요" aria-label="질문" disabled={busy} rightElement={<Button type="submit" variant="minimal" icon="arrow-right" aria-label="질문 보내기" disabled={busy || q.trim().length < 2} />} /></form>}
    <div aria-live="polite">{busy && <p className="muted"><Spinner size={14} /> 그래프와 원문을 조회하고 있어요. 보통 10~40초 걸려요.</p>}{err && <Callout intent="danger" compact>{err}</Callout>}
      {a && <div className="answer"><b>{a.question}</b>{a.escalate && <Callout compact intent="warning" icon="person" title="담당자 확인 필요">{a.escalateReason}</Callout>}{a.notice && <p>{a.notice}</p>}<Lines s={a.sentences} ev={a.evidence} /><small className="muted">조회 {a.steps.reduce((n, s) => n + s.calls.length, 0)}회, {(a.latencyMs / 1000).toFixed(0)}초{a.removed.length > 0 && `, 근거 부족으로 뺀 문장 ${a.removed.length}개`}</small></div>}</div></section>;
}
