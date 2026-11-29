"use client";

import * as React from "react";
import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  MaterialIcon,
} from "@/components/ui";
import { useRouter } from "next/navigation";
import { usePublicClient, useWalletClient } from "wagmi";
import { formatCountdown } from "@/components/assessor/logic";
import { Callout } from "@/components/domain";
import { keccak256 } from "viem";
import { decryptReportPdf } from "@/components/admin/report";
import { getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import { cn, ipfsGatewayUrl } from "@/lib/utils";
import { getReportSecretsAction, recordDisputeReasonAction, syncJobStatusAction } from "@/server/actions/jobs";
import { advanceJobWavesAction } from "@/server/actions/matcher";
import { acceptWindowState, matchingProgress, reclaimMissedState, reportDecisionWindow } from "./data";
import { WaveIndicator, fieldControlClass } from "./parts";

/** Top Bar secondary action: copies the Job URL. Tertiary-styled on mobile per Figma 61:3021. */
export function CopyJobLinkButton() {
  const [copied, setCopied] = React.useState(false);

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Button
      type="button"
      variant="secondary"
      onClick={copy}
      className="max-lg:border-transparent max-lg:bg-transparent max-lg:px-3"
      aria-live="polite"
    >
      {copied ? (
        <>
          <MaterialIcon name="check" size="sm" />
          Kopirano
        </>
      ) : (
        "Kopiraj poveznicu"
      )}
    </Button>
  );
}

/** Current unix time, ticking every second until `stop` is true. */
function useNowSeconds(stop = false) {
  const [now, setNow] = React.useState(() => Math.floor(Date.now() / 1000));
  React.useEffect(() => {
    if (stop) return;
    const t = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [stop]);
  return now;
}

/** Simulates, sends and awaits a Client `JobMarket` call, then mirrors the on-chain status into PostgreSQL. */
function useClientJobMarketCall(jobId: string) {
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  return async (functionName: "confirmJob" | "openDispute" | "reclaimMissed", reopen?: boolean) => {
    const jobMarket = getConfiguredJobMarketAddress();
    if (!walletClient || !publicClient || !jobMarket) throw new Error("Spojite novčanik na podržanu mrežu.");
    const { request } = await publicClient.simulateContract({
      address: jobMarket,
      abi: jobMarketAbi,
      functionName,
      args: (reopen === undefined ? [BigInt(jobId)] : [BigInt(jobId), reopen]) as never,
      account: walletClient.account,
    });
    const hash = await walletClient.writeContract(request);
    const receipt = await publicClient.waitForTransactionReceipt({ hash });
    if (receipt.status !== "success") throw new Error(`Transakcija ${functionName} nije uspjela.`);
    await syncJobStatusAction(Number(jobId));
  };
}

const CONTRACT_ERRORS: Record<string, string> = {
  AutoReleaseWindowClosed: "Rok za odluku je istekao; procjenitelj može preuzeti isplatu.",
  ReportWindowOpen: "Rok za predaju izvještaja još nije istekao.",
  ReportNotSubmitted: "Posao više nije u stanju „Izvještaj predan”.",
  JobNotAssigned: "Posao više nije dodijeljen.",
};

function errorMessage(err: unknown): string {
  const message = err instanceof Error ? err.message : String(err);
  const known = Object.keys(CONTRACT_ERRORS).find((name) => message.includes(name));
  return known ? CONTRACT_ERRORS[known] : message;
}

/**
 * Fetches the Assessment Report key (Client only), checks the IPFS ciphertext against the on-chain
 * `reportHash`, decrypts it in the browser and offers the PDF to open or save.
 */
export function ReportDownload({ jobId, fileName }: { jobId: string; fileName: string }) {
  const [url, setUrl] = React.useState<string | null>(null);
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(
    () => () => {
      if (url) URL.revokeObjectURL(url);
    },
    [url]
  );

  const decrypt = async () => {
    if (pending) return;
    setPending(true);
    setError(null);
    try {
      const result = await getReportSecretsAction(Number(jobId));
      if (!result.ok) throw new Error(result.error);
      const { reportCid, reportKey, reportHash } = result.report;
      const response = await fetch(ipfsGatewayUrl(reportCid));
      if (!response.ok) throw new Error(`IPFS gateway HTTP ${response.status}`);
      const ciphertext = new Uint8Array(await response.arrayBuffer());
      if (keccak256(ciphertext) !== reportHash.toLowerCase()) {
        throw new Error("Sadržaj s IPFS-a ne odgovara hashu izvještaja na lancu.");
      }
      const pdf = await decryptReportPdf(ciphertext, reportKey);
      setUrl(URL.createObjectURL(new Blob([new Uint8Array(pdf)], { type: "application/pdf" })));
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setPending(false);
    }
  };

  if (url) {
    return (
      <div className="flex w-full flex-wrap gap-2">
        <Button asChild variant="secondary">
          <a href={url} target="_blank" rel="noopener noreferrer">
            <MaterialIcon name="open_in_new" size="sm" />
            Otvori PDF
          </a>
        </Button>
        <Button asChild variant="secondary">
          <a href={url} download={fileName}>
            <MaterialIcon name="download" size="sm" />
            Preuzmi PDF
          </a>
        </Button>
      </div>
    );
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <Button type="button" variant="secondary" onClick={decrypt} aria-disabled={pending || undefined}>
        <MaterialIcon name="lock_open" size="sm" />
        {pending ? "Dešifriram izvještaj…" : "Dešifriraj izvještaj"}
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}

/**
 * Assessment Report decision while `now < reportSubmittedAt + AUTO_RELEASE_WINDOW`: `confirmJob` releases the escrow,
 * `openDispute` (+ reason via `recordDisputeReasonAction`) hands it to the Super Admin. Afterwards only an auto-release note.
 */
export function ReportDecision({
  jobId,
  submittedAt,
  payoutLabel,
}: {
  jobId: string;
  submittedAt: number;
  payoutLabel: string;
}) {
  const router = useRouter();
  const call = useClientJobMarketCall(jobId);
  const [closed, setClosed] = React.useState(false);
  const now = useNowSeconds(closed);
  const { open, secondsLeft } = reportDecisionWindow(submittedAt, now);
  const [pending, setPending] = React.useState<"confirm" | "dispute" | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [disputeOpen, setDisputeOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);
  // openDispute is on chain but the reason is not recorded yet: a retry only records the reason.
  const [disputedOnChain, setDisputedOnChain] = React.useState(false);

  React.useEffect(() => {
    if (!open) setClosed(true);
  }, [open]);

  const confirm = async () => {
    if (pending) return;
    setPending("confirm");
    setError(null);
    try {
      await call("confirmJob");
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
    } finally {
      setPending(null);
    }
  };

  const submitDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (pending) return;
    const text = reason.trim();
    if (text.length < 20 || text.length > 2000) {
      setReasonError("Opišite razlog spora (20 do 2000 znakova).");
      return;
    }
    setPending("dispute");
    setReasonError(null);
    try {
      if (!disputedOnChain) {
        await call("openDispute");
        setDisputedOnChain(true);
      }
      const recorded = await recordDisputeReasonAction(Number(jobId), text);
      if (!recorded.ok) throw new Error(`Spor je otvoren, ali razlog nije spremljen: ${recorded.error}`);
      setDisputeOpen(false);
      router.refresh();
    } catch (err) {
      setReasonError(errorMessage(err));
    } finally {
      setPending(null);
    }
  };

  if (!open && !disputedOnChain) {
    return (
      <Callout tone="info" title="Rok za odluku je istekao">
        Niste potvrdili izvještaj ni otvorili spor na vrijeme. Procjenitelj sada može sam preuzeti isplatu {payoutLabel}{" "}
        (automatska isplata).
      </Callout>
    );
  }

  return (
    <>
      <Callout tone="info" icon="error" title={`Imate još ${formatCountdown(secondsLeft)} za odluku`}>
        Ako ne potvrdite i ne otvorite spor, procjenitelj nakon isteka roka sam preuzima isplatu.
      </Callout>
      <div className="flex w-full flex-wrap gap-2">
        <Button type="button" onClick={confirm} aria-disabled={pending !== null || undefined}>
          {pending === "confirm" ? "Potvrđujem…" : `Potvrdi i isplati ${payoutLabel}`}
        </Button>
        <Button type="button" variant="secondary" onClick={() => setDisputeOpen(true)}>
          Otvori spor
        </Button>
      </div>
      <ErrorLine error={error} />

      <Dialog open={disputeOpen} onOpenChange={setDisputeOpen}>
        <DialogContent>
          <form onSubmit={submitDispute} noValidate className="flex flex-col gap-4">
            <DialogHeader>
              <DialogTitle>Otvori spor za posao #{jobId}</DialogTitle>
              <DialogDescription>
                Spor rješava super admin. Iznos ostaje u escrowu dok se spor ne riješi.
              </DialogDescription>
            </DialogHeader>
            <div className="flex flex-col gap-1">
              <label htmlFor="dispute-reason" className="type-body-xs text-ink">
                Razlog spora
              </label>
              <textarea
                id="dispute-reason"
                rows={4}
                maxLength={2000}
                value={reason}
                onChange={(e) => {
                  setReason(e.target.value);
                  if (reasonError) setReasonError(null);
                }}
                aria-invalid={Boolean(reasonError)}
                aria-describedby={reasonError ? "dispute-reason-error" : undefined}
                className={cn(fieldControlClass(Boolean(reasonError), "min-h-24 px-3 py-2 type-body-sm"))}
              />
              {reasonError ? (
                <p id="dispute-reason-error" role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
                  <MaterialIcon name="error" size="sm" className="mt-0.5" />
                  {reasonError}
                </p>
              ) : null}
            </div>
            <DialogFooter className="gap-2">
              <Button type="button" variant="secondary" onClick={() => setDisputeOpen(false)}>
                Odustani
              </Button>
              <Button type="submit" aria-disabled={pending !== null || undefined}>
                {pending === "dispute" ? "Otvaram spor…" : disputedOnChain ? "Spremi razlog" : "Otvori spor"}
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
  );
}

/**
 * Assigned Job past `reportDeadline` without an Assessment Report: `reclaimMissed(jobId, false)` refunds in full,
 * `reclaimMissed(jobId, true)` reopens the Job and the Matcher restarts at Wave 1. Both record a missed Job.
 */
export function ReclaimMissedActions({
  jobId,
  reportDeadline,
  escrowLabel,
}: {
  jobId: string;
  reportDeadline: number;
  escrowLabel: string;
}) {
  const router = useRouter();
  const call = useClientJobMarketCall(jobId);
  const [reached, setReached] = React.useState(false);
  const now = useNowSeconds(reached);
  const { reclaimable, secondsLeft } = reclaimMissedState(reportDeadline, now);
  const [pending, setPending] = React.useState<"refund" | "reopen" | null>(null);
  const [error, setError] = React.useState<string | null>(null);

  React.useEffect(() => {
    if (reclaimable) setReached(true);
  }, [reclaimable]);

  const reclaim = async (reopen: boolean) => {
    if (pending) return;
    setPending(reopen ? "reopen" : "refund");
    setError(null);
    try {
      await call("reclaimMissed", reopen);
      router.refresh();
    } catch (err) {
      setError(errorMessage(err));
      setPending(null);
    }
  };

  if (!reclaimable) {
    return (
      <p className="type-caption-sm text-mute">
        Rok za predaju izvještaja ističe za {formatCountdown(secondsLeft)}. Ako izvještaj ne stigne, možete tražiti povrat{" "}
        {escrowLabel} ili ponovno objaviti posao.
      </p>
    );
  }

  return (
    <div className="flex w-full flex-col gap-2">
      <Callout tone="warning" title="Procjenitelj nije predao izvještaj na vrijeme">
        Odaberite puni povrat {escrowLabel} ili ponovno otvaranje posla (Matcher kreće od vala 1). U oba slučaja
        procjenitelju se na lancu bilježi propušten posao.
      </Callout>
      <div className="flex w-full flex-wrap gap-2">
        <Button type="button" onClick={() => reclaim(false)} aria-disabled={pending !== null || undefined}>
          {pending === "refund" ? "Vraćam iznos…" : `Vrati ${escrowLabel} u cijelosti`}
        </Button>
        <Button
          type="button"
          variant="secondary"
          onClick={() => reclaim(true)}
          aria-disabled={pending !== null || undefined}
        >
          {pending === "reopen" ? "Ponovno otvaram…" : "Ponovno otvori posao"}
        </Button>
      </div>
      <ErrorLine error={error} />
    </div>
  );
}

/** Open Job only: `JobMarket.cancelJob` refunds the full escrow, then the status is synced to PostgreSQL. */
export function CancelJobButton({ jobId, escrowLabel }: { jobId: string; escrowLabel: string }) {
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [state, setState] = React.useState<"idle" | "pending" | "cancelled">("idle");
  const [error, setError] = React.useState<string | null>(null);

  const cancel = async () => {
    if (state === "pending") return;
    const jobMarket = getConfiguredJobMarketAddress();
    if (!walletClient || !publicClient || !jobMarket || !/^\d+$/.test(jobId)) {
      setError("Spojite novčanik na podržanu mrežu.");
      return;
    }
    setState("pending");
    setError(null);
    try {
      const hash = await walletClient.writeContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "cancelJob",
        args: [BigInt(jobId)],
        account: walletClient.account,
        chain: walletClient.chain,
      });
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija cancelJob nije uspjela.");
      await syncJobStatusAction(Number(jobId));
      setState("cancelled");
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
      setState("idle");
    }
  };

  if (state === "cancelled") {
    return (
      <Callout tone="success" title="Posao je otkazan">
        {escrowLabel} vraćeno vam je u cijelosti, bez naknade.
      </Callout>
    );
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <Button type="button" variant="secondary" onClick={cancel} aria-disabled={state === "pending" || undefined}>
        {state === "pending" ? "Otkazujem…" : `Otkaži posao i vrati ${escrowLabel}`}
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}

function ErrorLine({ error }: { error: string | null }) {
  return error ? (
    <p role="alert" className="flex items-start gap-1 type-caption-sm text-accent-red">
      <MaterialIcon name="error" size="sm" className="mt-0.5" />
      {error}
    </p>
  ) : null;
}

const WAVE_REFRESH_MS = 15_000;

/**
 * Open Job: shows the Matcher wave and asks the server to advance it while the page is open
 * (request-driven per ADR 0001). Re-renders the page once the Job leaves Open (e.g. accepted).
 */
export function LiveWaveIndicator({ jobId, initialWave }: { jobId: string; initialWave: number }) {
  const router = useRouter();
  const [wave, setWave] = React.useState(initialWave);

  React.useEffect(() => {
    const t = window.setInterval(async () => {
      const result = await advanceJobWavesAction(Number(jobId)).catch(() => null);
      if (!result?.ok) return;
      setWave(result.wave);
      if (result.status !== "OPEN") router.refresh();
    }, WAVE_REFRESH_MS);
    return () => window.clearInterval(t);
  }, [jobId, router]);

  const { current, note } = matchingProgress(wave);
  return <WaveIndicator current={current} note={note} />;
}

/** Open Job past `acceptDeadline`: `JobMarket.expireJob` refunds the full escrow, then the status is synced. */
export function ExpireJobButton({
  jobId,
  acceptDeadline,
  escrowLabel,
}: {
  jobId: string;
  acceptDeadline: number;
  escrowLabel: string;
}) {
  const router = useRouter();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [now, setNow] = React.useState(() => Math.floor(Date.now() / 1000));
  const [pending, setPending] = React.useState(false);
  const [error, setError] = React.useState<string | null>(null);
  const { expirable, secondsLeft } = acceptWindowState(acceptDeadline, now);

  React.useEffect(() => {
    if (expirable) return;
    const t = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [expirable]);

  const expire = async () => {
    if (pending) return;
    const jobMarket = getConfiguredJobMarketAddress();
    if (!walletClient || !publicClient || !jobMarket) {
      setError("Spojite novčanik na podržanu mrežu.");
      return;
    }
    setPending(true);
    setError(null);
    try {
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "expireJob",
        args: [BigInt(jobId)],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija expireJob nije uspjela.");
      await syncJobStatusAction(Number(jobId));
      router.refresh();
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setError(message.includes("AcceptWindowOpen") ? "Rok za prihvaćanje još nije istekao." : message);
      setPending(false);
    }
  };

  if (!expirable) {
    return (
      <p className="type-caption-sm text-mute">
        Ako nitko ne prihvati za {formatCountdown(secondsLeft)}, možete pokrenuti povrat {escrowLabel}.
      </p>
    );
  }

  return (
    <div className="flex w-full flex-col gap-1">
      <Callout tone="warning" title="Nitko nije prihvatio posao na vrijeme">
        Pokrenite istek posla i {escrowLabel} vraća vam se u cijelosti.
      </Callout>
      <Button type="button" onClick={expire} aria-disabled={pending || undefined}>
        {pending ? "Pokrećem povrat…" : `Istekni posao i vrati ${escrowLabel}`}
      </Button>
      <ErrorLine error={error} />
    </div>
  );
}
