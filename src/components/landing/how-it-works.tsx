import { MaterialIcon } from "@/components/ui";
import { HOW_IT_WORKS_SECTION_ID } from "./routes";

const HOW_IT_WORKS_STEPS = [
  {
    icon: "verified_user",
    title: "1. ZK dokaz",
    body: "Procjenitelj dokazuje certifikat, klijent vlasništvo. Lanac ne vidi licencu ni VIN.",
  },
  {
    icon: "lock",
    title: "2. Escrow",
    body: "Iznos procjene zaključava se u pametnom ugovoru u mEURC-u.",
  },
  {
    icon: "radar",
    title: "3. Valovi",
    body: "E-mail stiže prvo procjeniteljima do 20 km, zatim do 50 km i cijeloj Hrvatskoj.",
  },
  {
    icon: "paid",
    title: "4. Isplata",
    body: "Nakon izvještaja procjenitelj dobiva 90%, platforma 10%.",
  },
] as const;

/** Figma "how it works" (44:2283): four feature tiles. Linked from the Sidebar as `/#kako-radi`. */
export function HowItWorks() {
  return (
    <section
      id={HOW_IT_WORKS_SECTION_ID}
      aria-labelledby={`${HOW_IT_WORKS_SECTION_ID}-title`}
      className="mx-auto flex w-full max-w-[1440px] scroll-mt-4 flex-col gap-6 px-4 pb-12 sm:px-8 sm:pb-16 lg:px-20 lg:pb-20"
    >
      <h2 id={`${HOW_IT_WORKS_SECTION_ID}-title`} className="type-display-lg font-bold">
        Kako radi
      </h2>
      <ol className="grid w-full grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
        {HOW_IT_WORKS_STEPS.map((step) => (
          <li
            key={step.title}
            className="flex min-w-0 flex-col items-start gap-3 rounded-md border border-hairline bg-surface-card p-6"
          >
            <span className="flex size-8 items-center justify-center rounded-md border border-hairline-soft bg-surface-soft text-ink">
              <MaterialIcon name={step.icon} size="sm" />
            </span>
            <h3 className="type-heading-sm-mixed">{step.title}</h3>
            <p className="type-body-xs text-body">{step.body}</p>
          </li>
        ))}
      </ol>
    </section>
  );
}
