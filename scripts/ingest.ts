/** fetch -> normalize -> fixtures/staged. Usage: pnpm ingest [reg|hts|csl|ear|frdocs|fr] (default: all, in parallel). */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { download, htmlToText, sha256 } from "../src/ingest/http.ts";
import { parseCcl, parseChart, parseCsl, parseFr, parseHts } from "../src/ingest/public.ts";
import { parseCsv } from "../src/ontology/csv.ts";
import type { Source } from "../src/ontology/types.ts";

const day = new Date().toISOString().slice(0, 10);
const raw = (src: string, file: string) => `data/raw/${src}/${day}/${file}`;
const report: string[] = [];
mkdirSync("data/staged", { recursive: true });
mkdirSync("reports", { recursive: true });

const between = (t: string, a: string, b: string) => {
  const i = t.lastIndexOf(a); if (i < 0) throw new Error(`Anchor not found: ${a}`);
  const j = t.indexOf(b, i); return t.slice(i, j < 0 ? undefined : j).trim();
};
const WH = "https://www.whitehouse.gov";
const ECFR = "https://www.ecfr.gov/api/versioner/v1/full/2026-12-30/title-15.xml";
type Spec = Omit<Source, "retrievedAt" | "contentHash" | "file"> & { ext: string; fetchUrl?: string; text: (b: Buffer, f: string) => string };
const pdf = (_: Buffer, f: string) => execFileSync("pdftotext", ["-layout", f, "-"], { maxBuffer: 1e8 }).toString();

const specs: Spec[] = [
  { id: "src_proc_2026_12", title: "Further Strengthening Actions Taken to Adjust Imports of Copper into the United States (2026-12-30)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "html",
    url: `${WH}/presidential-actions/2026/12/further-strengthening-actions-taken-to-adjust-imports-of-copper-into-the-united-states/`,
    text: (b) => between(htmlToText(b.toString()), "do hereby proclaim as follows", "IN WITNESS WHEREOF") },
  { id: "src_annex_2026_12", title: "Annex: HTSUS 9903.82.27 refined copper (2026-12-30)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "pdf",
    url: `${WH}/wp-content/uploads/2026/12/2026Copper232.prc_.ANNEX_.pdf`, text: (b, f) => pdf(b, f).replace(/\s+/g, " ").trim() },
  { id: "src_proc_11021", title: "Strengthening Actions Taken to Adjust Imports of Aluminum, Steel, and Copper (2026-04-02)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "html",
    url: `${WH}/presidential-actions/2026/04/strengthening-actions-taken-to-adjust-imports-of-aluminum-steel-and-copper-into-the-united-states/`,
    text: (b) => between(htmlToText(b.toString()), "do hereby proclaim as follows", "IN WITNESS WHEREOF") },
  { id: "src_annex_11021", title: "Metals Annexes I-A, I-B, IV: HTSUS note 16 (2026-04)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "pdf",
    url: `${WH}/wp-content/uploads/2026/04/Metals-ANNEXES-I-A-I-B-II-III-IV.pdf`,
    text: (b, f) => between(pdf(b, f).replace(/\s+/g, " "), "Annex IV A. Effective", "Heading 9903.82.06 applies") },
  { id: "src_ear_742_6", title: "15 CFR 742.6 Regional stability (eCFR 2026-12-30)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "xml",
    url: "https://www.ecfr.gov/current/title-15/section-742.6", fetchUrl: `${ECFR}?part=742&section=742.6`, text: (b) => htmlToText(b.toString()) },
  { id: "src_ear_744_23", title: "15 CFR 744.23 Advanced computing end use controls (eCFR 2026-12-30)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "xml",
    url: "https://www.ecfr.gov/current/title-15/section-744.23", fetchUrl: `${ECFR}?part=744&section=744.23`, text: (b) => htmlToText(b.toString()) },
  { id: "src_bis_ifr", title: "Addressing Remote Access to Advanced Semiconductors, 91 FR 74970 (2026-11-19)", tier: 1, kind: "REGULATION_TEXT", note: "", ext: "txt",
    url: "https://www.federalregister.gov/documents/2026/11/19/2026-23529/addressing-remote-access-to-advanced-semiconductors",
    fetchUrl: "https://www.federalregister.gov/documents/full_text/text/2026/11/19/2026-23529.txt", text: (b) => htmlToText(b.toString()) },
  { id: "src_s6088", title: "S. 6088 Export Controls Modernization Act of 2026 (Enrolled Bill)", tier: 1, kind: "REGULATION_TEXT", note: "통과본 원문. 발효 사실과 Public Law 번호는 1차 출처에서 확인하지 못함.", ext: "htm",
    url: "https://www.govinfo.gov/content/pkg/BILLS-119s6088enr/html/BILLS-119s6088enr.htm", text: (b) => htmlToText(b.toString()).slice(0, 40_000) },
  { id: "src_ofac_401", title: "OFAC FAQ 401: 50 Percent Rule, indirect ownership", tier: 1, kind: "GUIDANCE", note: "", ext: "html",
    url: "https://ofac.treasury.gov/faqs/401", text: (b) => between(htmlToText(b.toString()), "OFAC\u2019s 50 Percent Rule states that", "Date Released") },
];

async function reg() {
  const out: Source[] = [];
  await Promise.all(specs.map(async (s) => {
    const file = raw(s.id, `doc.${s.ext}`);
    const { bytes, hash } = await download(s.fetchUrl ?? s.url, file);
    const text = s.text(bytes, file);
    if (text.length < 200) throw new Error(`${s.id}: extracted text is too short`);
    writeFileSync(`fixtures/sources/${s.id}.txt`, text + "\n");
    out.push({ id: s.id, title: s.title, url: s.url, tier: s.tier, kind: s.kind, note: s.note, retrievedAt: day, contentHash: hash, file: `fixtures/sources/${s.id}.txt` });
  }));
  const cg = await download(`${ECFR}?part=740`, raw("country_groups", "part740.xml"));
  const groups = countryGroups(cg.bytes.toString());
  writeFileSync("fixtures/staged/country_groups.json", JSON.stringify(groups, null, 1) + "\n");
  out.push({ id: "src_country_groups", title: "EAR Supplement No. 1 to Part 740: Country Groups (eCFR 2026-12-30)", url: "https://www.ecfr.gov/current/title-15/part-740", tier: 1, kind: "REGULATION_TEXT", note: "", retrievedAt: day, contentHash: cg.hash, file: "fixtures/staged/country_groups.json" });
  report.push(`- reg: ${specs.length} documents, ${Object.keys(groups).length} countries with groups`);
  return out;
}
/** Parses the group A and group D tables into { country: ["A:1", ...] }. */
function countryGroups(xml: string) {
  const g: Record<string, string[]> = {};
  for (const [table] of xml.matchAll(/<TABLE[\s\S]*?<\/TABLE>/g)) {
    const rows = [...table.matchAll(/<TR[\s\S]*?<\/TR>/g)].map(([r]) => [...r.matchAll(/<T[DH][^>]*?(?:\/>|>[\s\S]*?<\/T[DH]>)/g)].map(([c]) => htmlToText(c)));
    const heads = (rows[0] ?? []).map((h) => /\[([AD]): ?(\d)\]/.exec(h)).map((m) => m && `${m[1]}:${m[2]}`);
    if (!heads.some(Boolean)) continue;
    for (const r of rows.slice(1)) r.forEach((c, i) => {
      const name = (r[0] ?? "").replace(/\s*\d+$/, "").trim();
      if (heads[i] && /^X/.test(c) && name) (g[name] ??= []).push(heads[i]!);
    });
  }
  if (!g["China (PRC)"]?.includes("D:5")) throw new Error("Country group table layout changed");
  return Object.fromEntries(Object.entries(g).sort());
}

async function hts(): Promise<Source[]> {
  const all = await Promise.all([["0101", "4999", "a"], ["5001", "9999", "b"]].map(async ([a, b, n]) => {
    const { bytes, hash } = await download(`https://hts.usitc.gov/reststop/exportList?from=${a}&to=${b}&format=JSON&styles=false`, raw("hts", `part_${n}.json`));
    return { hash, rows: parseHts(JSON.parse(bytes.toString())) };
  }));
  const rows = all.flatMap((a) => a.rows);
  if (rows.length < 25_000) throw new Error(`HTS has only ${rows.length} coded rows`);
  writeFileSync("data/staged/hts.json", JSON.stringify(rows));
  const used = new Set(parseCsv(readFileSync("seed/plm/items.csv", "utf8")).map((i) => i.hts10!).filter(Boolean));
  const subset = rows.filter((r) => [...used].some((u) => u === r.code || u.startsWith(r.code + "."))).map(({ code, description, general, indent }) => ({ code, description, general, indent }));
  const missing = [...used].filter((u) => !rows.some((r) => r.code === u));
  if (missing.length) throw new Error(`Seed HTS codes missing from the official schedule: ${missing.join(", ")}`);
  writeFileSync("fixtures/staged/hts_subset.json", JSON.stringify(subset, null, 1) + "\n");
  report.push(`- hts: ${rows.length} coded rows in all chapters, all ${used.size} seed codes found`);
  return [{ id: "src_hts", title: "Harmonized Tariff Schedule of the United States", url: "https://hts.usitc.gov/", tier: 1, kind: "DATASET", note: "", retrievedAt: day, contentHash: sha256(all.map((a) => a.hash).join()), file: null }];
}

async function csl(): Promise<Source[]> {
  const { bytes, hash } = await download("https://data.trade.gov/downloadable_consolidated_screening_list/v1/consolidated.csv", raw("csl", "consolidated.csv"));
  const rows = parseCsl(parseCsv(bytes.toString()));
  if (rows.length < 10_000) throw new Error(`CSL has only ${rows.length} rows`);
  writeFileSync("data/staged/csl.json", JSON.stringify(rows));
  report.push(`- csl: ${rows.length} listed parties`);
  return [{ id: "src_csl", title: "Consolidated Screening List (ITA)", url: "https://www.trade.gov/consolidated-screening-list", tier: 1, kind: "DATASET", note: "일치 시 공식 목록·연방관보로 재확인 필요.", retrievedAt: day, contentHash: hash, file: null }];
}

/** Commerce Control List and Commerce Country Chart. */
async function ear(): Promise<Source[]> {
  const [ccl, chart] = await Promise.all([download(`${ECFR}?part=774`, raw("ccl", "part774.xml")), download(`${ECFR}?part=738`, raw("chart", "part738.xml"))]);
  const entries = parseCcl(ccl.bytes.toString()), rows = parseChart(chart.bytes.toString());
  writeFileSync("data/staged/ccl.json", JSON.stringify(entries)); writeFileSync("data/staged/chart.json", JSON.stringify(rows));
  report.push(`- ear: ${entries.length} ECCNs, ${rows.length} countries in the Country Chart`);
  const s = { tier: 1, kind: "REGULATION_TEXT", retrievedAt: day, file: null } as const;
  return [{ ...s, id: "src_ccl", title: "EAR Supplement No. 1 to Part 774: Commerce Control List (eCFR 2026-12-30)", url: "https://www.ecfr.gov/current/title-15/part-774", contentHash: ccl.hash, note: "" },
    { ...s, id: "src_chart", title: "EAR Supplement No. 1 to Part 738: Commerce Country Chart (eCFR 2026-12-30)", url: "https://www.ecfr.gov/current/title-15/part-738", contentHash: chart.hash, note: "X는 그 통제 사유로 허가가 필요하다는 표시. 허가 예외와 다른 통제는 따로 확인해야 함." }];
}

/** Published documents: every BIS rule in the API, and presidential documents that adjust imports. */
async function frdocs(): Promise<Source[]> {
  const fields = ["document_number", "title", "citation", "volume", "start_page", "end_page", "publication_date", "effective_on", "type", "html_url", "cfr_references"].map((f) => `&fields[]=${f}`).join("");
  const get = async (name: string, cond: string) => { const { bytes, hash } = await download(`https://www.federalregister.gov/api/v1/documents.json?per_page=1000${cond}${fields}`, raw("frdocs", `${name}.json`)); const j = JSON.parse(bytes.toString()) as { count: number; results: Record<string, unknown>[] }; if (j.count > j.results.length) throw new Error(`${name}: ${j.count} documents need paging`); return { docs: parseFr(j), hash }; };
  const [bis, pres] = await Promise.all([get("bis", "&conditions[agencies][]=industry-and-security-bureau&conditions[type][]=RULE"), get("imports", `&conditions[type][]=PRESDOCU&conditions[term]=${encodeURIComponent('"Adjusting Imports"')}`)]);
  const docs = [...bis.docs, ...pres.docs.filter((d) => /\badjust/i.test(d.title) && /\bimports?\b/i.test(d.title))];
  writeFileSync("data/staged/fr_docs.json", JSON.stringify(docs));
  report.push(`- frdocs: ${bis.docs.length} BIS rules, ${docs.length - bis.docs.length} presidential documents adjusting imports`);
  return [{ id: "src_fr_docs", title: "Federal Register: BIS rules and presidential import adjustments", url: "https://www.federalregister.gov/developers/documentation/api/v1", tier: 1, kind: "DATASET", note: "", retrievedAt: day, contentHash: sha256(bis.hash + pres.hash), file: null }];
}

/** fr_watcher: lists candidate changes only. A person decides which become a RegulationChange. */
async function fr(): Promise<Source[]> {
  const q = (term: string, extra: string) => `https://www.federalregister.gov/api/v1/documents.json?conditions[term]=${encodeURIComponent(term)}&conditions[publication_date][gte]=2026-10-01&per_page=20&order=newest&fields[]=title&fields[]=document_number&fields[]=publication_date&fields[]=type&fields[]=html_url${extra}`;
  const qs = [["copper", q('copper "Section 232"', "&conditions[type][]=PRESDOCU&conditions[type][]=RULE")], ["advanced-computing", q('"advanced computing"', "&conditions[agencies][]=industry-and-security-bureau&conditions[type][]=RULE")], ["entity-list", q('"Entity List"', "&conditions[agencies][]=industry-and-security-bureau&conditions[type][]=RULE")]] as const;
  const hits = new Map<string, unknown>(); let h = "";
  for (const [topic, url] of qs) {
    const { bytes, hash } = await download(url, raw("fr", `${topic}.json`)); h += hash;
    for (const r of (JSON.parse(bytes.toString()).results ?? []) as Record<string, string>[]) hits.set(r.document_number!, { topic, number: r.document_number, title: r.title, date: r.publication_date, type: r.type, url: r.html_url });
  }
  writeFileSync("fixtures/staged/fr_candidates.json", JSON.stringify([...hits.values()], null, 1) + "\n");
  report.push(`- fr: ${hits.size} candidate documents since 2026-10-01`);
  return [{ id: "src_fr", title: "Federal Register API", url: "https://www.federalregister.gov/developers/documentation/api/v1", tier: 1, kind: "DATASET", note: "", retrievedAt: day, contentHash: sha256(h), file: "fixtures/staged/fr_candidates.json" }];
}

const jobs = { reg, hts, csl, ear, frdocs, fr };
const pick = process.argv.slice(2).filter((a): a is keyof typeof jobs => a in jobs);
const results = await Promise.all((pick.length ? pick : (Object.keys(jobs) as (keyof typeof jobs)[])).map((k) => jobs[k]()));
const prev: Source[] = existsSync("fixtures/staged/sources.json") ? JSON.parse(readFileSync("fixtures/staged/sources.json", "utf8")) : [];
const merged = new Map(prev.map((s) => [s.id, s])); for (const s of results.flat()) merged.set(s.id, s);
writeFileSync("fixtures/staged/sources.json", JSON.stringify([...merged.values()].sort((a, b) => a.id.localeCompare(b.id)), null, 1) + "\n");
writeFileSync(`reports/ingest_${day}.md`, `# Ingest ${day}\n\n${report.join("\n")}\n`);
console.log(report.join("\n"));
