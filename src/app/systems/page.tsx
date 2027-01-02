"use client";
import { HTMLTable, Icon, Tag } from "@blueprintjs/core";
import { Obj, SourceLink, useApp } from "../../ui/shell.tsx";
import { LINK, TYPE } from "../../ui/tokens.ts";

const PUBLIC = ["ListedParty", "HSCode", "ECCN", "ControlReason", "Country", "ScreeningList", "LegalDocument", "CfrPart"] as const;
export default function Systems() {
  const a = useApp(), n = (t: string) => a.nodes.filter((x) => x.type === t).length, e = (...t: string[]) => a.edges.filter((x) => t.includes(x.type)).length;
  const sys = [["PLM", "제품과 부품, BOM", `품목 ${n("Product") + n("Part")}, 구성 관계 ${e("CONTAINS")}`], ["ERP", "거래처, 공급, 주문", `주문 ${n("Order")}, 공급 관계 ${e("SUPPLIED_BY")}`], ["CRM", "고객 계정, 지분 구조", `계정 ${a.resolution.length}, 지분 관계 ${e("OWNED_BY")}`]] as const;
  return <div className="page"><h1>데이터 연결</h1><p className="lead">따로 관리되던 내부 시스템과 공개 규정을 같은 객체로 이어요.</p>
    <h2>내부 시스템</h2><HTMLTable className="wide"><thead><tr><th>시스템</th><th>담는 정보</th><th>온톨로지에 들어간 양</th><th>연결 방식</th></tr></thead><tbody>{sys.map(([s, d, c]) => <tr key={s}><td><Icon icon="database" /> <b>{s}</b></td><td>{d}</td><td>{c}</td><td><Tag minimal className="sim">가상 CSV 추출본</Tag></td></tr>)}</tbody></HTMLTable>
    <h2>업무 시스템</h2><p>승인한 조치는 <b>{a.connector}</b>(으)로 보내요.{a.connector !== "Notion" && " .env에 Notion 정보를 적으면 Notion으로 보낼 수 있어요."}</p>
    <h2>같은 고객 찾기</h2><p className="muted">CRM 계정을 ERP 거래처와 합친 결과예요. 등록번호가 없으면 국가와 이름으로 찾아요.</p><HTMLTable compact striped className="wide"><thead><tr><th>CRM 계정</th><th>ERP 거래처</th><th>방법</th><th className="n">점수</th></tr></thead><tbody>{a.resolution.map((r) => <tr key={r.crm}><td>{r.crm}</td><td>{r.erp ? <Obj id={r.erp} /> : "못 찾음"}</td><td>{{ REG_NO: "등록번호", NAME_COUNTRY: "이름과 국가", UNMATCHED: "-" }[r.method]}</td><td className="n">{r.score.toFixed(2)}</td></tr>)}</tbody></HTMLTable>
    <h2>공개 자료</h2><p className="muted">공식 원문에서 받은 실제 데이터예요. 가상 주문의 영향 계산에는 쓰지 않아요. 온톨로지에서 펼쳐 보거나 내 데이터 화면에서 대조할 때 써요.</p>
    <HTMLTable compact className="wide"><thead><tr><th>객체</th><th className="n">수</th><th>이어진 관계</th></tr></thead><tbody>{PUBLIC.map((t) => <tr key={t}><td><Icon icon={TYPE[t].icon} size={12} /> {TYPE[t].label}</td><td className="n">{(a.schema.counts[t] ?? 0).toLocaleString()}</td><td>{a.schema.links.filter((l) => l.from === t).map((l) => `${l.types.map((x) => LINK[x]?.out ?? x).join("·")} ${l.count.toLocaleString()}`).join(", ") || "-"}</td></tr>)}</tbody></HTMLTable><HTMLTable compact striped className="wide"><thead><tr><th>자료</th><th>유형</th><th>원본 해시</th></tr></thead><tbody>{a.sources.filter((s) => s.url).map((s) => <tr key={s.id}><td><SourceLink id={s.id} />{s.note && <div className="muted">{s.note}</div>}</td><td>{{ REGULATION_TEXT: "규정 원문", DATASET: "데이터셋", GUIDANCE: "공식 안내", NEWS: "뉴스", INTERNAL: "내부" }[s.kind]}</td><td><code>{s.contentHash.slice(0, 12)}</code></td></tr>)}</tbody></HTMLTable></div>;
}
