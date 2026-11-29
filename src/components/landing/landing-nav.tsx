import Link from "next/link";
import { VelesBrand } from "@/components/shell";
import { Button } from "@/components/ui";
import { ConnectWalletButton } from "./connect-wallet-button";
import { LANDING_NAV_LINKS, LANDING_ROUTES } from "./routes";

/**
 * Figma "primary nav" (44:2112): brand, section links, mEURC faucet link and MetaMask CTA.
 * `appHref` (signed-in wallets only) links straight to the app for the wallet's role.
 */
export function LandingNav({ appHref }: { appHref?: string }) {
  return (
    <header className="w-full border-b border-hairline-soft">
      <nav
        aria-label="Glavna navigacija"
        className="mx-auto flex min-h-14 w-full max-w-[1440px] items-center gap-6 px-4 py-2 sm:px-8 lg:px-20"
      >
        <Link href="/" aria-label="Veles — početna" className="shrink-0">
          <VelesBrand />
        </Link>
        <ul className="hidden items-center gap-6 type-body-xs text-body lg:flex">
          {LANDING_NAV_LINKS.map((link) => (
            <li key={link.label}>
              <Link href={link.href} className="whitespace-nowrap hover:text-ink">
                {link.label}
              </Link>
            </li>
          ))}
        </ul>
        <div className="min-w-0 flex-1" />
        <Button asChild variant="tertiary" size="tertiary" className="hidden sm:inline-flex">
          <Link href={LANDING_ROUTES.meurcFaucet}>Preuzmi mEURC</Link>
        </Button>
        {appHref ? (
          <Button asChild variant="secondary">
            <Link href={appHref}>Otvori aplikaciju</Link>
          </Button>
        ) : null}
        <ConnectWalletButton />
      </nav>
    </header>
  );
}
