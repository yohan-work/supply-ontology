import { Simulator } from "./simulator.tsx";

export default async function Simulate({ searchParams }: { searchParams: Promise<{ order?: string | string[] }> }) {
  const { order } = await searchParams;
  return <Simulator initial={typeof order === "string" ? order : "PO-0004"} />;
}
