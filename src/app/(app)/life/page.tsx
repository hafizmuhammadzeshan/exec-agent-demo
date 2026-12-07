import type { Metadata } from "next";
import { LifeView } from "@/components/views/LifeView";

export const metadata: Metadata = { title: "Life" };

export default function LifePage() {
  return <LifeView />;
}
