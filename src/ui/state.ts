import type { ActionEvent } from "../actions/model.ts";
import type { AgentAnswer, ImpactSummary } from "../agent/agent.ts";
import type { Change, Exclusion, Finding, OntEdge, OntNode, Review, Source } from "../ontology/types.ts";
import type { Schema } from "../ontology/reference.ts";
import type { Rule } from "../rules/rules.ts";
import type { ResolveLog } from "../adapters/internal.ts";

export interface EvalMetric { area: string; name: string; value: number; target: string; pass: boolean; display: string; method: string }
export interface EvalFailure { area: string; id: string; cause: "데이터" | "규칙" | "모델" | "파이프라인"; detail: string }
export interface EvalReport { date: string; metrics: EvalMetric[]; failures: EvalFailure[] }
export type QaRecord = AgentAnswer & { id: string };
export interface AppState {
  offline: boolean; generatedAt: string; nodes: OntNode[]; edges: OntEdge[]; sources: Source[]; rules: Rule[]; changes: Change[];
  findings: Finding[]; exclusions: Exclusion[]; reviews: Review[]; summaries: ImpactSummary[]; qa: QaRecord[]; evalReport: EvalReport | null;
  candidates: { topic: string; number: string; title: string; date: string; type: string; url: string }[];
  resolution: ResolveLog[]; schema: Schema; actionEvents: ActionEvent[]; connector: string;
}
