export interface Sentence { text: string; cites: string[] }
export interface GuardResult { kept: Sentence[]; removed: { text: string; why: string }[] }

const plain = (t: string) => t.replace(/(?<=\d),(?=\d{3})/g, "");
const two = (n: string) => n.padStart(2, "0");
/** Writes Korean dates as ISO, so "2027년 1월 5일" and "2027-01-05" compare as equal. */
const isoDates = (t: string) => t.replace(/(\d{4})년\s*(\d{1,2})월\s*(\d{1,2})일/g, (_, y: string, m: string, d: string) => `${y}-${two(m)}-${two(d)}`);
const esc = (x: string) => x.replace(/\./g, "\\.");
/** A whole number token: 15 is not found inside 150, 1.15 or 15.5. Trailing zeros do not matter. */
const token = (x: string) => `(?<![\\d.])${esc(x.replace(/(\.\d*?)0+$/, "$1").replace(/\.$/, ""))}(?:\\.0+|(?<=\\.\\d+)0+)?(?!\\d|\\.\\d)`;

/** Dates, percentages and amounts stated in a sentence, each with a test for the evidence. */
function claims(text: string): { shown: string; in: (evidence: string) => boolean }[] {
  const t = plain(isoDates(text)), out: ReturnType<typeof claims> = [];
  const add = (shown: string, ...patterns: string[]) => out.push({ shown, in: (e) => patterns.some((p) => new RegExp(p, "i").test(e)) });
  for (const [d] of t.matchAll(/\d{4}-\d{2}-\d{2}/g)) add(d, d);
  for (const [, m, d] of t.matchAll(/(?<!\d)(\d{1,2})월\s*(\d{1,2})일/g)) add(`${m}월 ${d}일`, `-${two(m!)}-${two(d!)}(?!\\d)`);
  for (const [, p] of t.matchAll(/(\d+(?:\.\d+)?)\s*(?:%|퍼센트|percent)/g)) {
    // Evidence states a share as text ("15%", "15 percent"), as a field ("pct":15) or as a fraction ("rate":0.15).
    add(`${p}%`, `${token(p!)}\\s*(?:%|퍼센트|percent)`, `pct"?\\s*:\\s*${token(p!)}`, `rate"?\\s*:\\s*${token(String(Number((Number(p) / 100).toFixed(6))))}`);
  }
  const money = [...t.matchAll(/\$\s?(\d+(?:\.\d+)?)|(?<![\d.])(\d+(?:\.\d+)?)\s*(?:USD|달러)/g)].map((m) => m[1] ?? m[2]!);
  const grouped = [...isoDates(text).matchAll(/(?<![\d,])\d{1,3}(?:,\d{3})+(?:\.\d+)?/g)].map(([x]) => plain(x));
  for (const n of new Set([...money, ...grouped])) add(n, token(n));
  return out;
}

/**
 * Keeps a sentence only if every citation was retrieved in this run and every date, percentage and amount
 * in it appears in the records it cites. It does not check names, small counts or reasoning.
 */
export function citationGuard(sentences: Sentence[], retrieved: Map<string, string>): GuardResult {
  const kept: Sentence[] = [], removed: GuardResult["removed"] = [];
  for (const s of sentences) {
    const bad = s.cites.filter((c) => !retrieved.has(c));
    if (!s.cites.length) { removed.push({ text: s.text, why: "인용 없음" }); continue; }
    if (bad.length) { removed.push({ text: s.text, why: `조회하지 않은 인용: ${bad.join(", ")}` }); continue; }
    const evidence = plain(s.cites.map((c) => retrieved.get(c)).join(" ")), lost = claims(s.text).filter((c) => !c.in(evidence));
    if (lost.length) { removed.push({ text: s.text, why: `인용한 근거에 없는 값: ${lost.map((c) => c.shown).join(", ")}` }); continue; }
    kept.push(s);
  }
  return { kept, removed };
}
