"use client";
import { Button, Classes, HotkeysProvider, HTMLSelect, HTMLTable, Icon, InputGroup, MenuItem, Navbar, NavbarGroup, NavbarHeading, NonIdealState, Popover, Tab, Tabs, Tag, Tooltip } from "@blueprintjs/core";
import { Omnibar } from "@blueprintjs/select";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { CommandSchema, decide, project, ROLES, type ActionEvent, type ActionRecord, type Command, type Role } from "../actions/model.ts";
import { ROLE_LABEL } from "../actions/labels.ts";
import { builtin } from "../connectors/types.ts";
import { Graph } from "../ontology/graph.ts";
import type { Finding, OntEdge, OntNode, Review } from "../ontology/types.ts";
import type { AppState } from "./state.ts";
import type { Neighbourhood } from "../ontology/reference.ts";
import type { Loaded } from "./ontology-tree.ts";
import { DECISION, IMPACT, LINK, TYPE, usd } from "./tokens.ts";

interface Ctx extends AppState { graph: Graph; loaded: Loaded; load: (ids: string[]) => Promise<void>; loadError: string | null; asOf: string; select: (id: string | null) => void; selected: string | null; review: (r: Review) => Promise<string | null>; statusOf: (id: string) => keyof typeof DECISION; activeAt: (f: Finding) => boolean; actions: Map<string, ActionRecord>; act: (c: Command) => Promise<string | null>; sync: () => Promise<string>; role: Role }
const AppCtx = createContext<Ctx | null>(null);
export const useApp = () => { const c = useContext(AppCtx); if (!c) throw new Error("Shell is missing"); return c; };
/** Offline work lives in this browser. Memory is the fallback when storage is blocked. */
const EVT = "tradegraph:store";
function browserStore<T>(key: string) {
  let memory: string | null = null;
  const get = () => { try { return localStorage.getItem(key) ?? memory; } catch { return memory; } };
  const read = (raw: string | null): T[] => { try { const v: unknown = JSON.parse(raw ?? "[]"); return Array.isArray(v) ? (v as T[]) : []; } catch { return []; } };
  return { get, read,
    set: (v: T[]) => { memory = JSON.stringify(v); try { localStorage.setItem(key, memory); } catch { /* blocked */ } dispatchEvent(new Event(EVT)); },
    subscribe: (f: () => void) => { addEventListener(EVT, f); addEventListener("storage", f); return () => { removeEventListener(EVT, f); removeEventListener("storage", f); }; } };
}
const reviewStore = browserStore<Review>("tradegraph.reviews"), eventStore = browserStore<ActionEvent>("tradegraph.actions");
const NAV = [["/changes", "git-commit", "변경 피드"], ["/ontology", "diagram-tree", "온톨로지"], ["/review", "inbox", "검토 큐"], ["/actions", "take-action", "조치"], ["/simulate", "fork", "가정해 보기"], ["/import", "import", "내 데이터"], ["/eval", "timeline-line-chart", "평가"], ["/systems", "data-connection", "데이터 연결"]] as const;

const replay = (offline: boolean, seeded: ActionEvent[], raw: string | null, logged: ActionEvent[]) => project(offline ? [...seeded, ...eventStore.read(raw)] : logged);
/** Runs commands through the server, or through the same rules in the browser when there is no server to write to. */
function useActionLog({ offline, actionEvents, findings }: AppState, graph: Graph, role: Role) {
  const [logged, setLogged] = useState(actionEvents), raw = useSyncExternalStore(eventStore.subscribe, eventStore.get, () => null);
  const actions = useMemo(() => replay(offline, actionEvents, raw, logged), [offline, actionEvents, raw, logged]);
  const post = async (body: unknown) => {
    const res = await fetch("/api/actions", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).catch(() => null), v = (await res?.json().catch(() => null)) as { error?: string | null; events?: ActionEvent[]; synced?: number } | null;
    if (v?.events) setLogged(v.events);
    return { synced: v?.synced ?? 0, error: v?.error ?? (res?.ok ? null : "처리하지 못했어요. 다시 시도해 주세요.") };
  };
  const act = async (c: Command) => {
    if (!offline) return (await post({ role, command: c })).error;
    const cmd = CommandSchema.safeParse(c); if (!cmd.success) return cmd.error.issues[0]!.message;
    // Read the store again: another tab may have changed it since the last render.
    const stored = eventStore.read(eventStore.get()), at = new Date().toISOString(), id = `a_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    const d = decide({ graph, findings, reviews: reviewStore.read(reviewStore.get()) }, [...actionEvents, ...stored], cmd.data, role, id, at);
    if (!d.ok) return d.error;
    const sent: ActionEvent[] = c.do === "APPROVE" ? [{ actionId: d.actionId, at, actor: "SYSTEM", kind: "DISPATCHED", connector: builtin.name, ref: `TG-${d.actionId.slice(-6).toUpperCase()}`, url: null }] : [];
    eventStore.set([...stored, ...(d.event ? [d.event] : []), ...sent]); return null;
  };
  const sync = async () => { const r = await post({ sync: true }); return r.error ?? (r.synced ? `${r.synced}건의 결과를 가져왔어요.` : "새로 끝난 업무가 없어요."); };
  return { actions, act, sync };
}

export function Shell({ state, children }: { state: AppState; children: React.ReactNode }) {
  const path = usePathname();
  // Public reference objects arrive one neighbourhood at a time and join the business graph here.
  const [extra, setExtra] = useState<{ nodes: Map<string, OntNode>; edges: Map<string, OntEdge>; loaded: Loaded }>({ nodes: new Map(), edges: new Map(), loaded: { ids: new Set(), totals: new Map() } }), [loadError, setLoadError] = useState<string | null>(null), asking = useRef(new Set<string>());
  const graph = useMemo(() => {
    const own = new Set(state.nodes.map((n) => n.id)), ownEdges = new Set(state.edges.map((e) => e.id));
    return new Graph([...state.nodes, ...[...extra.nodes.values()].filter((n) => !own.has(n.id))], [...state.edges, ...[...extra.edges.values()].filter((e) => !ownEdges.has(e.id))]);
  }, [state.nodes, state.edges, extra]);
  const load = useCallback(async (ids: string[]) => {
    const want = ids.filter((id) => !asking.current.has(id)); if (!want.length) return;
    for (const id of want) asking.current.add(id);
    const got = await Promise.all(want.map(async (id) => { try { const r = await fetch(`/api/ontology?id=${encodeURIComponent(id)}`); return r.ok ? { id, n: (await r.json()) as Neighbourhood } : { id, n: null }; } catch { return { id, n: null }; } }));
    for (const g of got) if (!g.n) asking.current.delete(g.id);
    setLoadError(got.some((g) => !g.n) ? "일부 관계를 불러오지 못했어요. 다시 펼쳐 주세요." : null);
    setExtra((old) => {
      const nodes = new Map(old.nodes), edges = new Map(old.edges), done = new Set(old.loaded.ids), totals = new Map(old.loaded.totals);
      for (const { id, n } of got) if (n) { for (const x of n.nodes) nodes.set(x.id, x); for (const x of n.edges) edges.set(x.id, x); done.add(id); totals.set(id, n.totals); }
      return { nodes, edges, loaded: { ids: done, totals } };
    });
  }, []);
  const [selected, select] = useState<string | null>(null), [asOf, setAsOf] = useState("2027-01-01"), [search, setSearch] = useState(false);
  const [saved, setSaved] = useState(state.reviews), local = useSyncExternalStore(reviewStore.subscribe, reviewStore.get, () => null);
  const reviews = useMemo(() => (state.offline ? reviewStore.read(local) : saved), [state.offline, local, saved]);
  useEffect(() => { const h = (e: KeyboardEvent) => { if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") { e.preventDefault(); setSearch((v) => !v); } }; addEventListener("keydown", h); return () => removeEventListener("keydown", h); }, []);
  const review = useCallback(async (r: Review) => {
    if (!state.offline) {
      const res = await fetch("/api/review", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(r) }).catch(() => null);
      if (!res?.ok) return "저장하지 못했어요. 다시 시도해 주세요.";
    }
    const add = (old: Review[]) => [...old.filter((x) => x.findingId !== r.findingId), r];
    if (state.offline) reviewStore.set(add(reviewStore.read(reviewStore.get()))); else setSaved(add);
    return null;
  }, [state.offline]);
  const [role, setRole] = useState<Role>("ANALYST"), { actions, act, sync } = useActionLog(state, graph, role);
  const ctx = useMemo<Ctx>(() => ({
    ...state, reviews, actions, act, sync, role, graph, loaded: extra.loaded, load, loadError, asOf, select, selected, review,
    statusOf: (id) => reviews.find((r) => r.findingId === id)?.decision ?? "OPEN",
    activeAt: (f) => {
      const c = state.changes.find((x) => x.id === f.changeId)!, m = c.tariffs.find((t) => t.id === f.measureId);
      return (m?.effective_from ?? c.effective_at ?? "9999") <= asOf;
    },
  }), [state, reviews, graph, asOf, selected, review, extra.loaded, load, loadError, actions, act, sync, role]);
  const items = useMemo(() => state.nodes.filter((n) => n.type !== "Country"), [state.nodes]);
  return (
    <HotkeysProvider><AppCtx.Provider value={ctx}>
      <div className="app">
        <Navbar className="top">
          <NavbarGroup><NavbarHeading><b>TradeGraph</b></NavbarHeading><Button size="small" icon="search" text="검색" endIcon={<kbd>⌘K</kbd>} onClick={() => setSearch(true)} /></NavbarGroup>
          <NavbarGroup align="right"><label className="asof">역할 <HTMLSelect value={role} onChange={(e) => setRole(e.target.value as Role)} aria-label="역할" options={ROLES.map((r) => ({ value: r, label: ROLE_LABEL[r] }))} /></label><label className="asof">기준일 <InputGroup size="small" type="date" value={asOf} onChange={(e) => e.target.value && setAsOf(e.target.value)} aria-label="기준일" /></label><Tooltip content="회사·제품·주문과 공급 변경은 모두 가상 데이터예요. 규정, 세번, 제재 목록은 공식 원문에서 받은 실제 데이터예요."><Tag className="sim" icon="lab-test">SIMULATED 데이터</Tag></Tooltip></NavbarGroup>
        </Navbar>
        <nav className="rail" aria-label="주 메뉴">{NAV.map(([href, icon, label]) => <Link key={href} href={href} className={path.startsWith(href) ? "on" : ""} aria-current={path.startsWith(href) ? "page" : undefined}><Icon icon={icon} size={18} /><span>{label}</span></Link>)}</nav>
        <main>{children}</main>
        {selected && graph.nodes.has(selected) && <Inspector node={graph.get(selected)} />}
        <footer><span>{state.offline ? "오프라인 모드" : "라이브 모드"}</span><span>객체 {Object.values(state.schema.counts).reduce((a, b) => a + b, 0).toLocaleString()}</span><span>관계 {state.schema.links.reduce((a, l) => a + l.count, 0).toLocaleString()}</span><span>규정 출처 확인일 {state.sources[0]?.retrievedAt}</span><span className="right">검토용 초안이며 법률·관세·수출통제 자문이 아니에요</span></footer>
      </div>
      <Omnibar<OntNode> isOpen={search} onClose={() => setSearch(false)} items={items} resetOnSelect inputProps={{ placeholder: "주문번호, 회사, 부품, 코드 검색" }}
        itemListPredicate={(q, all) => { const s = q.toLowerCase(); return s ? all.filter((n) => `${n.id} ${n.name}`.toLowerCase().includes(s)).slice(0, 12) : all.filter((n) => n.type === "Order").slice(0, 6); }}
        itemRenderer={(n, { handleClick, modifiers, handleFocus }) => <MenuItem key={n.id} icon={TYPE[n.type].icon} text={n.name} label={n.id} active={modifiers.active} onClick={handleClick} onFocus={handleFocus} roleStructure="listoption" />}
        noResults={<MenuItem disabled text="일치하는 객체가 없어요" />} onItemSelect={(n) => { select(n.id); setSearch(false); }} />
    </AppCtx.Provider></HotkeysProvider>
  );
}

const LABEL: Record<string, string> = { category: "분류", weight_kg: "무게 kg", copper_kg: "동 질량 kg", unit_cost_usd: "단가 USD", role: "역할", country: "국가", registration_no: "등록번호", address: "주소", ownership_status: "지분 정보", tier: "고객 등급", account_owner: "담당", direction: "구분", qty: "수량", unit_price_usd: "단가 USD", incoterm: "인코텀즈", ship_to: "도착국", ship_date: "선적일", transit_days: "운송일수", status: "상태", description: "설명", path: "상위 설명", level: "단계", title: "제목", published_at: "발행일", url: "원문", reasons: "통제 사유", special_controls: "특별 통제", reason: "사유", chart_column: "국가표 열", chart_note: "국가표 안내", name_en: "영문명", aliases: "다른 이름", authority: "기관", license_requirement: "허가 요건", license_policy: "심사 정책", federal_register_notice: "관보 인용", source_list_url: "공식 목록", general: "기본 세율", jurisdiction: "관할", heading: "조치 세번", rate: "세율", codes: "대상 코드 수", policy: "심사 방향", iso2: "코드", groups: "EAR 국가그룹", kind: "유형", effective_at: "시행일", list: "목록" };
function Inspector({ node }: { node: OntNode }) {
  const { graph, select, findings, sources } = useApp();
  const links = [...graph.from(node.id).map((e) => ({ e, o: e.to, d: "→" })), ...graph.to(node.id).map((e) => ({ e, o: e.from, d: "←" }))];
  const fs = findings.filter((f) => f.path.includes(node.id));
  const src = [...new Set(links.map((l) => l.e.sourceId).filter(Boolean))].map((id) => sources.find((s) => s.id === id)).filter((s) => !!s);
  return (
    <aside className="inspector" aria-label="객체 상세">
      <header><Icon icon={TYPE[node.type].icon} /><div><small>{TYPE[node.type].label}</small><h2>{node.name}</h2><code>{node.id}</code></div><Button variant="minimal" icon="cross" aria-label="닫기" onClick={() => select(null)} /></header>
      <div className="tags"><Tag minimal className={node.origin === "SIMULATED" ? "sim" : ""}>{node.origin === "SIMULATED" ? "가상" : "공개 자료"}</Tag>{node.systems.map((s) => <Tag minimal key={s} icon="link">{s}</Tag>)}</div>
      <Link className="bp6-button bp6-small explore" href={`/ontology?root=${encodeURIComponent(node.id)}`}><Icon icon="diagram-tree" size={12} />트리에서 보기</Link>
      <Tabs id="insp" key={node.id} defaultSelectedTabId="p">
        <Tab id="p" title="속성" panel={<HTMLTable compact striped className="wide"><tbody>{Object.entries(node.props).filter(([, v]) => v !== "").map(([k, v]) => <tr key={k}><th>{LABEL[k] ?? k}</th><td>{v === null ? <Tag minimal icon="help">값 없음</Tag> : Array.isArray(v) ? v.join(", ") || "없음" : typeof v === "number" ? (k === "rate" ? `${v * 100}%` : v.toLocaleString("en-US")) : /^https:\/\//.test(String(v)) ? <a href={String(v)} target="_blank" rel="noreferrer">열기</a> : String(v)}</td></tr>)}</tbody></HTMLTable>} />
        <Tab id="l" title={`링크 ${links.length}`} panel={<ul className="links">{links.slice(0, 60).map(({ e, o, d }) => <li key={e.id + d}><small>{d} {LINK[e.type]?.[d === "→" ? "out" : "in"] ?? e.type}{e.props.pct ? ` ${e.props.pct}%` : ""}{e.props.qty ? ` ×${e.props.qty}` : ""}{e.props.lead_time_days ? ` 납기 ${e.props.lead_time_days}일` : ""}{e.props.cut_pct ? ` −${e.props.cut_pct}%` : ""}</small><Obj id={o} /></li>)}</ul>} />
        <Tab id="s" title="근거" panel={<ul className="links">{src.map((s) => <li key={s.id}><SourceLink id={s.id} /></li>)}</ul>} />
        <Tab id="f" title={`발견 ${fs.length}`} panel={fs.length ? <ul className="links">{fs.map((f) => <li key={f.id}><KindTag f={f} /><p>{f.title}: {f.reason}</p></li>)}</ul> : <p className="muted">이 객체에 닿은 영향이 없어요.</p>} />
      </Tabs>
    </aside>
  );
}
export function Obj({ id }: { id: string }) {
  const { graph, select } = useApp(); const n = graph.nodes.get(id);
  return n ? <button type="button" className="obj" onClick={() => select(id)}><Icon icon={TYPE[n.type].icon} size={12} />{n.name}</button> : <code>{id}</code>;
}
export function SourceLink({ id }: { id: string }) {
  const { sources } = useApp(); const s = sources.find((x) => x.id === id);
  if (!s) return <code>{id}</code>;
  return <span>{s.url ? <a href={s.url} target="_blank" rel="noreferrer">{s.title}</a> : s.title} <small className="muted">확인일 {s.retrievedAt}</small></span>;
}
export const KindTag = ({ f }: { f: Finding }) => <Tag minimal intent={IMPACT[f.kind].intent} icon={IMPACT[f.kind].icon} className={IMPACT[f.kind].cls}>{IMPACT[f.kind].label}</Tag>;
export function StatusTag({ id }: { id: string }) { const { statusOf } = useApp(); const d = DECISION[statusOf(id)]; return <Tag minimal intent={d.intent}>{d.label}</Tag>; }
export function RuleChip({ code }: { code: string }) {
  const { rules } = useApp(); const r = rules.find((x) => x.code === code); if (!r) return null;
  const dev = r.author_type === "DEV_ASSUMPTION";
  return <Popover content={<div className="pop"><b>{r.statement}</b><p>{r.rationale}</p><p>{dev ? "개발자 가정. 실무자 확인 전이에요." : "공식 자료 근거."} 신뢰도 {r.confidence}</p>{r.source_ids.map((s) => <div key={s}><SourceLink id={s} /></div>)}</div>}><Tag minimal interactive className={dev ? "assume" : ""} icon={dev ? "lightbulb" : "book"}>{code}</Tag></Popover>;
}
export function Cite({ id, evidence }: { id: string; evidence?: string }) {
  const { findings, exclusions, sources, changes, rules } = useApp();
  const [kind, ...rest] = id.split(":"), key = rest.join(":");
  let label = key, body: React.ReactNode = null;
  if (kind === "S") { const s = sources.find((x) => x.id === key), q = changes.flatMap((c) => [...c.tariffs, ...c.controls]).filter((m) => m.source_id === key); label = "원문"; body = <><b><SourceLink id={key} /></b>{s?.note && <p>{s.note}</p>}{q.map((m) => <blockquote key={m.id}>{m.quote}</blockquote>)}</>; }
  if (kind === "F") { const f = findings.find((x) => x.id === key); label = f?.title ?? key; body = f && <><KindTag f={f} /><p>{f.reason}</p>{f.formula && <p>{f.formula} = {usd(f.estimateUsd!)} 추정</p>}</>; }
  if (kind === "X") { const [c, o] = rest; const x = exclusions.find((y) => y.changeId === c && y.orderId === o); label = `${o} 제외`; body = <p>{x?.reason}</p>; }
  if (kind === "R") { const r = rules.find((x) => x.code === key); body = <><b>{r?.statement}</b><p>{r?.rationale}</p></>; }
  if (kind === "E") { label = key; body = <p className="ev">{(evidence ?? key).slice(0, 500)}</p>; }
  return <Popover content={<div className="pop">{body}</div>}><Tag minimal interactive round intent="primary" className="cite">{label}</Tag></Popover>;
}
export const Empty = ({ title, text }: { title: string; text: string }) => <NonIdealState icon="search" title={title} description={text} className={Classes.TEXT_MUTED} />;
