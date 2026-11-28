import Link from "next/link";
import { Button } from "@/components/ui";
import { LandingIcon } from "./landing-icon";
import { LANDING_ROUTES, ROLES_SECTION_ID } from "./routes";

type RoleEntry = {
  icon: string;
  title: string;
  description: string;
  points: string[];
  cta: string;
  href: string;
};

const ROLE_ENTRIES: RoleEntry[] = [
  {
    icon: "directions_car",
    title: "Trebam procjenu štete",
    description: "Za vlasnike vozila i plovila, pojedince i firme.",
    points: [
      "Dokažite vlasništvo bez otkrivanja VIN-a",
      "Platite procjenu u escrow",
      "Isplata tek nakon izvještaja ili odluke u sporu",
    ],
    cta: "Nastavi kao klijent",
    href: LANDING_ROUTES.client,
  },
  {
    icon: "verified_user",
    title: "Procjenjujem štete",
    description: "Za nezavisne certificirane procjenitelje.",
    points: [
      "Pošaljite licencu, admin je provjerava ručno",
      "Primajte pozive za poslove u svojoj blizini",
      "Prvi koji prihvati dobiva posao i 90% iznosa",
    ],
    cta: "Nastavi kao procjenitelj",
    href: LANDING_ROUTES.assessor,
  },
];

/** Figma "roles" (44:2224): Client and Assessor entry cards. */
export function RoleCards() {
  return (
    <section
      id={ROLES_SECTION_ID}
      aria-labelledby={`${ROLES_SECTION_ID}-title`}
      className="mx-auto flex w-full max-w-[1440px] scroll-mt-4 flex-col gap-6 px-4 pb-12 sm:px-8 sm:pb-16 lg:px-20 lg:pb-20"
    >
      <h2 id={`${ROLES_SECTION_ID}-title`} className="type-display-lg font-bold">
        Kako želite koristiti Veles?
      </h2>
      <div className="grid w-full grid-cols-1 gap-4 md:grid-cols-2">
        {ROLE_ENTRIES.map((role) => (
          <article
            key={role.href}
            className="flex min-w-0 flex-col items-start gap-4 rounded-md border border-hairline bg-surface-card p-6 sm:p-8"
          >
            <span className="flex size-10 items-center justify-center rounded-md border border-hairline-soft bg-surface-soft text-ink">
              <LandingIcon name={role.icon} size="sm" />
            </span>
            <div className="flex w-full flex-col gap-0.5">
              <h3 className="type-heading-md">{role.title}</h3>
              <p className="type-body-sm text-body">{role.description}</p>
            </div>
            <ul className="flex w-full flex-col gap-2">
              {role.points.map((point) => (
                <li key={point} className="flex w-full items-start gap-2 type-body-xs text-ink">
                  <LandingIcon name="check" size="xs" className="mt-[3px]" />
                  <span className="min-w-0 flex-1">{point}</span>
                </li>
              ))}
            </ul>
            <Button asChild variant="secondary">
              <Link href={role.href}>
                {role.cta}
                <LandingIcon name="arrow_forward" size="sm" />
              </Link>
            </Button>
          </article>
        ))}
      </div>
    </section>
  );
}
