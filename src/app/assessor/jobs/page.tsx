import type { Metadata } from "next";
import Link from "next/link";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { FilterTab, FilterTabs, GroupTitle, JobCard, PageHeader } from "@/components/domain";
import { ASSIGNED_JOBS, COMPLETED_JOBS, COMPLETED_JOBS_TOTAL } from "@/components/assessor/data";
import { splitPayout } from "@/components/assessor/logic";

export const metadata: Metadata = { title: "Moji poslovi · Procjenitelj · Veles" };

type Props = { searchParams: Promise<{ status?: string }> };

/** "Moji poslovi" (no dedicated Figma frame): assigned Jobs built from the shared Job Card. */
export default async function AssessorJobsPage({ searchParams }: Props) {
  const { status } = await searchParams;
  const showDone = status === "done";

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Moji poslovi" }]}
        actions={
          <Button variant="secondary" asChild>
            <Link href="/assessor/offers">Ponuđeni poslovi</Link>
          </Button>
        }
      />
      <PageContent>
        <PageHeader
          title="Moji poslovi"
          description="Poslovi koje ste prihvatili na lancu. Izvještaj predajte prije isteka roka, inače se bilježi propušteni posao."
        />
        <FilterTabs className="border-b border-hairline-soft pb-3">
          <FilterTab label="Aktivni" count={ASSIGNED_JOBS.length} active={!showDone} href="/assessor/jobs" />
          <FilterTab label="Završeni" count={COMPLETED_JOBS_TOTAL} active={showDone} href="/assessor/jobs?status=done" />
        </FilterTabs>

        {showDone ? (
          <>
            <GroupTitle title="Završeni poslovi" count={COMPLETED_JOBS_TOTAL} />
            <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-3">
              {COMPLETED_JOBS.map((job) => (
                <JobCard
                  key={job.id}
                  icon={job.icon}
                  title={job.title}
                  subtitle={`${job.location} · posao #${job.id}`}
                  status={job.status}
                  summary={job.summary}
                  meta={`Isplaćeno ${splitPayout(job.grossMeurc).net} mEURC`}
                  action={
                    <Button variant="secondary" asChild>
                      <Link href="/assessor/earnings">Zarada</Link>
                    </Button>
                  }
                />
              ))}
            </div>
          </>
        ) : (
          <>
            <GroupTitle title="Aktivni poslovi" count={ASSIGNED_JOBS.length} />
            <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-3">
              {ASSIGNED_JOBS.map((job) => {
                const submitted = job.status === "Izvještaj predan";
                return (
                  <JobCard
                    key={job.id}
                    icon={job.icon}
                    title={job.title}
                    subtitle={`${job.location} · posao #${job.id}`}
                    status={job.status}
                    summary={job.summary}
                    meta={
                      submitted ? `Isplata najkasnije za ${job.payoutWithin}` : `Rok za izvještaj ${job.reportDeadlineLeft}`
                    }
                    action={
                      <Button variant="secondary" asChild>
                        <Link href={`/assessor/jobs/${job.id}/report`}>
                          {submitted ? "Pogledaj detalje" : "Predaj izvještaj"}
                        </Link>
                      </Button>
                    }
                  />
                );
              })}
            </div>
          </>
        )}
      </PageContent>
    </>
  );
}
