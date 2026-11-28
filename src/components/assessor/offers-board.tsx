"use client";

import * as React from "react";
import Link from "next/link";
import { Button } from "@/components/ui";
import { Callout, FilterTab, FilterTabs, GroupTitle, JobCard, StatTile } from "@/components/domain";
import {
  ASSESSOR_PROFILE,
  ASSIGNED_JOBS,
  COMPLETED_JOBS,
  COMPLETED_JOBS_TOTAL,
  OFFERED_JOBS,
  type AssessorJob,
} from "./data";
import { formatCountdown, splitPayout } from "./logic";
import { SearchField } from "./ui";

type OffersTab = "offered" | "active" | "done";
type AcceptState = "idle" | "pending" | "accepted";

function matches(job: AssessorJob, query: string) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return `${job.title} ${job.location} ${job.summary} #${job.id}`.toLowerCase().includes(q);
}

/** Offered Job card with a live acceptance countdown and stubbed acceptJob transaction. */
function OfferCard({ job }: { job: AssessorJob }) {
  const [secondsLeft, setSecondsLeft] = React.useState(job.expiresInSeconds ?? 0);
  const [accept, setAccept] = React.useState<AcceptState>("idle");
  const takenByOther = job.status === "Već dodijeljen";
  const expired = !takenByOther && accept === "idle" && job.expiresInSeconds !== undefined && secondsLeft <= 0;

  React.useEffect(() => {
    if (job.expiresInSeconds === undefined || accept !== "idle") return;
    const t = window.setInterval(() => setSecondsLeft((s) => Math.max(0, s - 1)), 1000);
    return () => window.clearInterval(t);
  }, [job.expiresInSeconds, accept]);

  const onAccept = async () => {
    setAccept("pending");
    // TODO: on-chain — call JobEscrow.acceptJob(jobId) via wagmi, then verify the receipt
    // with a Server Action (viem) before showing the Job as assigned.
    await new Promise((r) => setTimeout(r, 1200));
    setAccept("accepted");
  };

  const net = splitPayout(job.grossMeurc).net;
  const subtitle = takenByOther
    ? `${job.location} · val ${job.wave} · posao #${job.id}`
    : accept === "accepted"
      ? `${job.location} · posao #${job.id}`
      : expired
        ? `${job.location} · val ${job.wave} · poziv je istekao`
        : `${job.location} · val ${job.wave} · ističe za ${formatCountdown(secondsLeft)}`;

  let status: string = job.status;
  let statusTone = job.statusTone;
  if (accept === "accepted") status = "Dodijeljen";
  else if (expired) {
    status = "Istekao";
    statusTone = "neutral";
  }

  let meta: React.ReactNode = `Dobivate ${net} mEURC · ~${job.distanceKm} km`;
  let action: React.ReactNode = (
    <Button variant="secondary" onClick={onAccept} disabled={accept === "pending" || expired} aria-live="polite">
      {accept === "pending" ? "Potvrđujem…" : "Prihvati posao"}
    </Button>
  );
  if (takenByOther) {
    meta = "Drugi procjenitelj prihvatio je prvi";
    action = null;
  } else if (accept === "accepted") {
    meta = `Prihvatili ste posao · dobivate ${net} mEURC`;
    action = (
      <Button variant="secondary" asChild>
        <Link href="/assessor/jobs">Moji poslovi</Link>
      </Button>
    );
  } else if (expired) {
    meta = "Poziv je prešao na sljedeći val";
    action = null;
  }

  return (
    <JobCard
      icon={job.icon}
      title={job.title}
      subtitle={subtitle}
      status={status}
      statusTone={statusTone}
      summary={job.summary}
      meta={meta}
      action={action}
    />
  );
}

function AssignedCard({ job }: { job: AssessorJob }) {
  const submitted = job.status === "Izvještaj predan";
  return (
    <JobCard
      icon={job.icon}
      title={job.title}
      subtitle={`${job.location} · posao #${job.id}`}
      status={job.status}
      summary={job.summary}
      meta={submitted ? `Isplata najkasnije za ${job.payoutWithin}` : `Rok za izvještaj ${job.reportDeadlineLeft}`}
      action={
        <Button variant="secondary" asChild>
          <Link href={`/assessor/jobs/${job.id}/report`}>{submitted ? "Pogledaj detalje" : "Predaj izvještaj"}</Link>
        </Button>
      }
    />
  );
}

/** Figma "Ponuđeni poslovi" (36:1018) content; mobile layout per "Mobile 480" (46:2338). */
export function OffersBoard() {
  const [tab, setTab] = React.useState<OffersTab>("offered");
  const [query, setQuery] = React.useState("");

  const offered = OFFERED_JOBS.filter((j) => matches(j, query));
  const active = ASSIGNED_JOBS.filter((j) => matches(j, query));
  const done = COMPLETED_JOBS.filter((j) => matches(j, query));
  const p = ASSESSOR_PROFILE;

  return (
    <>
      <div className="flex w-full flex-col gap-1">
        <h1 className="type-heading-lg">Ponuđeni poslovi</h1>
        <p className="type-body-xs text-body lg:text-mute">
          <span className="lg:hidden">Posao dobiva onaj tko prvi potvrdi transakciju.</span>
          <span className="hidden lg:inline">
            Pozivi stižu po valovima, prvo najbližima. Posao dobiva onaj tko prvi potvrdi transakciju acceptJob.
          </span>
        </p>
      </div>

      <div className="flex w-full items-center gap-1 lg:border-b lg:border-hairline-soft lg:pb-3">
        <FilterTabs className="w-auto flex-1">
          <FilterTab label="Ponuđeni" count={OFFERED_JOBS.length} active={tab === "offered"} onClick={() => setTab("offered")} />
          <FilterTab
            label={
              <>
                <span className="lg:hidden">Aktivni</span>
                <span className="hidden lg:inline">Moji aktivni</span>
              </>
            }
            count={ASSIGNED_JOBS.length}
            active={tab === "active"}
            onClick={() => setTab("active")}
          />
          <FilterTab label="Završeni" count={COMPLETED_JOBS_TOTAL} active={tab === "done"} onClick={() => setTab("done")} />
        </FilterTabs>
        <SearchField
          className="hidden lg:flex"
          value={query}
          onChange={setQuery}
          placeholder="Pretraži poslove…"
          label="Pretraži poslove"
        />
      </div>

      <Callout tone="warning" title="Posao #1046 je već dodijeljen">
        <span className="lg:hidden">Drugi procjenitelj bio je brži. Iznos vam nije naplaćen.</span>
        <span className="hidden lg:inline">
          Drugi procjenitelj potvrdio je transakciju prije vas. Iznos vam nije naplaćen, platili ste samo gas.
        </span>
      </Callout>

      <div className="hidden w-full gap-4 lg:grid lg:grid-cols-4">
        <StatTile label="Certifikat" value="Aktivan" hint={`${p.credentialShortCategories} · vrijedi do ${p.credentialValidUntil}`} />
        <StatTile label="Zarada ovaj mjesec" value="450 mEURC" hint="5 isplata · nakon naknade od 10%" />
        <StatTile
          label="Reputacija na lancu"
          value={`${p.reputation.completed} · ${p.reputation.disputes} · ${p.reputation.missed}`}
          hint="završeno · sporovi · propušteno"
        />
        <StatTile label="Bazna lokacija" value={p.baseCity} hint={p.baseArea} />
      </div>

      {tab === "offered" ? (
        <>
          <GroupTitle title="Novi pozivi" count={offered.length} />
          <JobGrid empty="Nema poziva koji odgovaraju pretrazi.">
            {offered.map((job) => (
              <OfferCard key={job.id} job={job} />
            ))}
          </JobGrid>
          <div className="hidden w-full flex-col gap-6 lg:flex">
            <GroupTitle title="Moji aktivni poslovi" count={active.length} />
            <JobGrid empty="Nema aktivnih poslova koji odgovaraju pretrazi.">
              {active.map((job) => (
                <AssignedCard key={job.id} job={job} />
              ))}
            </JobGrid>
          </div>
        </>
      ) : null}

      {tab === "active" ? (
        <>
          <GroupTitle title="Moji aktivni poslovi" count={active.length} />
          <JobGrid empty="Nema aktivnih poslova koji odgovaraju pretrazi.">
            {active.map((job) => (
              <AssignedCard key={job.id} job={job} />
            ))}
          </JobGrid>
        </>
      ) : null}

      {tab === "done" ? (
        <>
          <GroupTitle title="Završeni poslovi" count={COMPLETED_JOBS_TOTAL} />
          <JobGrid empty="Nema završenih poslova koji odgovaraju pretrazi.">
            {done.map((job) => (
              <JobCard
                key={job.id}
                icon={job.icon}
                title={job.title}
                subtitle={`${job.location} · posao #${job.id}`}
                status={job.status}
                summary={job.summary}
                meta={`Isplaćeno ${splitPayout(job.grossMeurc).net} mEURC`}
              />
            ))}
          </JobGrid>
          <p className="type-caption-sm text-mute">
            Prikazana su zadnja {done.length} posla. Cijela povijest je na stranici{" "}
            <Link href="/assessor/earnings" className="text-link-teal underline-offset-4 hover:underline">
              Zarada
            </Link>
            .
          </p>
        </>
      ) : null}
    </>
  );
}

function JobGrid({ children, empty }: { children: React.ReactNode; empty: string }) {
  const items = React.Children.toArray(children);
  if (items.length === 0) {
    return <p className="w-full rounded-md border border-dashed border-hairline p-6 text-center type-body-xs text-mute">{empty}</p>;
  }
  return <div className="grid w-full grid-cols-1 gap-4 lg:grid-cols-3">{items}</div>;
}
