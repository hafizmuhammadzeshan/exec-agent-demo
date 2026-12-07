import type { Metadata } from "next";
import { WhatsAppView } from "@/components/views/WhatsAppView";

export const metadata: Metadata = { title: "WhatsApp" };

export default function WhatsAppPage() {
  return <WhatsAppView />;
}
