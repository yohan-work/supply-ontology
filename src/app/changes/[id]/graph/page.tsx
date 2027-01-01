"use client";
import { Callout, Icon, SegmentedControl, Switch } from "@blueprintjs/core";
import { Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { useParams } from "next/navigation";
import { memo, useMemo, useState } from "react";
import type { ImpactKind, OntNode } from "../../../../ontology/types.ts";
import { layoutPaths } from "../../../../ui/layout-graph.ts";
import { Empty, KindTag, Obj, RuleChip, SourceLink, StatusTag, useApp } from "../../../../ui/shell.tsx";
import { IMPACT, TYPE, usd } from "../../../../ui/tokens.ts";

type Data = { node: OntNode; kind: ImpactKind | null; dim: boolean; note: string };
const Card = memo(function Card({ data }: NodeProps<Node<Data>>) {
  const { node, kind, dim, note } = data;
  return <div className={`gnode ${kind ? IMPACT[kind].cls : ""} ${dim ? "dim" : ""}`}><Handle type="target" position={Position.Left} /><div><Icon icon={TYPE[node.type].icon} size={12} /><small>{TYPE[node.type].label}</small>{kind && <Icon icon={IMPACT[kind].icon} size={12} className="right" />}</div><b title={node.name}>{node.name}</b>{note && <span>{note}</span>}<Handle type="source" position={Position.Right} /></div>;
});
const types = { card: Card };
export default function GraphPage() {
  const { id } = useParams<{ id: string }>(), app = useApp();
  const [mode, setMode] = useState("after"), [focus, setFocus] = useState<string | null>(null), [openOnly, setOpenOnly] = useState(false);
  const all = app.findings.filter((f) => f.changeId === id), list = openOnly ? all.filter((f) => app.statusOf(f.id) === "OPEN") : all;
  const key = list.map((f) => f.id).join();
  const placed = useMemo(() => layoutPaths(app.graph, list), [app.graph, key]); // eslint-disable-line react-hooks/exhaustive-deps
  const before = mode === "before";
  const on = (fs: { id: string }[]) => !focus || fs.some((f) => f.id === focus);
  const nodes: Node<Data>[] = placed.nodes.map((p) => {
    const node = app.graph.get(p.id), live = p.findings.filter((f) => app.activeAt(f)), hit = p.findings.find((f) => f.affectedId === p.id);
    const o = node.props as Record<string, string>;
    const note = node.type === "Order" ? (hit?.estimateUsd ? `추정 ${usd(hit.estimateUsd)}` : `${o.ship_to} ${o.ship_date}`) : node.type === "Company" ? app.graph.get(app.graph.one(p.id, "LOCATED_IN")!).name : node.type === "Part" || node.type === "Product" ? p.id : "";
    return { id: p.id, type: "card", position: { x: p.x, y: p.y }, data: { node, kind: !before && hit && live.includes(hit) ? hit.kind : null, dim: !on(p.findings) || (!before && !live.length), note: before && hit?.estimateUsd ? `${o.ship_to} ${o.ship_date}` : note } };
  });
  const edges: Edge[] = placed.edges.map((e) => {
    const live = !before && e.findings.some((f) => app.activeAt(f)) && on(e.findings), own = app.graph.edges.find((x) => x.type === "OWNED_BY" && x.from === e.from && x.to === e.to);
    return { id: e.id, source: e.from, target: e.to, className: live ? "live" : "idle", label: own ? `지분 ${own.props.pct}%` : undefined };
  });
  const f = all.find((x) => x.id === focus), late = all.filter((x) => !app.activeAt(x)).length;
  if (!all.length) return <Empty title="닿은 주문이 없어요" text={`주문 ${app.exclusions.filter((x) => x.changeId === id).length}건을 확인했어요.`} />;
  return <div className="graph">
    <div className="tools"><SegmentedControl size="small" value={mode} onValueChange={setMode} options={[{ value: "before", label: "변경 전" }, { value: "after", label: "변경 후" }]} /><Switch checked={openOnly} onChange={() => setOpenOnly(!openOnly)} label="검토 전만" /><span className="legend">{[...new Set(all.map((x) => x.kind))].map((k) => <KindTag key={k} f={{ ...all[0]!, kind: k }} />)}</span>{late > 0 && <span className="muted">기준일에 아직 시행 전인 영향 {late}건은 흐리게 보여요</span>}</div>
    <div className="split"><div className="canvas" data-testid="canvas"><ReactFlow key={id + openOnly} nodes={nodes} edges={edges} nodeTypes={types} fitView fitViewOptions={{ padding: "20px" }} minZoom={0.2} nodesDraggable={false} nodesConnectable={false} onNodeClick={(_, n) => app.select(n.id)} className="dark"><Background variant={BackgroundVariant.Dots} gap={20} size={1} /><MiniMap pannable zoomable position="bottom-right" style={{ width: 130, height: 80 }} /><Controls showInteractive={false} position="bottom-left" /></ReactFlow></div>
      <section className="paths"><h2>영향 {list.length}건</h2>{list.map((x) => <button type="button" key={x.id} className={`path ${focus === x.id ? "on" : ""}`} aria-pressed={focus === x.id} onClick={() => setFocus(focus === x.id ? null : x.id)}><span><KindTag f={x} /><StatusTag id={x.id} /></span><b>{x.title}</b>{x.estimateUsd !== null && <em>추정 {usd(x.estimateUsd)}, {x.payer}</em>}<p>{x.reason}</p></button>)}
        {f && <Callout className="why" title="이렇게 판단했어요" icon={null}><ol>{f.path.map((p) => <li key={p}><Obj id={p} /></li>)}</ol><div className="chips">{f.rules.map((r) => <RuleChip key={r} code={r} />)}</div>{f.needsHuman.length > 0 && <p><b>담당자 확인 필요</b> {f.needsHuman.join(", ")}</p>}{f.sources.map((s) => <div key={s}><SourceLink id={s} /></div>)}</Callout>}</section></div>
  </div>;
}
