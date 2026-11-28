"use client";

import * as React from "react";
import { Button } from "@/components/ui";
import { Callout, SectionCard } from "@/components/domain";
import type { AssessorJob } from "./data";
import { formatFileSize, validateReportFile, type UploadedFileMeta } from "./logic";
import { Dropzone, FileRow, TxLink } from "./ui";

type SubmitState = "idle" | "encrypting" | "signing" | "submitted";

/**
 * Figma "card: Izvještaj" (38:1568): PDF dropzone → file row → "Predaj izvještaj".
 * The Assessment Report (findings, photos, valuation) is a PDF signed outside the platform.
 */
export function ReportSubmissionCard({ job }: { job: AssessorJob }) {
  const [file, setFile] = React.useState<UploadedFileMeta | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [state, setState] = React.useState<SubmitState>(job.submittedReport ? "submitted" : "idle");
  const [txHash, setTxHash] = React.useState<string | null>(job.submittedReport ? "0x2be4…f07c" : null);

  const pick = (f: File) => {
    const meta = { name: f.name, size: f.size, type: f.type };
    const problem = validateReportFile(meta);
    setError(problem);
    setFile(problem ? null : meta);
  };

  const onSubmit = async () => {
    const problem = validateReportFile(file);
    if (problem) {
      setError(problem);
      return;
    }
    setState("encrypting");
    // TODO: on-chain — encrypt the PDF in the browser, pin it to IPFS and compute its hash/CID.
    await new Promise((r) => setTimeout(r, 1200));
    setState("signing");
    // TODO: on-chain — JobEscrow.submitReport(jobId, reportHash, cid) via wagmi; verify the
    // receipt with a Server Action (viem) and persist the Assessment Report in Prisma.
    await new Promise((r) => setTimeout(r, 1200));
    setTxHash("0x2be4…f07c");
    setState("submitted");
  };

  if (state === "submitted") {
    const report = job.submittedReport;
    return (
      <SectionCard title="Izvještaj" description="Šifrirano u pregledniku i spremljeno na IPFS. Na lancu su hash i CID.">
        <FileRow
          name={report?.fileName ?? file?.name ?? "Izvještaj.pdf"}
          meta={report?.meta ?? `${file ? formatFileSize(file.size) : ""} · predano upravo sada`}
        />
        <Callout tone="success" title="Izvještaj je predan">
          Klijent ga sada može dešifrirati i potvrditi. Isplata stiže najkasnije 72 h nakon predaje ako se ne otvori
          spor. {txHash ? <TxLink hash={txHash} /> : null}
        </Callout>
      </SectionCard>
    );
  }

  const busy = state !== "idle";

  return (
    <SectionCard title="Izvještaj" description="Šifrira se u pregledniku i sprema na IPFS. Na lanac idu samo hash i CID.">
      <Dropzone
        id="report-pdf"
        title="Povucite PDF izvještaja ovdje ili odaberite datoteku"
        hint="Samo PDF do 20 MB, potpisan izvan platforme."
        error={error}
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
