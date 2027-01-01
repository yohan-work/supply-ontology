import type { RuleBook } from "../rules/rules.ts";

const SUFFIX = /\b(co|ltd|limited|inc|incorporated|corp|corporation|llc|gmbh|ag|bv|nv|spa|sa|kk|pte|sdn|bhd|jsc|ooo|plc|company|youxian|gongsi)\b/g;
const memo = new Map<string, string>();
export function normalize(name: string): string {
  const hit = memo.get(name); if (hit !== undefined) return hit;
  const v = normalizeRaw(name); if (memo.size < 100_000) memo.set(name, v);
  return v;
}
function normalizeRaw(name: string): string {
  return name.normalize("NFKD").replace(/\p{M}/gu, "").toLowerCase().replace(/&/g, " and ")
    .replace(/\b([a-z])\.(?=[a-z]\b)/g, "$1").replace(/[^\p{L}\p{N}]+/gu, " ").replace(SUFFIX, " ").replace(/\s+/g, " ").trim();
}
export function jaro(a: string, b: string): number {
  if (a === b) return 1;
  if (!a.length || !b.length) return 0;
  const w = Math.max(0, Math.floor(Math.max(a.length, b.length) / 2) - 1);
  const ua = new Array<boolean>(a.length).fill(false), ub = new Array<boolean>(b.length).fill(false);
  let m = 0;
  for (let i = 0; i < a.length; i++) for (let j = Math.max(0, i - w); j < Math.min(b.length, i + w + 1); j++)
    if (!ub[j] && a[i] === b[j]) { ua[i] = ub[j] = true; m++; break; }
  if (!m) return 0;
  const sa = [...a].filter((_, i) => ua[i]), sb = [...b].filter((_, i) => ub[i]);
  const t = sa.filter((c, i) => c !== sb[i]).length / 2;
  const j = (m / a.length + m / b.length + (m - t) / m) / 3;
  let p = 0; while (p < 4 && a[p] && a[p] === b[p]) p++;
  return j + p * 0.1 * (1 - j);
}
/** Soft token overlap. Common words weigh less (R-SCR-COMMON). */
export function tokenSim(a: string, b: string, common: Set<string>, weight: number): number {
  const ta = [...new Set(a.split(" "))], tb = [...new Set(b.split(" "))];
  const w = (t: string) => (common.has(t) ? weight : 1);
  const best = (t: string, o: string[]) => Math.max(0, ...o.map((x) => { const s = jaro(t, x); return s >= 0.88 ? s : 0; }));
  const sum = (x: string[], y: string[]) => x.reduce((s, t) => s + w(t) * best(t, y), 0);
  const total = ta.reduce((s, t) => s + w(t), 0) + tb.reduce((s, t) => s + w(t), 0);
  return total ? (sum(ta, tb) + sum(tb, ta)) / total : 0;
}
export interface Party { name: string; aliases?: string[]; address?: string; country?: string }
export type Band = "HIGH" | "REVIEW" | "NONE";

const params = new WeakMap<RuleBook, { common: Set<string>; cw: number }>();
export function screen(a: Party, listed: Party, rules: RuleBook): { score: number; band: Band } {
  let p = params.get(rules);
  if (!p) params.set(rules, (p = { common: new Set(rules.strings("R-SCR-COMMON", "words")), cw: rules.num("R-SCR-COMMON", "weight") }));
  const { common, cw } = p;
  const sim = (x: string, y: string) => {
    const nx = normalize(x), ny = normalize(y);
    const sx = nx.replace(/ /g, ""), sy = ny.replace(/ /g, "");
    if (sx === sy) return 1;
    const tok = tokenSim(nx, ny, common, cw);
    // Whole-string similarity alone is unsafe when only generic words overlap.
    const whole = jaro(sx, sy);
    return Math.max(tok, tok > 0.5 || whole > 0.94 ? whole : 0);
  };
  const name = sim(a.name, listed.name);
  const alias = Math.max(name, ...(listed.aliases ?? []).map((x) => sim(a.name, x)));
  const parts: [number, number][] = [[0.5, name], [0.2, alias]];
  if (a.address && listed.address) parts.push([0.2, tokenSim(normalize(a.address), normalize(listed.address), new Set(), 1)]);
  const sameCountry = a.country && listed.country ? a.country === listed.country : null;
  if (sameCountry !== null) parts.push([0.1, sameCountry ? 1 : 0]);
  let score = parts.reduce((s, [w, v]) => s + w * v, 0) / parts.reduce((s, [w]) => s + w, 0);
  if (sameCountry === false) score = Math.min(score, rules.num("R-SCR-ADDR", "cap"));
  return { score, band: score >= 0.92 ? "HIGH" : score >= 0.8 ? "REVIEW" : "NONE" };
}
