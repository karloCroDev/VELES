"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { FilterTab, FilterTabs, GroupTitle, JobCard, StatTile } from "@/components/domain";
import {
  CLIENT_JOB_STATS,
  JOB_GROUP_TITLES,
  countJobsByGroup,
  filterJobs,
  formatMeurc,
  getJobGroup,
  type ClientJob,
  type ClientJobGroup,
  type JobFilter,
} from "./data";
import { SearchField } from "./parts";

const GROUP_ORDER: ClientJobGroup[] = ["action", "active", "finished"];

export function ClientJobsBoard({
  jobs,
  credentialStat,
}: {
  jobs: ClientJob[];
  credentialStat: { value: number; hint: string };
}) {
  const [filter, setFilter] = React.useState<JobFilter>("all");
  const [query, setQuery] = React.useState("");

  const counts = React.useMemo(() => countJobsByGroup(jobs), [jobs]);
  const visible = React.useMemo(() => filterJobs(jobs, filter, query), [jobs, filter, query]);

  const tabs: { key: JobFilter; label: React.ReactNode; className?: string }[] = [
    { key: "all", label: "Svi" },
    { key: "active", label: "Aktivni" },
    {
      key: "action",
      label: (
        <>
          <span className="lg:hidden">Akcija</span>
          <span className="hidden lg:inline">Treba vašu akciju</span>
        </>
      ),
    },
    // Figma Mobile 480 shows three tabs only; "Završeni" joins at ≥1024px.
    { key: "finished", label: "Završeni", className: "hidden lg:inline-flex" },
  ];

  return (
    <>
      <div className="flex w-full flex-col gap-3 lg:flex-row lg:items-center lg:gap-1 lg:border-b lg:border-hairline-soft lg:pb-3">
        <FilterTabs className="flex-1 flex-nowrap overflow-x-auto">
          {tabs.map((tab) => (
            <FilterTab
              key={tab.key}
              label={tab.label}
              count={counts[tab.key]}
              active={filter === tab.key}
              onClick={() => setFilter(tab.key)}
              className={tab.className}
            />
          ))}
        </FilterTabs>
        <SearchField
          value={query}
          onChange={setQuery}
          placeholder="Pretraži poslove…"
          label="Pretraži poslove"
          className="hidden lg:flex"
        />
      </div>

      <div className="grid w-full grid-cols-2 gap-3 lg:grid-cols-4 lg:gap-4">
        <StatTile label="U escrowu" value={formatMeurc(CLIENT_JOB_STATS.escrowMeurc)} hint={CLIENT_JOB_STATS.escrowHint} />
        <StatTile
          label={
            <>
              <span className="lg:hidden">Isplaćeno</span>
              <span className="hidden lg:inline">Isplaćeno procjeniteljima</span>
            </>
          }
          value={formatMeurc(CLIENT_JOB_STATS.paidOutMeurc)}
          hint={CLIENT_JOB_STATS.paidOutHint}
        />
        <StatTile
          className="hidden lg:flex"
          label="Prosječno vrijeme dodjele"
          value={CLIENT_JOB_STATS.avgAssignment}
          hint={CLIENT_JOB_STATS.avgAssignmentHint}
        />
        <StatTile
          className="hidden lg:flex"
          label="Certifikati vlasništva"
          value={credentialStat.value}
          hint={credentialStat.hint}
        />
      </div>

      {visible.length === 0 ? (
        <div className="flex w-full flex-col items-center gap-2 rounded-md border border-hairline bg-surface-card px-6 py-12 text-center">
          <p className="type-body-sm-strong text-ink">Nema poslova za odabrani filter</p>
          <p className="type-body-xs text-mute">Promijenite filter ili pojam pretrage, ili objavite novi posao.</p>
          <Button asChild className="mt-2">
            <Link href="/client/jobs/new">Objavi posao</Link>
          </Button>
        </div>
      ) : (
        GROUP_ORDER.map((group) => {
          const groupJobs = visible.filter((job) => getJobGroup(job.status) === group);
          if (groupJobs.length === 0) return null;
          return (
            <section key={group} className="flex w-full flex-col gap-4 lg:gap-6" aria-label={JOB_GROUP_TITLES[group]}>
              <GroupTitle title={JOB_GROUP_TITLES[group]} count={groupJobs.length} />
              <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
                {groupJobs.map((job) => (
                  <JobCard
                    key={job.id}
                    icon={job.icon}
                    title={job.categoryLabel}
                    subtitle={`${job.city} · posao #${job.id}`}
                    status={job.status}
                    summary={job.cardSummary}
                    meta={job.cardMeta}
                    action={
                      <Button asChild variant="secondary">
                        <Link href={`/client/jobs/${job.id}`} aria-label={`${job.cardAction}: posao #${job.id}`}>
                          {job.cardAction}
                        </Link>
                      </Button>
                    }
                  />
                ))}
              </div>
            </section>
          );
        })
      )}
    </>
  );
}
