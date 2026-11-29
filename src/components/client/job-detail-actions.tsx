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
import { getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import { cn } from "@/lib/utils";
import { syncJobStatusAction } from "@/server/actions/jobs";
import { advanceJobWavesAction } from "@/server/actions/matcher";
import { acceptWindowState, matchingProgress } from "./data";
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

type Decision = "pending" | "confirmed" | "disputed";

/**
 * Assessment Report decision: confirm & release escrow, or open a dispute for the Super Admin.
 * Shows the Figma "Imate još N h za odluku" Callout while pending.
 */
export function ReportDecision({
  jobId,
  hoursToDecide,
  payoutLabel,
}: {
  jobId: string;
  hoursToDecide: number;
  payoutLabel: string;
}) {
  const [decision, setDecision] = React.useState<Decision>("pending");
  const [disputeOpen, setDisputeOpen] = React.useState(false);
  const [reason, setReason] = React.useState("");
  const [reasonError, setReasonError] = React.useState<string | null>(null);

  const confirm = () => {
    // TODO(on-chain): JobMarket.confirmReport(jobId) via wagmi, then verify the receipt
    // in a Server Action and update the Job row.
    setDecision("confirmed");
  };

  const submitDispute = (e: React.FormEvent) => {
    e.preventDefault();
    if (reason.trim().length < 20) {
      setReasonError("Opišite razlog spora (najmanje 20 znakova).");
      return;
    }
    // TODO(on-chain): JobMarket.openDispute(jobId, reasonHash); reason text goes to the Super Admin.
    setDecision("disputed");
    setDisputeOpen(false);
  };

  if (decision === "confirmed") {
    return (
      <Callout tone="success" title="Izvještaj potvrđen (demo)">
        Isplata {payoutLabel} pokrenuta je za posao #{jobId}. Transakcija još nije poslana na lanac.
      </Callout>
    );
  }

  if (decision === "disputed") {
    return (
      <Callout tone="danger" title="Spor je otvoren (demo)">
        Super admin će pregledati izvještaj i vaš razlog. Iznos ostaje u escrowu do odluke.
      </Callout>
    );
  }

  return (
    <>
      <Callout tone="info" icon="error" title={`Imate još ${hoursToDecide} h za odluku`}>
        Ako ne potvrdite i ne otvorite spor, procjenitelj nakon 72 h sam preuzima isplatu.
      </Callout>
      <div className="flex w-full flex-wrap gap-2">
        <Button type="button" onClick={confirm}>
          Potvrdi i isplati
        </Button>
        <Button type="button" variant="secondary" onClick={() => setDisputeOpen(true)}>
          Otvori spor
        </Button>
      </div>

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
              <Button type="submit">Otvori spor</Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>
    </>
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
