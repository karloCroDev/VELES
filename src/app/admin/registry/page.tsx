import type { Metadata } from "next";
import { RegistryView } from "@/components/admin/registry-view";

export const metadata: Metadata = { title: "Registar (simulacija) · Super admin · Veles" };

export default function AdminRegistryPage() {
  return <RegistryView />;
}
