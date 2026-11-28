import { PageHeader } from "@/components/domain";
import { MeurcFaucetCard } from "@/components/meurc-faucet-card";
import { PageContent, TopBar } from "@/components/shell";
import { ROLE_NAV, type AppRole } from "@/components/shell/nav-config";
import { SiweAuthPanel } from "@/components/siwe-auth-panel";
import { WalletStatusBar } from "@/components/wallet-status-bar";

/**
 * Role-neutral wallet page: network status, SIWE sign-in and the mEURC test Faucet.
 * Mounted at `/<role>/wallet` for Client, Assessor and Super Admin.
 */
export function WalletAccessPage({ role }: { role: AppRole }) {
  const { breadcrumbRoot } = ROLE_NAV[role];
  return (
    <>
      <TopBar
        breadcrumb={[{ label: breadcrumbRoot, href: `/${role}` }, { label: "Novčanik i prijava" }]}
      />
      <PageContent className="gap-4 lg:gap-6">
        <PageHeader
          title="Novčanik i prijava"
          description="Spojite MetaMask na Sepoliju ili lokalni Anvil, prijavite se potpisom (SIWE) i preuzmite testne mEURC tokene."
          actions={<WalletStatusBar />}
        />
        <div className="grid w-full gap-4 lg:grid-cols-2 lg:gap-6">
          <SiweAuthPanel />
          <MeurcFaucetCard />
        </div>
      </PageContent>
    </>
  );
}
