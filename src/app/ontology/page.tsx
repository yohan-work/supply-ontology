"use client";
import { Button, Icon, InputGroup, SegmentedControl, Tree, type TreeNodeInfo } from "@blueprintjs/core";
import { Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, Suspense, useEffect, useMemo, useState } from "react";
import type { ImpactKind, OntNode } from "../../ontology/types.ts";
import { buildTree, initialOpen, schemaOf, type TreeItem } from "../../ui/ontology-tree.ts";
import { KindTag, useApp } from "../../ui/shell.tsx";
import { IMPACT, LINK, TYPE } from "../../ui/tokens.ts";

type OType = OntNode["type"];
const LAYERS: [string, OType[]][] = [["규제", ["RegulationChange", "TariffMeasure", "ControlMeasure", "ListedParty", "HSCode", "ECCN"]], ["비즈니스", ["Order", "Product", "Part", "Company", "Country"]]];
const START = "SO-0021";
type TData = { item: TreeItem; node: OntNode; kind: ImpactKind | null; root: boolean; sel: boolean; toggle: (k: string) => void; select: (id: string) => void };

const TreeCard = memo(function TreeCard({ data: { item, node, kind, root, sel, toggle, select } }: NodeProps<Node<TData>>) {
  const ends = <><Handle type="target" position={Position.Left} /><Handle type="source" position={Position.Right} /></>;
  if (item.kind !== "object") return <div className="tgroup">{ends}<button type="button" aria-expanded={item.kind === "group" ? item.open : undefined} onClick={() => toggle(item.key)}>{item.kind === "rest" ? `${item.count}개 더 보기` : <><Icon icon={item.open ? "chevron-down" : "chevron-right"} size={12} />{LINK[item.link!.type]?.[item.link!.dir] ?? item.link!.type}<em>{item.count}</em></>}</button></div>;
  return <div className={`tnode ${kind ? IMPACT[kind].cls : ""} ${root ? "root" : ""} ${sel ? "sel" : ""}`}>{ends}
    <button type="button" className="body" title={node.name} onClick={() => select(node.id)}><small><Icon icon={TYPE[node.type].icon} size={11} />{TYPE[node.type].label}{item.pct !== undefined && ` · 지분 ${item.pct}%`}{kind && <><Icon icon={IMPACT[kind].icon} size={11} />{IMPACT[kind].label}</>}</small><b>{node.name}</b></button>
    {item.count > 0 && <button type="button" className="more" aria-expanded={item.open} aria-label={`${node.name} 관계 ${item.open ? "접기" : "펼치기"}`} onClick={() => toggle(item.key)}><Icon icon={item.open ? "minus" : "plus"} size={14} /></button>}</div>;
});

type SData = { type: OType; count: number; self: string; sel: boolean };
const SIDES = [["l", Position.Left], ["r", Position.Right], ["t", Position.Top], ["b", Position.Bottom]] as const;
const TypeCard = memo(function TypeCard({ data: { type, count, self, sel } }: NodeProps<Node<SData>>) {
  return <div className={`snode ${sel ? "sel" : ""}`}>{SIDES.map(([id, p]) => <span key={id}><Handle id={`${id}s`} type="source" position={p} /><Handle id={`${id}t`} type="target" position={p} /></span>)}<div><Icon icon={TYPE[type].icon} />{TYPE[type].label}<em>{count}</em></div>{self && <small>서로 연결: {self}</small>}</div>;
});
const POS: Record<OType, [number, number]> = { RegulationChange: [0, 230], TariffMeasure: [300, 40], ControlMeasure: [300, 230], ListedParty: [300, 420], HSCode: [620, 40], ECCN: [620, 230], Product: [940, 40], Part: [940, 270], Order: [1280, 40], Company: [1280, 470], Country: [1600, 255] };
const nodeTypes = { tree: TreeCard, type: TypeCard };

function Canvas({ nodes, edges, fit }: { nodes: Node[]; edges: Edge[]; fit: string }) {
  const flow = useReactFlow();
  useEffect(() => { const t = setTimeout(() => void flow.fitView({ padding: "20px", maxZoom: 1, minZoom: 0.45, duration: 250 }), 60); return () => clearTimeout(t); }, [fit, flow]);
  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} className="dark" minZoom={0.15} nodesDraggable={false} nodesConnectable={false}><Background variant={BackgroundVariant.Dots} gap={20} size={1} /><MiniMap pannable zoomable position="bottom-right" style={{ width: 130, height: 80 }} /><Controls showInteractive={false} position="bottom-left" /></ReactFlow>;
}
function Explorer() {
  const app = useApp(), { graph, asOf, select, selected, findings } = app, router = useRouter(), asked = useSearchParams().get("root");
  const root = asked && graph.nodes.has(asked) ? asked : START;
  const [view, setView] = useState<string>("tree"), [q, setQ] = useState(""), [openTypes, setOpenTypes] = useState<Set<string>>(new Set(["Order"]));
  // Expansion belongs to one root and date. A different root or date starts from its own default.
  const scope = `${root}@${asOf}`, [edit, setEdit] = useState<{ scope: string; open: Set<string> } | null>(null);
  const base = useMemo(() => initialOpen(graph, root, asOf), [graph, root, asOf]), open = edit?.scope === scope ? edit.open : base;
  const go = (id: string) => { setView("tree"); router.replace(`/ontology?root=${encodeURIComponent(id)}`, { scroll: false }); };
  const kindOf = (id: string) => findings.find((f) => f.affectedId === id && app.activeAt(f))?.kind ?? null;

  const items = useMemo(() => buildTree(graph, root, open, asOf), [graph, root, open, asOf]);
  const toggle = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setEdit({ scope, open: n }); };
  const treeNodes: Node[] = items.map((i) => ({ id: i.key, type: "tree", position: { x: i.x, y: i.y + (i.kind === "object" ? 0 : 10) }, data: { item: i, node: graph.get(i.id), kind: i.kind === "object" ? kindOf(i.id) : null, root: i.parent === null, sel: i.kind === "object" && i.id === selected, toggle, select } satisfies TData }));
  const treeEdges: Edge[] = items.filter((i) => i.parent).map((i) => ({ id: `e:${i.key}`, source: i.parent!, target: i.key, className: i.link?.type === "OWNED_BY" || i.pct !== undefined ? "live" : "idle" }));

  const schema = useMemo(() => schemaOf(graph), [graph]);
  const typeNodes: Node[] = [...schema.counts].map(([t, count]) => ({ id: t, type: "type", position: { x: POS[t][0], y: POS[t][1] }, data: { type: t, count, sel: openTypes.has(t), self: schema.links.filter((l) => l.from === t && l.to === t).flatMap((l) => l.types.map((x) => `${LINK[x]?.out ?? x} ${l.count}`)).join(", ") } satisfies SData }));
  const typeEdges: Edge[] = schema.links.filter((l) => l.from !== l.to).map((l) => {
    const dx = POS[l.to][0] - POS[l.from][0], dy = POS[l.to][1] - POS[l.from][1], [a, b] = dx === 0 ? (dy > 0 ? ["b", "t"] : ["t", "b"]) : dx > 0 ? ["r", "l"] : ["l", "r"];
    return { id: `${l.from}>${l.to}`, source: l.from, target: l.to, sourceHandle: `${a}s`, targetHandle: `${b}t`, label: `${l.types.map((x) => LINK[x]?.out ?? x).join("·")} ${l.count}`, className: "idle" };
  });

  const s = q.trim().toLowerCase();
  const side: TreeNodeInfo[] = LAYERS.map(([layer, types]) => ({ id: layer, label: layer, isExpanded: true, hasCaret: false, childNodes: types.map((t) => {
    const list = graph.ofType(t).filter((n) => !s || `${n.id} ${n.name}`.toLowerCase().includes(s));
    return { id: `t:${t}`, label: TYPE[t].label, icon: TYPE[t].icon, secondaryLabel: String(list.length), hasCaret: list.length > 0, isExpanded: list.length > 0 && (!!s || openTypes.has(t)), childNodes: list.map((n) => ({ id: `o:${n.id}`, label: n.name, isSelected: view === "tree" && n.id === root })) };
  }) }));
  const flip = (id: string | number) => { const t = String(id).slice(2), n = new Set(openTypes); if (n.has(t)) n.delete(t); else n.add(t); setOpenTypes(n); };
  const kinds = [...new Set(items.filter((i) => i.kind === "object").map((i) => kindOf(i.id)).filter((k) => k !== null))];
  return <div className="onto"><section className="otree"><div><h1>온톨로지</h1><InputGroup size="small" leftIcon="filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="객체 찾기" aria-label="객체 찾기" /></div>
    <Tree contents={side} onNodeClick={(n) => { const id = String(n.id); if (id.startsWith("o:")) { go(id.slice(2)); select(id.slice(2)); } else if (id.startsWith("t:")) flip(id); }} onNodeExpand={(n) => flip(n.id)} onNodeCollapse={(n) => flip(n.id)} /></section>
    <section className="omain"><div className="tools"><SegmentedControl size="small" value={view} onValueChange={setView} options={[{ value: "tree", label: "객체 탐색" }, { value: "schema", label: "관계 구조" }]} />
      {view === "tree" ? <><b>{graph.get(root).name}</b>{selected && selected !== root && graph.nodes.has(selected) && <Button size="small" icon="locate" text={`${graph.get(selected).name} 중심으로 보기`} onClick={() => go(selected)} />}{edit?.scope === scope && <Button size="small" variant="minimal" icon="reset" text="처음 상태로" onClick={() => setEdit(null)} />}<span className="legend">{kinds.map((k) => <KindTag key={k} f={{ ...findings[0]!, kind: k }} />)}</span><span className="muted right">+를 누르면 관계가 펼쳐져요</span></> : <span className="muted">유형을 누르면 왼쪽 목록에서 객체를 볼 수 있어요. 숫자는 객체와 관계 수예요.</span>}</div>
      <div className="canvas" onClick={view === "schema" ? (e) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".react-flow__node")?.dataset.id; if (t) setOpenTypes(new Set([t])); } : undefined}><ReactFlowProvider key={view}><Canvas nodes={view === "tree" ? treeNodes : typeNodes} edges={view === "tree" ? treeEdges : typeEdges} fit={view === "tree" ? items.map((i) => i.key).join() : "schema"} /></ReactFlowProvider></div></section></div>;
}
export default function OntologyPage() { return <Suspense><Explorer /></Suspense>; }
