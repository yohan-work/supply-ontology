import { createHash } from "node:crypto";
import type { Graph } from "../ontology/graph.ts";
import type { Change, Exclusion, Finding, ImpactResult, OntNode, SupplyMeasure } from "../ontology/types.ts";
import type { RuleBook } from "../rules/rules.ts";
import { addDays, daysBetween, supplyImpact } from "./supply.ts";
import { screen } from "../screening/match.ts";

const usd = (n: number) => `$${Math.round(n).toLocaleString("en-US")}`;
/** Picks the Korean particle that fits the last syllable, e.g. josa("싱가포르", "이", "가"). */
export const josa = (w: string, withFinal: string, without: string) => {
  const c = w.replace(/[^\p{L}\p{N}]+$/u, "").charCodeAt(w.replace(/[^\p{L}\p{N}]+$/u, "").length - 1);
  const final = c >= 0xac00 && c <= 0xd7a3 ? (c - 0xac00) % 28 > 0 : /[lmnrLMNR1036780]$/.test(w.replace(/[^\p{L}\p{N}]+$/u, ""));
  return w + (final ? withFinal : without);
};
const s = (n: OntNode, k: string) => String(n.props[k] ?? "");
const num = (n: OntNode, k: string) => (typeof n.props[k] === "number" ? (n.props[k] as number) : null);

/** Pure function: the same graph, change and rules always give the same findings and ids. */
export function runImpact(g: Graph, change: Change, rules: RuleBook): ImpactResult {
  const findings: Finding[] = [], exclusions: Exclusion[] = [];
  const add = (f: Omit<Finding, "id" | "changeId" | "confidence" | "needsHuman">) => {
    const confidence = rules.confidence(f.rules);
    const needsHuman: string[] = [];
    if (f.kind === "DATA_GAP") needsHuman.push("판단에 필요한 데이터가 없음");
    if (confidence < 0.7 && f.kind !== "DATA_GAP") needsHuman.push("신뢰도 0.7 미만");
    const dev = rules.assumptions(f.rules);
    if ((f.kind === "LICENSE" || f.kind === "SCREENING_HIT") && dev.length) needsHuman.push(`가정 규칙 사용: ${dev.join(", ")}`);
    const id = "f_" + createHash("sha256").update([change.id, f.affectedId, f.kind].join("|")).digest("hex").slice(0, 10);
    findings.push({ ...f, id, changeId: change.id, confidence, needsHuman });
  };
  const skip = (orderId: string, code: string, reason: string, r: string[]) => exclusions.push({ orderId, changeId: change.id, code, reason, rules: r });
  const orders = g.ofType("Order");

  if (change.tariffs.length) for (const o of orders) tariff(o);
  if (change.controls.length) for (const o of orders) control(o);
  if (change.listed.length) listing();
  if (change.supply) supply(change.supply);
  findings.sort((a, b) => a.affectedId.localeCompare(b.affectedId));
  return { findings, exclusions, scanned: orders.length };

  function supply(m: SupplyMeasure) {
    const used = ["R-SUP-LAG", "R-SUP-CUT", "R-SUP-FIFO", "R-SUP-BUILD"], n = (x: number) => x.toLocaleString("en-US");
    const why = { NOT_SALE: "판매 주문이 아님", ALREADY_DELIVERED: "이미 인도한 주문", NO_CUT_PART: `${josa(g.get(m.item_no).name, "이", "가")} 들어가지 않는 품목` };
    for (const [id, r] of supplyImpact(g, m, rules)) {
      const base = { affectedId: id, affectedType: "Order" as const, title: g.get(id).name, estimateUsd: null, formula: null, payer: null, sources: change.source_ids, measureId: m.id };
      if (r.kind === "OUT") skip(id, r.code, why[r.code], []);
      else if (r.kind === "COVERED") skip(id, "SUPPLY_COVERED", r.at > r.needBy ? `${r.part.name} ${n(r.need)}개는 축소 전 계획에서도 필요일 ${r.needBy}보다 늦은 ${r.at}에 채워짐. 이번 축소로 더 늦어지지는 않음` : `${r.part.name} ${n(r.need)}개를 필요일 ${r.needBy}에 맞춰 확보할 수 있음`, used);
      else if (r.kind === "GAP") add({ ...base, kind: "DATA_GAP", path: [change.id, ...r.path], rules: ["R-SUP-GAP"], reason: r.missing === "PLAN" ? `${r.part.name}의 입고 계획이 없거나 모자라 지연 여부를 계산할 수 없음` : `${r.part.name}의 납기 정보가 없어 물량 축소가 언제 닿는지 알 수 없음` });
      else {
        const late = r.after && daysBetween(r.needBy, r.after), already = daysBetween(r.needBy, r.before), ship = String(g.get(id).props.ship_date);
        add({ ...base, kind: "DELAY", path: [change.id, ...r.path], rules: used, reason: `${r.part.name} ${n(r.need)}개가 ${r.needBy}까지 필요하지만 ${r.firstCut} 입고분부터 물량이 줄어 ${late ? `${r.after}에야 채워짐. 선적일이 ${ship}에서 ${addDays(ship, late)}까지 ${late}일 늦어질 가능성${already ? `. 그중 ${already}일은 축소 전 계획에서도 늦음` : ""}` : "지금 입고 계획으로는 채울 수 없음. 새 선적일을 정할 수 없음"}.` });
      }
    }
  }

  function tariff(o: OntNode) {
    if (s(o, "ship_to") !== "US") return skip(o.id, "NOT_US_IMPORT", "미국 수입이 아님", []);
    const item = g.get(g.one(o.id, "OF_PRODUCT")!);
    const hs = g.one(item.id, "CLASSIFIED_AS");
    const entry = addDays(s(o, "ship_date"), num(o, "transit_days") ?? 0);
    if (!hs) return add({ kind: "DATA_GAP", affectedId: o.id, affectedType: "Order", title: o.name, reason: `${item.name}의 HTS 분류가 없음`, estimateUsd: null, formula: null, payer: null, path: [change.id, item.id, o.id], rules: ["R-TAR-GAP"], sources: ["src_seed"], measureId: null });
    const code = g.get(hs).name;
    const covered = change.tariffs.filter((t) => t.hs_prefixes.some((h) => code === h || code.startsWith(h + ".") || code.replace(/\./g, "").startsWith(h.replace(/\./g, ""))));
    if (!covered.length) {
      const codes = new Set(change.tariffs.flatMap((t) => t.hs_prefixes));
      const inner = [...new Set(g.bomPaths(item.id, (n) => { const c = g.one(n.id, "CLASSIFIED_AS"); return !!c && [...codes].some((h) => g.get(c).name.startsWith(h)); }).map((p) => g.get(p.at(-1)!).name))];
      return skip(o.id, inner.length ? "COMPONENT_ONLY" : "CODE_NOT_LISTED",
        inner.length ? `대상 세번의 부품(${inner.join(", ")})이 들어 있지만 수입 물품 ${code}는 대상이 아님` : `수입 물품 ${code}는 대상 세번이 아님`, ["R-HS-8", "R-TAR-ARTICLE"]);
    }
    const t = covered.find((m) => m.effective_from <= entry && (!m.effective_to || entry < m.effective_to));
    if (!t) return skip(o.id, "ENTRY_BEFORE_EFFECTIVE", `추정 통관일 ${entry}이 적용 기간 밖`, ["R-TAR-ENTRY"]);
    const used = ["R-HS-8", "R-TAR-ARTICLE", "R-TAR-ENTRY", "R-TAR-ONCE"];
    const path = [change.id, t.id, hs, item.id, o.id, g.one(o.id, "BUYER")!];
    let note = "";
    if (t.min_metal && !rules.strings("R-TAR-METAL15", "chapters_exempt_from_test").includes(code.slice(0, 2))) {
      used.push("R-TAR-METAL15");
      const cu = num(item, "copper_kg"), w = num(item, "weight_kg");
      if (cu === null || !w) return add({ kind: "DATA_GAP", affectedId: o.id, affectedType: "Order", title: o.name, reason: `${item.name}의 동 질량이 없어 ${t.min_metal.pct}% 기준을 판단할 수 없음`, estimateUsd: null, formula: null, payer: null, path, rules: [...used, "R-TAR-GAP"], sources: [t.source_id, ...change.source_ids.filter((x) => x !== t.source_id), "src_seed"], measureId: t.id });
      const pct = (cu / w) * 100;
      if (pct < t.min_metal.pct) return skip(o.id, "BELOW_METAL_THRESHOLD", `동 무게 비중 ${pct.toFixed(1)}%로 ${t.min_metal.pct}% 미만`, ["R-TAR-METAL15"]);
      note = ` 동 무게 비중 ${pct.toFixed(1)}%.`;
    }
    used.push("R-TAR-FULLVAL", "R-VAL-DECL", "R-TAR-PAYER");
    const qty = num(o, "qty")!, price = num(o, "unit_price_usd")!;
    const ours = s(o, "direction") === "PURCHASE" || rules.strings("R-TAR-PAYER", "ours").includes(s(o, "incoterm"));
    add({
      kind: "COST", affectedId: o.id, affectedType: "Order", title: o.name, measureId: t.id,
      reason: `${item.name}(${code}): ${t.label} 대상. 추정 통관일 ${entry}.${note}`,
      estimateUsd: Math.round(qty * price * t.rate * 100) / 100, formula: `${qty.toLocaleString("en-US")} × ${usd(price)} × ${t.rate * 100}%`,
      payer: ours ? "우리 부담" : "고객 부담", path, rules: used, sources: [t.source_id, ...change.source_ids.filter((x) => x !== t.source_id), "src_seed"],
    });
  }

  function control(o: OntNode) {
    if (s(o, "direction") !== "SALE") return skip(o.id, "NOT_EXPORT", "판매 수출 주문이 아님", []);
    const item = g.get(g.one(o.id, "OF_PRODUCT")!);
    const hit = (n: OntNode) => {
      const e = g.one(n.id, "HAS_ECCN"); if (!e) return false;
      const c = g.get(e).name;
      return change.controls.some((m) => m.eccn_prefixes.some((p) => c.startsWith(p)) && !m.eccn_excluded.some((p) => c.startsWith(p)));
    };
    const chips = hit(item) ? [[item.id]] : g.bomPaths(item.id, hit);
    if (!chips.length) return skip(o.id, "NO_CONTROLLED_CHIP", `${item.name}에 3A090·4A090 품목이 없음`, ["R-ECCN-INCORP"]);
    const dest = g.get(g.one(o.id, "SHIPS_TO")!), user = g.get(g.one(o.id, "END_USER")!);
    const own = ultimateParent(g, user.id, rules, s(o, "ship_date"));
    const hq = (id: string) => g.get(g.one(id, "LOCATED_IN")!);
    const parent = g.get(own.chain.at(-1)!), parentHq = hq(parent.id), userHq = hq(user.id);
    const groups = (c: OntNode) => c.props.groups as string[];
    const d5 = (c: OntNode) => groups(c).includes("D:5") || c.id === "cty_MO";
    const reasons: string[] = [], used = ["R-ECCN-INCORP", "R-EAR-SCOPE"], src = new Set<string>();
    let measureId: string | null = null, policy = "", usExempt = false;
    for (const m of change.controls) {
      const before = reasons.length;
      if (m.effective_from > s(o, "ship_date")) continue;
      if (m.test === "DEST_LISTED" && m.destinations.includes(s(dest, "iso2"))) {
        if (s(userHq, "iso2") === "US" || s(parentHq, "iso2") === "US") { usExempt = true; continue; }
        reasons.push(`목적지 ${josa(dest.name, "이", "가")} 5개국 통제 대상`);
      }
      if (m.test === "DEST_GROUP_D" && ((groups(dest).some((x) => ["D:1", "D:4", "D:5"].includes(x)) && !groups(dest).some((x) => ["A:5", "A:6"].includes(x))) || m.destinations.includes(s(dest, "iso2")))) reasons.push(`목적지 ${josa(dest.name, "이", "가")} 국가그룹 D 통제 대상`);
      if (m.test === "PARENT_D5" && (d5(userHq) || d5(parentHq))) {
        used.push("R-OWN-01");
        reasons.push(own.chain.length > 1 ? `최종 사용자 ${user.name}의 최종 모회사 ${josa(parent.name, "이", "가")} ${parentHq.name} 소재` : `최종 사용자 ${josa(user.name, "이", "가")} ${userHq.name} 소재`);
      }
      if (reasons.length > before) {
        measureId = m.id; src.add(m.source_id);
        // 742.6(b)(10)(iii): D:5, Macau and entities parented there are reviewed under a presumption of denial.
        policy = d5(dest) || d5(userHq) || d5(parentHq) ? "거부 추정" : m.test === "DEST_GROUP_D" ? "승인 추정" : m.policy;
      }
    }
    const chip = chips[0]!;
    const path = [change.id, ...(measureId ? [measureId] : []), g.one(chip.at(-1)!, "HAS_ECCN")!, ...[...chip].reverse(), o.id, ...own.chain, parentHq.id];
    if (reasons.length) return add({
      kind: "LICENSE", affectedId: o.id, affectedType: "Order", title: o.name, measureId, estimateUsd: null, formula: null, payer: null,
      reason: `라이선스 필요 가능성. ${reasons.join(". ")}. 심사 방향: ${policy}.`, path, rules: [...new Set(used)],
      sources: [...src, "src_bis_ifr", "src_country_groups", "src_seed"],
    });
    if (own.gap) return add({
      kind: "DATA_GAP", affectedId: o.id, affectedType: "Order", title: o.name, measureId: null, estimateUsd: null, formula: null, payer: null,
      reason: `${g.get(own.gap).name}의 지분 정보가 없어 최종 모회사를 확인할 수 없음`, path, rules: ["R-ECCN-INCORP", "R-EAR-SCOPE", "R-OWN-01", "R-OWN-GAP"],
      sources: ["src_ear_744_23", "src_seed"],
    });
    if (usExempt) return skip(o.id, "US_PARENT", `최종 모회사 ${josa(parent.name, "이", "가")} 미국 소재. 743.10 보고 요건 확인 필요`, ["R-DEST-USHQ", "R-OWN-01"]);
    skip(o.id, "NO_TRIGGER", `목적지 ${dest.name}, 최종 모회사 ${parent.name}(${parentHq.name}) 모두 통제 조건에 해당하지 않음`, ["R-OWN-01"]);
  }

  function listing() {
    const companies = g.ofType("Company").filter((c) => s(c, "role") !== "SELF");
    // Stakes that start later still count: missing one would clear a party too early.
    const since = change.effective_at ?? "";
    const holders = (id: string) => g.from(id, "OWNED_BY").filter((e) => !e.validTo || e.validTo > since);
    const blocked = new Map<string, { path: string[]; rules: string[]; reason: string }>();
    for (const c of companies) for (const l of change.listed) {
      const r = screen({ name: c.name, address: s(c, "address"), country: s(c, "country") }, l, rules);
      if (r.band !== "NONE" && !blocked.has(c.id)) blocked.set(c.id, { path: [change.id, l.id, c.id], rules: ["R-SCR-COMMON", "R-SCR-ADDR"], reason: `목록 항목 ${josa(l.name, "과", "와")} 일치 점수 ${r.score.toFixed(2)} (${r.band === "HIGH" ? "높음" : "사람 검토"})` });
    }
    // Aggregate ownership by blocked parties; repeat until no new company is added.
    for (let grew = true; grew;) {
      grew = false;
      for (const c of companies) {
        if (blocked.has(c.id)) continue;
        const owners = holders(c.id).filter((e) => blocked.has(e.to));
        const pct = owners.reduce((a, e) => a + Number(e.props.pct), 0);
        if (owners.length && pct >= rules.num("R-OWN-50", "threshold_pct")) {
          blocked.set(c.id, { path: [...blocked.get(owners[0]!.to)!.path, c.id], rules: ["R-SCR-COMMON", "R-SCR-ADDR", "R-OWN-50"], reason: `등재 대상 ${owners.map((e) => `${g.get(e.to).name} ${e.props.pct}%`).join(" + ")} = 합계 ${pct}% 소유` });
          grew = true;
        }
      }
    }
    const hitOrders = new Set<string>();
    for (const [id, b] of blocked) {
      const parts = g.to(id, "SUPPLIED_BY").map((e) => g.get(e.from).name);
      add({ kind: "SCREENING_HIT", affectedId: id, affectedType: "Company", title: g.get(id).name, reason: b.reason + (parts.length ? `. 공급 품목: ${parts.join(", ")}` : ""), estimateUsd: null, formula: null, payer: null, path: b.path, rules: b.rules, sources: change.source_ids, measureId: null });
      for (const e of [...g.to(id, "BUYER"), ...g.to(id, "SELLER"), ...g.to(id, "END_USER")]) {
        const o = g.get(e.from);
        if (hitOrders.has(o.id) || s(o, "status") === "DELIVERED") continue;
        hitOrders.add(o.id);
        add({ kind: "SCREENING_HIT", affectedId: o.id, affectedType: "Order", title: o.name, reason: `거래 상대 ${josa(g.get(id).name, "이", "가")} 등재 대상과 연결됨. ${b.reason}`, estimateUsd: null, formula: null, payer: null, path: [...b.path, o.id], rules: b.rules, sources: change.source_ids, measureId: null });
      }
    }
    for (const o of orders) {
      if (hitOrders.has(o.id)) continue;
      const unknown = [...new Set(["BUYER", "SELLER", "END_USER"].map((t) => g.one(o.id, t)!))].filter((id) => s(g.get(id), "role") !== "SELF").map((id) => openOwnership(id)).find((id) => id !== null);
      if (unknown) skip(o.id, "OWNERSHIP_UNKNOWN", `거래 상대 이름은 등재 대상과 일치하지 않음. ${g.get(unknown).name}의 지분 정보가 없어 지분 합계 50% 기준은 확인하지 못함`, ["R-SCR-COMMON", "R-OWN-50", "R-OWN-GAP"]);
      else skip(o.id, "NO_LISTED_PARTY", "거래 상대가 등재 대상과 연결되지 않음", ["R-SCR-COMMON"]);
    }
    /** First company in the ownership tree whose owners are not on record, or null when the tree is complete. */
    function openOwnership(id: string, seen = new Set<string>()): string | null {
      if (seen.has(id)) return null;
      seen.add(id);
      const up = holders(id);
      if (!ownersKnown(g.get(id), up.length)) return id;
      for (const e of up) { const gap = openOwnership(e.to, seen); if (gap) return gap; }
      return null;
    }
  }
}

/** Only a positive record counts as known. Anything else, including a status nobody filled in, is a gap. */
const ownersKnown = (c: OntNode, owners: number) => c.props.ownership_status === "INDEPENDENT" || (c.props.ownership_status === "KNOWN" && owners > 0);

/** Climbs majority ownership as of a date. `gap` is the company where ownership data stops. */
export function ultimateParent(g: Graph, id: string, rules: RuleBook, asOf?: string): { chain: string[]; gap: string | null } {
  const limit = rules.num("R-OWN-01", "threshold_pct"), chain = [id];
  for (let i = 0; i < rules.num("R-OWN-01", "max_depth"); i++) {
    const cur = chain.at(-1)!;
    const owners = g.from(cur, "OWNED_BY", asOf), up = owners.find((e) => Number(e.props.pct) > limit);
    if (!up) return { chain, gap: ownersKnown(g.get(cur), owners.length) ? null : cur };
    if (chain.includes(up.to)) return { chain, gap: cur };
    chain.push(up.to);
  }
  return { chain, gap: chain.at(-1)! };
}
