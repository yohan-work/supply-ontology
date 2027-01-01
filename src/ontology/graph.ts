import type { OntEdge, OntNode } from "./types.ts";

/** In-memory view of the ontology. The impact engine is a pure function of this graph. */
export class Graph {
  readonly nodes = new Map<string, OntNode>();
  private out = new Map<string, OntEdge[]>();
  private inc = new Map<string, OntEdge[]>();
  readonly edges: OntEdge[];

  constructor(nodes: OntNode[], edges: OntEdge[]) {
    this.edges = edges;
    for (const n of nodes) this.nodes.set(n.id, n);
    for (const e of edges) {
      (this.out.get(e.from) ?? this.out.set(e.from, []).get(e.from)!).push(e);
      (this.inc.get(e.to) ?? this.inc.set(e.to, []).get(e.to)!).push(e);
    }
  }
  get(id: string): OntNode {
    const n = this.nodes.get(id);
    if (!n) throw new Error(`Unknown node ${id}`);
    return n;
  }
  ofType(type: OntNode["type"]): OntNode[] {
    return [...this.nodes.values()].filter((n) => n.type === type).sort((a, b) => a.id.localeCompare(b.id));
  }
  from(id: string, type?: string, asOf?: string): OntEdge[] {
    return (this.out.get(id) ?? []).filter((e) => (!type || e.type === type) && activeAt(e, asOf));
  }
  to(id: string, type?: string, asOf?: string): OntEdge[] {
    return (this.inc.get(id) ?? []).filter((e) => (!type || e.type === type) && activeAt(e, asOf));
  }
  one(id: string, type: string): string | null {
    return this.from(id, type)[0]?.to ?? null;
  }
  /** Breadth-first walk with cycle protection. */
  traverse(start: string, types: string[], dir: "out" | "in", maxDepth: number, asOf?: string) {
    const seen = new Map<string, number>([[start, 0]]);
    const used: OntEdge[] = [];
    let frontier = [start];
    for (let d = 1; d <= maxDepth && frontier.length; d++) {
      const next: string[] = [];
      for (const id of frontier) {
        for (const e of dir === "out" ? this.from(id, undefined, asOf) : this.to(id, undefined, asOf)) {
          if (!types.includes(e.type)) continue;
          used.push(e);
          const other = dir === "out" ? e.to : e.from;
          if (!seen.has(other)) { seen.set(other, d); next.push(other); }
        }
      }
      frontier = next;
    }
    return { nodes: [...seen].map(([id, depth]) => ({ id, depth })), edges: used };
  }
  /** Every BOM path from an item down to descendants accepted by `match`. */
  bomPaths(root: string, match: (n: OntNode) => boolean): string[][] {
    const hits: string[][] = [];
    const walk = (id: string, path: string[]) => {
      for (const e of this.from(id, "CONTAINS")) {
        if (path.includes(e.to)) continue;
        const p = [...path, e.to];
        if (match(this.get(e.to))) hits.push(p);
        walk(e.to, p);
      }
    };
    walk(root, [root]);
    return hits;
  }
}

/** valid_to is exclusive. */
export function activeAt(e: { validFrom: string | null; validTo: string | null }, asOf?: string): boolean {
  if (!asOf) return true;
  return (!e.validFrom || e.validFrom <= asOf) && (!e.validTo || asOf < e.validTo);
}
