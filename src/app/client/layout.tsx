import { AppShell } from "@/components/shell";

export default function ClientLayout({ children }: { children: React.ReactNode }) {
  return <AppShell role="client">{children}</AppShell>;
}
