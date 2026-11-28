"use client";

import * as React from "react";
import { Callout, FilterTab, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button, MaterialIcon } from "@/components/ui";
import {
  ASSESSOR_APPLICATIONS,
  DEFAULT_CREDENTIAL_EXPIRY,
  type AssessorApplication,
  type AssessorApplicationStatus,
} from "./data";
import { shortAddress, validateExpiryDate } from "./logic";
import {
  ActionStatus,
  AdminCell,
  AdminField,
  AdminRow,
  AdminSearch,
  AdminTable,
  DetailRow,
  FileRow,
  PersonCell,
  simulateTransaction,
} from "./ui";
import { downloadCsv } from "./csv";

const TABS: { status: AssessorApplicationStatus; label: string }[] = [
  { status: "pending", label: "Na čekanju" },
  { status: "approved", label: "Odobreni" },
  { status: "rejected", label: "Odbijeni" },
];

const STATUS_BADGE: Record<AssessorApplicationStatus, { label: string; tone: "attention" | "success" | "danger" }> = {
  pending: { label: "Na čekanju", tone: "attention" },
  approved: { label: "Odobreno", tone: "success" },
  rejected: { label: "Odbijeno", tone: "danger" },
};

const COLUMNS = [
  { key: "assessor", label: "Procjenitelj" },
  { key: "categories", label: "Kategorije", width: 162 },
  { key: "location", label: "Lokacija", width: 122 },
  { key: "submitted", label: "Poslano", width: 112 },
  { key: "status", label: "Status", width: 126 },
];

function matchesQuery(app: AssessorApplication, query: string) {
  const q = query.trim().toLowerCase();
  return !q || app.name.toLowerCase().includes(q) || app.email.toLowerCase().includes(q);
}

type Decision = { id: string; state: "pending" | "success"; kind: "approve" | "reject" } | null;

export function ApplicationsView() {
  const [applications, setApplications] = React.useState(ASSESSOR_APPLICATIONS);
  const [tab, setTab] = React.useState<AssessorApplicationStatus>("pending");
  const [query, setQuery] = React.useState("");
  const [selectedId, setSelectedId] = React.useState(ASSESSOR_APPLICATIONS[0]?.id ?? null);
  const [expiry, setExpiry] = React.useState(DEFAULT_CREDENTIAL_EXPIRY);
  const [expiryTouched, setExpiryTouched] = React.useState(false);
  const [decision, setDecision] = React.useState<Decision>(null);

  const visible = applications.filter((a) => a.status === tab && matchesQuery(a, query));
  const selected = applications.find((a) => a.id === selectedId) ?? null;
  const expiryResult = validateExpiryDate(expiry);
  const expiryError = !expiryResult.ok && expiryTouched ? expiryResult.error : null;
  const busy = decision?.state === "pending";

  const select = (id: string) => {
    setSelectedId(id);
    setExpiry(DEFAULT_CREDENTIAL_EXPIRY);
    setExpiryTouched(false);
    if (decision?.state === "success") setDecision(null);
  };

  const decide = async (kind: "approve" | "reject") => {
    if (!selected || busy) return;
    if (kind === "approve" && !expiryResult.ok) {
      setExpiryTouched(true);
      return;
    }
    setDecision({ id: selected.id, state: "pending", kind });
    // TODO: on-chain — approve: Issuer signs the EdDSA Credential (server action, ISSUER_EDDSA_PRIVATE_KEY)
    // and the Registry `addAssessor` tx is sent; reject: persist the decision via Prisma.
    await simulateTransaction();
    setApplications((prev) =>
      prev.map((a) => (a.id === selected.id ? { ...a, status: kind === "approve" ? "approved" : "rejected" } : a))
    );
    setDecision({ id: selected.id, state: "success", kind });
  };

  const exportList = () =>
    downloadCsv(
      `zahtjevi-procjenitelja-${tab}.csv`,
      ["Procjenitelj", "E-mail", "Kategorije", "Lokacija", "Poslano", "Status"],
      visible.map((a) => [a.name, a.email, a.categoriesShort, a.location, a.submittedOnFull, STATUS_BADGE[a.status].label])
    );

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Zahtjevi procjenitelja" }]}
        actions={
          <Button variant="secondary" onClick={exportList}>
            Izvezi popis
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title="Zahtjevi procjenitelja"
          description="Provjerite dokumente i potpišite certifikat. Potpis koristi Issuer ključ platforme, a podaci o licenci nikad ne idu na lanac."
        />

        <div className="flex w-full flex-col gap-3 border-b border-hairline-soft pb-3 sm:flex-row sm:items-center sm:gap-1">
          <div className="flex flex-1 flex-wrap items-center gap-1" role="group" aria-label="Filtriraj zahtjeve">
            {TABS.map((t) => (
              <FilterTab
                key={t.status}
                label={t.label}
                count={applications.filter((a) => a.status === t.status).length}
                active={tab === t.status}
                onClick={() => setTab(t.status)}
              />
            ))}
          </div>
          <AdminSearch value={query} onChange={setQuery} />
        </div>

        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <AdminTable columns={COLUMNS} minWidth={660} caption="Zahtjevi procjenitelja">
              {visible.length === 0 ? (
                <AdminRow>
                  <AdminCell colSpan={COLUMNS.length} className="py-6 text-center text-mute">
                    Nema zahtjeva za odabrani filtar.
                  </AdminCell>
                </AdminRow>
              ) : (
                visible.map((app) => (
                  <AdminRow
                    key={app.id}
                    selected={app.id === selectedId}
                    onClick={() => select(app.id)}
                    className="cursor-pointer"
                  >
                    <AdminCell>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          select(app.id);
                        }}
                        aria-pressed={app.id === selectedId}
                        className="block w-full cursor-pointer rounded-sm text-left focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
                      >
                        <PersonCell name={app.name} email={app.email} />
                      </button>
                    </AdminCell>
                    <AdminCell className="whitespace-nowrap">{app.categoriesShort}</AdminCell>
                    <AdminCell>{app.location}</AdminCell>
                    <AdminCell>{app.submittedOn}</AdminCell>
                    <AdminCell>
                      <StatusBadge {...STATUS_BADGE[app.status]} />
                    </AdminCell>
                  </AdminRow>
                ))
              )}
            </AdminTable>
          </div>

          <div className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
            {selected ? (
              <SectionCard title={selected.name} description={`Prijava od ${selected.submittedOnFull} · adresa ${shortAddress(selected.walletAddress)}`}>
                <dl className="flex flex-col gap-4">
                  <DetailRow label="Kategorije" value={selected.categoriesFull} />
                  <DetailRow label="Bazna adresa" value={selected.baseAddress} />
                  <DetailRow label="Telefon" value={selected.phone} />
                  <DetailRow label="Broj licence" value={selected.licenceNumber} />
                </dl>
                <FileRow
                  name={selected.licenceFile.name}
                  meta={selected.licenceFile.meta}
                  trailing={
                    <button
                      type="button"
                      aria-label={`Otvori ${selected.licenceFile.name}`}
                      className="flex size-8 cursor-pointer items-center justify-center rounded-md text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
                    >
                      <MaterialIcon name="open_in_new" size="sm" />
                    </button>
                  }
                />

                {selected.status === "pending" ? (
                  <>
                    <AdminField
                      id="credential-expiry"
                      label="Rok valjanosti certifikata"
                      helper="Nakon isteka procjenitelj ne dobiva nove pozive."
                      error={expiryError}
                      value={expiry}
                      inputMode="numeric"
                      onChange={(e) => setExpiry(e.target.value)}
                      onBlur={() => setExpiryTouched(true)}
                      disabled={busy}
                    />
                    <Callout title="Prije potpisa" tone="info" icon="error">
                      Provjerite licencu u registru i podudara li se ime s dokumentom. Odobrenje se ne može povući,
                      samo opozvati.
                    </Callout>
                    <div className="flex w-full gap-2">
                      <Button className="flex-1" onClick={() => decide("approve")} aria-disabled={busy || undefined}>
                        {busy && decision?.kind === "approve" ? "Potpisivanje…" : "Odobri i potpiši"}
                      </Button>
                      <Button variant="secondary" onClick={() => decide("reject")} aria-disabled={busy || undefined}>
                        Odbij
                      </Button>
                    </div>
                    {busy ? (
                      <ActionStatus state="pending">
                        {decision?.kind === "approve"
                          ? "Issuer potpisuje certifikat i šalje transakciju…"
                          : "Spremanje odluke…"}
                      </ActionStatus>
                    ) : null}
                  </>
                ) : (
                  <div className="flex flex-col gap-2">
                    <div className="flex items-center gap-2 type-body-xs text-body">
                      Status zahtjeva: <StatusBadge {...STATUS_BADGE[selected.status]} />
                    </div>
                    {decision?.id === selected.id && decision.state === "success" ? (
                      <ActionStatus state="success">
                        {decision.kind === "approve"
                          ? `Certifikat potpisan, vrijedi do ${expiry}.`
                          : "Zahtjev je odbijen. Procjenitelj će dobiti obavijest."}
                      </ActionStatus>
                    ) : null}
                  </div>
                )}
              </SectionCard>
            ) : (
              <SectionCard title="Odaberite zahtjev" description="Kliknite redak u tablici za pregled dokumenata." />
            )}
          </div>
        </div>
      </PageContent>
    </>
  );
}
