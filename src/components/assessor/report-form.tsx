"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { usePublicClient, useWalletClient } from "wagmi";
import { Button } from "@/components/ui";
import { Callout, SectionCard } from "@/components/domain";
import { getConfiguredJobMarketAddress, jobMarketAbi, type JobStatus } from "@/lib/job-market";
import { recordSubmittedReportAction, syncJobStatusAction } from "@/server/actions/jobs";
import {
  formatCountdown,
  formatFileSize,
  reportPhase,
  reportTxErrorMessage,
  validateReportFile,
} from "./logic";
import { Dropzone, FileRow, TxLink } from "./ui";

type SubmitState = "idle" | "encrypting" | "signing" | "claiming";

export interface ReportJob {
  onChainJobId: number;
  status: JobStatus;
  /** Unix seconds, from `JobMarket.getJob`. */
  reportDeadline: number;
  reportSubmittedAt: number;
  reportCid: string;
}

/** localStorage: a sent `submitReport` hash and its key, kept until the server records the key. */
function pendingReportStorageKey(onChainJobId: number) {
  return `veles:assessorReportTx:${onChainJobId}`;
}

function storedPendingReport(onChainJobId: number): { txHash: string; key: string } | null {
  try {
    const raw = localStorage.getItem(pendingReportStorageKey(onChainJobId));
    return raw ? (JSON.parse(raw) as { txHash: string; key: string }) : null;
  } catch {
    return null;
  }
}

function rememberPendingReport(onChainJobId: number, value: { txHash: string; key: string } | null) {
  try {
    if (value) localStorage.setItem(pendingReportStorageKey(onChainJobId), JSON.stringify(value));
    else localStorage.removeItem(pendingReportStorageKey(onChainJobId));
  } catch {
    // Storage unavailable: the in-memory retry below still covers this page load.
  }
}

/**
 * Figma "card: Izvještaj" (38:1568): the PDF is encrypted in the browser (AES-256-GCM), pinned via
 * `/api/ipfs`, `submitReport(jobId, reportHash, reportCid)` goes on chain and the key to the server.
 * After submission it counts down the auto-release window and offers `claimAutoRelease`.
 */
export function ReportSubmissionCard({ job }: { job: ReportJob }) {
  const router = useRouter();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [file, setFile] = React.useState<File | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [state, setState] = React.useState<SubmitState>("idle");
  const [txHash, setTxHash] = React.useState<string | null>(null);
  const [unsaved, setUnsaved] = React.useState<{ txHash: string; key: string } | null>(null);
  const [now, setNow] = React.useState(() => Math.floor(Date.now() / 1000));
  const { phase, secondsLeft } = reportPhase(job, now);
  const ticking = phase === "submit" || phase === "awaitingClient";

  React.useEffect(() => {
    if (!ticking) return;
    const t = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [ticking]);

  const saveReport = React.useCallback(
    async (pending: { txHash: string; key: string }) => {
      const saved = await recordSubmittedReportAction(job.onChainJobId, pending.txHash, pending.key);
      if (!saved.ok) {
        setUnsaved(pending);
        throw new Error(`Izvještaj je na lancu, ali spremanje ključa nije uspjelo: ${saved.error}`);
      }
      rememberPendingReport(job.onChainJobId, null);
      setUnsaved(null);
      setError(null);
      router.refresh();
    },
    [job.onChainJobId, router]
  );

  // Without the recorded key the Client cannot decrypt the report: retry a stored hash once per load.
  React.useEffect(() => {
    const stored = storedPendingReport(job.onChainJobId);
    if (stored) saveReport(stored).catch((err: Error) => setError(err.message));
  }, [job.onChainJobId, saveReport]);

  const pick = (f: File) => {
    const problem = validateReportFile({ name: f.name, size: f.size, type: f.type });
    setError(problem);
    setFile(problem ? null : f);
  };

  const wallet = () => {
    const jobMarket = getConfiguredJobMarketAddress();
    if (!walletClient || !publicClient || !jobMarket) throw new Error("Spojite novčanik na podržanu mrežu.");
    return { walletClient, publicClient, jobMarket };
  };

  const onSubmit = async () => {
    const problem = validateReportFile(file);
    if (problem || !file) return setError(problem);
    setError(null);
    try {
      const { walletClient, publicClient, jobMarket } = wallet();
      setState("encrypting");
      // Same AES-256-GCM helper as the damage description; reportHash = keccak256 of the ciphertext.
      const { encryptJobPayload, fileToPhoto } = await import("@/lib/job-encryption");
      // Typed application/pdf so the Client / Super Admin `decryptReportPdf` finds it (a ".pdf" may have no MIME type).
      const pdf = { ...(await fileToPhoto(file)), type: "application/pdf" };
      const encrypted = await encryptJobPayload({ description: file.name, photos: [pdf] });
      const upload = await fetch("/api/ipfs", { method: "POST", body: encrypted.ciphertext });
      if (!upload.ok) {
        throw new Error(upload.status === 401 ? "Prijavite se (SIWE) prije predaje." : "Spremanje na IPFS nije uspjelo.");
      }
      const { cid } = (await upload.json()) as { cid: string };

      setState("signing");
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "submitReport",
        args: [BigInt(job.onChainJobId), encrypted.descriptionHash, cid],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const pending = { txHash: hash, key: encrypted.key };
      rememberPendingReport(job.onChainJobId, pending);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") {
        rememberPendingReport(job.onChainJobId, null);
        throw new Error("Transakcija submitReport nije uspjela.");
      }
      setTxHash(hash);
      await saveReport(pending);
    } catch (err) {
      setError(reportTxErrorMessage(err));
    } finally {
      setState("idle");
    }
  };

  const onClaim = async () => {
    setError(null);
    try {
      const { walletClient, publicClient, jobMarket } = wallet();
      setState("claiming");
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "claimAutoRelease",
        args: [BigInt(job.onChainJobId)],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija claimAutoRelease nije uspjela.");
      setTxHash(hash);
      await syncJobStatusAction(job.onChainJobId);
      router.refresh();
    } catch (err) {
      setError(reportTxErrorMessage(err));
    } finally {
      setState("idle");
    }
  };

  const errorCallout = error ? (
    <Callout tone="danger" title="Nije uspjelo">
      {error}
    </Callout>
  ) : null;
  const retry = unsaved ? (
    <Button variant="secondary" onClick={() => saveReport(unsaved).catch((err: Error) => setError(err.message))}>
      Ponovno spremi ključ
    </Button>
  ) : null;

  if (phase !== "submit") {
    return (
      <SectionCard title="Izvještaj" description="Šifrirano u pregledniku i spremljeno na IPFS. Na lancu su hash i CID.">
        {job.reportCid ? <FileRow name="Izvještaj procjene (šifriran)" meta={`CID ${job.reportCid}`} /> : null}
        {phase === "awaitingClient" ? (
          <Callout tone="success" title="Izvještaj je predan">
            Klijent ga sada može dešifrirati i potvrditi. Automatska isplata otvara se za {formatCountdown(secondsLeft)} ako
            klijent ne otvori spor. {txHash ? <TxLink hash={txHash} /> : null}
          </Callout>
        ) : null}
        {phase === "claimable" ? (
          <>
            <Callout tone="info" title="Rok za potvrdu je istekao">
              Klijent nije potvrdio ni otvorio spor. Isplatu možete zatražiti sami.
            </Callout>
            <div className="flex w-full flex-wrap items-center gap-2" aria-live="polite">
              <Button onClick={onClaim} disabled={state !== "idle"}>
                {state === "claiming" ? "Potpisujem…" : "Zatraži isplatu"}
              </Button>
              <p className="type-caption-sm text-mute">Potpisujete transakciju claimAutoRelease.</p>
            </div>
          </>
        ) : null}
        {phase === "completed" ? (
          <Callout tone="success" title="Završen">
            Isplata je poslana na vaš novčanik. {txHash ? <TxLink hash={txHash} /> : null}
          </Callout>
        ) : null}
        {phase === "disputed" ? (
          <Callout tone="warning" title="U sporu">
            Klijent je otvorio spor. Super admin pregledava izvještaj i odlučuje o raspodjeli iznosa iz escrowa.
          </Callout>
        ) : null}
        {phase === "missed" || phase === "closed" ? (
          <Callout tone="warning" title="Predaja više nije moguća">
            Rok za izvještaj je istekao ili je posao zatvoren. Klijent može tražiti povrat ili ponovno otvoriti posao.
          </Callout>
        ) : null}
        {errorCallout}
        {retry}
      </SectionCard>
    );
  }

  const busy = state !== "idle";

  return (
    <SectionCard title="Izvještaj" description="Šifrira se u pregledniku i sprema na IPFS. Na lanac idu samo hash i CID.">
      <p className="type-body-sm text-body">
        Rok za predaju ističe za <strong>{formatCountdown(secondsLeft)}</strong>.
      </p>
      <Dropzone
        id="report-pdf"
        title="Povucite PDF izvještaja ovdje ili odaberite datoteku"
        hint="Samo PDF do 20 MB, potpisan izvan platforme."
        error={file ? null : error}
        errorTitle="Izvještaj nije učitan"
        disabled={busy}
        onFile={pick}
      />
      {file ? (
        <FileRow
          name={file.name}
          meta={`${formatFileSize(file.size)} · spremno za slanje`}
          onRemove={busy ? undefined : () => setFile(null)}
        />
      ) : null}
      {file ? errorCallout : null}
      {retry}
      <div className="flex w-full flex-wrap items-center gap-2" aria-live="polite">
        <Button onClick={onSubmit} disabled={busy}>
          {state === "encrypting" ? "Šifriram…" : state === "signing" ? "Potpisujem…" : "Predaj izvještaj"}
        </Button>
        <p className="type-caption-sm text-mute">
          {state === "encrypting"
            ? "Šifriram PDF i spremam ga na IPFS…"
            : state === "signing"
              ? "Potvrdite transakciju submitReport u novčaniku."
              : "Potpisujete transakciju submitReport."}
        </p>
      </div>
    </SectionCard>
  );
}
