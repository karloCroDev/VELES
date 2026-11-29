import type { Metadata } from "next";
import Link from "next/link";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { OffersBoard } from "@/components/assessor/offers-board";
import { listAssignedJobs } from "@/server/jobs";
import { listAssessorOffers } from "@/server/matcher";
import { getOwnAssessorReputation } from "@/server/reputation";
import { AuthUnauthorizedError, sessionToken } from "@/server/siwe-session";

export const metadata: Metadata = { title: "Ponuđeni poslovi · Procjenitelj · Veles" };

/** Figma "Procjenitelj – Ponuđeni poslovi" (36:1018) + "Mobile 480" (46:2338). */
export default async function AssessorOffersPage({ searchParams }: { searchParams: Promise<{ job?: string }> }) {
  const { job } = await searchParams;
  const token = await sessionToken();
  // Listing offers also advances each Job's Matcher waves (ADR 0001). Signed out: empty board.
  const [[offers, assigned], reputation] = await Promise.all([
    Promise.all([listAssessorOffers(token), listAssignedJobs(token)]).catch((err): [never[], never[]] => {
      if (err instanceof AuthUnauthorizedError) return [[], []];
      throw err;
    }),
    getOwnAssessorReputation(token),
  ]);

  return (
    <>
      {/* The Mobile 480 frame has no Top Bar; the shell's mobile nav replaces it below lg. */}
      <TopBar
        className="hidden lg:flex"
        breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Ponuđeni poslovi" }]}
        actions={
          <Button variant="secondary" asChild>
            <Link href="/assessor/credential#bazna-lokacija">Uredi baznu lokaciju</Link>
          </Button>
        }
      />
      <PageContent className="gap-4 lg:gap-6">
        <OffersBoard offers={offers} assigned={assigned} linkedJob={job} reputation={reputation} />
      </PageContent>
    </>
  );
}
