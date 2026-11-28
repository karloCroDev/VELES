import type { Metadata } from "next";
import Link from "next/link";
import { Button, MaterialIcon } from "@/components/ui";
import { PageHeader } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import {
  ClientCredentialsBoard,
  ClientCredentialsEmptyState,
  RequestCredentialButton,
} from "@/components/client/credentials-board";
import { CLIENT_CREDENTIALS } from "@/components/client/data";

export const metadata: Metadata = { title: "Certifikati vlasništva · Veles" };

type SearchParams = Promise<{ demo?: string }>;

export default async function ClientCredentialsPage({ searchParams }: { searchParams: SearchParams }) {
  // TODO(backend): Credentials live in browser storage; until that store exists, `?demo=empty`
  // previews the empty state (Figma 52:2325).
  const { demo } = await searchParams;
  const credentials = demo === "empty" ? [] : CLIENT_CREDENTIALS;
  const empty = credentials.length === 0;

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Klijent", href: "/client" }, { label: "Certifikati vlasništva" }]}
        actions={
          empty ? undefined : (
            <>
              <RequestCredentialButton />
              <Button asChild>
                <Link href="/client/jobs/new">
                  <MaterialIcon name="add" size="sm" />
                  Objavi posao
                </Link>
              </Button>
            </>
          )
        }
      />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Certifikati vlasništva"
          description="Certifikate izdaje Registar za vozila i plovila. Uz svaku objavu posla iz njih se u pregledniku računa ZK dokaz, pa VIN i registracija nikad ne idu na lanac."
        />
        {empty ? <ClientCredentialsEmptyState /> : <ClientCredentialsBoard credentials={credentials} />}
      </PageContent>
    </>
  );
}
