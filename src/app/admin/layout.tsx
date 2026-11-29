import { AdminAccessNotice } from "@/components/admin/admin-access-notice";
import { AppShell } from "@/components/shell";

export default function AdminLayout({ children }: { children: React.ReactNode }) {
  return (
    <AppShell role="admin">
      <AdminAccessNotice />
      {children}
    </AppShell>
  );
}
