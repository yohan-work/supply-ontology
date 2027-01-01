"use client";
import { Button, Tag } from "@blueprintjs/core";
import { KindTag, RuleChip, useApp } from "../../ui/shell.tsx";
import { DECISION, IMPACT, TYPE } from "../../ui/tokens.ts";
import type { ImpactKind } from "../../ontology/types.ts";
import { Icon } from "@blueprintjs/core";

export default function Styleguide() {
  const { findings } = useApp(), base = findings[0]!;
  return <div className="page"><h1>스타일 점검</h1><h2>영향 유형</h2><div className="tags">{(Object.keys(IMPACT) as ImpactKind[]).map((k) => <KindTag key={k} f={{ ...base, kind: k }} />)}</div>
    <h2>그래프 노드</h2><div className="tags">{(Object.keys(IMPACT) as ImpactKind[]).map((k) => <div key={k} className={`gnode ${IMPACT[k].cls}`}><div><Icon icon="shopping-cart" size={12} /><small>주문</small></div><b>SO-0000</b><span>{IMPACT[k].label}</span></div>)}</div>
    <h2>검토 상태</h2><div className="tags">{Object.values(DECISION).map((d) => <Tag minimal intent={d.intent} key={d.label}>{d.label}</Tag>)}</div>
    <h2>규칙</h2><div className="tags"><RuleChip code="R-TAR-ENTRY" /><RuleChip code="R-OWN-01" /></div>
    <h2>객체 유형</h2><div className="tags">{Object.values(TYPE).map((t) => <Tag minimal icon={t.icon} key={t.label}>{t.label}</Tag>)}</div>
    <h2>버튼</h2><div className="tags"><Button intent="primary" text="주요 동작" /><Button text="보조 동작" /><Button disabled text="사용 불가" /></div></div>;
}
