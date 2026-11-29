"use client";

import * as React from "react";
import { Callout, FilterTab, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button, MaterialIcon } from "@/components/ui";
import { bitsFromMask, describeCategories } from "@/components/assessor/logic";
import {
  approveAssessorApplicationAction,
  getAssessorApplicationDocumentAction,
  listAssessorApplicationsAction,
  rejectAssessorApplicationAction,
} from "@/server/actions/assessors";
import type { AssessorApplicationView } from "@/server/assessors";
import { formatHrDate, shortAddress, validateExpiryDate } from "./logic";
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
} from "./ui";
import { downloadCsv } from "./csv";

type AssessorApplicationStatus = AssessorApplicationView["status"];

const TABS: { status: AssessorApplicationStatus; label: string }[] = [
  { status: "PENDING", label: "Na čekanju" },
  { status: "APPROVED", label: "Odobreni" },
  { status: "REJECTED", label: "Odbijeni" },
];

const STATUS_BADGE: Record<AssessorApplicationStatus, { label: string; tone: "attention" | "success" | "danger" }> = {
  PENDING: { label: "Na čekanju", tone: "attention" },
  APPROVED: { label: "Odobreno", tone: "success" },
  REJECTED: { label: "Odbijeno", tone: "danger" },
};

const COLUMNS = [
  { key: "assessor", label: "Procjenitelj" },
  { key: "categories", label: "Kategorije", width: 162 },
  { key: "location", label: "Lokacija", width: 122 },
  { key: "submitted", label: "Poslano", width: 112 },
  { key: "status", label: "Status", width: 126 },
];

const IPFS_GATEWAY = process.env.NEXT_PUBLIC_IPFS_GATEWAY_URL ?? "https://gateway.pinata.cloud";

/** One year from today, the server's default Credential validity. */
function defaultExpiry(): string {
  const date = new Date();
  date.setUTCFullYear(date.getUTCFullYear() + 1);
  return formatHrDate(date);
}

/** Last comma part of the base location ("Ozaljska 93, Zagreb" → "Zagreb"). */
function city(baseLocation: string): string {
  return baseLocation.split(",").pop()?.trim() || baseLocation;
}

const categoriesOf = (app: AssessorApplicationView) => describeCategories(bitsFromMask(app.categories));
const submittedOn = (app: AssessorApplicationView) => formatHrDate(new Date(app.createdAt));

/** Downloads the encrypted licence from IPFS, decrypts it in this browser and opens the PDF. */
async function openLicence(applicationId: string) {
  const doc = await getAssessorApplicationDocumentAction(applicationId);
  if (!doc.ok) throw new Error(doc.error);
  const response = await fetch(`${IPFS_GATEWAY}/ipfs/${doc.licenceCid}`);
  if (!response.ok) throw new Error("Licenca nije dostupna na IPFS-u.");
  const { decryptJobPayload } = await import("@/lib/job-encryption");
  const [pdf] = (await decryptJobPayload(new Uint8Array(await response.arrayBuffer()), doc.licenceKey)).photos;
  const bytes = Uint8Array.from(atob(pdf.data), (c) => c.charCodeAt(0));
  window.open(URL.createObjectURL(new Blob([bytes], { type: pdf.type || "application/pdf" })), "_blank");
}

function matchesQuery(app: AssessorApplicationView, query: string) {
  const q = query.trim().toLowerCase();
  return !q || app.name.toLowerCase().includes(q) || app.email.toLowerCase().includes(q);
}

type Decision = { id: string; state: "pending" | "success"; kind: "approve" | "reject" } | null;

export function ApplicationsView() {
  const [applications, setApplications] = React.useState<AssessorApplicationView[]>([]);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [actionError, setActionError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<AssessorApplicationStatus>("PENDING");
  const [query, setQuery] = React.useState("");
  const [selectedId, setSelectedId] = React.useState<string | null>(null);
  const [expiry, setExpiry] = React.useState(defaultExpiry);
  const [expiryTouched, setExpiryTouched] = React.useState(false);
  const [decision, setDecision] = React.useState<Decision>(null);

  React.useEffect(() => {
    void listAssessorApplicationsAction().then((result) => {
      if (!result.ok) {
        setLoadError(result.status === 401 || result.status === 403 ? "Prijavite se kao super admin." : result.error);
        return;
      }
      setApplications(result.applications);
      setSelectedId(result.applications.find((a) => a.status === "PENDING")?.id ?? null);
    });
  }, []);

  const visible = applications.filter((a) => a.status === tab && matchesQuery(a, query));
  const selected = applications.find((a) => a.id === selectedId) ?? null;
  const expiryResult = validateExpiryDate(expiry);
  const expiryError = !expiryResult.ok && expiryTouched ? expiryResult.error : null;
  const busy = decision?.state === "pending";

  const select = (id: string) => {
    setSelectedId(id);
    setExpiry(defaultExpiry());
    setExpiryTouched(false);
    setActionError(null);
    if (decision?.state === "success") setDecision(null);
  };

  const decide = async (kind: "approve" | "reject") => {
    if (!selected || busy) return;
    if (kind === "approve" && !expiryResult.ok) {
      setExpiryTouched(true);
      return;
    }
    setDecision({ id: selected.id, state: "pending", kind });
    setActionError(null);
    const result =
      kind === "approve" && expiryResult.ok
        ? await approveAssessorApplicationAction({
            applicationId: selected.id,
            expiry: Math.floor(expiryResult.value.getTime() / 1000),
          })
        : await rejectAssessorApplicationAction({ applicationId: selected.id });
    if (!result.ok) {
      setActionError(result.error);
      setDecision(null);
      return;
    }
    setApplications((prev) => prev.map((a) => (a.id === result.application.id ? result.application : a)));
    setDecision({ id: selected.id, state: "success", kind });
  };

  const exportList = () =>
    downloadCsv(
      `zahtjevi-procjenitelja-${tab.toLowerCase()}.csv`,
      ["Procjenitelj", "E-mail", "Kategorije", "Lokacija", "Poslano", "Status"],
      visible.map((a) => [a.name, a.email, categoriesOf(a), a.baseLocation, submittedOn(a), STATUS_BADGE[a.status].label])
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

        {loadError ? (
          <Callout tone="danger" title="Zahtjevi nisu učitani">
            {loadError}
          </Callout>
        ) : null}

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
                    <AdminCell>{categoriesOf(app)}</AdminCell>
                    <AdminCell>{city(app.baseLocation)}</AdminCell>
                    <AdminCell>{submittedOn(app)}</AdminCell>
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
              <SectionCard
                title={selected.name}
                description={`Prijava od ${submittedOn(selected)} · adresa ${shortAddress(selected.walletAddress)}`}
              >
                <dl className="flex flex-col gap-4">
                  <DetailRow label="Kategorije" value={categoriesOf(selected)} />
                  <DetailRow label="Bazna adresa" value={selected.baseLocation} />
                  <DetailRow label="Telefon" value={selected.phone} />
                  <DetailRow label="E-mail" value={selected.email} />
                </dl>
                <FileRow
                  name="Licenca (PDF)"
                  meta={`Šifrirano na IPFS-u · ${selected.licenceCid.slice(0, 12)}…`}
                  trailing={
                    <button
                      type="button"
                      aria-label="Otvori licencu"
                      onClick={() => openLicence(selected.id).catch((err: Error) => setActionError(err.message))}
                      className="flex size-8 cursor-pointer items-center justify-center rounded-md text-ink focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)]"
                    >
                      <MaterialIcon name="open_in_new" size="sm" />
                    </button>
                  }
                />

                {actionError ? <ActionStatus state="error">{actionError}</ActionStatus> : null}

                {selected.status === "PENDING" ? (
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
                        {decision?.kind === "approve" ? "Issuer potpisuje vjerodajnicu…" : "Spremanje odluke…"}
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
                          ? `Vjerodajnica potpisana, vrijedi do ${expiry}. Procjenitelj se sada može registrirati.`
                          : "Zahtjev je odbijen."}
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
