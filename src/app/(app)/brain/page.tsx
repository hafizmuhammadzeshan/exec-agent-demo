import type { Metadata } from "next";
import { BrainView } from "@/components/views/BrainView";

export const metadata: Metadata = { title: "Brain" };

export default function BrainPage() {
  return <BrainView />;
}
