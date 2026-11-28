import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui";
import { PageHeader } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { ClientJobPostForm } from "@/components/client/job-post-form";
import { CLIENT_CREDENTIALS, isCredentialUsable } from "@/components/client/data";

export const metadata: Metadata = { title: "Objava posla · Veles" };

export default function ClientJobNewPage() {
  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Klijent", href: "/client" }, { label: "Objava posla" }]}
        actions={
          <Button asChild variant="secondary">
            <Link href="/client/jobs">Odustani</Link>
          </Button>
        }
      />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Objava posla procjene"
          description="Opišite štetu i dokažite vlasništvo ZK dokazom. Iznos procjene ide u escrow i isplaćuje se tek nakon izvještaja."
        />
        <ClientJobPostForm credentials={CLIENT_CREDENTIALS.filter(isCredentialUsable)} />
      </PageContent>
    </>
  );
}
