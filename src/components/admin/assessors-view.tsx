"use client";

import * as React from "react";
import { usePublicClient, useWalletClient } from "wagmi";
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
import { bitsFromMask, describeCategories } from "@/components/assessor/logic";
import { assessorRegistryAbi, getConfiguredAssessorRegistryAddress } from "@/lib/assessor-registry";
import { listAssessorsAction, recordAssessorRevocationAction } from "@/server/actions/assessors";
import type { AssessorView } from "@/server/assessors";
import { downloadCsv } from "./csv";
import {
  ASSESSOR_STATUS_LABEL,
  assessorStatus,
  formatHrDate,
  shortAddress,
  validateRevokeReason,
  type AssessorStatus,
} from "./logic";
import { ActionStatus, AdminCell, AdminField, AdminRow, AdminSearch, AdminTable, PersonCell } from "./ui";

type AssessorTab = "active" | "expiring" | "revoked";
type Row = AssessorView & { status: AssessorStatus };

const TABS: { key: AssessorTab; label: string; filter: (a: Row) => boolean }[] = [
  { key: "active", label: "Aktivni", filter: (a) => a.status !== "revoked" },
  { key: "expiring", label: "Istječu uskoro", filter: (a) => a.status === "expiring" },
  { key: "revoked", label: "Opozvani", filter: (a) => a.status === "revoked" },
];

const STATUS_TONE: Record<AssessorStatus, StatusTone> = {
  unregistered: "neutral",
  active: "success",
  expiring: "attention",
  expired: "danger",
  revoked: "danger",
};

const COLUMNS = [
  { key: "assessor", label: "Procjenitelj" },
  { key: "categories", label: "Kategorije", width: 162 },
  { key: "completed", label: "Završeno", width: 102 },
  { key: "disputes", label: "Sporovi", width: 92 },
  { key: "missed", label: "Propušteno", width: 112 },
  { key: "expiry", label: "Vjerodajnica do", width: 132 },
  { key: "status", label: "Status", width: 142 },
  { key: "action", label: "Akcija", width: 112 },
];

const expiryLabel = (a: AssessorView) => (a.onChain.expiry ? formatHrDate(new Date(a.onChain.expiry * 1000)) : "—");

export function AssessorsView() {
  const [assessors, setAssessors] = React.useState<AssessorView[]>([]);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [tab, setTab] = React.useState<AssessorTab>("active");
  const [query, setQuery] = React.useState("");
  const [revokeTarget, setRevokeTarget] = React.useState<AssessorView | null>(null);
  const [lastRevoked, setLastRevoked] = React.useState<string | null>(null);

  React.useEffect(() => {
    void listAssessorsAction().then((result) => {
      if (!result.ok) {
        setLoadError(result.status === 401 || result.status === 403 ? "Prijavite se kao super admin." : result.error);
        return;
      }
      setAssessors(result.assessors);
    });
  }, []);

  const now = Math.floor(Date.now() / 1000);
  const rows: Row[] = assessors.map((a) => ({
    ...a,
    status: assessorStatus({ active: a.active, revokedAt: a.revokedAt, expiry: a.onChain.expiry }, now),
  }));
  const activeTab = TABS.find((t) => t.key === tab) ?? TABS[0];
  const q = query.trim().toLowerCase();
  const visible = rows.filter(
    (a) => activeTab.filter(a) && (!q || a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q))
  );

  const exportList = () =>
    downloadCsv(
      `procjenitelji-${tab}.csv`,
      ["Procjenitelj", "E-mail", "Kategorije", "Završeno", "Sporovi", "Propušteno", "Vjerodajnica do", "Status"],
      visible.map((a) => [
        a.name,
        a.email,
        describeCategories(bitsFromMask(a.categories)),
        a.onChain.completedJobs,
        a.onChain.disputedJobs,
        a.onChain.missedJobs,
        expiryLabel(a),
        ASSESSOR_STATUS_LABEL[a.status],
      ])
    );

  const onRevoked = (updated: AssessorView) => {
    setAssessors((prev) => prev.map((a) => (a.walletAddress === updated.walletAddress ? updated : a)));
    setLastRevoked(updated.name);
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
                count={rows.filter(t.filter).length}
                active={tab === t.key}
                onClick={() => setTab(t.key)}
              />
            ))}
          </div>
          <AdminSearch value={query} onChange={setQuery} />
        </div>

        {loadError ? (
          <Callout tone="danger" title="Procjenitelji nisu učitani">
            {loadError}
          </Callout>
        ) : null}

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
              <AdminRow key={a.walletAddress} selected={revokeTarget?.walletAddress === a.walletAddress}>
                <AdminCell>
                  <PersonCell name={a.name} email={a.email} />
                </AdminCell>
                <AdminCell>{describeCategories(bitsFromMask(a.categories))}</AdminCell>
                <AdminCell>{a.onChain.completedJobs}</AdminCell>
                <AdminCell>{a.onChain.disputedJobs}</AdminCell>
                <AdminCell>{a.onChain.missedJobs}</AdminCell>
                <AdminCell className="whitespace-nowrap">{expiryLabel(a)}</AdminCell>
                <AdminCell>
                  <StatusBadge label={ASSESSOR_STATUS_LABEL[a.status]} tone={STATUS_TONE[a.status]} />
                </AdminCell>
                <AdminCell>
                  {a.onChain.active ? (
                    <Button
                      variant="tertiary"
                      size="tertiary"
                      onClick={() => setRevokeTarget(a)}
                      aria-label={`Opozovi certifikat: ${a.name}`}
                    >
                      Opozovi
                    </Button>
                  ) : (
                    <span className="type-caption-sm text-mute" title={a.revocationReason ?? undefined}>
                      —
                    </span>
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
  assessor: AssessorView | null;
  onOpenChange: (open: boolean) => void;
  onRevoked: (assessor: AssessorView) => void;
}) {
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [reason, setReason] = React.useState("");
  const [touched, setTouched] = React.useState(false);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (assessor) {
      setReason("");
      setTouched(false);
      setPending(false);
      setError(null);
    }
  }, [assessor]);

  const result = validateRevokeReason(reason);
  const fieldError = touched && !result.ok ? result.error : null;

  const confirm = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!assessor || pending) return;
    setTouched(true);
    if (!result.ok) return;
    const registry = getConfiguredAssessorRegistryAddress();
    if (!walletClient || !publicClient || !registry) {
      setError("Spojite novčanik super admina na podržanu mrežu.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const hash = await walletClient.writeContract({
        address: registry,
        abi: assessorRegistryAbi,
        functionName: "revokeAssessor",
        args: [assessor.walletAddress, result.value],
        account: walletClient.account,
        chain: walletClient.chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija revokeAssessor nije uspjela.");
      const saved = await recordAssessorRevocationAction(hash);
      if (!saved.ok) throw new Error(`Opoziv je na lancu, ali spremanje nije uspjelo: ${saved.error}`);
      onRevoked({
        ...assessor,
        active: false,
        revokedAt: saved.assessor.revokedAt ? new Date(saved.assessor.revokedAt).toISOString() : new Date().toISOString(),
        revocationReason: result.value,
        onChain: { ...assessor.onChain, active: false },
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setPending(false);
    }
  };

  return (
    <Dialog open={assessor !== null} onOpenChange={(open) => !pending && onOpenChange(open)}>
      {assessor ? (
        <DialogContent hideClose className="max-w-[calc(100vw-32px)] gap-4 rounded-lg sm:max-w-[520px]">
          <form onSubmit={confirm} className="flex flex-col gap-4" noValidate>
            <DialogHeader className="gap-1 space-y-0 pr-6">
              <DialogTitle className="type-heading-md">Opozvati vjerodajnicu za: {assessor.name}?</DialogTitle>
              <p className="type-caption-sm text-mute">adresa {shortAddress(assessor.walletAddress)}</p>
            </DialogHeader>
            <DialogDescription className="type-body-sm text-body">
              Opoziv se upisuje na lanac i ne može se poništiti. Za ponovni rad procjenitelj mora poslati novi zahtjev.
            </DialogDescription>
            <AdminField
              id="revoke-reason"
              label="Razlog opoziva"
              helper="Razlog se upisuje na lanac uz opoziv i javno je vidljiv."
              error={fieldError}
              value={reason}
              placeholder="npr. Licenca suspendirana odlukom HKPS-a"
              onChange={(e) => setReason(e.target.value)}
              onBlur={() => setTouched(true)}
              disabled={pending}
              autoFocus
              className="gap-2"
            />
            {pending ? <ActionStatus state="pending">Opoziv se upisuje na lanac…</ActionStatus> : null}
            {error ? <ActionStatus state="error">{error}</ActionStatus> : null}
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
