import type { Graph } from "../ontology/graph.ts";
import type { OntNode } from "../ontology/types.ts";

export const GROUP_LIMIT = 8;
const COL = { object: 236, group: 172 }, ROW = 62;
export interface TreeItem {
  key: string; parent: string | null; kind: "object" | "group" | "rest"; x: number; y: number;
  id: string; open: boolean; count: number; link?: { type: string; dir: "out" | "in" }; pct?: number;
}
interface Group { type: string; dir: "out" | "in"; members: { id: string; pct?: number }[] }

/** Direct links of an object grouped by relation and direction. `skip` is the object we came from. */
export function linkGroups(g: Graph, id: string, asOf: string, skip: Set<string>): Group[] {
  const groups = new Map<string, Group>();
  const add = (type: string, dir: "out" | "in", other: string, pct: unknown) => {
    if (skip.has(other)) return;
    const k = `${dir}:${type}`, x = groups.get(k) ?? { type, dir, members: [] };
    groups.set(k, x); x.members.push({ id: other, ...(typeof pct === "number" ? { pct } : {}) });
  };
  for (const e of g.from(id, undefined, asOf)) add(e.type, "out", e.to, e.props.pct);
  for (const e of g.to(id, undefined, asOf)) add(e.type, "in", e.from, e.props.pct);
  return [...groups.values()];
}
const groupKey = (parent: string, x: Group) => `${parent}/${x.dir}:${x.type}`;

/** Opens the root's relations and follows ownership to the top, the chain most often asked about. */
export function initialOpen(g: Graph, root: string, asOf: string): Set<string> {
  const open = new Set([root]);
  const climb = (key: string, id: string, skip: Set<string>) => {
    for (const x of linkGroups(g, id, asOf, skip)) {
      if (x.type !== "OWNED_BY" || x.dir !== "out") continue;
      const k = groupKey(key, x); open.add(key).add(k);
      for (const m of x.members) climb(`${k}/${m.id}`, m.id, new Set([...skip, id]));
    }
  };
  for (const x of linkGroups(g, root, asOf, new Set())) {
    const k = groupKey(root, x);
    if (x.members.length <= GROUP_LIMIT) open.add(k);
    if (x.type === "END_USER" && x.dir === "out") for (const m of x.members) climb(`${k}/${m.id}`, m.id, new Set([root]));
  }
  if (g.get(root).type === "Company") climb(root, root, new Set());
  return open;
}

/** Tidy left-to-right tree: leaves take one row each and parents sit midway between their children. */
export function buildTree(g: Graph, root: string, open: Set<string>, asOf: string): TreeItem[] {
  const items: TreeItem[] = []; let row = 0;
  const place = (item: TreeItem, kids: () => number[]): number => {
    items.push(item);
    const ys = item.open ? kids() : [];
    return (item.y = ys.length ? (ys[0]! + ys.at(-1)!) / 2 : row++ * ROW);
  };
  const object = (id: string, key: string, parent: string | null, x: number, ancestors: Set<string>, pct?: number): number => {
    const groups = linkGroups(g, id, asOf, ancestors);
    const item: TreeItem = { key, parent, kind: "object", id, x, y: 0, open: open.has(key) && groups.length > 0, count: groups.length, ...(pct === undefined ? {} : { pct }) };
    const next = new Set([...ancestors, id]);
    return place(item, () => groups.map((v) => {
      const k = groupKey(key, v), all = open.has(`${k}#all`), shown = all ? v.members : v.members.slice(0, GROUP_LIMIT), rest = v.members.length - shown.length;
      return place({ key: k, parent: key, kind: "group", id, x: x + COL.object, y: 0, open: open.has(k), count: v.members.length, link: { type: v.type, dir: v.dir } }, () => {
        const ys = shown.map((m) => object(m.id, `${k}/${m.id}`, k, x + COL.object + COL.group, next, m.pct));
        if (rest) ys.push(place({ key: `${k}#all`, parent: k, kind: "rest", id, x: x + COL.object + COL.group, y: 0, open: false, count: rest }, () => []));
        return ys;
      });
    }));
  };
  object(root, root, null, 0, new Set());
  return items;
}

export interface SchemaLink { from: OntNode["type"]; to: OntNode["type"]; types: string[]; count: number }
/** Object types with counts, and the relations that exist between them. */
export function schemaOf(g: Graph): { counts: Map<OntNode["type"], number>; links: SchemaLink[] } {
  const counts = new Map<OntNode["type"], number>(), links = new Map<string, SchemaLink>();
  for (const n of g.nodes.values()) counts.set(n.type, (counts.get(n.type) ?? 0) + 1);
  for (const e of g.edges) {
    const from = g.get(e.from).type, to = g.get(e.to).type, k = `${from}>${to}`, l = links.get(k) ?? { from, to, types: [], count: 0 };
    links.set(k, l); l.count++; if (!l.types.includes(e.type)) l.types.push(e.type);
  }
  return { counts, links: [...links.values()] };
}
