import { Board } from "./board.tsx";

export default async function Actions({ searchParams }: { searchParams: Promise<{ id?: string | string[] }> }) {
  const { id } = await searchParams;
  return <Board initial={typeof id === "string" ? id : null} />;
}
