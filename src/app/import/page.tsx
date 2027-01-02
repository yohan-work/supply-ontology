"use client";
import { Button, Callout, HTMLTable, Tag } from "@blueprintjs/core";
import { useState } from "react";
import type { Checked, FileKey } from "../../import/check.ts";
import { KindTag, useApp } from "../../ui/shell.tsx";
import { usd } from "../../ui/tokens.ts";

const FILES: { key: FileKey; file: string; what: string; must: boolean }[] = [
  { key: "erp/partners", file: "partners.csv", what: "거래처", must: true }, { key: "plm/items", file: "items.csv", what: "품목", must: true }, { key: "erp/orders", file: "orders.csv", what: "주문", must: true },
  { key: "plm/bom", file: "bom.csv", what: "부품 구성", must: false }, { key: "crm/ownership", file: "ownership.csv", what: "지분", must: false },
];
type Files = Partial<Record<FileKey, { name: string; text: string }>>;
export default function Import() {
  const app = useApp(), [files, setFiles] = useState<Files>({}), [out, setOut] = useState<Checked | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const ready = FILES.filter((f) => f.must).every((f) => files[f.key]);
  const example = async () => { setErr(""); setOut(null); const r = await fetch("/api/import").catch(() => null); if (!r?.ok) return setErr("예시 파일을 불러오지 못했어요."); const v = (await r.json()) as Record<FileKey, string>; setFiles(Object.fromEntries(FILES.map((f) => [f.key, { name: `${f.file} (가상 예시)`, text: v[f.key] }]))); };
  const run = async () => {
    setBusy(true); setErr(""); setOut(null);
    const r = await fetch("/api/import", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, v.text]))) }).catch(() => null), v = (await r?.json().catch(() => null)) as Checked | { error: string } | null;
    setBusy(false); if (!v || "error" in v) setErr(v?.error ?? "확인하지 못했어요. 다시 시도해 주세요."); else setOut(v);
  };
  const r = out?.ok ? out.report : null;
  return <div className="page"><h1>내 데이터</h1><p className="lead">주문과 거래처 CSV를 올리면 검토한 규정 변경, 실제 제재 목록, 수출통제 국가표와 대조해요. 파일은 이 서버의 메모리에서만 확인하고 저장하거나 밖으로 보내지 않아요.</p>
    <div className="drop">{FILES.map((f) => <label key={f.key}><b>{f.what} {f.must ? <Tag minimal intent="primary">필수</Tag> : <Tag minimal>선택</Tag>}</b><span className="muted">{files[f.key]?.name ?? f.file}</span><input type="file" accept=".csv,text/csv" aria-label={f.file} onChange={async (e) => { const x = e.target.files?.[0]; if (!x) return; if (x.size > 1_000_000) return setErr("파일 하나는 1MB까지 볼 수 있어요."); const text = await x.text(); setFiles((old) => ({ ...old, [f.key]: { name: x.name, text } })); setOut(null); setErr(""); }} /></label>)}</div>
    <div className="tags"><Button intent="primary" icon="search-template" text="대조하기" disabled={!ready || busy} loading={busy} onClick={() => void run()} /><Button text="가상 예시로 해 보기" disabled={busy} onClick={() => void example()} /></div>
    {err && <Callout intent="danger" compact role="alert">{err}</Callout>}
    {out && !out.ok && <><h2>고쳐야 할 값 {out.issues.length}건</h2><HTMLTable compact striped className="wide"><thead><tr><th>파일</th><th className="n">행</th><th>열</th><th>내용</th></tr></thead><tbody>{out.issues.map((i, k) => <tr key={k}><td>{i.file}</td><td className="n">{i.row ?? "-"}</td><td>{i.field || "-"}</td><td>{i.message}</td></tr>)}</tbody></HTMLTable></>}
    {r && <><dl className="facts"><div><dt>주문</dt><dd>{r.orders}건</dd></div><div><dt>규정 변경에 걸림</dt><dd>{r.findings.length}건</dd></div><div><dt>추정 관세</dt><dd>{usd(r.findings.reduce((a, f) => a + (f.estimateUsd ?? 0), 0))}</dd></div><div><dt>제재 목록 확인 대상</dt><dd>{new Set(r.lists.map((l) => l.partner)).size}곳</dd></div><div><dt>국가표 확인 대상</dt><dd>{new Set(r.chart.map((c) => c.orderId)).size}건</dd></div></dl>
      {r.issues.map((i) => <Callout key={i.field} compact intent="warning">{i.message}</Callout>)}
      <h2>규정 변경 영향</h2>{r.findings.length ? <HTMLTable compact striped className="wide"><thead><tr><th>주문</th><th>규정 변경</th><th>영향</th><th>이유</th><th className="n">추정 관세</th></tr></thead><tbody>{r.findings.map((f) => <tr key={f.id}><td className="nowrap">{f.title}</td><td>{app.changes.find((c) => c.id === f.changeId)?.title}</td><td><KindTag f={f} /></td><td>{f.reason}</td><td className="n">{f.estimateUsd === null ? "-" : usd(f.estimateUsd)}</td></tr>)}</tbody></HTMLTable> : <p className="muted">검토한 규정 변경에 걸린 주문이 없어요.</p>}
      <h2>실제 제재 목록 대조</h2><p className="muted">공개 목록의 조직·선박·항공기 {r.listSize.toLocaleString()}건과 이름, 별칭, 국가를 비교했어요. 개인 이름은 들어 있지 않아요. 비슷한 이름일 뿐일 수 있으니 공식 목록에서 확인해 주세요.</p>
      {r.lists.length ? <HTMLTable compact striped className="wide"><thead><tr><th>거래처</th><th>목록 이름</th><th>일치한 이름</th><th>목록</th><th className="n">점수</th><th>판정</th></tr></thead><tbody>{r.lists.map((l) => <tr key={l.partner + l.listedId}><td>{l.partnerName}</td><td>{l.listedName}</td><td>{l.matched}</td><td>{l.url ? <a href={l.url} target="_blank" rel="noreferrer">{l.list}</a> : l.list}</td><td className="n">{l.score.toFixed(2)}</td><td><Tag minimal intent={l.band === "HIGH" ? "danger" : "warning"}>{l.band === "HIGH" ? "높음" : "사람 확인"}</Tag></td></tr>)}</tbody></HTMLTable> : <p className="muted">비슷한 이름을 찾지 못했어요.</p>}
      <h2>수출통제 국가표 대조</h2><p className="muted">판매 주문에 든 품목의 ECCN과 도착국을 맞춰 본 결과예요. 통제 사유가 품목 일부에만 적용되거나 허가 예외가 있을 수 있어요.</p>
      {r.chart.length ? <HTMLTable compact striped className="wide"><thead><tr><th>주문</th><th>품목</th><th>ECCN</th><th>도착국</th><th>표시된 통제 사유와 범위</th></tr></thead><tbody>{r.chart.map((c) => <tr key={c.orderId + c.item}><td className="nowrap">{c.orderId}</td><td>{c.item}</td><td>{c.eccn}</td><td>{c.destination}</td><td>{c.reasons.map((x) => <div key={x.column}><b>{x.column} {x.label}</b> {x.scope}</div>)}{c.special.length > 0 && <div><b>국가표로 판단할 수 없는 통제 {c.special.length}건</b> {c.special[0]}</div>}</td></tr>)}</tbody></HTMLTable> : <p className="muted">국가표에서 확인할 주문이 없어요.</p>}</>}
  </div>;
}
