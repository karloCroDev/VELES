"use client";

import * as React from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { formatUnits } from "viem";
import { usePublicClient, useWalletClient } from "wagmi";
import { Button, MaterialIcon } from "@/components/ui";
import { ASSET_CATEGORIES, Callout, FilterTab, FilterTabs, GroupTitle, JobCard, StatTile } from "@/components/domain";
import { getConfiguredJobMarketAddress, jobMarketAbi } from "@/lib/job-market";
import { MEURC_DECIMALS } from "@/lib/meurc";
import { syncJobStatusAction } from "@/server/actions/jobs";
import type { listAssignedJobs } from "@/server/jobs";
import type { AssessorOffer } from "@/lib/matcher";
import type { AssessorReputation } from "@/server/reputation";
import { ASSESSOR_PROFILE, COMPLETED_JOBS, COMPLETED_JOBS_TOTAL } from "./data";
import { acceptJobErrorMessage, focusOffers, offerDeadlineLabel, splitPayout, toOfferView } from "./logic";
import { SearchField } from "./ui";

export type AssignedJob = Awaited<ReturnType<typeof listAssignedJobs>>[number];

type OffersTab = "offered" | "active" | "done";

function matches(text: string, query: string) {
  const q = query.trim().toLowerCase();
  return !q || text.toLowerCase().includes(q);
}

/**
 * Matcher offer: one signature calls `JobMarket.acceptJob` with the server-provided Merkle proof,
 * then the status is synced and the Assessor lands on the Job with location and decrypted description.
 */
function OfferCard({ offer, linked }: { offer: AssessorOffer; linked: boolean }) {
  const router = useRouter();
  const publicClient = usePublicClient();
  const { data: walletClient } = useWalletClient();
  const [pending, setPending] = React.useState(false);
  const [failure, setFailure] = React.useState<{ takenByOther: boolean; message: string } | null>(null);
  const [now, setNow] = React.useState(() => Math.floor(Date.now() / 1000));
  const view = toOfferView(offer);
  const closed = now >= offer.acceptDeadline;

  React.useEffect(() => {
    if (closed) return;
    const t = window.setInterval(() => setNow(Math.floor(Date.now() / 1000)), 1000);
    return () => window.clearInterval(t);
  }, [closed]);

  const onAccept = async () => {
    if (pending) return;
    const jobMarket = getConfiguredJobMarketAddress();
    if (!walletClient || !publicClient || !jobMarket) {
      setFailure({ takenByOther: false, message: "Spojite novčanik na podržanu mrežu." });
      return;
    }
    setPending(true);
    setFailure(null);
    try {
      // Simulating first decodes JobMarket reverts (e.g. JobNotOpen when someone was faster).
      const { request } = await publicClient.simulateContract({
        address: jobMarket,
        abi: jobMarketAbi,
        functionName: "acceptJob",
        args: [BigInt(offer.onChainJobId), offer.proof],
        account: walletClient.account,
      });
      const hash = await walletClient.writeContract(request);
      const receipt = await publicClient.waitForTransactionReceipt({ hash });
      if (receipt.status !== "success") throw new Error("Transakcija acceptJob nije uspjela.");
      await syncJobStatusAction(offer.onChainJobId);
      router.push(`/assessor/jobs/${offer.onChainJobId}`);
    } catch (err) {
      setFailure(acceptJobErrorMessage(err));
      setPending(false);
    }
  };

  const takenByOther = failure?.takenByOther ?? false;
  return (
    <JobCard
      icon={view.icon}
      title={view.title}
      subtitle={`${view.distanceLabel} · ${view.waveLabel} · posao #${view.id}`}
      status={takenByOther ? "Već dodijeljen" : linked ? "Iz e-maila" : "Novi poziv"}
      statusTone={takenByOther ? "neutral" : undefined}
      summary={view.summary}
      meta={
        failure ? (
          <span role="alert" className="flex items-start gap-1 text-accent-red">
            <MaterialIcon name="error" size="sm" className="mt-0.5" />
            {failure.message}
          </span>
        ) : (
          `Dobivate ${view.netMeurc} mEURC · ${view.distanceLabel} · ${offerDeadlineLabel(offer.acceptDeadline, now)}`
        )
      }
      action={
        takenByOther || closed ? null : (
          <Button variant="secondary" onClick={onAccept} aria-disabled={pending || undefined} aria-live="polite">
            {pending ? "Potvrđujem…" : "Prihvati posao"}
          </Button>
        )
      }
    />
  );
}

const ASSIGNED_STATUS: Record<string, string> = { ASSIGNED: "Dodijeljen", REPORT_SUBMITTED: "Izvještaj predan" };

function AssignedCard({ job }: { job: AssignedJob }) {
  const category = ASSET_CATEGORIES[job.category];
  const net = splitPayout(Number(formatUnits(BigInt(job.price), MEURC_DECIMALS))).net;
  return (
    <JobCard
      icon={category?.icon ?? "help"}
      title={category?.label ?? "Posao"}
      subtitle={`posao #${job.onChainJobId}`}
      status={ASSIGNED_STATUS[job.status] ?? job.status}
      summary={job.publicSummary}
      meta={`Dobivate ${net} mEURC`}
      action={
        <Button variant="secondary" asChild>
          <Link href={`/assessor/jobs/${job.onChainJobId}`}>Otvori posao</Link>
        </Button>
      }
    />
  );
}

/** Figma "Ponuđeni poslovi" (36:1018) content; mobile layout per "Mobile 480" (46:2338). */
export function OffersBoard({
  offers: allOffers,
  assigned,
  linkedJob,
  reputation,
}: {
  offers: AssessorOffer[];
  assigned: AssignedJob[];
  /** On-chain `AssessorRegistry` counters; `null` when signed out. */
  reputation: AssessorReputation | null;
  /** `?job=<id>` from the Matcher offer e-mail. */
  linkedJob?: string;
}) {
  const [tab, setTab] = React.useState<OffersTab>("offered");
  const [query, setQuery] = React.useState("");

  const focused = focusOffers(allOffers, linkedJob);
  const offered = focused.offers.filter((o) =>
    matches(`${o.categoryLabel} ${o.publicSummary} #${o.onChainJobId}`, query)
  );
  const active = assigned.filter((j) => matches(`${j.publicSummary} #${j.onChainJobId}`, query));
  const done = COMPLETED_JOBS.filter((j) => matches(`${j.title} ${j.location} ${j.summary} #${j.id}`, query));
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
          <FilterTab label="Ponuđeni" count={allOffers.length} active={tab === "offered"} onClick={() => setTab("offered")} />
          <FilterTab
            label={
              <>
                <span className="lg:hidden">Aktivni</span>
                <span className="hidden lg:inline">Moji aktivni</span>
              </>
            }
            count={assigned.length}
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

      {focused.missing ? (
        <Callout tone="warning" title={`Posao #${focused.missing} više nije dostupan`}>
          Drugi procjenitelj prihvatio ga je prvi ili je poziv istekao.
        </Callout>
      ) : null}

      <div className="hidden w-full gap-4 lg:grid lg:grid-cols-4">
        <StatTile label="Certifikat" value="Aktivan" hint={`${p.credentialShortCategories} · vrijedi do ${p.credentialValidUntil}`} />
        <StatTile label="Zarada ovaj mjesec" value="450 mEURC" hint="5 isplata · nakon naknade od 10%" />
        <StatTile
          label="Reputacija na lancu"
          value={reputation ? `${reputation.completedJobs} · ${reputation.disputedJobs} · ${reputation.missedJobs}` : "—"}
          hint="završeno · sporovi · propušteno"
        />
        <StatTile label="Bazna lokacija" value={p.baseCity} hint={p.baseArea} />
      </div>

      {tab === "offered" ? (
        <>
          <GroupTitle title="Novi pozivi" count={offered.length} />
          <JobGrid empty="Nema poziva koji odgovaraju pretrazi.">
            {offered.map((offer) => (
              <OfferCard key={offer.onChainJobId} offer={offer} linked={String(offer.onChainJobId) === linkedJob} />
            ))}
          </JobGrid>
          <div className="hidden w-full flex-col gap-6 lg:flex">
            <GroupTitle title="Moji aktivni poslovi" count={active.length} />
            <JobGrid empty="Nema aktivnih poslova koji odgovaraju pretrazi.">
              {active.map((job) => (
                <AssignedCard key={job.onChainJobId} job={job} />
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
              <AssignedCard key={job.onChainJobId} job={job} />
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
