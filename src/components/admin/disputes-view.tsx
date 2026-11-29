"use client";

import * as React from "react";
import { usePublicClient, useReadContract, useWalletClient } from "wagmi";
import { ASSET_CATEGORIES, Callout, FilterTab, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { DecryptedJobDescription } from "@/components/assessor/job-description";
import { Button } from "@/components/ui";
import { PLATFORM_FEE_PERCENT, getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import { cn, ipfsGatewayUrl } from "@/lib/utils";
import { getJobSecretsAction, getReportSecretsAction, listDisputesAction, syncJobStatusAction } from "@/server/actions/jobs";
import type { Dispute, JobSecrets, ReportSecrets } from "@/server/job-access";
import { SPLIT_STEP_PERCENT, computeDisputeSplit, formatFeeBps, formatMeurc, shortAddress, snapSplitPercent } from "./logic";
import { decryptReportPdf } from "./report";
import { ActionStatus, DetailRow, FileRow } from "./ui";

const PRESETS = [
  { label: "Sve klijentu", percent: 0 },
  { label: "Pola-pola", percent: 50 },
  { label: "Sve procjenitelju", percent: 100 },
];

// shortcut: no e-mail to the Client and Assessor after resolveDispute (out of scope for #27); add a Resend notice later.

export function DisputesView() {
  const [disputes, setDisputes] = React.useState<Dispute[] | null>(null);
  const [loadError, setLoadError] = React.useState<string | null>(null);
  const [selectedId, setSelectedId] = React.useState<number | null>(null);
  const [resolved, setResolved] = React.useState<{ jobId: number; message: string } | null>(null);

  React.useEffect(() => {
    void listDisputesAction().then((result) => {
      if (!result.ok) {
        setLoadError(result.status === 401 || result.status === 403 ? "Prijavite se kao super admin." : result.error);
        return;
      }
      setDisputes(result.disputes);
      setSelectedId(result.disputes[0]?.onChainJobId ?? null);
    });
  }, []);

  const selected = disputes?.find((d) => d.onChainJobId === selectedId) ?? null;

  const onResolved = (jobId: number, message: string) => {
    const rest = disputes?.filter((d) => d.onChainJobId !== jobId) ?? [];
    setResolved({ jobId, message });
    setDisputes(rest);
    setSelectedId(rest[0]?.onChainJobId ?? null);
  };

  return (
    <>
      <TopBar breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Sporovi" }]} />
      <PageContent>
        <PageHeader
          title="Sporovi"
          description="Poslovi u sporu. Ključeve opisa i izvještaja imate kao super admin samo dok je posao u sporu."
        />

        {resolved ? (
          <Callout tone="success" title={`Spor za posao #${resolved.jobId} riješen`}>
            {resolved.message}
          </Callout>
        ) : null}
        {loadError ? <ActionStatus state="error">{loadError}</ActionStatus> : null}
        {!disputes && !loadError ? <p className="type-body-xs text-mute">Učitavam sporove…</p> : null}
        {disputes?.length === 0 ? <p className="type-body-sm text-body">Nema otvorenih sporova.</p> : null}

        {disputes && disputes.length > 1 ? (
          <div className="flex flex-wrap gap-1" role="group" aria-label="Odabir spora">
            {disputes.map((d) => (
              <FilterTab
                key={d.onChainJobId}
                label={`Posao #${d.onChainJobId}`}
                active={d.onChainJobId === selectedId}
                onClick={() => setSelectedId(d.onChainJobId)}
              />
            ))}
          </div>
        ) : null}

        {selected ? <DisputeDetail key={selected.onChainJobId} dispute={selected} onResolved={onResolved} /> : null}
      </PageContent>
    </>
  );
}

function DisputeDetail({
  dispute,
  onResolved,
}: {
  dispute: Dispute;
  onResolved: (jobId: number, message: string) => void;
}) {
  const jobId = dispute.onChainJobId;
  const escrow = BigInt(dispute.price);
  const jobMarket = getConfiguredJobMarketAddress();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const { data: feeBpsRaw } = useReadContract({
    address: jobMarket ?? undefined,
    abi: jobMarketAbi,
    functionName: "feeBps",
    query: { enabled: !!jobMarket },
  });
  // The on-chain fee is authoritative; the default only covers the first render.
  const feeBps = feeBpsRaw === undefined ? PLATFORM_FEE_PERCENT * 100 : Number(feeBpsRaw);

  const [secrets, setSecrets] = React.useState<JobSecrets | null>(null);
  const [report, setReport] = React.useState<ReportSecrets | null>(null);
  const [secretsError, setSecretsError] = React.useState<string | null>(null);
  const [assessorPercent, setAssessorPercent] = React.useState(50);
  const [percentText, setPercentText] = React.useState("50");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    void getJobSecretsAction(jobId).then((r) => (r.ok ? setSecrets(r.secrets) : setSecretsError(r.error)));
    void getReportSecretsAction(jobId).then((r) => (r.ok ? setReport(r.report) : setSecretsError(r.error)));
  }, [jobId]);

  const split = computeDisputeSplit(escrow, assessorPercent, feeBps);
  const clientPercent = 100 - assessorPercent;
  const feeLabel = formatFeeBps(feeBps).replace(" ", "");
  const category = secrets ? ASSET_CATEGORIES[secrets.category] : null;

  const setPercent = (value: number) => {
    const snapped = snapSplitPercent(value);
    setAssessorPercent(snapped);
    setPercentText(String(snapped));
  };

  const resolve = async () => {
    if (busy) return;
    if (!walletClient || !publicClient || !jobMarket) {
      setError("Spojite novčanik super admina na podržanu mrežu.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const hash = await walletClient.writeContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "resolveDispute",
        args: [BigInt(jobId), split.assessorBps],
        account: walletClient.account,
        chain: walletClient.chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija resolveDispute nije uspjela.");
      const synced = await syncJobStatusAction(jobId);
      if (!synced.ok) throw new Error(`Odluka je na lancu, ali sinkronizacija nije uspjela: ${synced.error}`);
      onResolved(
        jobId,
        `Klijentu je vraćeno ${formatMeurc(split.clientRefund)}, procjenitelj prima ${formatMeurc(split.assessorNet)}. Posao je ${synced.status === "COMPLETED" ? "završen" : synced.status}.`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setBusy(false);
    }
  };

  return (
    <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-start">
      <div className="flex min-w-0 flex-1 flex-col gap-4">
        <SectionCard
          title={
            <span className="flex flex-wrap items-center gap-3">
              Spor · posao #{jobId}
              <StatusBadge label="U sporu" />
            </span>
          }
          description={[category?.label, secrets?.location, `${formatMeurc(escrow)} u escrowu`].filter(Boolean).join(" · ")}
        >
          <dl className="flex flex-col gap-2">
            <DetailRow label="Klijent" value={shortAddress(dispute.clientAddress)} />
            <DetailRow label="Procjenitelj" value={dispute.assessorAddress ? shortAddress(dispute.assessorAddress) : "—"} />
          </dl>
          <figure className="flex w-full flex-col gap-1 rounded-md border border-hairline-soft bg-surface-doc px-4 py-3">
            <figcaption className="type-caption-sm text-mute">Razlog spora · Klijent</figcaption>
            <blockquote className="type-body-sm text-ink">{dispute.disputeReason ?? "Klijent nije upisao razlog."}</blockquote>
          </figure>
        </SectionCard>

        <SectionCard title="Opis štete i slike" description="Dešifrira se u pregledniku ključem dostupnim tijekom spora.">
          {secretsError ? <ActionStatus state="error">{secretsError}</ActionStatus> : null}
          {secrets ? (
            <DecryptedJobDescription cid={secrets.descriptionCid} descriptionKey={secrets.descriptionKey} />
          ) : secretsError ? null : (
            <p className="type-body-xs text-mute">Dohvaćam ključ opisa…</p>
          )}
        </SectionCard>

        <SectionCard title="Izvještaj o procjeni">
          {report ? (
            <ReportFile report={report} />
          ) : secretsError ? null : (
            <p className="type-body-xs text-mute">Dohvaćam ključ izvještaja…</p>
          )}
        </SectionCard>
      </div>

      <div className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
        <SectionCard
          title="Odluka"
          description="Odaberite koliki dio iznosa ide procjenitelju. Naknada se računa samo na taj dio."
        >
          <div className="flex flex-wrap gap-1" role="group" aria-label="Brzi odabir podjele">
            {PRESETS.map((p) => (
              <FilterTab
                key={p.label}
                label={p.label}
                active={assessorPercent === p.percent}
                onClick={() => !busy && setPercent(p.percent)}
              />
            ))}
          </div>

          <div className="flex flex-col gap-2">
            <div className="flex w-full items-start gap-2 type-body-xs">
              <span className="flex-1 text-body">Klijentu {clientPercent}%</span>
              <span className="text-ink">Procjenitelju {assessorPercent}%</span>
            </div>
            <SplitSlider value={assessorPercent} onChange={setPercent} disabled={busy} />
            <div className="flex items-center gap-2">
              <label htmlFor="split-percent" className="type-caption-sm text-mute">
                Povucite klizač ili upišite postotak. Korak je {SPLIT_STEP_PERCENT}%.
              </label>
              <div className="relative ml-auto w-[84px] shrink-0">
                <input
                  id="split-percent"
                  inputMode="numeric"
                  value={percentText}
                  disabled={busy}
                  onChange={(e) => setPercentText(e.target.value.replace(/[^\d]/g, "").slice(0, 3))}
                  onBlur={() => setPercent(Number(percentText || 0))}
                  onKeyDown={(e) => e.key === "Enter" && setPercent(Number(percentText || 0))}
                  className="h-8 w-full rounded-md border border-hairline bg-surface-card pl-2 pr-6 text-right type-body-xs text-ink focus-visible:border-2 focus-visible:border-accent-blue focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[rgba(59,130,246,0.5)] disabled:bg-surface-soft"
                />
                <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 type-caption-sm text-mute">
                  %
                </span>
              </div>
            </div>
          </div>

          <div className="h-px w-full bg-hairline-soft" />
          <dl className="flex flex-col gap-4">
            <DetailRow label="Povrat klijentu" value={formatMeurc(split.clientRefund)} />
            <DetailRow label={`Procjenitelju (${assessorPercent}%)`} value={formatMeurc(split.assessorGross)} />
            <DetailRow
              label={`Naknada platforme (${feeLabel} od ${formatMeurc(split.assessorGross).replace(" mEURC", "")})`}
              value={formatMeurc(split.platformFee, { sign: "minus" })}
            />
          </dl>
          <div className="h-px w-full bg-hairline-soft" />
          <div className="flex w-full items-start gap-2">
            <span className="flex-1 type-body-xs text-body">Procjenitelj prima</span>
            <span className="type-body-sm-strong text-ink">{formatMeurc(split.assessorNet)}</span>
          </div>

          <Button className="w-full" onClick={resolve} aria-disabled={busy || undefined}>
            {busy ? "Slanje odluke…" : "Riješi spor"}
          </Button>

          {busy ? <ActionStatus state="pending">Transakcija resolveDispute čeka potvrdu…</ActionStatus> : null}
          {error ? <ActionStatus state="error">{error}</ActionStatus> : null}

          <p className="type-caption-sm text-mute">
            Odluka je konačna i bilježi se na lancu kao resolveDispute ({split.assessorBps} bps).
          </p>
        </SectionCard>
      </div>
    </div>
  );
}

/** Fetches the encrypted Assessment Report from IPFS, decrypts it in the browser and links the PDF. */
function ReportFile({ report }: { report: ReportSecrets }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    let objectUrl: string | null = null;
    let cancelled = false;
    (async () => {
      const response = await fetch(ipfsGatewayUrl(report.reportCid));
      if (!response.ok) throw new Error(`IPFS gateway HTTP ${response.status}`);
      const pdf = await decryptReportPdf(new Uint8Array(await response.arrayBuffer()), report.reportKey);
      if (cancelled) return;
      objectUrl = URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: "application/pdf" }));
      setUrl(objectUrl);
    })().catch((err) => {
      if (!cancelled) setError(err instanceof Error ? err.message : String(err));
    });
    return () => {
      cancelled = true;
      if (objectUrl) URL.revokeObjectURL(objectUrl);
    };
  }, [report.reportCid, report.reportKey]);

  const name = `Izvjestaj_procjene_${report.onChainJobId}.pdf`;
  if (error) return <ActionStatus state="error">Izvještaj nije moguće dešifrirati: {error}</ActionStatus>;
  return (
    <FileRow
      name={name}
      meta={url ? "Dešifrirano u pregledniku" : "Dešifriram izvještaj…"}
      trailing={
        url ? (
          <a
            href={url}
            target="_blank"
            rel="noreferrer"
            download={name}
            className="type-body-xs text-link-teal hover:underline"
          >
            Otvori PDF
          </a>
        ) : null
      }
    />
  );
}

/**
 * Figma "split slider": 4px hairline-soft rail, ink value bar, 20px thumb. A native range input
 * sits on top (transparent) so keyboard, pointer and screen readers work out of the box.
 */
function SplitSlider({
  value,
  onChange,
  disabled,
}: {
  value: number;
  onChange: (value: number) => void;
  disabled?: boolean;
}) {
  return (
    <div className={cn("relative h-5 w-full", disabled && "opacity-60")}>
      <div className="absolute inset-x-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-hairline-soft" />
      <div className="absolute left-0 top-1/2 h-1 -translate-y-1/2 rounded-full bg-ink" style={{ width: `${value}%` }} />
      <input
        type="range"
        min={0}
        max={100}
        step={SPLIT_STEP_PERCENT}
        value={value}
        disabled={disabled}
        onChange={(e) => onChange(Number(e.target.value))}
        aria-label="Udio procjenitelja"
        aria-valuetext={`Procjenitelju ${value} %, klijentu ${100 - value} %`}
        className="peer absolute inset-0 h-5 w-full cursor-pointer opacity-0 disabled:cursor-not-allowed"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute top-0 size-5 rounded-full border-2 border-ink bg-surface-card peer-focus-visible:ring-2 peer-focus-visible:ring-[rgba(59,130,246,0.5)]"
        style={{ left: `calc(${value}% - ${(value / 100) * 20}px)` }}
      />
    </div>
  );
}
