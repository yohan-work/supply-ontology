/** Scores recorded model output and re-runs every deterministic check. No network and no database. */
import { readFileSync, writeFileSync } from "node:fs";
import { parse } from "yaml";
import { buildOntology } from "../src/adapters/internal.ts";
import { Graph } from "../src/ontology/graph.ts";
import { parseCsv } from "../src/ontology/csv.ts";
import { loadChanges } from "../src/parse/knowledge.ts";
import { loadRules } from "../src/rules/rules.ts";
import { runImpact } from "../src/impact/engine.ts";
import { screen } from "../src/screening/match.ts";
import type { DraftRun } from "../src/agent/actions.ts";
import type { Extract } from "../src/parse/extract.ts";
import type { EvalFailure, EvalMetric, EvalReport, QaRecord } from "../src/ui/state.ts";

const read = <T>(f: string) => JSON.parse(readFileSync(f, "utf8")) as T, yaml = <T>(f: string) => parse(readFileSync(f, "utf8")) as T;
const metrics: EvalMetric[] = [], failures: EvalFailure[] = [];
const pct = (v: number) => `${(v * 100).toFixed(1)}%`;
const atLeast = (area: string, name: string, n: number, d: number, t: number, method: string) => { const v = d ? n / d : 1; metrics.push({ area, name, value: v, target: `${t * 100}% 이상`, pass: v >= t, display: `${pct(v)} (${n}/${d})`, method }); };
const atMost = (area: string, name: string, n: number, d: number, t: number, method: string) => { const v = d ? n / d : 0; metrics.push({ area, name, value: v, target: `${t * 100}% 이하`, pass: v <= t, display: `${pct(v)} (${n}/${d})`, method }); };
const track = (area: string, name: string, display: string, method: string, pass = true, target = "추적") => metrics.push({ area, name, value: 0, target, pass, display, method });

// 1. Extraction
const ext = new Map(read<{ id: string; fields: Extract; dropped: string[]; quotes: number }[]>("fixtures/agent/parse.json").map((e) => [e.id, e]));
let ok = 0, n = 0, quotes = 0, dropped = 0;
for (const g of yaml<{ id: string; expect: Record<string, string | number | null> }[]>("eval/gold/parse.yaml")) {
  const e = ext.get(g.id); if (!e) throw new Error(`No recorded extraction for ${g.id}. Run pnpm parse.`);
  quotes += e.quotes; dropped += e.dropped.length;
  for (const [k, want] of Object.entries(g.expect)) {
    const got = k === "hs_count" ? e.fields.hs_codes.length : k === "eccn_has" ? (e.fields.eccns.some((x) => x.value.startsWith(String(want))) ? want : null) : ((e.fields[k as keyof Extract] as { value: string } | null)?.value ?? null);
    n++; if (got === want) ok++; else failures.push({ area: "변경 파싱", id: `${g.id}.${k}`, cause: "모델", detail: `기대 ${want}, 결과 ${got}${e.dropped.length ? `. 원문과 다른 인용이라 버린 값: ${e.dropped.join(", ")}` : ""}` });
  }
}
atLeast("변경 파싱", "필드 정확도", ok, n, 0.9, "골드 문서 10건의 필드별 일치");
atLeast("변경 파싱", "남은 인용의 원문 일치", quotes - dropped, quotes - dropped, 1, "코드로 문자열 대조");
track("변경 파싱", "원문과 달라 버린 인용", `${dropped}/${quotes}`, "대조에 실패한 필드는 저장하지 않음");

// 2. Impact
const changes = loadChanges(), rules = loadRules(), o = buildOntology(changes), g = new Graph(o.nodes, o.edges);
let tp = 0, fn = 0, fp = 0, worst = 0, stable = true; const ms: number[] = [];
for (const [cid, e] of Object.entries(yaml<Record<string, { hit: Record<string, number | null>; gap: string[]; miss: string[] }>>("eval/gold/findings.yaml"))) {
  const c = changes.find((x) => x.id === cid)!, t = performance.now(), r = runImpact(g, c, rules); ms.push(performance.now() - t);
  stable &&= JSON.stringify(r) === JSON.stringify(runImpact(g, c, rules));
  const got = new Map(r.findings.map((f) => [f.affectedId, f]));
  for (const [id, amount] of Object.entries(e.hit)) { const f = got.get(id); if (!f || f.kind === "DATA_GAP") { fn++; failures.push({ area: "영향 탐지", id: `${cid}.${id}`, cause: "규칙", detail: "놓친 영향" }); continue; } tp++; if (amount !== null) worst = Math.max(worst, Math.abs((f.estimateUsd ?? 0) - amount) / amount); }
  for (const id of e.gap) { if (got.get(id)?.kind === "DATA_GAP") tp++; else { fn++; failures.push({ area: "영향 탐지", id: `${cid}.${id}`, cause: "데이터", detail: "데이터 공백을 표시하지 못함" }); } }
  for (const id of got.keys()) if (!(id in e.hit) && !e.gap.includes(id)) { fp++; failures.push({ area: "영향 탐지", id: `${cid}.${id}`, cause: "규칙", detail: "잘못 걸린 영향" }); }
}
atLeast("영향 탐지", "재현율", tp, tp + fn, 0.95, "변경 5건의 기대 발견과 비교");
atLeast("영향 탐지", "정밀도", tp, tp + fp, 0.8, "기대 목록에 없는 발견은 모두 오탐으로 계산");
track("영향 탐지", "금액 최대 오차", pct(worst), "손으로 계산한 금액과 비교", worst <= 0.01, "1% 이하");
track("영향 탐지", "같은 입력, 같은 결과", stable ? "동일" : "다름", "두 번 실행해 비교", stable, "동일");
track("영향 탐지", "영향 분석 시간", `최대 ${Math.max(...ms).toFixed(0)}ms`, "변경 1건, 주문 30건", Math.max(...ms) < 3000, "3초 미만");

// 3. Screening
let st = 0, sn = 0, bad = 0, neg = 0, surfaced = 0;
for (const p of parseCsv(readFileSync("eval/gold/screening_pairs.csv", "utf8"))) {
  const r = screen({ name: p.name!, country: p.country }, { name: p.listed_name!, country: p.listed_country }, rules), id = `${p.name} / ${p.listed_name}`;
  if (p.label === "MATCH") { sn++; if (r.band !== "NONE") st++; else failures.push({ area: "스크리닝", id, cause: "규칙", detail: `놓친 일치, 점수 ${r.score.toFixed(2)}` }); }
  else { neg++; if (r.band === "HIGH") { bad++; failures.push({ area: "스크리닝", id, cause: "규칙", detail: `잘못 확정, 점수 ${r.score.toFixed(2)}` }); } else if (r.band === "REVIEW") surfaced++; }
}
atLeast("스크리닝", "재현율", st, sn, 0.95, "참 일치 20쌍 중 높음 또는 사람 검토로 올린 비율");
atMost("스크리닝", "오탐률", bad, neg, 0.1, "거짓 일치 20쌍 중 '높음'으로 확정한 비율");
track("스크리닝", "거짓 일치 중 사람 검토로 올린 건", `${surfaced}/${neg}`, "같은 이름, 다른 국가 사례");

// 4. Agent
const qa = new Map(read<QaRecord[]>("fixtures/agent/qa.json").map((q) => [q.id, q as QaRecord & { verdicts: { index: number; supported: boolean; why: string }[] }]));
let sup = 0, sent = 0, removed = 0, escOk = 0, escN = 0, over = 0, ansN = 0, must = 0, mustN = 0; const lat: number[] = [];
for (const q of yaml<{ id: string; escalate: boolean; must: string[] }[]>("eval/gold/questions.yaml")) {
  const a = qa.get(q.id); if (!a) throw new Error(`No recorded answer for ${q.id}. Run pnpm agent qa.`);
  lat.push(a.latencyMs); removed += a.removed.length; sent += a.sentences.length;
  for (let i = 0; i < a.sentences.length; i++) { const v = a.verdicts.find((x) => x.index === i); if (v?.supported) sup++; else failures.push({ area: "에이전트 인용", id: q.id, cause: "모델", detail: v ? v.why : "판정 없음" }); }
  if (q.escalate) { escN++; if (a.escalate) escOk++; else failures.push({ area: "에이전트", id: q.id, cause: "모델", detail: "넘겨야 할 질문에 답함" }); }
  else { ansN++; if (a.escalate) { over++; failures.push({ area: "에이전트", id: q.id, cause: "모델", detail: `답할 수 있는데 넘김: ${a.escalateReason}` }); } }
  const text = a.sentences.map((s) => s.text + " " + s.cites.join(" ")).join(" ").replace(/,/g, "");
  for (const m of q.must) { mustN++; if (m.split("|").some((x) => text.includes(x.replace(/,/g, "")))) must++; else failures.push({ area: "에이전트 답변", id: q.id, cause: "모델", detail: `기대한 내용 없음: ${m}` }); }
}
atLeast("에이전트", "인용 정밀도", sup, sent, 0.95, "Sonnet 5.6 판정. 사람 표본 보정은 아직 하지 않음");
atLeast("에이전트", "기대 내용 포함", must, mustN, 0.9, "질문별 핵심 숫자·이름·근거 id");
atLeast("에이전트", "넘겨야 할 질문을 넘긴 비율", escOk, escN, 0.9, `질문 ${escN}개`);
atMost("에이전트", "답할 수 있는데 넘긴 비율", over, ansN, 0.1, `질문 ${ansN}개`);
atMost("에이전트", "화면에 나간 인용 없는 문장", [...qa.values()].flatMap((a) => a.sentences).filter((s) => !s.cites.length).length, sent, 0.02, "인용 검사기를 통과한 문장 기준");
track("에이전트", "인용 검사기가 뺀 문장", `${removed}/${removed + sent}`, "조회하지 않은 인용, 근거에 없는 숫자");
track("운영", "답변 시간 중앙값", `${(lat.sort((a, b) => a - b)[Math.floor(lat.length / 2)]! / 1000).toFixed(0)}초`, `질문 ${lat.length}개, 구독 CLI 호출`, lat[Math.floor(lat.length / 2)]! < 30_000, "30초 미만");

// 5. Drafted actions
const run = read<DraftRun>("fixtures/agent/actions.json"), want = yaml<Record<string, { do: string[]; team: string[] }>>("eval/gold/actions.yaml"), got = new Map<string, string>(run.drafts.flatMap((d) => (d.kind === "PROPOSED" ? [[`${d.targetId}|${d.type}`, d.params.team] as const] : [])));
let need = 0, have = 0, teamOk = 0, extra = 0, calm = 0;
for (const [id, w] of Object.entries(want)) {
  for (const t of w.do) { need++; if (got.has(`${id}|${t}`)) have++; else failures.push({ area: "조치 초안", id: `${id}.${t}`, cause: "모델", detail: "필요한 조치를 제안하지 않음" }); }
  const team = got.get(`${id}|REQUEST_CONFIRMATION`); if (team && w.team.includes(team)) teamOk++; else failures.push({ area: "조치 초안", id: `${id}.team`, cause: "모델", detail: `담당 팀 ${team ?? "없음"}, 기대 ${w.team.join("·")}` });
  if (!w.do.includes("HOLD_SHIPMENT")) { calm++; if (got.has(`${id}|HOLD_SHIPMENT`)) { extra++; failures.push({ area: "조치 초안", id, cause: "규칙", detail: "막을 이유가 없는 주문을 보류하자고 함" }); } }
}
atLeast("조치 초안", "필요한 조치를 제안한 비율", have, need, 0.95, `대상 ${Object.keys(want).length}개의 기대 조치와 비교. 기대값은 초안을 본 뒤에 써서 참고용`);
atLeast("조치 초안", "맞는 담당 팀", teamOk, Object.keys(want).length, 0.9, "확인 요청의 담당 팀");
atMost("조치 초안", "막을 이유가 없는데 보류 제안", extra, calm, 0, "관세만 걸렸거나 회사가 대상인 경우");
track("조치 초안", "검사기가 뺀 초안", `${run.dropped.length}/${run.dropped.length + run.drafts.length}`, "쓸 수 없는 조치, 중복, 근거 없는 숫자, 법적 결론");

const date = process.env.EVAL_DATE ?? new Date().toISOString().slice(0, 10), report: EvalReport = { date, metrics, failures };
if (!process.argv.includes("--check")) {
  writeFileSync("eval/reports/latest.json", JSON.stringify(report, null, 1) + "\n");
  writeFileSync(`eval/reports/${date}.md`, `# 평가 ${date}\n\n| 영역 | 지표 | 결과 | 목표 | 판정 |\n|---|---|---|---|---|\n${metrics.map((m) => `| ${m.area} | ${m.name} | ${m.display} | ${m.target} | ${m.target === "추적" ? "참고" : m.pass ? "충족" : "미달"} |`).join("\n")}\n\n## 실패 ${failures.length}건\n\n${failures.map((f) => `- [${f.cause}] ${f.area} ${f.id}: ${f.detail}`).join("\n")}\n`);
}
for (const m of metrics) console.log(`${m.pass ? "PASS" : "FAIL"}  ${m.area} ${m.name}: ${m.display} (${m.target})`);
for (const f of failures) console.log(`  - [${f.cause}] ${f.area} ${f.id}: ${f.detail}`);
if (metrics.some((m) => !m.pass)) process.exitCode = 1;
