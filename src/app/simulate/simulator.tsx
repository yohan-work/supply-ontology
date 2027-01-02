"use client";
import { Button, Callout, HTMLSelect, HTMLTable, InputGroup, Tag } from "@blueprintjs/core";
import { useState } from "react";
import type { Compare, Edit, Verdict } from "../../impact/scenario.ts";
import { KindTag, useApp } from "../../ui/shell.tsx";
import { usd } from "../../ui/tokens.ts";

const Cell = ({ v }: { v: Verdict }) => v.finding ? <><KindTag f={v.finding} />{v.finding.estimateUsd !== null && <b>추정 {usd(v.finding.estimateUsd)}</b>}<div>{v.finding.reason}</div></> : <><Tag minimal>해당 없음</Tag><div className="muted">{v.exclusion?.reason ?? "이 변경의 대상이 아니에요."}</div></>;
export function Simulator({ initial }: { initial: string }) {
  const app = useApp(), orders = app.graph.ofType("Order"), [id, setId] = useState(orders.some((o) => o.id === initial) ? initial : orders[0]!.id), [edit, setEdit] = useState<Edit>({}), [out, setOut] = useState<Compare[] | null>(null), [err, setErr] = useState(""), [busy, setBusy] = useState(false);
  const o = app.graph.get(id), now = { ship_date: String(o.props.ship_date), ship_to: String(o.props.ship_to), end_user: app.graph.one(id, "END_USER")!, seller: app.graph.one(id, "SELLER")!, item: app.graph.one(id, "OF_PRODUCT")!, qty: Number(o.props.qty) };
  const set = (v: Edit) => { setEdit({ ...edit, ...v }); setOut(null); setErr(""); }, pick = (v: string) => { setId(v); setEdit({}); setOut(null); setErr(""); };
  const changed = Object.fromEntries(Object.entries(edit).filter(([k, v]) => v !== now[k as keyof typeof now])) as Edit, n = Object.keys(changed).length;
  const sale = o.props.direction === "SALE", companies = app.graph.ofType("Company").filter((c) => c.props.role !== "PARENT").map((c) => ({ value: c.id, label: c.name })), items = [...app.graph.ofType("Product"), ...app.graph.ofType("Part")].map((i) => ({ value: i.id, label: i.name }));
  const run = async () => {
    setBusy(true); setErr("");
    const r = await fetch("/api/simulate", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ orderId: id, edit: changed }) }).catch(() => null), v = (await r?.json().catch(() => null)) as { results?: Compare[]; error?: string } | null;
    setBusy(false); if (v?.results) setOut([...v.results].sort((a, b) => Number(b.changed) - Number(a.changed))); else setErr(v?.error ?? "계산하지 못했어요. 다시 시도해 주세요.");
  };
  return <div className="page"><h1>가정해 보기</h1><p className="lead">주문 조건을 바꾸면 어떤 규칙이 달라지는지 같은 엔진으로 다시 계산해요. 저장하지 않고, 실제 주문도 바뀌지 않아요.</p>
    <div className="fields">
      <label>주문<HTMLSelect value={id} onChange={(e) => pick(e.target.value)} options={orders.map((x) => ({ value: x.id, label: `${x.id} ${app.graph.get(app.graph.one(x.id, "OF_PRODUCT")!).name}` }))} /></label>
      <label>선적일<InputGroup type="date" value={edit.ship_date ?? now.ship_date} onChange={(e) => e.target.value && set({ ship_date: e.target.value })} /></label>
      <label>도착국<HTMLSelect value={edit.ship_to ?? now.ship_to} onChange={(e) => set({ ship_to: e.target.value })} options={app.graph.ofType("Country").filter((c) => app.nodes.includes(c)).map((c) => ({ value: String(c.props.iso2), label: c.name }))} /></label>
      <label>품목<HTMLSelect value={edit.item ?? now.item} onChange={(e) => set({ item: e.target.value })} options={items} /></label>
      <label>{sale ? "최종 사용자" : "공급처"}<HTMLSelect value={sale ? (edit.end_user ?? now.end_user) : (edit.seller ?? now.seller)} onChange={(e) => set(sale ? { end_user: e.target.value } : { seller: e.target.value })} options={companies} /></label>
      <label>수량<InputGroup type="number" min={1} value={String(edit.qty ?? now.qty)} onChange={(e) => { const q = Number(e.target.value); if (Number.isInteger(q) && q > 0) set({ qty: q }); }} /></label>
    </div>
    <div className="tags"><Button intent="primary" icon="calculator" text="다시 계산" disabled={!n || busy} loading={busy} onClick={() => void run()} /><Button text="처음 값으로" disabled={!n} onClick={() => pick(id)} /><span className="muted">{n ? `조건 ${n}개를 바꿨어요.` : "조건을 하나 이상 바꿔 주세요."}</span></div>
    {err && <Callout intent="danger" compact role="alert">{err}</Callout>}
    {out && <><h2>{out.some((x) => x.changed) ? `결과가 달라진 규정 ${out.filter((x) => x.changed).length}건` : "달라진 결과가 없어요"}</h2><HTMLTable className="wide feed"><thead><tr><th>규정 변경</th><th>지금</th><th>바꾼 뒤</th></tr></thead><tbody>{out.map((x) => <tr key={x.changeId} className={x.changed ? "" : "same"}><td>{app.changes.find((c) => c.id === x.changeId)?.title} {x.changed && <Tag minimal intent="primary">달라짐</Tag>}</td><td><Cell v={x.before} /></td><td><Cell v={x.after} /></td></tr>)}</tbody></HTMLTable>
      <Callout compact icon="info-sign">걸리는 규칙이 없어졌다고 해서 출하해도 된다는 뜻은 아니에요. 규정을 피할 목적으로 목적지나 최종 사용자를 바꾸는 것은 그 자체로 위반일 수 있으니 담당자가 사실을 확인해야 해요.</Callout></>}
  </div>;
}
