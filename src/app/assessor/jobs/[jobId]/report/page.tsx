import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { PageContent, TopBar } from "@/components/shell";
import { MaterialIcon } from "@/components/ui";
import { Callout, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { findAssignedJob } from "@/components/assessor/data";
import { formatMeurc, splitPayout, PLATFORM_FEE_PERCENT } from "@/components/assessor/logic";
import { ReportSubmissionCard } from "@/components/assessor/report-form";
import { ReportProblemDialog } from "@/components/assessor/report-problem-dialog";
import { DetailRow, Divider, Stepper, type StepItem } from "@/components/assessor/ui";

type Params = { params: Promise<{ jobId: string }> };

export async function generateMetadata({ params }: Params): Promise<Metadata> {
  const { jobId } = await params;
  return { title: `Posao #${jobId} · Procjenitelj · Veles` };
}

/** Figma "Procjenitelj – Predaja izvještaja" (38:1405): Assessment Report submission for a Job. */
export default async function AssessorJobReportPage({ params }: Params) {
  const { jobId } = await params;
  const job = findAssignedJob(jobId);
  if (!job) notFound();

  const { gross, fee, net } = splitPayout(job.grossMeurc);
  const submitted = job.status === "Izvještaj predan";

  const steps: StepItem[] = [
    { title: "Prihvaćeno", description: `Val ${job.wave} · bili ste prvi · ${job.assignedOn?.split(" u ")[1] ?? ""}`, state: "done" },
    {
      title: "Izvještaj",
      description: submitted ? `Predano ${job.submittedReport?.submittedOn}` : `Predajte do ${job.reportDeadline}`,
      state: submitted ? "done" : "current",
    },
    {
      title: "Potvrda klijenta",
      description: "Ili automatska isplata nakon 72 h",
      state: submitted ? "current" : "upcoming",
    },
  ];

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Moji poslovi", href: "/assessor/jobs" }, { label: `Posao #${job.id}` }]}
        actions={<ReportProblemDialog jobId={job.id} />}
      />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              {job.title} · posao #{job.id}
              <StatusBadge label={job.status} />
            </span>
          }
          description={`Dodijeljeno vama ${job.assignedOn} · rok za izvještaj ${job.reportDeadline}`}
        />
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard
              title="Opis štete"
              description="Dešifrirano u vašem pregledniku. Ključ ste dobili jer ste na lancu dodijeljeni procjenitelj."
            >
              <p className="type-body-sm text-body">{job.description}</p>
              <ul className="flex w-full flex-wrap gap-2" aria-label="Fotografije štete">
                {Array.from({ length: job.photoCount ?? 0 }, (_, i) => (
                  <li
                    key={i}
                    className="flex h-[66px] w-[88px] items-center justify-center rounded-sm border border-hairline-soft bg-surface-soft text-ink"
                  >
                    <MaterialIcon name="image" size="sm" aria-label={`Fotografija ${i + 1}`} />
                  </li>
                ))}
              </ul>
              <Divider />
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Lokacija vozila" value={job.vehicleLocation} />
                <DetailRow label="Klijent" value={job.clientAddress} />
              </dl>
            </SectionCard>
            <ReportSubmissionCard job={job} />
          </div>

          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[360px]">
            <SectionCard title="Isplata">
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Iznos posla" value={formatMeurc(gross)} />
                <DetailRow label={`Naknada platforme (${PLATFORM_FEE_PERCENT}%)`} value={`−${formatMeurc(fee)}`} />
                <Divider />
                <DetailRow label="Dobivate" value={formatMeurc(net)} strong />
              </dl>
              <p className="type-caption-sm text-mute">
                Isplata stiže kad klijent potvrdi izvještaj, a najkasnije 72 h nakon predaje ako ne otvori spor.
              </p>
            </SectionCard>
            {submitted ? (
              <SectionCard title="Isplata najkasnije za">
                <p className="text-[24px] font-bold leading-[1.33] tracking-[-0.6px] text-ink">{job.payoutWithin}</p>
                <Callout tone="info" title="Ako klijent otvori spor">
                  Super admin pregledava izvještaj i odlučuje o raspodjeli iznosa iz escrowa.
                </Callout>
              </SectionCard>
            ) : (
              <SectionCard title="Rok za izvještaj">
                <p className="text-[24px] font-bold leading-[1.33] tracking-[-0.6px] text-ink">{job.reportDeadlineLeft}</p>
                <Callout tone="warning" title="Ako rok istekne">
                  Klijent može tražiti povrat ili ponovno otvoriti posao, a vama se bilježi propušteni posao.
                </Callout>
              </SectionCard>
            )}
            <SectionCard title="Tijek posla">
              <Stepper steps={steps} />
            </SectionCard>
          </aside>
        </div>
      </PageContent>
    </>
  );
}
