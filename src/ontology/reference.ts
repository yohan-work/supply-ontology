/** Reads the public reference layer one neighbourhood at a time. It is too large to send to the browser whole. */
import { existsSync, readFileSync } from "node:fs";
import { gunzipSync, gzipSync } from "node:zlib";
import { pool } from "./db.ts";
import { Graph } from "./graph.ts";
import type { OntEdge, OntNode } from "./types.ts";

export const LINK_LIMIT = 40, LIST_LIMIT = 50;
export interface Neighbourhood { nodes: OntNode[]; edges: OntEdge[]; totals: Record<string, number> }
export interface SchemaLink { from: OntNode["type"]; to: OntNode["type"]; types: string[]; count: number }
export interface Schema { counts: Partial<Record<OntNode["type"], number>>; links: SchemaLink[] }
export const FILE = "fixtures/public_graph.json.gz";
export const pack = (g: { nodes: OntNode[]; edges: OntEdge[] }) => gzipSync(JSON.stringify(g), { level: 9 });
export const unpack = (): { nodes: OntNode[]; edges: OntEdge[] } => (existsSync(FILE) ? JSON.parse(gunzipSync(readFileSync(FILE)).toString()) : { nodes: [], edges: [] });

export interface Reference {
  around(id: string): Promise<Neighbourhood | null>;
  find(q: string, types: string[]): Promise<OntNode[]>;
}
const matches = (n: OntNode, q: string) => `${n.id} ${n.name} ${String(n.props.description ?? "")} ${String(n.props.title ?? "")} ${String(n.props.name_en ?? "")}`.toLowerCase().includes(q);

/** Offline: business graph plus the committed reference file. */
export function memoryReference(core: { nodes: OntNode[]; edges: OntEdge[] }, ref: { nodes: OntNode[]; edges: OntEdge[] }): Reference & { graph: Graph } {
  const own = new Set(core.nodes.map((n) => n.id));
  const graph = new Graph([...core.nodes, ...ref.nodes.filter((n) => !own.has(n.id))], [...core.edges, ...ref.edges]);
  const sorted = [...graph.nodes.values()].sort((a, b) => (a.id < b.id ? -1 : 1));
  return { graph,
    around: async (id) => {
      const self = graph.nodes.get(id); if (!self) return null;
      const totals: Record<string, number> = {}, edges: OntEdge[] = [];
      for (const [dir, list] of [["out", graph.from(id)], ["in", graph.to(id)]] as const) for (const e of [...list].sort((a, b) => (a.id < b.id ? -1 : 1))) {
        const k = `${dir}:${e.type}`; totals[k] = (totals[k] ?? 0) + 1; if (totals[k]! <= LINK_LIMIT) edges.push(e);
      }
      return { nodes: [...new Set([id, ...edges.flatMap((e) => [e.from, e.to])])].map((x) => graph.get(x)), edges, totals };
    },
    find: async (q, types) => { const s = q.trim().toLowerCase(), seen: Record<string, number> = {}; return sorted.filter((n) => types.includes(n.type) && (!s || matches(n, s)) && (seen[n.type] = (seen[n.type] ?? 0) + 1) <= LIST_LIMIT); },
  };
}

export const sqlReference: Reference = {
  async around(id) {
    const e = await pool().query(
      `SELECT * FROM (SELECT d.dir, e.id, e.type, e.from_id "from", e.to_id "to", e.props, e.source_id "sourceId", e.valid_from::text "validFrom", e.valid_to::text "validTo",
         row_number() OVER (PARTITION BY d.dir, e.type ORDER BY e.id COLLATE "C") rn, count(*) OVER (PARTITION BY d.dir, e.type)::int total
       FROM (VALUES ('out'),('in')) d(dir) JOIN edges e ON (d.dir='out' AND e.from_id=$1) OR (d.dir='in' AND e.to_id=$1)) x WHERE rn <= $2`, [id, LINK_LIMIT]);
    const totals: Record<string, number> = {}; for (const r of e.rows) totals[`${r.dir}:${r.type}`] = r.total;
    const edges = [...new Map(e.rows.map((r) => [r.id, { id: r.id, type: r.type, from: r.from, to: r.to, props: r.props, sourceId: r.sourceId, validFrom: r.validFrom, validTo: r.validTo } satisfies OntEdge])).values()];
    const n = await pool().query("SELECT id,type,name,props,origin,systems FROM objects WHERE id = ANY($1)", [[id, ...edges.flatMap((x) => [x.from, x.to])]]);
    return n.rows.some((x) => x.id === id) ? { nodes: n.rows, edges, totals } : null;
  },
  async find(q, types) {
    const s = q.trim();
    const r = await pool().query(
      `SELECT id,type,name,props,origin,systems FROM (SELECT *, row_number() OVER (PARTITION BY type ORDER BY id COLLATE "C") rn FROM objects
        WHERE type = ANY($1) AND ($2 = '' OR position(lower($2) in lower(concat_ws(' ', id, name, props->>'description', props->>'title', props->>'name_en'))) > 0)) x WHERE rn <= $3 ORDER BY id COLLATE "C"`, [types, s, LIST_LIMIT]);
    return r.rows;
  },
};
export async function sqlSchema(): Promise<Schema> {
  const [n, e] = await Promise.all([pool().query("SELECT type, count(*)::int c FROM objects GROUP BY 1 ORDER BY 1"),
    pool().query(`SELECT a.type "from", b.type "to", e.type, count(*)::int c FROM edges e JOIN objects a ON a.id=e.from_id JOIN objects b ON b.id=e.to_id GROUP BY 1,2,3 ORDER BY 1,2,3`)]);
  return { counts: Object.fromEntries(n.rows.map((r) => [r.type, r.c])), links: mergeLinks(e.rows) };
}
export function schemaOf(g: Graph): Schema {
  const counts: Schema["counts"] = {}, raw = new Map<string, { from: OntNode["type"]; to: OntNode["type"]; type: string; c: number }>();
  for (const n of g.nodes.values()) counts[n.type] = (counts[n.type] ?? 0) + 1;
  for (const e of g.edges) { const from = g.get(e.from).type, to = g.get(e.to).type, k = `${from}>${to}>${e.type}`, x = raw.get(k) ?? { from, to, type: e.type, c: 0 }; x.c++; raw.set(k, x); }
  return { counts, links: mergeLinks([...raw.values()]) };
}
function mergeLinks(rows: { from: OntNode["type"]; to: OntNode["type"]; type: string; c: number }[]): SchemaLink[] {
  const m = new Map<string, SchemaLink>();
  for (const r of rows) { const k = `${r.from}>${r.to}`, l = m.get(k) ?? { from: r.from, to: r.to, types: [], count: 0 }; l.types.push(r.type); l.count += r.c; m.set(k, l); }
  return [...m.values()];
}
