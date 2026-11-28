import type { Metadata } from "next";
import { DisputesView } from "@/components/admin/disputes-view";

export const metadata: Metadata = { title: "Sporovi · Super admin · Veles" };

export default function AdminDisputesPage() {
  return <DisputesView />;
}
