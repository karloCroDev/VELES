import type { Metadata } from "next";
import Link from "next/link";
import { Button, MaterialIcon } from "@/components/ui";
import { PageHeader } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { ClientJobsBoard } from "@/components/client/jobs-board";
import { RequestCredentialButton } from "@/components/client/credentials-board";
import { CLIENT_CREDENTIALS, isCredentialUsable } from "@/components/client/data";
import { listClientJobs } from "@/server/jobs";
import { AuthUnauthorizedError, sessionToken } from "@/server/siwe-session";

export const metadata: Metadata = { title: "Moji poslovi · Veles" };

export default async function ClientJobsPage() {
  // Signed out: an empty board with the "Objavi posao" call to action.
  const jobs = await listClientJobs(await sessionToken()).catch((err) => {
    if (err instanceof AuthUnauthorizedError) return [];
    throw err;
  });
  const usable = CLIENT_CREDENTIALS.filter(isCredentialUsable);
  const credentialStat = {
    value: usable.length,
    hint: usable.map((c) => `1 ${c.categoryLabel.toLowerCase()}`).join(" · ") || "Nema valjanih certifikata",
  };

  return (
    <>
      {/* Figma Mobile 480 (46:2204) has no Top Bar: the mobile nav carries "Objavi posao". */}
      <TopBar
        className="hidden lg:flex"
        breadcrumb={[{ label: "Klijent", href: "/client" }, { label: "Moji poslovi" }]}
        actions={
          <>
            <RequestCredentialButton />
            <Button asChild>
              <Link href="/client/jobs/new">
                <MaterialIcon name="add" size="sm" />
                Objavi posao
              </Link>
            </Button>
          </>
        }
      />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Moji poslovi"
          description={
            <>
              <span className="lg:hidden">Iznos ostaje u escrowu dok ne potvrdite izvještaj.</span>
              <span className="hidden lg:inline">
                Poslovi procjene koje ste objavili. Iznos ostaje u escrowu dok ne potvrdite izvještaj ili ne istekne
                rok od 72 h.
              </span>
            </>
          }
        />
        <ClientJobsBoard jobs={jobs} credentialStat={credentialStat} />
      </PageContent>
    </>
  );
}
