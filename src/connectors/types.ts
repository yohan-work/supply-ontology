import type { ActionRecord, OUTCOMES } from "../actions/model.ts";

export interface WorkItem { actionId: string; title: string; body: string; team: string; type: string; target: string }
export interface WorkResult { actionId: string; outcome: (typeof OUTCOMES)[number]; note: string }
/** One outside system that receives approved work. `create` must be safe to repeat for the same action id. */
export interface Connector {
  name: string;
  create(w: WorkItem): Promise<{ ref: string; url: string | null }>;
  /** Finished work among the given actions. */
  results(open: ActionRecord[]): Promise<WorkResult[]>;
}
/** Built-in board: the work stays inside TradeGraph and a person closes it there. */
export const builtin: Connector = { name: "내장 업무 목록", create: async (w) => ({ ref: `TG-${w.actionId.slice(-6).toUpperCase()}`, url: null }), results: async () => [] };
