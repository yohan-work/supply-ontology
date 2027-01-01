"use client";
import { Tag } from "@blueprintjs/core";
import Link from "next/link";
import { useParams, usePathname } from "next/navigation";
import { Empty, useApp } from "../../../ui/shell.tsx";

export default function ChangeLayout({ children }: { children: React.ReactNode }) {
  const { id } = useParams<{ id: string }>(), path = usePathname(), { changes } = useApp(), c = changes.find((x) => x.id === id);
  if (!c) return <Empty title="변경을 찾을 수 없어요" text="변경 피드에서 다시 골라 주세요." />;
  return <div className="change"><div className="bar"><Link href="/changes">변경 피드</Link><span>/</span><b>{c.title}</b>{c.origin === "SIMULATED" && <Tag minimal className="sim">가상</Tag>}<span className="tabs">{c.kind !== "WATCH" && <Link className={path.endsWith("graph") ? "on" : ""} href={`/changes/${id}/graph`}>영향 그래프</Link>}<Link className={path.endsWith("report") ? "on" : ""} href={`/changes/${id}/report`}>영향 리포트</Link></span></div>{children}</div>;
}
