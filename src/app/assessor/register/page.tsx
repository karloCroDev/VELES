import type { Metadata } from "next";
import { PageContent, TopBar } from "@/components/shell";
import { PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { CategoryFieldset, OnChainSummaryCard } from "@/components/assessor/application-form";
import { ASSESSOR_PROFILE } from "@/components/assessor/data";
import { describeCategories } from "@/components/assessor/logic";
import { RegistrationPanel } from "@/components/assessor/registration-panel";
import { FileRow, TextField } from "@/components/assessor/ui";

export const metadata: Metadata = { title: "Registracija · Procjenitelj · Veles" };

/**
 * Figma "Procjenitelj – Registracija" (37:1239): after Super Admin approval the Assessor turns the
 * Issuer-signed Credential into a ZK proof and registers on-chain. Application data is read-only.
 */
export default function AssessorRegisterPage() {
  const p = ASSESSOR_PROFILE;
  return (
    <>
      <TopBar breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Moj certifikat" }]} />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              Registracija procjenitelja
              <StatusBadge label="Odobreno" tone="success" />
            </span>
          }
          description="Super admin je provjerio vaše dokumente i potpisao certifikat. Generirajte ZK dokaz da biste ušli u pool procjenitelja."
        />
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard
              title="Podaci iz prijave"
              description={`Poslano ${p.applicationSentOn} Za promjenu podataka pošaljite novu prijavu.`}
            >
              <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-start">
                <TextField
                  id="reg-name"
                  label="Ime na lancu"
                  readOnly
                  defaultValue={p.onChainName}
                  helper={`Javno vidljivo · ${p.onChainName.length}/31 znakova`}
                />
                <TextField
                  id="reg-email"
                  label="E-mail"
                  readOnly
                  defaultValue={p.email}
                  helper="Samo u backendu, klijent ga vidi nakon dodjele"
                />
              </div>
              <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-start">
                <TextField id="reg-phone" label="Telefon" readOnly defaultValue={p.phone} />
                <TextField
                  id="reg-address"
                  label="Bazna adresa"
                  readOnly
                  defaultValue={p.baseAddress}
                  trailingIcon="location_on"
                  helper="Ne ide na lanac, služi za valove 20 i 50 km"
                />
              </div>
              <CategoryFieldset selected={p.categoryBits} readOnly />
              <div className="flex w-full flex-col gap-2">
                <p className="type-body-xs text-ink">Licenca</p>
                <FileRow name={p.licence.fileName} meta={p.licence.meta} />
              </div>
            </SectionCard>
            <OnChainSummaryCard
              name={p.onChainName}
              categories={describeCategories(p.categoryBits)}
              validUntil={p.credentialValidUntil}
            />
          </div>
          <RegistrationPanel />
        </div>
      </PageContent>
    </>
  );
}
