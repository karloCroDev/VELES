"use client";

import * as React from "react";
import { Callout, FilterTab, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { cn } from "@/lib/utils";
import { DISPUTED_JOB, PLATFORM_FEE_BPS } from "./data";
import { SPLIT_STEP_PERCENT, computeDisputeSplit, formatFeeBps, formatMeurc, snapSplitPercent } from "./logic";
import { ActionStatus, DetailRow, FileRow, TxLink, simulateTransaction } from "./ui";

const PRESETS = [
  { label: "Sve klijentu", percent: 0 },
  { label: "Pola-pola", percent: 50 },
  { label: "Sve procjenitelju", percent: 100 },
];

type Outcome = "idle" | "resolving" | "resolved" | "requesting" | "requested";

export function DisputesView() {
  const job = DISPUTED_JOB;
  const [assessorPercent, setAssessorPercent] = React.useState(job.proposedAssessorPercent);
  const [percentText, setPercentText] = React.useState(String(job.proposedAssessorPercent));
  const [outcome, setOutcome] = React.useState<Outcome>("idle");

  const split = computeDisputeSplit(job.escrow, assessorPercent, PLATFORM_FEE_BPS);
  const clientPercent = 100 - assessorPercent;
  const locked = outcome === "resolving" || outcome === "resolved";
  const busy = outcome === "resolving" || outcome === "requesting";
  const feeLabel = formatFeeBps(PLATFORM_FEE_BPS).replace(" ", "");

  const setPercent = (value: number) => {
    const snapped = snapSplitPercent(value);
    setAssessorPercent(snapped);
    setPercentText(String(snapped));
  };

  const resolve = async () => {
    if (busy || locked) return;
    setOutcome("resolving");
    // TODO: on-chain — JobMarket `resolveDispute(jobId, assessorBps)` from the Super Admin wallet,
    // then verify the receipt via viem and update the Job in PostgreSQL.
    await simulateTransaction();
    setOutcome("resolved");
  };

  const requestInfo = async () => {
    if (busy || locked) return;
    setOutcome("requesting");
    // TODO: notify both parties (Resend e-mail + in-app notification) via a Server Action.
    await simulateTransaction(600);
    setOutcome("requested");
  };

  return (
    <>
      <TopBar breadcrumb={[{ label: "Super admin", href: "/admin" }, { label: "Sporovi" }]} />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              Spor · posao #{job.jobId}
              <StatusBadge label={outcome === "resolved" ? "Završen" : "U sporu"} />
            </span>
          }
          description={`${job.categoryLabel} · ${job.location} · ${formatMeurc(job.escrow)} u escrowu · spor otvoren ${job.openedAt}`}
        />

        <div className="flex w-full flex-col gap-6 lg:flex-row lg:items-start">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            <SectionCard title="Izjave strana">
              {job.statements.map((s) => (
                <figure
                  key={s.party}
                  className="flex w-full flex-col gap-1 rounded-md border border-hairline-soft bg-surface-doc px-4 py-3"
                >
                  <figcaption className="type-caption-sm text-mute">{s.author}</figcaption>
                  <blockquote className="type-body-sm text-ink">{s.text}</blockquote>
                </figure>
              ))}
            </SectionCard>

            <SectionCard
              title="Dokumenti"
              description="Ključeve za dešifriranje imate kao super admin dok je posao u sporu."
            >
              {job.documents.map((d) => (
                <FileRow key={d.name} name={d.name} meta={d.meta} trailing={<TxLink hash={d.txHash} />} />
              ))}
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
                    onClick={() => !locked && setPercent(p.percent)}
                  />
                ))}
              </div>

              <div className="flex flex-col gap-2">
                <div className="flex w-full items-start gap-2 type-body-xs">
                  <span className="flex-1 text-body">Klijentu {clientPercent}%</span>
                  <span className="text-ink">Procjenitelju {assessorPercent}%</span>
                </div>
                <SplitSlider value={assessorPercent} onChange={setPercent} disabled={locked} />
                <div className="flex items-center gap-2">
                  <label htmlFor="split-percent" className="type-caption-sm text-mute">
                    Povucite klizač ili upišite postotak. Korak je {SPLIT_STEP_PERCENT}%.
                  </label>
                  <div className="relative ml-auto w-[84px] shrink-0">
                    <input
                      id="split-percent"
                      inputMode="numeric"
                      value={percentText}
                      disabled={locked}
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

              <Button className="w-full" onClick={resolve} aria-disabled={busy || locked || undefined}>
                {outcome === "resolving" ? "Slanje odluke…" : "Riješi spor"}
              </Button>
              <Button
                variant="secondary"
                className="w-full"
                onClick={requestInfo}
                aria-disabled={busy || locked || undefined}
              >
                {outcome === "requesting" ? "Slanje zahtjeva…" : "Zatraži dodatne informacije"}
              </Button>

              {outcome === "resolving" ? (
                <ActionStatus state="pending">Transakcija resolveDispute čeka potvrdu…</ActionStatus>
              ) : outcome === "requested" ? (
                <ActionStatus state="success">Zahtjev za dodatnim informacijama poslan je objema stranama.</ActionStatus>
              ) : null}

              <p className="type-caption-sm text-mute">
                Odluka je konačna i bilježi se na lancu kao resolveDispute ({split.assessorBps} bps).
              </p>
            </SectionCard>

            {outcome === "resolved" ? (
              <Callout tone="success" title="Spor riješen">
                Klijentu je vraćeno {formatMeurc(split.clientRefund)}, procjenitelj prima {formatMeurc(split.assessorNet)}.
              </Callout>
            ) : null}
          </div>
        </div>
      </PageContent>
    </>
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
