"use client";
import { Button, Icon, InputGroup, SegmentedControl, Tree, type TreeNodeInfo } from "@blueprintjs/core";
import { Background, BackgroundVariant, Controls, Handle, MiniMap, Position, ReactFlow, ReactFlowProvider, useReactFlow, type Edge, type Node, type NodeProps } from "@xyflow/react";
import { useRouter, useSearchParams } from "next/navigation";
import { memo, useEffect, useMemo, useState } from "react";
import type { ImpactKind, OntNode } from "../../ontology/types.ts";
import { buildTree, initialOpen, type TreeItem } from "../../ui/ontology-tree.ts";
import { KindTag, useApp } from "../../ui/shell.tsx";
import { IMPACT, LINK, TYPE } from "../../ui/tokens.ts";

type OType = OntNode["type"];
const LAYERS: [string, OType[]][] = [["비즈니스 (가상)", ["Order", "Product", "Part", "Company"]], ["검토한 규정", ["RegulationChange", "TariffMeasure", "ControlMeasure"]], ["공개 데이터 (실제)", ["ListedParty", "ScreeningList", "HSCode", "ECCN", "ControlReason", "Country", "LegalDocument", "CfrPart"]]];
const ALL_TYPES = LAYERS.flatMap(([, t]) => t), START = "SO-0021", LIST_LIMIT = 50;
/** Codes mean little alone, so cards also show the official description. */
const subtitle = (n: OntNode) => String(n.props.title ?? n.props.description ?? n.props.reason ?? "");
const linkNames = (types: string[]) => types.map((x) => LINK[x]?.out ?? x).join("·");
type TData = { item: TreeItem; node: OntNode; kind: ImpactKind | null; root: boolean; sel: boolean; toggle: (k: string) => void; select: (id: string) => void };

const TreeCard = memo(function TreeCard({ data: { item, node, kind, root, sel, toggle, select } }: NodeProps<Node<TData>>) {
  const ends = <><Handle type="target" position={Position.Left} /><Handle type="source" position={Position.Right} /></>, sub = subtitle(node);
  if (item.kind === "unsent") return <div className="tgroup">{ends}<span className="unsent">외 {item.count.toLocaleString()}개는 왼쪽에서 찾아보세요</span></div>;
  if (item.kind !== "object") return <div className="tgroup">{ends}<button type="button" aria-expanded={item.kind === "group" ? item.open : undefined} onClick={() => toggle(item.key)}>{item.kind === "rest" ? `${item.count}개 더 보기` : <><Icon icon={item.open ? "chevron-down" : "chevron-right"} size={12} />{LINK[item.link!.type]?.[item.link!.dir] ?? item.link!.type}<em>{item.count.toLocaleString()}</em></>}</button></div>;
  return <div className={`tnode ${kind ? IMPACT[kind].cls : ""} ${root ? "root" : ""} ${sel ? "sel" : ""}`}>{ends}
    <button type="button" className="body" title={sub ? `${node.name}: ${sub}` : node.name} onClick={() => select(node.id)}><small><Icon icon={TYPE[node.type].icon} size={11} />{TYPE[node.type].label}{item.pct !== undefined && ` · 지분 ${item.pct}%`}{kind && <><Icon icon={IMPACT[kind].icon} size={11} />{IMPACT[kind].label}</>}{!kind && sub && <span className="sub">{sub}</span>}</small><b>{node.name}</b></button>
    {item.count > 0 && <button type="button" className="more" aria-expanded={item.open} aria-label={`${node.name} 관계 ${item.open ? "접기" : "펼치기"}`} onClick={() => toggle(item.key)}><Icon icon={item.open ? "minus" : "plus"} size={14} /></button>}</div>;
});

type SData = { type: OType; count: number; self: string; sel: boolean };
const SIDES = [["l", Position.Left], ["r", Position.Right], ["t", Position.Top], ["b", Position.Bottom]] as const;
const TypeCard = memo(function TypeCard({ data: { type, count, self, sel } }: NodeProps<Node<SData>>) {
  return <div className={`snode ${sel ? "sel" : ""}`}>{SIDES.map(([id, p]) => <span key={id}><Handle id={`${id}s`} type="source" position={p} /><Handle id={`${id}t`} type="target" position={p} /></span>)}<div><Icon icon={TYPE[type].icon} />{TYPE[type].label}<em>{count.toLocaleString()}</em></div>{self && <small>서로 연결: {self}</small>}</div>;
});
const POS: Record<OType, [number, number]> = {
  RegulationChange: [0, 230], TariffMeasure: [300, 40], ControlMeasure: [300, 230], HSCode: [620, 40], ECCN: [620, 230], Product: [940, 40], Part: [940, 230], Order: [1280, 40], Company: [1280, 330], Country: [1620, 480],
  ControlReason: [940, 480], ListedParty: [940, 660], ScreeningList: [620, 760], LegalDocument: [300, 620], CfrPart: [0, 620],
};
const nodeTypes = { tree: TreeCard, type: TypeCard };

function Canvas({ nodes, edges, fit }: { nodes: Node[]; edges: Edge[]; fit: string }) {
  const flow = useReactFlow();
  useEffect(() => { const t = setTimeout(() => void flow.fitView({ padding: "20px", maxZoom: 1, minZoom: 0.45, duration: 250 }), 60); return () => clearTimeout(t); }, [fit, flow]);
  return <ReactFlow nodes={nodes} edges={edges} nodeTypes={nodeTypes} className="dark" minZoom={0.15} nodesDraggable={false} nodesConnectable={false}><Background variant={BackgroundVariant.Dots} gap={20} size={1} /><MiniMap pannable zoomable position="bottom-right" style={{ width: 130, height: 80 }} /><Controls showInteractive={false} position="bottom-left" /></ReactFlow>;
}

/** Objects for the side list. They come from the server because the reference layer is too large to hold here. */
function useObjects(types: string, q: string) {
  const [found, setFound] = useState<OntNode[]>([]);
  useEffect(() => {
    if (!types) return;
    const stop = new AbortController();
    const t = setTimeout(async () => {
      try { const r = await fetch(`/api/ontology?types=${types}&q=${encodeURIComponent(q)}`, { signal: stop.signal }); if (r.ok) setFound(((await r.json()) as { nodes: OntNode[] }).nodes); } catch { /* superseded by a newer search */ }
    }, q ? 200 : 0);
    return () => { clearTimeout(t); stop.abort(); };
  }, [types, q]);
  return found;
}

/**
 * No Suspense boundary here: it would hydrate after the shell, when Blueprint has already loaded shared icons,
 * and the first client render would no longer match the server's empty icon slots. The layout is dynamic, so
 * useSearchParams does not need one.
 */
export default function OntologyPage() {
  const app = useApp(), { graph, asOf, select, selected, findings, load, loaded, loadError, schema } = app, router = useRouter(), asked = useSearchParams().get("root");
  const missing = asked && !graph.nodes.has(asked) ? asked : null, root = asked && !missing ? asked : START;
  const [view, setView] = useState<string>("tree"), [q, setQ] = useState(""), [openTypes, setOpenTypes] = useState<Set<string>>(new Set(["Order"]));
  // Expansion belongs to one root and date. A different root or date starts from its own default.
  const scope = `${root}@${asOf}`, [edit, setEdit] = useState<{ scope: string; open: Set<string> } | null>(null);
  const base = useMemo(() => initialOpen(graph, root, asOf), [graph, root, asOf]), open = edit?.scope === scope ? edit.open : base;
  const go = (id: string) => { setView("tree"); router.replace(`/ontology?root=${encodeURIComponent(id)}`, { scroll: false }); };
  const kindOf = (id: string) => findings.find((f) => f.affectedId === id && app.activeAt(f))?.kind ?? null;

  const items = useMemo(() => buildTree(graph, root, open, asOf, loaded), [graph, root, open, asOf, loaded]);
  const wanted = (missing ? [missing] : items.filter((i) => i.fetch).map((i) => i.id)).join("\n");
  useEffect(() => { if (wanted) void load(wanted.split("\n")); }, [wanted, load]);
  const toggle = (k: string) => { const n = new Set(open); if (n.has(k)) n.delete(k); else n.add(k); setEdit({ scope, open: n }); };
  const treeNodes: Node[] = items.map((i) => ({ id: i.key, type: "tree", position: { x: i.x, y: i.y + (i.kind === "object" ? 0 : 10) }, data: { item: i, node: graph.get(i.id), kind: i.kind === "object" ? kindOf(i.id) : null, root: i.parent === null, sel: i.kind === "object" && i.id === selected, toggle, select } satisfies TData }));
  const treeEdges: Edge[] = items.filter((i) => i.parent).map((i) => ({ id: `e:${i.key}`, source: i.parent!, target: i.key, className: i.link?.type === "OWNED_BY" || i.pct !== undefined ? "live" : "idle" }));

  const typeNodes: Node[] = ALL_TYPES.map((t) => ({ id: t, type: "type", position: { x: POS[t][0], y: POS[t][1] }, data: { type: t, count: schema.counts[t] ?? 0, sel: openTypes.has(t), self: schema.links.filter((l) => l.from === t && l.to === t).map((l) => `${linkNames(l.types)} ${l.count.toLocaleString()}`).join(", ") } satisfies SData }));
  const typeEdges: Edge[] = schema.links.filter((l) => l.from !== l.to).map((l) => {
    const dx = POS[l.to][0] - POS[l.from][0], dy = POS[l.to][1] - POS[l.from][1], [a, b] = dx === 0 ? (dy > 0 ? ["b", "t"] : ["t", "b"]) : dx > 0 ? ["r", "l"] : ["l", "r"];
    return { id: `${l.from}>${l.to}`, source: l.from, target: l.to, sourceHandle: `${a}s`, targetHandle: `${b}t`, label: `${linkNames(l.types)} ${l.count.toLocaleString()}`, className: "idle" };
  });

  const s = q.trim().toLowerCase(), found = useObjects((s ? ALL_TYPES : [...openTypes]).join(","), s);
  const side: TreeNodeInfo[] = LAYERS.map(([layer, types]) => ({ id: layer, label: layer, isExpanded: true, hasCaret: false, childNodes: types.map((t) => {
    const list = found.filter((n) => n.type === t), full = list.length === LIST_LIMIT, total = s ? list.length : (schema.counts[t] ?? 0);
    const rows: TreeNodeInfo[] = list.map((n) => ({ id: `o:${n.id}`, label: <span title={`${n.name} ${subtitle(n)}`}>{n.name} <small className="muted">{subtitle(n)}</small></span>, isSelected: view === "tree" && n.id === root }));
    if (full) rows.push({ id: `m:${t}`, label: <small className="muted">{LIST_LIMIT}개만 보여요. 위에서 검색하세요</small> });
    return { id: `t:${t}`, label: TYPE[t].label, icon: TYPE[t].icon, secondaryLabel: `${total.toLocaleString()}${s && full ? "+" : ""}`, hasCaret: total > 0, isExpanded: total > 0 && (!!s || openTypes.has(t)), childNodes: rows };
  }) }));
  const flip = (id: string | number) => { const t = String(id).slice(2), n = new Set(openTypes); if (n.has(t)) n.delete(t); else n.add(t); setOpenTypes(n); };
  const kinds = [...new Set(items.filter((i) => i.kind === "object").map((i) => kindOf(i.id)).filter((k) => k !== null))];
  const showType = (e: React.MouseEvent) => { const t = (e.target as HTMLElement).closest<HTMLElement>(".react-flow__node")?.dataset.id; if (t) setOpenTypes(new Set([t])); };
  return <div className="onto"><section className="otree"><div><h1>온톨로지</h1><InputGroup size="small" leftIcon="filter" value={q} onChange={(e) => setQ(e.target.value)} placeholder="이름, 코드, 영문 설명으로 찾기" aria-label="객체 찾기" /></div>
    <Tree contents={side} onNodeClick={(n) => { const id = String(n.id); if (id.startsWith("o:")) go(id.slice(2)); else if (id.startsWith("t:")) flip(id); }} onNodeExpand={(n) => flip(n.id)} onNodeCollapse={(n) => flip(n.id)} /></section>
    <section className="omain"><div className="tools"><SegmentedControl size="small" value={view} onValueChange={setView} options={[{ value: "tree", label: "객체 탐색" }, { value: "schema", label: "관계 구조" }]} />
      {view === "tree" ? <><b>{graph.get(root).name}</b>{selected && selected !== root && graph.nodes.has(selected) && <Button size="small" icon="locate" text={`${graph.get(selected).name} 중심으로 보기`} onClick={() => go(selected)} />}{edit?.scope === scope && <Button size="small" variant="minimal" icon="reset" text="처음 상태로" onClick={() => setEdit(null)} />}<span className="legend">{kinds.map((k) => <KindTag key={k} f={{ ...findings[0]!, kind: k }} />)}</span><span className="muted right" role="status">{missing ? (loadError ? `찾는 객체를 불러오지 못해 ${START}을 보여 줘요` : "불러오는 중이에요") : (loadError ?? "+를 누르면 관계가 펼쳐져요")}</span></> : <span className="muted">유형을 누르면 왼쪽 목록에서 객체를 볼 수 있어요. 숫자는 객체와 관계 수예요.</span>}</div>
      <div className="canvas" onClick={view === "schema" ? showType : undefined}><ReactFlowProvider key={view}><Canvas nodes={view === "tree" ? treeNodes : typeNodes} edges={view === "tree" ? treeEdges : typeEdges} fit={view === "tree" ? items.map((i) => i.key).join() : "schema"} /></ReactFlowProvider></div></section></div>;
}
