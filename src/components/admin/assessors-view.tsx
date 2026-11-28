"use client";

import * as React from "react";
import { Callout, FilterTab, PageHeader, StatusBadge, type StatusTone } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui";
import { downloadCsv } from "./csv";
import { ASSESSOR_STATUS_LABEL, CERTIFIED_ASSESSORS, type AssessorStatus, type CertifiedAssessor } from "./data";
import { shortAddress, validateRevokeReason } from "./logic";
import {
  ActionStatus,
  AdminCell,
  AdminField,
  AdminRow,
  AdminSearch,
  AdminTable,
  PersonCell,
  simulateTransaction,
} from "./ui";

type AssessorTab = "active" | "expiring" | "revoked";

const TABS: { key: AssessorTab; label: string; filter: (a: CertifiedAssessor) => boolean }[] = [
  { key: "active", label: "Aktivni", filter: (a) => a.status !== "revoked" },
  { key: "expiring", label: "Istječu uskoro", filter: (a) => a.status === "expiring" },
  { key: "revoked", label: "Opozvani", filter: (a) => a.status === "revoked" },
];

const STATUS_TONE: Record<AssessorStatus, StatusTone> = {
  active: "success",
  expiring: "attention",
  revoked: "danger",
};

const COLUMNS = [
  { key: "assessor", label: "Procjenitelj" },
  { key: "categories", label: "Kategorije", width: 162 },
  { key: "accepted", label: "Prihvaćeno", width: 122 },
  { key: "completed", label: "Završeno", width: 102 },
  { key: "disputes", label: "Sporovi", width: 92 },
  { key: "expiry", label: "Certifikat do", width: 132 },
  { key: "status", label: "Status", width: 142 },
  { key: "action", label: "Akcija", width: 112 },
];

function jobsSentence(ids: number[]): string {
  const refs = ids.map((id) => `#${id}`);
  const list = refs.length > 1 ? `${refs.slice(0, -1).join(", ")} i ${refs[refs.length - 1]}` : refs[0];
  return ids.length > 1
    ? `Poslovi ${list} vraćaju se klijentima na ponovno slanje ponuda. Depoziti ostaju zaključani dok posao ne preuzme drugi procjenitelj.`
    : `Posao ${list} vraća se klijentu na ponovno slanje ponuda. Depozit ostaje zaključan dok posao ne preuzme drugi procjenitelj.`;
}

function jobsTitle(count: number): string {
  if (count === 1) return "1 posao je u tijeku";
  if (count >= 2 && count <= 4) return `${count} posla su u tijeku`;
  return `${count} poslova je u tijeku`;
}

export function AssessorsView() {
  const [assessors, setAssessors] = React.useState(CERTIFIED_ASSESSORS);
  const [tab, setTab] = React.useState<AssessorTab>("active");
  const [query, setQuery] = React.useState("");
  const [revokeTarget, setRevokeTarget] = React.useState<CertifiedAssessor | null>(null);
  const [lastRevoked, setLastRevoked] = React.useState<string | null>(null);

  const activeTab = TABS.find((t) => t.key === tab) ?? TABS[0];
  const q = query.trim().toLowerCase();
  const visible = assessors.filter(
    (a) => activeTab.filter(a) && (!q || a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
  );

  const exportList = () =>
    downloadCsv(
      `procjenitelji-${tab}.csv`,
      ["Procjenitelj", "E-mail", "Kategorije", "Prihvaćeno", "Završeno", "Sporovi", "Certifikat do", "Status"],
      visible.map((a) => [
        a.name,
        a.email,
        a.categories,
        `${a.accepted} / ${a.offered}`,
        a.completed,
        a.disputes,
        a.credentialExpiry,
        ASSESSOR_STATUS_LABEL[a.status],
      ])
    );

  const onRevoked = (id: string) => {
    setAssessors((prev) => prev.map((a) => (a.id === id ? { ...a, status: "revoked", activeJobIds: [] } : a)));
    setLastRevoked(assessors.find((a) => a.id === id)?.name ?? null);
    setRevokeTarget(null);
  };

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Procjenitelji" }]}
        actions={
          <Button variant="secondary" onClick={exportList}>
            Izvezi popis
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title="Procjenitelji"
          description="Certificirani procjenitelji i njihov rad na platformi. Opoziv se odmah upisuje na lanac: procjenitelj više ne dobiva pozive niti može predati izvještaj."
        />

        <div className="flex w-full flex-col gap-3 border-b border-hairline-soft pb-3 sm:flex-row sm:items-center sm:gap-1">
          <div className="flex flex-1 flex-wrap items-center gap-1" role="group" aria-label="Filtriraj procjenitelje">
            {TABS.map((t) => (
              <FilterTab
                key={t.key}
                label={t.label}
                count={assessors.filter(t.filter).length}
                active={tab === t.key}
                onClick={() => setTab(t.key)}
              />
            ))}
          </div>
          <AdminSearch value={query} onChange={setQuery} />
        </div>

        {lastRevoked ? (
          <Callout tone="success" title="Certifikat opozvan">
            Opoziv za {lastRevoked} upisan je na lanac. Procjenitelj više ne dobiva pozive.
          </Callout>
        ) : null}

        <AdminTable columns={COLUMNS} minWidth={980} caption="Certificirani procjenitelji">
          {visible.length === 0 ? (
            <AdminRow>
              <AdminCell colSpan={COLUMNS.length} className="py-6 text-center text-mute">
                Nema procjenitelja za odabrani filtar.
              </AdminCell>
            </AdminRow>
          ) : (
            visible.map((a) => (
              <AdminRow key={a.id} selected={revokeTarget?.id === a.id}>
                <AdminCell>
                  <PersonCell name={a.name} email={a.email} />
                </AdminCell>
                <AdminCell className="whitespace-nowrap">{a.categories}</AdminCell>
                <AdminCell>
                  {a.accepted} / {a.offered}
                </AdminCell>
                <AdminCell>{a.completed}</AdminCell>
                <AdminCell>{a.disputes}</AdminCell>
                <AdminCell className="whitespace-nowrap">{a.credentialExpiry}</AdminCell>
                <AdminCell>
                  <StatusBadge label={ASSESSOR_STATUS_LABEL[a.status]} tone={STATUS_TONE[a.status]} />
                </AdminCell>
                <AdminCell>
                  {a.status === "revoked" ? (
                    <span className="type-caption-sm text-mute">—</span>
                  ) : (
                    <Button
                      variant="tertiary"
                      size="tertiary"
                      onClick={() => setRevokeTarget(a)}
                      aria-label={`Opozovi certifikat: ${a.name}`}
                    >
                      Opozovi
                    </Button>
                  )}
                </AdminCell>
              </AdminRow>
            ))
          )}
        </AdminTable>
      </PageContent>

      <RevokeCredentialDialog
        assessor={revokeTarget}
        onOpenChange={(open) => !open && setRevokeTarget(null)}
        onRevoked={onRevoked}
      />
    </>
  );
}

/** Figma "dialog: Opozovi certifikat" (58:3460). */
function RevokeCredentialDialog({
  assessor,
  onOpenChange,
  onRevoked,
}: {
  assessor: CertifiedAssessor | null;
  onOpenChange: (open: boolean) => void;
  onRevoked: (id: string) => void;
}) {
  const [reason, setReason] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [pending, setPending] = React.useState(false);

  React.useEffect(() => {
    if (assessor) {
      setReason("");
      setTouched(false);
      setPending(false);
    }
  }, [assessor]);

  const result = validateRevokeReason(reason);
  const error = touched && !result.ok ? result.error : null;

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessor || pending) return;
    setTouched(true);
    if (!result.ok) return;
    setPending(true);
    // TODO: on-chain — Registry `revokeAssessor(address, reasonHash)` signed by the Super Admin wallet;
    // the reason itself is stored off-chain via Prisma.
    await simulateTransaction();
    onRevoked(assessor.id);
  };

  return (
    <Dialog open={assessor !== null} onOpenChange={(open) => !pending && onOpenChange(open)}>
      {assessor ? (
        <DialogContent hideClose className="max-w-[calc(100vw-32px)] gap-4 rounded-lg sm:max-w-[520px]">
          <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
            <DialogHeader className="gap-1 space-y-0 pr-6">
              <DialogTitle className="type-heading-md">
                Opozvati certifikat za {assessor.nameAccusative}?
              </DialogTitle>
              <p className="type-caption-sm text-mute">
                Licenca {assessor.licenceNumber} · adresa {shortAddress(assessor.walletAddress)}
              </p>
            </DialogHeader>
            <DialogDescription className="type-body-sm text-body">
              Opoziv se upisuje na lanac i ne može se poništiti. Za ponovni rad procjenitelj mora poslati novi zahtjev.
            </DialogDescription>
            {assessor.activeJobIds.length > 0 ? (
              <Callout tone="warning" title={jobsTitle(assessor.activeJobIds.length)}>
                {jobsSentence(assessor.activeJobIds)}
              </Callout>
            ) : null}
            <AdminField
              id="revoke-reason"
              label="Razlog opoziva"
              helper="Razlog vidi procjenitelj i ostaje zapisan uz opoziv."
              error={error}
              value={reason}
              placeholder="npr. Licenca suspendirana odlukom HKPS-a"
              onChange={(e) => setReason(e.target.value)}
              onBlur={() => setTouched(true)}
              disabled={pending}
              autoFocus
              className="gap-2"
            />
            {pending ? <ActionStatus state="pending">Opoziv se upisuje na lanac…</ActionStatus> : null}
            <DialogFooter className="gap-2 sm:space-x-0">
              <Button type="button" variant="secondary" onClick={() => onOpenChange(false)} disabled={pending}>
                Odustani
              </Button>
              <Button type="submit" aria-disabled={pending || undefined}>
                {pending ? "Opozivanje…" : "Opozovi certifikat"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      ) : null}
    </Dialog>
  );
}
