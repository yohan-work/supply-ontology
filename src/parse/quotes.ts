const squash = (s: string) => s.replace(/[\u2018\u2019]/g, "'").replace(/[\u201C\u201D]/g, '"').replace(/\s+/g, " ").trim();
/** Offsets refer to the whitespace-normalised source text. Returns null when the quote is not verbatim. */
export function locateQuote(source: string, quote: string): { start: number; end: number } | null {
  const q = squash(quote);
  if (q.length < 3) return null;
  const start = squash(source).indexOf(q);
  return start < 0 ? null : { start, end: start + q.length };
}
