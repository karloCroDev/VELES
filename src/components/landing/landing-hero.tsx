import Link from "next/link";
import { JobCard, StatusBadge } from "@/components/domain";
import { Button, MaterialIcon } from "@/components/ui";
import { LANDING_ROUTES } from "./routes";
import { WaveIndicator } from "./wave-indicator";

const HERO_FACTS = [
  { value: "10%", label: "naknada, samo pri isplati" },
  { value: "20 → 50 km", label: "valovi poziva" },
  { value: "72 h", label: "do automatske isplate" },
] as const;

/** Figma "hero" (44:2141): pitch copy, CTAs, key facts, and a sample Job matching visual. */
export function LandingHero() {
  return (
    <section className="mx-auto flex w-full max-w-[1440px] flex-col items-center gap-12 px-4 py-12 sm:px-8 sm:py-16 lg:flex-row lg:gap-20 lg:p-20">
      <div className="flex w-full min-w-0 flex-1 flex-col items-start gap-6">
        {/* <StatusBadge label="Sepolia testnet · hackathon demo" tone="info" /> */}
        <h1 className="type-display-xl">
          Procjena štete izravno od certificiranog procjenitelja
        </h1>
        <p className="type-body-md text-body">
          Objavite posao, a najbliži nezavisni procjenitelj ga prihvaća u
          nekoliko minuta. Vlasništvo i certifikat dokazuju se zero-knowledge
          dokazom, a novac čeka u escrowu dok ne dobijete izvještaj.
        </p>
        <div className="flex flex-wrap items-start gap-2">
          <Button asChild variant="secondary">
            <Link href={LANDING_ROUTES.howItWorks}>Pogledaj kako radi</Link>
          </Button>
          <Button asChild variant="tertiary" size="tertiary">
            <Link href={LANDING_ROUTES.assessor}>
              Za procjenitelje
              <MaterialIcon name="arrow_forward" size="sm" />
            </Link>
          </Button>
        </div>
        <ul className="flex flex-wrap items-start gap-x-6 gap-y-4">
          {HERO_FACTS.map((fact) => (
            <li
              key={fact.value}
              className="flex flex-col gap-0.5 whitespace-nowrap"
            >
              <span className="type-heading-md">{fact.value}</span>
              <span className="type-caption-sm text-body">{fact.label}</span>
            </li>
          ))}
        </ul>
      </div>

      <figure
        aria-label="Primjer posla u drugom valu poziva"
        className="flex w-full max-w-[480px] shrink-0 flex-col gap-4 rounded-lg border border-hairline bg-surface-doc p-4 sm:p-6 lg:w-[480px]"
      >
        <p className="type-caption-sm text-mute">Posao #1045 · Split</p>
        <JobCard
          icon="directions_boat"
          title="Brodica"
          subtitle="Split · val 2 · ističe za 0:58"
          status="Otvoren"
          summary="Udar u gat, ogrebotine na trupu s lijeve strane."
          meta="Dobivate 270 mEURC · ~31 km"
          action={
            <Button asChild variant="secondary">
              <Link href={LANDING_ROUTES.assessor}>Prihvati posao</Link>
            </Button>
          }
        />
        <WaveIndicator
          currentWave={2}
          note="Nitko u 20 km nije prihvatio, poziv ide procjeniteljima do 50 km."
        />
      </figure>
    </section>
  );
}
