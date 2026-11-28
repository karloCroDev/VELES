import type { Metadata } from "next";
import Link from "next/link";
import { cookies } from "next/headers";
import { Button } from "@/components/ui";
import { ASSET_CATEGORIES, PageHeader } from "@/components/domain";
import { PageContent, TopBar } from "@/components/shell";
import { ClientJobPostForm } from "@/components/client/job-post-form";
import type { OwnershipCredential } from "@/components/client/data";
import { formatHrDate } from "@/components/admin/logic";
import { jobMarketAbi } from "@/lib/job-market";
import { getJobMarketAddress, getPublicClient } from "@/server/chain";
import { claimOwnershipCredentials } from "@/server/registry";
import { SESSION_COOKIE_NAME } from "@/server/siwe-session";

export const metadata: Metadata = { title: "Objava posla · Veles" };

/** Downloads the signed-in Client's Registry Credentials with the on-chain price for each category. */
async function loadCredentials(): Promise<OwnershipCredential[]> {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value ?? null;
  try {
    const issued = await claimOwnershipCredentials(token);
    const client = getPublicClient();
    const address = getJobMarketAddress();
    return await Promise.all(
      issued.map(async ({ id, criteria, credential, createdAt }) => {
        const category = ASSET_CATEGORIES[credential.category];
        const price = await client.readContract({
          address,
          abi: jobMarketAbi,
          functionName: "categoryPrice",
          args: [credential.category],
        });
        const validUntil = formatHrDate(new Date(credential.expiry * 1000));
        return {
          id,
          categoryLabel: category.label,
          categoryCode: category.code ?? "",
          icon: category.icon,
          issuedAt: formatHrDate(new Date(createdAt)),
          validUntil,
          commitment: "",
          usedInJobs: 0,
          status: "Valjan",
          footerNote: "VIN ostaje u pregledniku",
          selectLabel: [category.label, criteria, `vrijedi do ${validUntil}`].filter(Boolean).join(" · "),
          assessmentPriceMeurc: Number(price) / 1e6,
          data: credential,
        } satisfies OwnershipCredential;
      })
    );
  } catch {
    // Not signed in or chain not configured: the form shows "Nemate valjan certifikat".
    return [];
  }
}

export default async function ClientJobNewPage() {
  const credentials = await loadCredentials();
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
        <ClientJobPostForm credentials={credentials} />
      </PageContent>
    </>
  );
}
