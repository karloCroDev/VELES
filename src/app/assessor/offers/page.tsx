import type { Metadata } from "next";
import Link from "next/link";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { OffersBoard } from "@/components/assessor/offers-board";

export const metadata: Metadata = { title: "Ponuđeni poslovi · Procjenitelj · Veles" };

/** Figma "Procjenitelj – Ponuđeni poslovi" (36:1018) + "Mobile 480" (46:2338). */
export default function AssessorOffersPage() {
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
        <OffersBoard />
      </PageContent>
    </>
  );
}
