import type { Metadata } from "next";
import { PageContent, TopBar } from "@/components/shell";
import { PageHeader } from "@/components/domain";
import { DownloadStatementButton, EarningsBoard } from "@/components/assessor/earnings-board";

export const metadata: Metadata = { title: "Zarada · Procjenitelj · Veles" };

/** Figma "Procjenitelj – Zarada" (56:2548). */
export default function AssessorEarningsPage() {
  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Zarada" }]}
        actions={<DownloadStatementButton />}
      />
      <PageContent>
        <PageHeader
          title="Zarada"
          description="Isplata stiže u mEURC kad klijent potvrdi izvještaj, ili automatski 72 h nakon predaje ako nema spora. Platforma pri isplati zadržava 10 % naknade."
        />
        <EarningsBoard />
      </PageContent>
    </>
  );
}
