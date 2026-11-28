import type { Metadata } from "next";
import { SettingsView } from "@/components/admin/settings-view";

export const metadata: Metadata = { title: "Postavke platforme · Super admin · Veles" };

export default function AdminSettingsPage() {
  return <SettingsView />;
}
