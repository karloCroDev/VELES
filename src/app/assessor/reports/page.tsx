import type { Metadata } from "next";
import Link from "next/link";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { Callout, CategoryTile, GroupTitle, PageHeader, StatusBadge } from "@/components/domain";
import { ASSIGNED_JOBS, PAYOUTS } from "@/components/assessor/data";

export const metadata: Metadata = { title: "Izvještaji · Procjenitelj · Veles" };

/** "Izvještaji" (no dedicated Figma frame): Assessment Reports this Assessor has to submit or has submitted. */
export default function AssessorReportsPage() {
  const toSubmit = ASSIGNED_JOBS.filter((j) => j.status === "Dodijeljen");
  const submitted = PAYOUTS;

  return (
    <>
      <TopBar breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Izvještaji" }]} />
      <PageContent>
        <PageHeader
          title="Izvještaji"
          description="Izvještaji se šifriraju u pregledniku i spremaju na IPFS. Na lancu ostaju samo hash i CID."
        />

        <GroupTitle title="Čeka predaju" count={toSubmit.length} />
        {toSubmit.length ? (
          <ul className="flex w-full flex-col gap-3">
            {toSubmit.map((job) => (
              <li
                key={job.id}
                className="flex w-full flex-wrap items-center gap-3 rounded-md border border-hairline bg-surface-card p-4 sm:px-6"
              >
                <CategoryTile icon={job.icon} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body-sm-strong text-ink">
                    {job.title} · posao #{job.id}
                  </span>
                  <span className="type-caption-sm text-mute">Rok {job.reportDeadline} · još {job.reportDeadlineLeft}</span>
                </div>
                <Button asChild>
                  <Link href={`/assessor/jobs/${job.id}/report`}>Predaj izvještaj</Link>
                </Button>
              </li>
            ))}
          </ul>
        ) : (
          <Callout tone="neutral">Nemate izvještaja koji čekaju predaju.</Callout>
        )}

        <GroupTitle title="Predani izvještaji" count={submitted.length} />
        <ul className="flex w-full flex-col overflow-hidden rounded-md border border-hairline bg-surface-card">
          {submitted.map((p) => {
            const assigned = ASSIGNED_JOBS.find((j) => j.id === p.jobId);
            return (
              <li
                key={p.jobId}
                className="flex w-full flex-wrap items-center gap-3 border-b border-hairline-soft px-4 py-3 last:border-b-0 sm:px-6"
              >
                <CategoryTile icon={p.icon} />
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="type-body-sm-strong text-ink">
                    {p.title} · posao #{p.jobId}
                  </span>
                  <span className="type-caption-sm text-mute">
                    {p.location} · predano {p.reportSubmittedOn}
                  </span>
                </div>
                <StatusBadge
                  label={p.status === "paid" ? "Završen" : p.status === "ready" ? "Spremno za isplatu" : "Izvještaj predan"}
                  tone={p.status === "paid" ? "success" : "attention"}
                />
                {assigned ? (
                  <Button variant="secondary" asChild>
                    <Link href={`/assessor/jobs/${p.jobId}/report`}>Pogledaj detalje</Link>
                  </Button>
                ) : null}
              </li>
            );
          })}
        </ul>
      </PageContent>
    </>
  );
}
