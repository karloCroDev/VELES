import type { Metadata } from "next";
import Link from "next/link";
import { PageContent, TopBar } from "@/components/shell";
import { Button } from "@/components/ui";
import { Callout, CategoryTile, PageHeader, SectionCard, StatTile, StatusBadge } from "@/components/domain";
import { ASSESSOR_CATEGORIES, ASSESSOR_PROFILE } from "@/components/assessor/data";
import { categoryBitmask } from "@/components/assessor/logic";
import { DetailRow, Stepper } from "@/components/assessor/ui";
import { getOwnAssessorReputation } from "@/server/reputation";
import { sessionToken } from "@/server/siwe-session";

export const metadata: Metadata = { title: "Moj certifikat · Procjenitelj · Veles" };

/** "Moj certifikat" (no dedicated Figma frame): Credential status + links into Prijava / Registracija. */
export default async function AssessorCredentialPage() {
  const p = ASSESSOR_PROFILE;
  const reputation = await getOwnAssessorReputation(await sessionToken());
  const categories = ASSESSOR_CATEGORIES.filter((c) => (p.categoryBits as readonly number[]).includes(c.bit));

  return (
    <>
      <TopBar
        breadcrumb={[{ label: "Procjenitelj", href: "/assessor" }, { label: "Moj certifikat" }]}
        actions={
          <>
            <Button variant="secondary" asChild>
              <Link href="/assessor/apply">Nova prijava</Link>
            </Button>
            <Button asChild>
              <Link href="/assessor/register">Registracija na lancu</Link>
            </Button>
          </>
        }
      />
      <PageContent>
        <PageHeader
          title={
            <span className="flex flex-wrap items-center gap-3">
              Moj certifikat
              <StatusBadge label="Aktivan" />
            </span>
          }
          description="Certifikat potpisuje super admin kao izdavatelj. Iz njega u pregledniku nastaje ZK dokaz, pa broj licence nikad ne ide na lanac."
        />

        <div className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatTile label="Status" value="Aktivan" hint="Potpisao super admin · ZK dokaz čeka" />
          <StatTile label="Vrijedi do" value={p.credentialValidUntil} hint="Obnova preko nove prijave" />
          <StatTile label="Kategorije" value={`Bitmaska ${categoryBitmask(p.categoryBits)}`} hint={p.credentialShortCategories} />
          <StatTile
            label="Reputacija na lancu"
            value={reputation ? `${reputation.completedJobs} · ${reputation.disputedJobs} · ${reputation.missedJobs}` : "—"}
            hint="završeno · sporovi · propušteno"
          />
        </div>

        <div className="flex w-full flex-col items-start gap-6 lg:flex-row">
          <div className="flex w-full min-w-0 flex-1 flex-col gap-4">
            <SectionCard title="Kategorije u certifikatu" description="Pozive dobivate samo za ove kategorije.">
              <ul className="flex w-full flex-col gap-3">
                {categories.map((c) => (
                  <li key={c.bit} className="flex items-center gap-3">
                    <CategoryTile icon={c.icon} />
                    <div className="flex flex-col">
                      <span className="type-body-xs text-ink">{c.label}</span>
                      <span className="type-caption-sm text-mute">{c.description}</span>
                    </div>
                  </li>
                ))}
              </ul>
            </SectionCard>
            <section id="bazna-lokacija" className="w-full scroll-mt-20">
              <SectionCard
                title="Bazna lokacija"
                description="Ne ide na lanac. Matcher je koristi za valove poziva: prvo do 20 km, zatim do 50 km."
              >
                <dl className="flex w-full flex-col gap-4">
                  <DetailRow label="Adresa" value={p.baseAddress} />
                  <DetailRow label="Val 1" value="do 20 km" />
                  <DetailRow label="Val 2" value="do 50 km" />
                </dl>
                <p className="type-caption-sm text-mute">
                  Za promjenu adrese pošaljite{" "}
                  <Link href="/assessor/apply" className="text-link-teal underline-offset-4 hover:underline">
                    novu prijavu
                  </Link>
                  .
                </p>
              </SectionCard>
            </section>
          </div>
          <aside className="flex w-full shrink-0 flex-col gap-4 lg:w-[400px]">
            <SectionCard title="Status registracije">
              <Stepper
                steps={[
                  { title: "Prijava poslana", description: `${p.applicationSentOn} · dokumenti učitani`, state: "done" },
                  { title: "Odobrio super admin", description: `Certifikat potpisan · vrijedi do ${p.credentialValidUntil}`, state: "done" },
                  { title: "Generiraj ZK dokaz", description: "Računa se u pregledniku, oko 5 sekundi.", state: "current" },
                  { title: "Registracija na lancu", description: "Transakcija registerAssessor na Sepoliji.", state: "upcoming" },
                ]}
              />
              <Button asChild variant="secondary" className="w-full">
                <Link href="/assessor/register">Nastavi registraciju</Link>
              </Button>
            </SectionCard>
            <Callout tone="purple" icon="verified_user" title="Privatnost certifikata">
              Na lancu su samo ime, kategorije i rok. Broj licence ostaje skriven u dokazu.
            </Callout>
          </aside>
        </div>
      </PageContent>
    </>
  );
}
