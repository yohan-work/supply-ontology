"use client";
import { HTMLTable, Tag } from "@blueprintjs/core";
import Link from "next/link";
import { useApp } from "../../ui/shell.tsx";
import { usd } from "../../ui/tokens.ts";

export default function Changes() {
  const { changes, findings, exclusions, candidates, asOf, statusOf } = useApp();
  return <div className="page">
    <h1>변경 피드</h1><p className="lead">규정이나 공급이 바뀔 때마다 닿은 주문과, 확인했지만 빠진 주문을 함께 보여 줘요.</p>
    <HTMLTable interactive className="wide feed"><thead><tr><th>변경</th><th>시행일</th><th>상태</th><th className="n">영향</th><th className="n">제외</th><th className="n">추정 관세</th><th className="n">검토 전</th></tr></thead>
      <tbody>{changes.map((c) => {
        const f = findings.filter((x) => x.changeId === c.id), sum = f.reduce((a, x) => a + (x.estimateUsd ?? 0), 0), watch = c.kind === "WATCH";
        return <tr key={c.id}><td><Link href={`/changes/${c.id}/${watch ? "report" : "graph"}`}><b>{c.title}</b></Link><div className="muted">{c.authority}. {c.summary}</div></td>
          <td className="nowrap">{c.effective_at ?? "미확인"}</td><td>{watch ? <Tag minimal icon="eye-open">관찰 중</Tag> : c.effective_at! <= asOf ? <Tag minimal intent="primary" icon="tick">시행 중</Tag> : <Tag minimal icon="time">시행 전</Tag>}{c.origin === "SIMULATED" && <Tag minimal className="sim">가상</Tag>}</td>
          <td className="n">{watch ? "-" : f.length}</td><td className="n">{watch ? "-" : exclusions.filter((x) => x.changeId === c.id).length}</td><td className="n nowrap">{sum ? usd(sum) : "-"}</td><td className="n">{watch ? "-" : f.filter((x) => statusOf(x.id) === "OPEN").length}</td></tr>;
      })}</tbody></HTMLTable>
    <h2>연방관보 감지 후보 {candidates.length}건</h2><p className="muted">키워드로 찾은 문서예요. 사람이 확인해야 위 변경 목록에 들어가요.</p>
    <HTMLTable compact className="wide"><thead><tr><th>발행일</th><th>유형</th><th>제목</th></tr></thead><tbody>{candidates.map((c) => <tr key={c.number}><td className="nowrap">{c.date}</td><td className="nowrap">{c.type}</td><td><a href={c.url} target="_blank" rel="noreferrer">{c.title}</a></td></tr>)}</tbody></HTMLTable>
  </div>;
}
