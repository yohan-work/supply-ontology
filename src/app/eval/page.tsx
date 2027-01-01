"use client";
import { HTMLTable, Tag } from "@blueprintjs/core";
import { Empty, useApp } from "../../ui/shell.tsx";
import { REASONS } from "../../ui/tokens.ts";

export default function Eval() {
  const { evalReport: r, reviews, findings } = useApp(), fixed = reviews.filter((x) => x.decision !== "APPROVED");
  if (!r) return <Empty title="평가 결과가 없어요" text="pnpm eval을 실행하면 여기에 나타나요." />;
  const causes = ["데이터", "규칙", "모델", "파이프라인"] as const;
  return <div className="page"><h1>평가</h1><p className="lead">영향받는 주문을 놓치지 않는지, 모든 주장에 근거가 있는지, 불확실한 건 사람에게 넘기는지 측정해요. 실행일 {r.date}.</p>
    <HTMLTable striped className="wide"><thead><tr><th>영역</th><th>지표</th><th className="n">결과</th><th className="n">목표</th><th>판정</th><th>측정 방법</th></tr></thead><tbody>{r.metrics.map((m) => <tr key={m.area + m.name}><td>{m.area}</td><td>{m.name}</td><td className="n"><b>{m.display}</b></td><td className="n">{m.target}</td><td>{m.target === "추적" ? <span className="muted">참고</span> : <Tag minimal intent={m.pass ? "success" : "danger"} icon={m.pass ? "tick" : "cross"}>{m.pass ? "충족" : "미달"}</Tag>}</td><td className="muted">{m.method}</td></tr>)}</tbody></HTMLTable>
    <p className="muted">골드셋은 이 데모를 만든 쪽이 직접 썼고 규모가 작아요. 실제 업무 정확도를 뜻하지 않아요.</p>
    <h2>실패 사례 {r.failures.length}건</h2><div className="tags">{causes.map((c) => <Tag minimal key={c}>{c} {r.failures.filter((f) => f.cause === c).length}</Tag>)}</div>
    {r.failures.length > 0 && <HTMLTable compact className="wide"><thead><tr><th>영역</th><th>사례</th><th>원인</th><th>내용</th></tr></thead><tbody>{r.failures.map((f, i) => <tr key={i}><td>{f.area}</td><td className="nowrap">{f.id}</td><td>{f.cause}</td><td>{f.detail}</td></tr>)}</tbody></HTMLTable>}
    <h2>사람이 고친 항목</h2>{reviews.length === 0 ? <p className="muted">아직 검토한 항목이 없어요. 검토 큐에서 반려하거나 수정하면 사유가 여기에 쌓여요.</p> : <><p>검토 {reviews.length}/{findings.length}건 중 {fixed.length}건을 고쳤어요.</p><HTMLTable compact className="wide"><thead><tr><th>대상</th><th>사유</th><th>원인</th><th>메모</th></tr></thead><tbody>{fixed.map((x) => <tr key={x.findingId}><td>{findings.find((f) => f.id === x.findingId)?.title}</td><td>{REASONS[x.reasonCode!]!.label}</td><td>{REASONS[x.reasonCode!]!.cause}</td><td>{x.comment}</td></tr>)}</tbody></HTMLTable></>}
  </div>;
}
