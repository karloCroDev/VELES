"use client";

import { useAccountModal, useConnectModal } from "@rainbow-me/rainbowkit";
import { useAccount } from "wagmi";
import { Button } from "@/components/ui";
import { LandingIcon } from "./landing-icon";
import { formatWalletAddress } from "@/lib/web3-config";

/**
 * Landing nav primary CTA (Figma 44:2132 "Poveži MetaMask"). Opens RainbowKit's connect modal;
 * once a wallet is connected it shows the short address and opens the account modal instead.
 */
export function ConnectWalletButton({ className }: { className?: string }) {
  const { address, isConnected } = useAccount();
  const { openConnectModal } = useConnectModal();
  const { openAccountModal } = useAccountModal();
  const connected = Boolean(isConnected && address);

  return (
    <Button
      variant="primary"
      className={className}
      onClick={() => (connected ? openAccountModal?.() : openConnectModal?.())}
    >
      <LandingIcon name="account_balance_wallet" size="sm" />
      {connected && address ? formatWalletAddress(address) : "Poveži MetaMask"}
    </Button>
  );
}
