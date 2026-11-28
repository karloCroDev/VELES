import type { Metadata } from "next";
import { AssessorsView } from "@/components/admin/assessors-view";

export const metadata: Metadata = { title: "Procjenitelji · Super admin · Veles" };

export default function AdminAssessorsPage() {
  return <AssessorsView />;
}
