import { readdirSync, readFileSync } from "node:fs";
import { parse } from "yaml";
import { z } from "zod";

export const RuleSchema = z.object({
  code: z.string().regex(/^R-[A-Z0-9-]+$/), statement: z.string(), rationale: z.string(),
  author_type: z.enum(["PRACTITIONER_INTERVIEW", "PUBLIC_GUIDANCE", "DEV_ASSUMPTION"]),
  confidence: z.number().min(0).max(1), source_ids: z.array(z.string()),
  params: z.record(z.string(), z.unknown()), review_after: z.coerce.string(),
}).refine((r) => r.author_type !== "PUBLIC_GUIDANCE" || r.source_ids.length > 0, { message: "PUBLIC_GUIDANCE needs a source" });
export type Rule = z.infer<typeof RuleSchema>;

export class RuleBook {
  constructor(readonly rules: Map<string, Rule>) {}
  get(code: string): Rule {
    const r = this.rules.get(code);
    if (!r) throw new Error(`Unknown rule ${code}`);
    return r;
  }
  num(code: string, key: string): number { return z.number().parse(this.get(code).params[key]); }
  strings(code: string, key: string): string[] { return z.array(z.string()).parse(this.get(code).params[key]); }
  /** A finding is only as certain as its weakest rule. */
  confidence(codes: string[]): number { return Math.min(1, ...codes.map((c) => this.get(c).confidence)); }
  assumptions(codes: string[]): string[] { return codes.filter((c) => this.get(c).author_type === "DEV_ASSUMPTION"); }
}
export function loadRules(dir = "rules"): RuleBook {
  const all = readdirSync(/* turbopackIgnore: true */ dir).filter((f) => f.endsWith(".yaml")).sort().map((f) => RuleSchema.parse(parse(readFileSync(/* turbopackIgnore: true */ `${dir}/${f}`, "utf8"))));
  return new RuleBook(new Map(all.map((r) => [r.code, r])));
}
