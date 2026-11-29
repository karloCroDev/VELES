import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { formatUnits } from "viem";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { ASSET_CATEGORIES, PageHeader, SectionCard, StatusBadge } from "@/components/domain";
import { DecryptedJobDescription } from "@/components/assessor/job-description";
import { formatMeurc, splitPayout, PLATFORM_FEE_PERCENT } from "@/components/assessor/logic";
import { DetailRow, Divider } from "@/components/assessor/ui";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { getJobSecrets } from "@/server/job-access";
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

/** Assigned Assessor's Job view: vehicle location and the description decrypted in the browser. */
export default async function AssessorJobPage({ params }: Params) {
  const { jobId } = await params;
  // 401/403/404: only the on-chain `job.assessor` sees this page.
  const job = /^\d{1,9}$/.test(jobId)
    ? await getJobSecrets(await sessionToken(), Number(jobId)).catch((err) => {
        if ([401, 403, 404].includes((err as { status?: number }).status ?? 0)) return null;
        throw err;
      })
    : null;
  if (!job) notFound();

  const category = ASSET_CATEGORIES[job.category];
  const { gross, fee, net } = splitPayout(Number(formatUnits(BigInt(job.price), MEURC_DECIMALS)));

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Ponuđeni poslovi", href: "/assessor/offers" }, { label: `Posao #${job.onChainJobId}` }]}
        actions={
          <Button asChild>
            <Link href={`/assessor/jobs/${job.onChainJobId}/report`}>
              {job.status === "ASSIGNED" ? "Predaj izvještaj" : "Izvještaj i isplata"}
            </Link>
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              {category?.label ?? "Posao"} · posao #{job.onChainJobId}
              <StatusBadge label={STATUS_LABEL[job.status] ?? job.status} />
            </span>
          }
          description={`Javni sažetak: ${job.publicSummary}`}
        />
        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard
              title="Opis štete"
              description="Dešifrirano u vašem pregledniku. Ključ ste dobili jer ste na lancu dodijeljeni procjenitelj."
            >
              <DecryptedJobDescription
                cid={job.descriptionCid}
                descriptionKey={job.descriptionKey}
              />
              <Divider />
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Lokacija vozila" value={job.location} />
              </dl>
            </SectionCard>
          </div>
          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[360px]">
            <SectionCard title="Isplata">
              <dl className="flex w-full flex-col gap-4">
                <DetailRow label="Iznos posla" value={formatMeurc(gross)} />
                <DetailRow label={`Naknada platforme (${PLATFORM_FEE_PERCENT}%)`} value={`−${formatMeurc(fee)}`} />
                <Divider />
                <DetailRow label="Dobivate" value={formatMeurc(net)} strong />
              </dl>
            </SectionCard>
          </aside>
        </div>
      </PageContent>
    </>
  );
}
