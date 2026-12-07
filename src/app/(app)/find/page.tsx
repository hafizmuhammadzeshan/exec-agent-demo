import type { Metadata } from "next";
import { FindView } from "@/components/views/FindView";

export const metadata: Metadata = { title: "Find" };

export default async function FindPage({
  searchParams,
}: {
  searchParams: Promise<{ q?: string | string[] }>;
}) {
  const { q } = await searchParams;
  const query = (Array.isArray(q) ? q[0] : q)?.slice(0, 200) ?? "";
  // key: a new ?q= from Brain's Find box must reset the field.
  return <FindView key={query} initialQuery={query} />;
}
