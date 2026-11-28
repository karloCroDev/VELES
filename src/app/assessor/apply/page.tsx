import type { Metadata } from "next";
import { PageContent, TopBar } from "@/components/shell";
import { AssessorApplicationForm } from "@/components/assessor/application-form";

export const metadata: Metadata = { title: "Prijava · Procjenitelj · Veles" };

/**
 * Figma "Procjenitelj – Prijava" (55:2263) + error state "Prijava (greške)" (55:2566):
 * the Assessor applies with on-chain name, contact, Credential categories and licence PDF.
 */
export default function AssessorApplyPage() {
  return (
    <>
      <TopBar breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Prijava" }]} />
      <PageContent>
        <AssessorApplicationForm />
      </PageContent>
    </>
  );
}
