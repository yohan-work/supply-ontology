export interface Sentence { text: string; cites: string[] }
export interface GuardResult { kept: Sentence[]; removed: { text: string; why: string }[] }
const digits = (t: string) => t.replace(/,/g, "");

/** Keeps a sentence only if every citation was retrieved in this run and every large number appears in the evidence. */
export function citationGuard(sentences: Sentence[], retrieved: Map<string, string>): GuardResult {
  const kept: Sentence[] = [], removed: GuardResult["removed"] = [];
  for (const s of sentences) {
    const bad = s.cites.filter((c) => !retrieved.has(c));
    if (!s.cites.length) { removed.push({ text: s.text, why: "인용 없음" }); continue; }
    if (bad.length) { removed.push({ text: s.text, why: `조회하지 않은 인용: ${bad.join(", ")}` }); continue; }
    const evidence = digits([...retrieved.values()].join(" "));
    const nums = (s.text.match(/\$\s?[\d,]+(?:\.\d+)?|\d{1,3}(?:,\d{3})+/g) ?? []).map((x) => digits(x).replace(/[$\s]/g, ""));
    const lost = nums.filter((x) => !new RegExp(`(?<!\\d)${x.replace(".", "\\.")}(?!\\d)`).test(evidence));
    if (lost.length) { removed.push({ text: s.text, why: `근거에 없는 숫자: ${lost.join(", ")}` }); continue; }
    kept.push(s);
  }
  return { kept, removed };
}
