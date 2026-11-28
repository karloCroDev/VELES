import type { Metadata } from "next";
import { PageHeader } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { ClientNotificationsList } from "@/components/client/notifications-list";
import { CLIENT_NOTIFICATIONS } from "@/components/client/data";

export const metadata: Metadata = { title: "Obavijesti · Veles" };

/** No Figma frame: built from the shared components (list of Client notifications). */
export default function ClientNotificationsPage() {
  return (
    <>
      <TopBar breadcrumb={[{ label: "Klijent", href: "/client" }, { label: "Obavijesti" }]} />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Obavijesti"
          description="Promjene na vašim poslovima, izvještajima i certifikatima. Iste obavijesti šaljemo i e-mailom."
        />
        <ClientNotificationsList notifications={CLIENT_NOTIFICATIONS} />
      </PageContent>
    </>
  );
}
