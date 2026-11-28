import Link from "next/link";
import { GITHUB_REPOSITORY_URL, LANDING_ROUTES, SEPOLIA_ETHERSCAN_URL } from "./routes";

/** Figma "footer" (44:2319). "Super admin" entry is an addition so governance has a public way in. */
export function LandingFooter() {
  return (
    <footer className="w-full border-t border-hairline">
      <div className="mx-auto flex w-full max-w-[1440px] flex-col gap-4 px-4 py-8 type-caption-sm text-body sm:px-8 md:flex-row md:items-center md:gap-6 lg:px-20">
        <p className="min-w-0 flex-1">Veles · hackathon MVP · Sepolia testnet</p>
        <nav aria-label="Podnožje" className="flex flex-wrap gap-x-6 gap-y-2">
          <a
            href={SEPOLIA_ETHERSCAN_URL}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap hover:text-ink"
          >
            Pametni ugovori na Etherscanu
          </a>
          <a
            href={GITHUB_REPOSITORY_URL}
            target="_blank"
            rel="noreferrer"
            className="whitespace-nowrap hover:text-ink"
          >
            GitHub
          </a>
          <span className="whitespace-nowrap">Uvjeti korištenja</span>
          <Link href={LANDING_ROUTES.superAdmin} className="whitespace-nowrap hover:text-ink">
            Super admin
          </Link>
        </nav>
      </div>
    </footer>
  );
}
