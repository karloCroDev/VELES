import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContent, TopBar } from "@/components/shell";
import { ASSET_CATEGORIES, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { DecryptedJobDescription } from "@/components/assessor/job-description";
import { escrowPayout, formatMeurc } from "@/components/assessor/logic";
import { AssessmentReportCard } from "@/components/assessor/report-form";
import { ReportProblemDialog } from "@/components/assessor/report-problem-dialog";
import { DetailRow, Divider, Stepper, type StepItem } from "@/components/assessor/ui";
import { AUTO_RELEASE_WINDOW_SECONDS } from "@/lib/job-market";
import { readFeeBps } from "@/server/chain";
import { getJobSecrets } from "@/server/job-access";
import { readAndSyncJob } from "@/server/jobs";
import { sessionToken } from "@/server/siwe-session";

type Params = { params: Promise<{ jobId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { jobId } = await params;
  return { title: `Posao #${jobId} · Procjenitelj · Veles` };
}

const STATUS_LABEL: Record<string, string> = {
  ASSIGNED: "Dodijeljen",
  REPORT_SUBMITTED: "Izvještaj predan",
  COMPLETED: "Završen",
  DISPUTED: "U sporu",
};

function formatHrTime(unixSeconds: number): string {
  return new Date(unixSeconds * 1000).toLocaleString("hr-HR", {
    timeZone: "Europe/Zagreb",
    day: "numeric",
    month: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

/** Figma "Procjenitelj – Predaja izvještaja" (38:1405): Assessment Report submission for a Job. */
export default async function AssessorJobReportPage({ params }: Params) {
  const { jobId } = await params;
  // 401/403/404: only the on-chain `job.assessor` sees this page.
  const job = /^\d{1,9}$/.test(jobId)
    ? await getJobSecrets(await sessionToken(), Number(jobId)).catch((err) => {
        if ([401, 403, 404].includes((err as { status?: number }).status ?? 0)) return null;
        throw err;
      })
    : null;
  if (!job) notFound();
  const onChain = await readAndSyncJob(job.onChainJobId);
  const reportDeadline = Number(onChain.reportDeadline);
  const reportSubmittedAt = Number(onChain.reportSubmittedAt);

  const category = ASSET_CATEGORIES[job.category];
  const feeBps = await readFeeBps();
  const { gross, fee, net } = escrowPayout(job.price, feeBps);
  const submitted = reportSubmittedAt > 0;
  const done = job.status === "COMPLETED";

  const steps: StepItem[] = [
    { title: "Prihvaćeno", description: "Dodijeljeni ste na lancu", state: "done" },
    {
      title: "Izvještaj",
      description: submitted ? `Predano ${formatHrTime(reportSubmittedAt)}` : `Predajte do ${formatHrTime(reportDeadline)}`,
      state: submitted ? "done" : "current",
    },
    {
      title: "Potvrda klijenta",
      description: submitted
        ? `Ili automatska isplata od ${formatHrTime(reportSubmittedAt + AUTO_RELEASE_WINDOW_SECONDS)}`
        : "Ili automatska isplata nakon predaje",
      state: done ? "done" : submitted ? "current" : "upcoming",
    },
  ];

  return (
    <>
      <TopBar
        breadcrumb={[
          { label: "Ponuđeni poslovi", href: "/assessor/offers" },
          { label: `Posao #${job.onChainJobId}`, href: `/assessor/jobs/${job.onChainJobId}` },
          { label: "Izvještaj" },
        ]}
        actions={<ReportProblemDialog jobId={String(job.onChainJobId)} />}
      />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              {category?.label ?? "Posao"} · posao #{job.onChainJobId}
              <StatusBadge label={STATUS_LABEL[job.status] ?? job.status} />
            </span>
          }
          description={`Rok za izvještaj ${formatHrTime(reportDeadline)}`}
        />
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard
              title="Opis štete"
              description="Dešifrirano u vašem pregledniku. Ključ ste dobili jer ste na lancu dodijeljeni procjenitelj."
            >
              <DecryptedJobDescription cid={job.descriptionCid} descriptionKey={job.descriptionKey} />
              <Divider />
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Lokacija vozila" value={job.location} />
              </dl>
            </SectionCard>
            <AssessmentReportCard
              job={{
                onChainJobId: job.onChainJobId,
                status: job.status,
                reportDeadline,
                reportSubmittedAt,
                reportCid: onChain.reportCid,
              }}
            />
          </div>

          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[360px]">
            <SectionCard title="Isplata">
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Iznos posla" value={formatMeurc(gross)} />
                <DetailRow label={`Naknada platforme (${(feeBps / 100).toLocaleString("hr-HR")}%)`} value={`−${formatMeurc(fee)}`} />
                <Divider />
                <DetailRow label="Dobivate" value={formatMeurc(net)} strong />
              </dl>
              <p className="type-caption-sm text-mute">
                Isplata stiže kad klijent potvrdi izvještaj ili kad zatražite automatsku isplatu nakon isteka roka za
                potvrdu, ako klijent ne otvori spor.
              </p>
            </SectionCard>
            <SectionCard title="Tijek posla">
              <Stepper steps={steps} />
            </SectionCard>
          </aside>
        </div>
      </PageContent>
    </>
  );
}
