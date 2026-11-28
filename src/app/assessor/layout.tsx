import { AppShell } from "@/components/shell";

export default function AssessorLayout({ children }: { children: React.ReactNode }) {
  return <AppShell role="assessor">{children}</AppShell>;
}
