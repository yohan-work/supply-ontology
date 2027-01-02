import { z } from "zod";

export const OriginSchema = z.enum(["PUBLIC", "SIMULATED", "USER"]);

export const NodeSchema = z.object({
  id: z.string(),
  type: z.enum([
    "HSCode", "ECCN", "Country", "Part", "Product", "Company", "Order",
    "TariffMeasure", "ControlMeasure", "ListedParty", "RegulationChange",
    "ControlReason", "ScreeningList", "LegalDocument", "CfrPart",
  ]),
  name: z.string(),
  props: z.record(z.string(), z.unknown()),
  origin: OriginSchema,
  /** Systems of record this object was merged from, e.g. ["ERP:C05", "CRM:A-105"]. */
  systems: z.array(z.string()).default([]),
});
export type OntNode = z.infer<typeof NodeSchema>;

export const EdgeSchema = z.object({
  id: z.string(),
  type: z.string(),
  from: z.string(),
  to: z.string(),
  props: z.record(z.string(), z.unknown()).default({}),
  sourceId: z.string().nullable().default(null),
  validFrom: z.string().nullable().default(null),
  validTo: z.string().nullable().default(null),
});
export type OntEdge = z.infer<typeof EdgeSchema>;

export const SourceSchema = z.object({
  id: z.string(), title: z.string(), url: z.string(), tier: z.number().int().min(1).max(3),
  kind: z.enum(["REGULATION_TEXT", "DATASET", "GUIDANCE", "NEWS", "INTERNAL"]),
  retrievedAt: z.string(), contentHash: z.string(), file: z.string().nullable(), note: z.string().default(""),
});
export type Source = z.infer<typeof SourceSchema>;

export const TariffMeasureSchema = z.object({
  id: z.string(), heading: z.string(), label: z.string(), jurisdiction: z.literal("US"),
  hs_prefixes: z.array(z.string()).min(1), rate: z.number(), basis: z.literal("FULL_CUSTOMS_VALUE"),
  effective_from: z.string(), effective_to: z.string().nullable(),
  /** Articles outside chapters 72/73/74/76 are covered only above this metal weight share. */
  min_metal: z.object({ metal: z.literal("copper"), pct: z.number() }).nullable(),
  source_id: z.string(), quote: z.string(),
});
export type TariffMeasure = z.infer<typeof TariffMeasureSchema>;

export const ControlMeasureSchema = z.object({
  id: z.string(), label: z.string(), eccn_prefixes: z.array(z.string()).min(1), eccn_excluded: z.array(z.string()),
  effective_from: z.string(),
  test: z.enum(["DEST_LISTED", "DEST_GROUP_D", "PARENT_D5"]),
  destinations: z.array(z.string()), policy: z.string(), source_id: z.string(), quote: z.string(),
});
export type ControlMeasure = z.infer<typeof ControlMeasureSchema>;

export const ListedPartySchema = z.object({
  id: z.string(), list_name: z.string(), name: z.string(), aliases: z.array(z.string()),
  address: z.string(), country: z.string(), listed_at: z.string(), origin: OriginSchema,
});
export type ListedParty = z.infer<typeof ListedPartySchema>;

/** A supplier at any tier delivers less of one item. `effective_to` is exclusive. */
export const SupplyMeasureSchema = z.object({
  id: z.string(), label: z.string(), item_no: z.string(), vendor_code: z.string(), cut_pct: z.number().gt(0).max(100),
  effective_from: z.string(), effective_to: z.string().nullable(),
});
export type SupplyMeasure = z.infer<typeof SupplyMeasureSchema>;

export const ChangeSchema = z.object({
  id: z.string(), title: z.string(), authority: z.string(), kind: z.enum(["TARIFF", "CONTROL", "LIST", "SUPPLY", "WATCH"]),
  published_at: z.string(), effective_at: z.string().nullable(), source_ids: z.array(z.string()),
  origin: OriginSchema, summary: z.string(),
  tariffs: z.array(TariffMeasureSchema).default([]),
  controls: z.array(ControlMeasureSchema).default([]),
  listed: z.array(ListedPartySchema).default([]),
  supply: SupplyMeasureSchema.nullable().default(null),
  gaps: z.array(z.string()).default([]),
});
export type Change = z.infer<typeof ChangeSchema>;

export type ImpactKind = "COST" | "LICENSE" | "SCREENING_HIT" | "DELAY" | "DATA_GAP";
export interface Finding {
  id: string; changeId: string; kind: ImpactKind; affectedId: string; affectedType: "Order" | "Company";
  title: string; reason: string; estimateUsd: number | null; formula: string | null; payer: string | null;
  confidence: number; path: string[]; rules: string[]; sources: string[];
  needsHuman: string[]; measureId: string | null;
}
export interface Exclusion { orderId: string; changeId: string; code: string; reason: string; rules: string[] }
export interface ImpactResult { findings: Finding[]; exclusions: Exclusion[]; scanned: number }

export const REASON_CODES = [
  "WRONG_CLASSIFICATION", "WRONG_OWNERSHIP", "RULE_NOT_APPLICABLE", "FALSE_MATCH", "DATA_STALE", "AMOUNT_WRONG", "OTHER",
] as const;
export const ReviewSchema = z.object({
  findingId: z.string(), decision: z.enum(["APPROVED", "EDITED", "REJECTED"]),
  reasonCode: z.enum(REASON_CODES).nullable(), comment: z.string().max(2000).default(""),
}).refine((r) => r.decision === "APPROVED" || r.reasonCode !== null, { message: "reasonCode is required" });
export type Review = z.infer<typeof ReviewSchema>;
