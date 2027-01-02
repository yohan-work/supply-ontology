/**
 * Notion connector. Sends approved actions to one data source and reads the result back.
 * Property names are listed in docs/notion.md. API shapes: https://developers.notion.com/reference (version 2026-12-01).
 */
import { z } from "zod";
import type { ActionRecord } from "../actions/model.ts";
import type { Connector, WorkItem, WorkResult } from "./types.ts";

export const NOTION_VERSION = "2026-12-01";
export const PROP = { title: "이름", id: "TradeGraph ID", status: "상태", result: "결과", team: "담당", kind: "조치", note: "메모" } as const;
const OUTCOME: Record<string, WorkResult["outcome"]> = { "문제 없음": "CLEARED", "문제 확인": "ISSUE_CONFIRMED", "응답 없음": "NO_REPLY" };
const Page = z.object({ id: z.string(), url: z.string().nullable().default(null), properties: z.record(z.string(), z.unknown()).default({}) });
const List = z.object({ results: z.array(Page) });
const Select = z.object({ select: z.object({ name: z.string() }).nullable() }), Text = z.object({ rich_text: z.array(z.object({ plain_text: z.string() })) });
const text = (content: string) => [{ text: { content: content.slice(0, 2000) } }];

export function notion(token: string, dataSource: string, send: typeof fetch = fetch): Connector {
  const call = async (path: string, body: unknown) => {
    const r = await send(`https://api.notion.com/v1/${path}`, { method: "POST", signal: AbortSignal.timeout(20_000), headers: { authorization: `Bearer ${token}`, "notion-version": NOTION_VERSION, "content-type": "application/json" }, body: JSON.stringify(body) });
    if (!r.ok) { const e = (await r.json().catch(() => ({}))) as { code?: string }; throw new Error(`Notion ${r.status} ${e.code ?? "error"}`); }
    return r.json();
  };
  const find = async (actionId: string) => List.parse(await call(`data_sources/${dataSource}/query`, { page_size: 1, filter: { property: PROP.id, rich_text: { equals: actionId } } })).results[0] ?? null;
  return {
    name: "Notion",
    async create(w: WorkItem) {
      // A write can succeed and still answer with an error, so a retry looks for the page first.
      const p = (await find(w.actionId)) ?? Page.parse(await call("pages", {
        parent: { type: "data_source_id", data_source_id: dataSource },
        properties: { [PROP.title]: { title: text(w.title) }, [PROP.id]: { rich_text: text(w.actionId) }, [PROP.status]: { select: { name: "할 일" } }, [PROP.team]: { select: { name: w.team } }, [PROP.kind]: { select: { name: w.type } } },
        children: w.body.split("\n").filter(Boolean).slice(0, 50).map((line) => ({ object: "block", type: "paragraph", paragraph: { rich_text: text(line) } })),
      }));
      return { ref: p.id, url: p.url };
    },
    async results(open: ActionRecord[]) {
      const out: WorkResult[] = [];
      for (const a of open) {
        const p = await find(a.id); if (!p) continue;
        const status = Select.safeParse(p.properties[PROP.status]), result = Select.safeParse(p.properties[PROP.result]), note = Text.safeParse(p.properties[PROP.note]);
        const outcome = result.success && result.data.select ? OUTCOME[result.data.select.name] : undefined;
        // Work marked done without a result stays open: guessing one could release a shipment.
        if (status.success && status.data.select?.name === "완료" && outcome) out.push({ actionId: a.id, outcome, note: note.success ? note.data.rich_text.map((t) => t.plain_text).join("").slice(0, 1000) : "" });
      }
      return out;
    },
  };
}
