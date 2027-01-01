import pg from "pg";
import type { OntEdge, OntNode, Source, Finding, Exclusion, Review } from "./types.ts";
import { Graph } from "./graph.ts";

const globalPool = globalThis as unknown as { tgPool?: pg.Pool };
export function pool(): pg.Pool {
  return (globalPool.tgPool ??= new pg.Pool({
    connectionString: process.env.DATABASE_URL ?? "postgres://tradegraph:tradegraph@127.0.0.1:5433/tradegraph", max: 5,
  }));
}

const DDL = `
CREATE TABLE IF NOT EXISTS objects (
  id text PRIMARY KEY, type text NOT NULL, name text NOT NULL, props jsonb NOT NULL, origin text NOT NULL,
  systems jsonb NOT NULL DEFAULT '[]', created_at timestamptz NOT NULL DEFAULT now(), updated_at timestamptz NOT NULL DEFAULT now());
CREATE INDEX IF NOT EXISTS objects_type ON objects(type);
CREATE TABLE IF NOT EXISTS edges (
  id text PRIMARY KEY, type text NOT NULL, from_id text NOT NULL REFERENCES objects(id) ON DELETE CASCADE,
  to_id text NOT NULL REFERENCES objects(id) ON DELETE CASCADE, props jsonb NOT NULL DEFAULT '{}',
  source_id text, valid_from date, valid_to date);
CREATE INDEX IF NOT EXISTS edges_from ON edges(from_id, type);
CREATE INDEX IF NOT EXISTS edges_to ON edges(to_id, type);
CREATE TABLE IF NOT EXISTS sources (id text PRIMARY KEY, doc jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS findings (id text PRIMARY KEY, change_id text NOT NULL, doc jsonb NOT NULL);
CREATE TABLE IF NOT EXISTS exclusions (change_id text NOT NULL, order_id text NOT NULL, doc jsonb NOT NULL, PRIMARY KEY(change_id, order_id));
CREATE TABLE IF NOT EXISTS reviews (
  finding_id text PRIMARY KEY, decision text NOT NULL, reason_code text, comment text NOT NULL DEFAULT '', decided_at timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS agent_runs (
  id bigserial PRIMARY KEY, kind text NOT NULL, input text NOT NULL, steps jsonb NOT NULL, output jsonb NOT NULL,
  tokens int NOT NULL, latency_ms int NOT NULL, guard_warnings int NOT NULL, created_at timestamptz NOT NULL DEFAULT now());
`;
export async function migrate() { await pool().query(DDL); }

/** Upserts only rows whose content differs, so re-running on the same input changes nothing. */
export async function saveObjects(nodes: OntNode[]): Promise<number> {
  let changed = 0;
  for (let i = 0; i < nodes.length; i += 2000) {
    const r = await pool().query(
      `INSERT INTO objects(id,type,name,props,origin,systems)
       SELECT id,type,name,props,origin,systems FROM jsonb_to_recordset($1::jsonb) AS x(id text,type text,name text,props jsonb,origin text,systems jsonb)
       ON CONFLICT (id) DO UPDATE SET type=excluded.type,name=excluded.name,props=excluded.props,origin=excluded.origin,systems=excluded.systems,updated_at=now()
       WHERE (objects.type,objects.name,objects.props,objects.origin,objects.systems) IS DISTINCT FROM (excluded.type,excluded.name,excluded.props,excluded.origin,excluded.systems)`,
      [JSON.stringify(nodes.slice(i, i + 2000))]);
    changed += r.rowCount ?? 0;
  }
  return changed;
}
export async function saveEdges(edges: OntEdge[]): Promise<number> {
  const r = await pool().query(
    `INSERT INTO edges(id,type,from_id,to_id,props,source_id,valid_from,valid_to)
     SELECT id,type,"from","to",props,"sourceId","validFrom","validTo" FROM jsonb_to_recordset($1::jsonb)
       AS x(id text,type text,"from" text,"to" text,props jsonb,"sourceId" text,"validFrom" date,"validTo" date)
     ON CONFLICT (id) DO UPDATE SET type=excluded.type,from_id=excluded.from_id,to_id=excluded.to_id,props=excluded.props,
       source_id=excluded.source_id,valid_from=excluded.valid_from,valid_to=excluded.valid_to
     WHERE (edges.type,edges.from_id,edges.to_id,edges.props,edges.source_id,edges.valid_from,edges.valid_to)
       IS DISTINCT FROM (excluded.type,excluded.from_id,excluded.to_id,excluded.props,excluded.source_id,excluded.valid_from,excluded.valid_to)`,
    [JSON.stringify(edges)]);
  return r.rowCount ?? 0;
}
export async function saveSources(sources: Source[]) {
  for (const s of sources) await pool().query(
    "INSERT INTO sources VALUES($1,$2) ON CONFLICT(id) DO UPDATE SET doc=excluded.doc", [s.id, s]);
}
/** Loads the business graph. Bulk reference rows (full HTS, full CSL) stay in SQL. */
export async function loadGraph(): Promise<Graph> {
  const n = await pool().query(
    `SELECT id,type,name,props,origin,systems FROM objects o WHERE type NOT IN ('HSCode','ListedParty')
      OR EXISTS (SELECT 1 FROM edges e WHERE e.to_id=o.id OR e.from_id=o.id) ORDER BY id`);
  const e = await pool().query(
    `SELECT id,type,from_id "from",to_id "to",props,source_id "sourceId",valid_from::text "validFrom",valid_to::text "validTo" FROM edges ORDER BY id`);
  return new Graph(n.rows, e.rows);
}
export async function traverseSql(start: string, types: string[], dir: "out" | "in", depth: number, asOf?: string) {
  const [a, b] = dir === "out" ? ["from_id", "to_id"] : ["to_id", "from_id"];
  const r = await pool().query(
    `WITH RECURSIVE walk(id, depth, path) AS (
       SELECT $1::text, 0, ARRAY[$1::text]
       UNION ALL
       SELECT e.${b}, w.depth+1, w.path || e.${b} FROM walk w JOIN edges e ON e.${a}=w.id
       WHERE w.depth < $3 AND e.type = ANY($2) AND NOT e.${b} = ANY(w.path)
         AND ($4::date IS NULL OR ((e.valid_from IS NULL OR e.valid_from <= $4::date) AND (e.valid_to IS NULL OR $4::date < e.valid_to))))
     SELECT id, min(depth)::int depth FROM walk GROUP BY id ORDER BY 2,1`, [start, types, depth, asOf ?? null]);
  return r.rows as { id: string; depth: number }[];
}
export async function saveImpact(changeId: string, findings: Finding[], exclusions: Exclusion[]) {
  const c = await pool().connect();
  try {
    await c.query("BEGIN");
    await c.query("DELETE FROM findings WHERE change_id=$1", [changeId]);
    await c.query("DELETE FROM exclusions WHERE change_id=$1", [changeId]);
    for (const f of findings) await c.query("INSERT INTO findings VALUES($1,$2,$3)", [f.id, changeId, f]);
    for (const x of exclusions) await c.query("INSERT INTO exclusions VALUES($1,$2,$3)", [changeId, x.orderId, x]);
    await c.query("COMMIT");
  } catch (err) { await c.query("ROLLBACK"); throw err; } finally { c.release(); }
}
export async function saveReview(r: Review) {
  await pool().query(
    `INSERT INTO reviews(finding_id,decision,reason_code,comment) VALUES($1,$2,$3,$4)
     ON CONFLICT(finding_id) DO UPDATE SET decision=excluded.decision,reason_code=excluded.reason_code,comment=excluded.comment,decided_at=now()`,
    [r.findingId, r.decision, r.reasonCode, r.comment]);
}
export async function listReviews(): Promise<Review[]> {
  const r = await pool().query(`SELECT finding_id "findingId",decision,reason_code "reasonCode",comment FROM reviews`);
  return r.rows;
}
