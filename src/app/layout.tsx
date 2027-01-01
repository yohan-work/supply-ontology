import type { Metadata } from "next";
import "@blueprintjs/core/lib/css/blueprint.css";
import "@blueprintjs/icons/lib/css/blueprint-icons.css";
import "@blueprintjs/select/lib/css/blueprint-select.css";
import "@xyflow/react/dist/style.css";
import "./app.css";
import { loadState } from "../ui/load-state.ts";
import { Shell } from "../ui/shell.tsx";

export const metadata: Metadata = { title: "TradeGraph", description: "규정 변경이 닿는 주문과 고객을 근거와 함께 추적하는 데모" };
export const dynamic = "force-dynamic";
export default async function Layout({ children }: { children: React.ReactNode }) {
  return <html lang="ko"><body className="bp6-dark"><Shell state={await loadState()}>{children}</Shell></body></html>;
}
