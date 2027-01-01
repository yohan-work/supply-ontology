import { htmlToText } from "./http.ts";

/** Pure parsers for official datasets. Each one fails loudly when the source layout changes. */
export interface HtsRow { code: string; description: string; general: string; indent: number; parent: string | null; path: string }
export interface EccnEntry { code: string; title: string; reasons: string[]; columns: { column: string; scope: string }[]; special: string[] }
export interface ListedRow { id: string; list: string; kind: string; name: string; aliases: string[]; address: string; listedAt: string; endsAt: string; programs: string[]; notice: string; remarks: string; requirement: string; policy: string; url: string }
export interface FrDoc { number: string; title: string; citation: string; volume: number; start: number; end: number; date: string; effective: string | null; type: string; url: string; cfr: string[] }

/** The schedule nests by indent. Rows without a code are labels: they go into `path`, never into the hierarchy. */
export function parseHts(rows: { htsno: string; description: string; general: string | null; indent: string }[]): HtsRow[] {
  const out: HtsRow[] = []; let stack: { indent: number; code: string; text: string }[] = [];
  for (const r of rows) {
    const indent = Number(r.indent), text = htmlToText(r.description);
    stack = stack.filter((s) => s.indent < indent);
    if (r.htsno) out.push({ code: r.htsno, description: text, general: r.general ?? "", indent, parent: stack.findLast((s) => s.code)?.code ?? null, path: stack.map((s) => s.text.replace(/:$/, "")).join(" > ") });
    stack.push({ indent, code: r.htsno, text });
  }
  return out;
}

const cells = (row: string) => [...row.matchAll(/<T[DH][^>]*?(?:\/>|>[\s\S]*?<\/T[DH]>)/g)].map(([c]) => htmlToText(c));
const rowsOf = (xml: string) => [...xml.matchAll(/<TR[\s\S]*?<\/TR>/g)].map(([r]) => cells(r));

/** Commerce Control List entries with the Country Chart columns named in their licence requirement tables. */
export function parseCcl(xml: string): EccnEntry[] {
  const heads = [...xml.matchAll(/<FP-[12]>\s*<B>\s*(\d[A-E]\d{3})\b([\s\S]*?)<\/FP-[12]>/g)], out = new Map<string, EccnEntry>();
  heads.forEach((h, i) => {
    const body = xml.slice(h.index + h[0].length, heads[i + 1]?.index), end = body.search(/Reporting Requirements|List[- ]Based License Exceptions/i), req = end < 0 ? body : body.slice(0, end);
    const reasons = /Reason for Control:\s*(?:<\/I>)?([\s\S]*?)<\/(?:FP|P)/.exec(req), columns: EccnEntry["columns"] = [], special: string[] = [];
    for (const [table] of req.matchAll(/<TABLE[\s\S]*?<\/TABLE>/g)) for (const [scope = "", chart = ""] of rowsOf(table)) {
      const found = [...chart.matchAll(/\b([A-Z]{2}) ?Column ?(\d)/g)].map((m) => `${m[1]} ${m[2]}`);
      for (const column of found) if (!columns.some((c) => c.column === column && c.scope === scope)) columns.push({ column, scope });
      if (!found.length && scope && chart && !/^Control\(s\)|^Country Chart/i.test(scope)) special.push(`${scope}: ${chart}`);
    }
    const title = htmlToText(h[2]!).replace(/\s*\(see List of Items? Controlled\)\.?/i, "").trim();
    if (!out.has(h[1]!)) out.set(h[1]!, { code: h[1]!, title, reasons: [...new Set(htmlToText(reasons?.[1] ?? "").match(/\b[A-Z]{2}\b/g) ?? [])], columns, special });
  });
  if (out.size < 500) throw new Error(`CCL layout changed: ${out.size} entries`);
  return [...out.values()].sort((a, b) => a.code.localeCompare(b.code));
}

/** Supplement No. 1 to part 738: { country: ["NS 1", ...] }. Countries whose row is prose keep an empty list and a note. */
export function parseChart(xml: string): { country: string; columns: string[]; note: string }[] {
  const out: { country: string; columns: string[]; note: string }[] = []; let heads: string[] = [];
  for (const row of rowsOf(xml)) {
    if (row.filter((c) => /^[A-Z]{2} \d$/.test(c)).length > 10) { heads = row; continue; }
    const country = (row[0] ?? "").replace(/(?:\s+\d+)+$/, "").trim();
    if (!heads.length || !country) continue;
    if (row.length > 10) out.push({ country, columns: heads.filter((_, i) => /^X/.test(row[i + (row.length - heads.length)] ?? "")).filter((h) => /\d$/.test(h)), note: "" });
    else if (row.length === 2) out.push({ country, columns: [], note: row[1]! });
  }
  if (out.length < 180) throw new Error(`Country Chart layout changed: ${out.length} rows`);
  return out;
}

export function parseCsl(rows: Record<string, string>[]): ListedRow[] {
  const split = (s = "") => s.split(";").map((x) => x.trim()).filter(Boolean);
  return rows.map((r) => ({ id: r._id!, list: r.source!, kind: r.type ?? "", name: r.name!, aliases: split(r.alt_names), address: r.addresses ?? "", listedAt: r.start_date ?? "", endsAt: r.end_date ?? "", programs: split(r.programs), notice: r.federal_register_notice ?? "", remarks: r.remarks ?? "", requirement: r.license_requirement ?? "", policy: r.license_policy ?? "", url: r.source_list_url ?? "" }));
}
/** Countries of every address. The list ends each address with an ISO code, or gives the code alone. */
export const addressCountries = (address: string) => [...new Set(address.split(";").map((a) => /(?:^|, )([A-Z]{2})$/.exec(a.trim())?.[1]).filter((x) => x !== undefined))];
export const linkedTo = (remarks: string) => [...remarks.matchAll(/Linked To:\s*((?:[^;()]|\([^()]*\))+)/g)].map((m) => m[1]!.trim());

/** Notices cite a page inside a document. A page shared by two documents counts only when one date matches the listing. */
export function citedDocs(notice: string, docs: Map<number, FrDoc[]>, listedAt: string): FrDoc[] {
  const hits = new Map<string, FrDoc>();
  for (const [, v, p] of notice.replace(/,/g, "").matchAll(/(\d+) ?F\.? ?R\.? ?(\d+)/g)) {
    let found = (docs.get(Number(v)) ?? []).filter((d) => d.start <= Number(p) && Number(p) <= d.end);
    if (found.length > 1) found = found.filter((d) => d.date === listedAt || d.effective === listedAt);
    if (found.length === 1) hits.set(found[0]!.number, found[0]!);
  }
  return [...hits.values()];
}
export function parseFr(json: { results?: Record<string, unknown>[] }): FrDoc[] {
  return (json.results ?? []).map((r) => ({ number: String(r.document_number), title: String(r.title), citation: String(r.citation ?? ""), volume: Number(r.volume), start: Number(r.start_page), end: Number(r.end_page), date: String(r.publication_date), effective: (r.effective_on as string | null) ?? null, type: String(r.type ?? ""), url: String(r.html_url),
    cfr: [...new Set(((r.cfr_references ?? []) as { title: number; part: string | null }[]).filter((c) => c.part).map((c) => `${c.title} CFR ${c.part}`))] }));
}
