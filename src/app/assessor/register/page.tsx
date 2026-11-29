import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { PageContent, TopBar } from "@/components/shell";
import { Callout, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { CategoryFieldset, OnChainSummaryCard } from "@/components/assessor/application-form";
import { bitsFromMask, describeCategories } from "@/components/assessor/logic";
import { RegistrationPanel } from "@/components/assessor/registration-panel";
import { FileRow, TextField } from "@/components/assessor/ui";
import { formatHrDate } from "@/components/admin/logic";
import { getOwnAssessorApplication } from "@/server/assessors";
import { SESSION_COOKIE_NAME } from "@/server/siwe-session";

export const metadata: Metadata = { title: "Registracija · Procjenitelj · Veles" };

const STATUS = {
  PENDING: { label: "Na čekanju", tone: "attention" },
  APPROVED: { label: "Odobreno", tone: "success" },
  REJECTED: { label: "Odbijeno", tone: "danger" },
} as const;

async function loadApplication() {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? null;
  try {
    return await getOwnAssessorApplication(token);
  } catch {
    // Not signed in: the page asks the user to connect and sign in.
    return null;
  }
}

/**
 * Figma "Procjenitelj – Registracija" (37:1239): after Super Admin approval the Assessor turns the
 * Issuer-signed Credential into a ZK proof and registers on-chain. Application data is read-only.
 */
export default async function AssessorRegisterPage() {
  const p = await loadApplication();
  const breadcrumb = [{ label: "Procjenitelj", href: "/assessor" }, { label: "Moj certifikat" }];

  if (!p) {
    return (
      <>
        <TopBar breadcrumb={breadcrumb} />
        <PageContent>
          <PageHeader title="Registracija procjenitelja" />
          <Callout tone="info" title="Nema prijave za ovu adresu">
            Spojite novčanik i prijavite se (SIWE) ili{" "}
            <Link href="/assessor/apply" className="font-semibold underline underline-offset-4">
              pošaljite prijavu
            </Link>
            .
          </Callout>
        </PageContent>
      </>
    );
  }

  const bits = bitsFromMask(p.categories);
  const sentOn = formatHrDate(new Date(p.createdAt));
  const validUntil = p.credential ? formatHrDate(new Date(p.credential.expiry * 1000)) : "Postavlja super admin";
  const status = STATUS[p.status];

  return (
    <>
      <TopBar breadcrumb={breadcrumb} />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              Registracija procjenitelja
              <StatusBadge label={status.label} tone={status.tone} />
            </span>
          }
          description={
            p.status === "APPROVED"
              ? "Super admin je provjerio vaše dokumente i potpisao vjerodajnicu. Generirajte ZK dokaz da biste ušli u pool procjenitelja."
              : p.status === "PENDING"
                ? "Super admin još pregledava vaše dokumente. Registracija postaje dostupna nakon odobrenja."
                : `Prijava je odbijena${p.rejectionReason ? `: ${p.rejectionReason}` : "."} Možete poslati novu prijavu.`
          }
        />
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard
              title="Podaci iz prijave"
              description={`Poslano ${sentOn} Za promjenu podataka pošaljite novu prijavu.`}
            >
              <div className="flex w-full flex-col gap-4 sm:flex-row sm:items-start">
                <TextField
                  id="reg-name"
                  label="Ime na lancu"
                  readOnly
                  defaultValue={p.name}
                  helper={`Javno vidljivo · ${p.name.length}/31 znakova`}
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
                  defaultValue={p.baseLocation}
                  trailingIcon="location_on"
                  helper="Ne ide na lanac, služi za valove 20 i 50 km"
                />
              </div>
              <CategoryFieldset selected={bits} readOnly />
              <div className="flex w-full flex-col gap-2">
                <p className="type-body-xs text-ink">Licenca</p>
                <FileRow name="Šifrirana licenca (IPFS)" meta={p.licenceCid} />
              </div>
            </SectionCard>
            <OnChainSummaryCard name={p.name} categories={describeCategories(bits)} validUntil={validUntil} />
          </div>
          <RegistrationPanel credential={p.credential} sentOn={sentOn} validUntil={validUntil} />
        </div>
      </PageContent>
    </>
  );
}
