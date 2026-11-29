import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { MaterialIcon } from "@/components/ui";
import { Callout, SectionCard, StatusBadge } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import {
  CancelJobButton,
  CopyJobLinkButton,
  ExpireJobButton,
  LiveWaveIndicator,
  ReclaimMissedActions,
  ReportDecision,
  ReportDownload,
} from "@/components/client/job-detail-actions";
import { PLATFORM_FEE_BPS, escrowNote, formatMeurc, splitEscrow, toJobAssessor, type ClientJob } from "@/components/client/data";
import { DetailRow, Divider, PhotoThumb, Stepper, TxLink } from "@/components/client/parts";
import { getAssignedAssessorContact } from "@/server/job-access";
import { findClientJob } from "@/server/jobs";
import { formatReputation, getAssessorReputation } from "@/server/reputation";
import { AuthUnauthorizedError, sessionToken } from "@/server/siwe-session";

type Params = Promise<{ jobId: string }>;

/**
 * The session Client's Job (synced from chain, Matcher advanced) with the assigned Assessor's contact,
 * or `null` when signed out, unknown, or another Client's Job.
 */
const loadJob = cache(async (jobId: string): Promise<ClientJob | null> => {
  const token = await sessionToken();
  const job = await findClientJob(token, jobId).catch((err) => {
    if (err instanceof AuthUnauthorizedError) return null;
    throw err;
  });
  if (!job || job.status === "Otvoren") return job;
  // 403 when no Assessor ever accepted (cancelled or expired Job).
  const contact = await getAssignedAssessorContact(token, Number(jobId)).catch(() => null);
  if (!contact) return job;
  const reputation = await getAssessorReputation(contact.walletAddress).then(formatReputation, () => undefined);
  return { ...job, assessor: { ...toJobAssessor(contact), reputation } };
});

export async function generateMetadata({ params }: { params: Params }): Promise<Metadata> {
  const { jobId } = await params;
  return { title: (await loadJob(jobId)) ? `Posao #${jobId} · Veles` : "Posao nije pronađen · Veles" };
}

function TimelineCard({ job }: { job: ClientJob }) {
  return (
    <SectionCard title="Tijek posla">
      <Stepper steps={job.timeline} />
    </SectionCard>
  );
}

function TransactionsCard({ job }: { job: ClientJob }) {
  return (
    <SectionCard title="Transakcije">
      <ul className="flex w-full flex-col gap-4">
        {job.transactions.map((tx) => (
          <li key={tx.txHash} className="flex w-full items-start gap-2">
            <span className="min-w-0 flex-1 type-body-xs text-body">{tx.method}</span>
            <TxLink hash={tx.txHash} />
          </li>
        ))}
      </ul>
    </SectionCard>
  );
}

export default async function ClientJobDetailPage({ params }: { params: Params }) {
  const { jobId } = await params;
  const job = await loadJob(jobId);
  if (!job) notFound();

  const { assessor: assessorPayout } = splitEscrow(job.escrowMeurc, job.feeBps ?? PLATFORM_FEE_BPS);

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Moji poslovi", href: "/client/jobs" }, { label: `Posao #${job.id}` }]}
        actions={<CopyJobLinkButton />}
      />
      <PageContent className="gap-4 lg:gap-6">
        <div className="flex w-full flex-col gap-1">
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            <h1 className="type-heading-lg">
              {job.categoryLabel} · posao #{job.id}
            </h1>
            <StatusBadge label={job.status} />
          </div>
          <p className="type-body-xs text-body">
            Objavljeno {job.postedAt} · {job.location} · {escrowNote(job)}
          </p>
        </div>

        <div className="flex w-full flex-col gap-4 lg:flex-row lg:items-start lg:gap-6">
          <div className="flex min-w-0 flex-1 flex-col gap-4">
            {job.report ? (
              <SectionCard
                title="Izvještaj procjenitelja"
                description="Šifriran PDF na IPFS-u. Ključ za dešifriranje dobivate samo vi i super admin."
              >
                <div className="flex w-full flex-wrap items-center gap-3 rounded-md border border-hairline-soft bg-surface-doc px-4 py-3">
                  <MaterialIcon name="description" size="sm" className="text-ink" />
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="truncate type-body-xs text-ink">{job.report.fileName}</p>
                    <p className="type-caption-sm text-mute">{job.report.meta}</p>
                  </div>
                  {job.report.txHash ? <TxLink hash={job.report.txHash} /> : null}
                </div>
                <ReportDownload jobId={job.id} fileName={job.report.fileName} />
                {job.status === "Izvještaj predan" && job.report.submittedAt ? (
                  <ReportDecision
                    jobId={job.id}
                    submittedAt={job.report.submittedAt}
                    payoutLabel={formatMeurc(assessorPayout)}
                    autoReleaseWindow={job.autoReleaseWindow}
                  />
                ) : null}
                {job.status === "U sporu" ? (
                  <Callout tone="danger" title="Spor je otvoren">
                    Super admin pregledava izvještaj i vaš razlog. Iznos ostaje u escrowu do odluke.
                  </Callout>
                ) : null}
              </SectionCard>
            ) : null}

            {/* Figma Mobile 480 (61:2942) moves "Tijek posla" right after the report. */}
            <div className="lg:hidden">
              <TimelineCard job={job} />
            </div>

            {job.assessor ? (
              <SectionCard title="Procjenitelj" description="Kontakt je vidljiv jer je posao dodijeljen.">
                <div className="flex w-full items-center gap-3">
                  <span
                    aria-hidden
                    className="flex size-10 shrink-0 items-center justify-center rounded-full border border-hairline-soft bg-surface-soft text-[14px] font-bold leading-[1.71] text-ink"
                  >
                    {job.assessor.initials}
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <p className="type-body-sm-strong text-ink">{job.assessor.name}</p>
                    <p className="type-caption-sm text-mute">{job.assessor.qualification}</p>
                  </div>
                </div>
                <Divider />
                <dl className="flex w-full flex-col gap-4">
                  <DetailRow
                    label="E-mail"
                    value={
                      <a href={`mailto:${job.assessor.email}`} className="hover:underline">
                        {job.assessor.email}
                      </a>
                    }
                  />
                  <DetailRow
                    label="Telefon"
                    value={
                      <a href={`tel:${job.assessor.phone.replace(/\s/g, "")}`} className="hover:underline">
                        {job.assessor.phone}
                      </a>
                    }
                  />
                  {job.assessor.reputation ? (
                    <DetailRow label="Reputacija na lancu" value={job.assessor.reputation} />
                  ) : null}
                </dl>
                {job.status === "Dodijeljen" && job.reportDeadline ? (
                  <ReclaimMissedActions
                    jobId={job.id}
                    reportDeadline={job.reportDeadline}
                    escrowLabel={formatMeurc(job.escrowMeurc)}
                  />
                ) : null}
              </SectionCard>
            ) : (
              <SectionCard title="Procjenitelj" description="Kontakt postaje vidljiv kad procjenitelj prihvati posao.">
                {job.status === "Otvoren" ? (
                  <>
                    <LiveWaveIndicator jobId={job.id} initialWave={job.wave ?? 0} />
                    {job.acceptDeadline ? (
                      <ExpireJobButton
                        jobId={job.id}
                        acceptDeadline={job.acceptDeadline}
                        escrowLabel={formatMeurc(job.escrowMeurc)}
                      />
                    ) : null}
                    <CancelJobButton jobId={job.id} escrowLabel={formatMeurc(job.escrowMeurc)} />
                  </>
                ) : (
                  <p className="type-body-xs text-mute">Nijedan procjenitelj nije prihvatio posao.</p>
                )}
              </SectionCard>
            )}

            <SectionCard title="Opis štete" description={`Javni sažetak: ${job.publicSummary}`}>
              <p className="type-body-sm text-body">{job.detailedDescription}</p>
              <div className="flex w-full flex-wrap gap-2">
                {Array.from({ length: job.photoCount }, (_, i) => (
                  <PhotoThumb key={i} label={`Slika oštećenja ${i + 1} (šifrirana)`} />
                ))}
              </div>
            </SectionCard>

            <div className="lg:hidden">
              <TransactionsCard job={job} />
            </div>
          </div>

          <aside className="hidden w-[360px] shrink-0 flex-col gap-4 lg:flex">
            <TimelineCard job={job} />
            <TransactionsCard job={job} />
          </aside>
        </div>
      </PageContent>
    </>
  );
}
